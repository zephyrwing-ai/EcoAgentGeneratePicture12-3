import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import {
  SystemStatusService,
  readApiConfig,
  type ApiConfig
} from "@eco/core";
import {
  createDatabaseClient,
  createWorkerHeartbeatStore,
  probeDatabase,
  type DatabaseClient,
  type WorkerHeartbeatStore
} from "@eco/db";
import { MinioObjectStore } from "@eco/storage";
import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it
} from "vitest";
import { buildApiApp } from "../../src/app.js";

const execFileAsync = promisify(execFile);
const repositoryRoot = fileURLToPath(new URL("../../../../", import.meta.url));
const integrationEnabled = process.env.RUN_INTEGRATION_TESTS === "1";

type IntegrationContext = {
  config: ApiConfig;
  database: DatabaseClient;
  objectStorage: MinioObjectStore;
  heartbeats: WorkerHeartbeatStore;
};

type TableRow = {
  table_name: string;
};

type IndexRow = {
  indexname: string;
};

let context: IntegrationContext | undefined;

function integration(): IntegrationContext {
  if (context === undefined) {
    throw new Error("Infrastructure integration setup did not complete");
  }

  return context;
}

function readIntegrationConfig(): ApiConfig {
  const requiredVariables = [
    "DATABASE_URL",
    "MINIO_ENDPOINT",
    "MINIO_ROOT_USER",
    "MINIO_ROOT_PASSWORD",
    "MINIO_BUCKET"
  ];
  const missingVariables = requiredVariables.filter(
    (name) => (process.env[name] ?? "").trim() === ""
  );

  if (missingVariables.length > 0) {
    throw new Error(
      `RUN_INTEGRATION_TESTS=1 requires: ${missingVariables.join(", ")}`
    );
  }

  return readApiConfig({
    NODE_ENV: "test",
    APP_VERSION: "integration",
    LOG_LEVEL: "silent",
    PROVIDER_MODE: "mock",
    ...process.env
  });
}

async function applyMigrations(databaseUrl: string): Promise<void> {
  try {
    await execFileAsync(
      "pnpm",
      ["--filter", "@eco/db", "run", "prisma:migrate:deploy"],
      {
        cwd: repositoryRoot,
        env: {
          ...process.env,
          DATABASE_URL: databaseUrl
        },
        maxBuffer: 10 * 1024 * 1024,
        timeout: 120_000
      }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Prisma migration deployment failed: ${message}`, {
      cause: error
    });
  }
}

function storageObjectUrl(storage: ApiConfig["storage"], objectKey: string): string {
  const protocol = storage.useSSL ? "https:" : "http:";
  const host =
    storage.endPoint.startsWith("[") || !storage.endPoint.includes(":")
      ? storage.endPoint
      : `[${storage.endPoint}]`;
  const path = [storage.bucket, ...objectKey.split("/")]
    .map((segment) => encodeURIComponent(segment))
    .join("/");

  return `${protocol}//${host}:${storage.port}/${path}`;
}

function createRealStatusService(input: IntegrationContext): SystemStatusService {
  return new SystemStatusService({
    version: input.config.version,
    probes: {
      postgres: async () => {
        await probeDatabase(input.database);
        return { state: "up", detail: "PostgreSQL is accepting queries" };
      },
      objectStorage: async () => {
        const probe = await input.objectStorage.probe();
        return {
          state: probe.state,
          detail: probe.detail
        };
      },
      worker: async () => {
        const latest = await input.heartbeats.latest();

        if (latest === null) {
          return {
            state: "down",
            detail: "No worker heartbeat has been recorded"
          };
        }

        if (latest.stoppedAt !== null) {
          return {
            state: "down",
            detail: "The latest worker instance stopped"
          };
        }

        const ageMs = Date.now() - latest.lastHeartbeatAt.getTime();

        if (ageMs > input.config.workerHeartbeatStaleMs) {
          return {
            state: "down",
            detail: `Latest worker heartbeat is ${Math.round(ageMs / 1_000)}s old`
          };
        }

        return {
          state: "up",
          detail: `Worker ${latest.instanceId} is healthy at ${latest.lastHeartbeatAt.toISOString()}`
        };
      }
    }
  });
}

describe.skipIf(!integrationEnabled)(
  "Foundation and product intake integration (requires RUN_INTEGRATION_TESTS=1)",
  () => {
    beforeAll(async () => {
      const config = readIntegrationConfig();
      const database = createDatabaseClient(config.databaseUrl);
      const objectStorage = new MinioObjectStore(config.storage);
      const heartbeats = createWorkerHeartbeatStore(database);

      context = {
        config,
        database,
        objectStorage,
        heartbeats
      };

      await applyMigrations(config.databaseUrl);
      await objectStorage.ensureBucket();
    }, 150_000);

    afterAll(async () => {
      await context?.database.$disconnect();
    });

    it("applies migrations and exposes the worker heartbeat schema", async () => {
      const { database } = integration();
      const tables = await database.$queryRaw<TableRow[]>`
        SELECT table_name
        FROM information_schema.tables
        WHERE table_schema = current_schema()
          AND table_name = 'worker_heartbeats'
      `;
      const indexes = await database.$queryRaw<IndexRow[]>`
        SELECT indexname
        FROM pg_indexes
        WHERE schemaname = current_schema()
          AND tablename = 'worker_heartbeats'
      `;

      expect(tables.map((row) => row.table_name)).toEqual([
        "worker_heartbeats"
      ]);
      expect(indexes.map((row) => row.indexname)).toEqual(
        expect.arrayContaining([
          "worker_heartbeats_instance_id_key",
          "worker_heartbeats_last_heartbeat_at_idx"
        ])
      );
    });

    it("applies the SPEC-02 product intake schema", async () => {
      const { database } = integration();
      const tables = await database.$queryRaw<TableRow[]>`
        SELECT table_name
        FROM information_schema.tables
        WHERE table_schema = current_schema()
          AND table_name IN (
            'users',
            'sessions',
            'products',
            'product_fact_values',
            'product_assets',
            'voice_recordings',
            'voice_transcripts',
            'audit_events'
          )
        ORDER BY table_name
      `;
      const indexes = await database.$queryRaw<IndexRow[]>`
        SELECT indexname
        FROM pg_indexes
        WHERE schemaname = current_schema()
          AND tablename IN ('products', 'product_fact_values', 'voice_recordings')
      `;
      const extensions = await database.$queryRaw<Array<{ extname: string }>>`
        SELECT extname
        FROM pg_extension
        WHERE extname = 'citext'
      `;

      expect(tables.map((row) => row.table_name)).toEqual(
        expect.arrayContaining([
          "audit_events",
          "product_assets",
          "product_fact_values",
          "products",
          "sessions",
          "users",
          "voice_recordings",
          "voice_transcripts"
        ])
      );
      expect(indexes.map((row) => row.indexname)).toEqual(
        expect.arrayContaining([
          "products_owner_user_id_updated_at_idx",
          "product_fact_values_product_id_field_key_key",
          "voice_recordings_status_created_at_idx"
        ])
      );
      expect(extensions.map((row) => row.extname)).toEqual(["citext"]);
    });

    it("keeps the object bucket private while authenticated access works", async () => {
      const { config, objectStorage } = integration();
      const objectKey = `integration/${randomUUID()}/private-access.txt`;
      const body = Buffer.from("T-01 private object round trip", "utf8");
      let objectCreated = false;

      try {
        const probe = await objectStorage.probe();
        expect(probe.state).toBe("up");

        const stored = await objectStorage.putObject(
          objectKey,
          body,
          "text/plain"
        );
        objectCreated = true;

        expect(stored).toMatchObject({
          bucket: config.storage.bucket,
          objectKey,
          byteLength: body.byteLength,
          contentType: "text/plain"
        });
        expect(await objectStorage.statObject(objectKey)).toMatchObject({
          bucket: config.storage.bucket,
          objectKey,
          byteLength: body.byteLength,
          contentType: "text/plain"
        });
        expect(await objectStorage.readObject(objectKey)).toEqual(body);

        const anonymousResponse = await fetch(
          storageObjectUrl(config.storage, objectKey),
          { signal: AbortSignal.timeout(5_000) }
        );

        expect(anonymousResponse.status).toBe(403);
        expect(await anonymousResponse.text()).toContain("AccessDenied");
      } finally {
        if (objectCreated) {
          await objectStorage.removeObject(objectKey);
        }
      }

      expect(await objectStorage.statObject(objectKey)).toBeNull();
    });

    it("persists worker lifecycle data across connections and restart", async () => {
      const { config, database } = integration();
      const instanceId = `integration:${randomUUID()}`;
      const startedAt = new Date();
      const heartbeatAt = new Date(startedAt.getTime() + 1_000);
      const stoppedAt = new Date(heartbeatAt.getTime() + 1_000);
      const restartedAt = new Date(stoppedAt.getTime() + 1_000);
      const writer = createDatabaseClient(config.databaseUrl);
      const reader = createDatabaseClient(config.databaseUrl);

      try {
        const writerStore = createWorkerHeartbeatStore(writer);
        await writerStore.start({
          instanceId,
          buildVersion: "integration",
          startedAt
        });
        await writerStore.pulse(instanceId, heartbeatAt);
        await writer.$disconnect();

        const persisted = await reader.workerHeartbeat.findUnique({
          where: { instanceId }
        });

        expect(persisted).toMatchObject({
          instanceId,
          buildVersion: "integration",
          startedAt,
          lastHeartbeatAt: heartbeatAt,
          stoppedAt: null
        });

        const readerStore = createWorkerHeartbeatStore(reader);
        await readerStore.stop(instanceId, stoppedAt);

        const stopped = await reader.workerHeartbeat.findUnique({
          where: { instanceId }
        });

        expect(stopped).toMatchObject({
          instanceId,
          lastHeartbeatAt: stoppedAt,
          stoppedAt
        });

        await readerStore.start({
          instanceId,
          buildVersion: "integration-restarted",
          startedAt: restartedAt
        });

        const restarted = await reader.workerHeartbeat.findUnique({
          where: { instanceId }
        });

        expect(restarted).toMatchObject({
          instanceId,
          buildVersion: "integration-restarted",
          startedAt: restartedAt,
          lastHeartbeatAt: restartedAt,
          stoppedAt: null
        });
      } finally {
        await database.workerHeartbeat
          .deleteMany({ where: { instanceId } })
          .catch(() => undefined);
        await Promise.allSettled([writer.$disconnect(), reader.$disconnect()]);
      }
    });

    it("serves API readiness through the real database and object stores", async () => {
      const input = integration();
      const instanceId = `integration-ready:${randomUUID()}`;
      const app = buildApiApp({
        version: input.config.version,
        nodeEnv: input.config.nodeEnv,
        logLevel: "silent",
        statusService: createRealStatusService(input),
        logger: false
      });

      try {
        await input.heartbeats.start({
          instanceId,
          buildVersion: "integration",
          startedAt: new Date()
        });

        const response = await app.inject({
          method: "GET",
          url: "/api/health/ready",
          headers: {
            "x-request-id": "integration-ready"
          }
        });

        expect(response.statusCode).toBe(200);
        expect(response.json()).toMatchObject({
          ready: true,
          requestId: "integration-ready",
          components: {
            postgres: {
              state: "up"
            },
            objectStorage: {
              state: "up"
            },
            worker: {
              state: "up"
            }
          }
        });
      } finally {
        await app.close();
        await input.database.workerHeartbeat.deleteMany({
          where: { instanceId }
        });
      }
    });
  }
);
