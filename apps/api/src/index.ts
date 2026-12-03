import {
  ProductService,
  readApiConfig,
  SystemStatusService
} from "@eco/core";
import {
  probeDatabase,
  createDatabaseClient,
  createProviderCallStore,
  createWorkerHeartbeatStore,
  PrismaAssetStore,
  PrismaAuthStore,
  PrismaProductStore,
  PrismaVoiceStore
} from "@eco/db";
import { createProviderGateway } from "@eco/providers";
import { MinioObjectStore } from "@eco/storage";
import { AuthService } from "./auth.js";
import { buildApiApp } from "./app.js";

const config = readApiConfig();
const database = createDatabaseClient(config.databaseUrl);
const objectStorage = new MinioObjectStore(config.storage);
const heartbeats = createWorkerHeartbeatStore(database);
const authStore = new PrismaAuthStore(database);
const authService = new AuthService(authStore, config);
const productStore = new PrismaProductStore(database);
const assetStore = new PrismaAssetStore(database);
const voiceStore = new PrismaVoiceStore(database);
const productService = new ProductService(productStore, async (event) => {
  await authStore.appendAudit({
    actorUserId: event.actorUserId,
    action: event.action,
    targetType: event.targetType,
    targetId: event.targetId,
    result: event.result
  });
});
const providerGateway = createProviderGateway({
  settings: config.provider,
  storage: objectStorage,
  observer: createProviderCallStore(database)
});

const startedAt = new Date().toISOString();

async function ensureBucketWithRetry(): Promise<void> {
  let lastError: unknown;

  for (let attempt = 1; attempt <= 10; attempt += 1) {
    try {
      await objectStorage.ensureBucket();
      return;
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, Math.min(attempt * 500, 3_000)));
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Object storage initialization failed");
}

const statusService = new SystemStatusService({
  version: config.version,
  startedAt,
  probes: {
    postgres: async () => {
      await probeDatabase(database);
      return { state: "up", detail: "PostgreSQL is accepting queries" };
    },
    objectStorage: async () => {
      const probe = await objectStorage.probe();
      return {
        state: probe.state,
        detail: probe.detail
      };
    },
    worker: async () => {
      const latest = await heartbeats.latest();

      if (latest === null) {
        return { state: "down", detail: "No worker heartbeat has been recorded" };
      }

      if (latest.stoppedAt !== null) {
        return { state: "down", detail: "The latest worker instance stopped" };
      }

      const ageMs = Date.now() - latest.lastHeartbeatAt.getTime();

      if (ageMs > config.workerHeartbeatStaleMs) {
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

const app = buildApiApp({
  version: config.version,
  nodeEnv: config.nodeEnv,
  logLevel: config.logLevel,
  statusService,
  authService,
  productDependencies: {
    authService,
    authStore,
    productService,
    productStore,
    assetStore,
    voiceStore,
    storage: objectStorage,
    providerGateway
  }
});

async function shutdown(signal: string): Promise<void> {
  app.log.info({ signal }, "Stopping API");
  await app.close();
  await database.$disconnect();
}

async function main(): Promise<void> {
  await ensureBucketWithRetry();
  await authService.ensureBootstrapAdmin();
  await app.listen({
    host: "0.0.0.0",
    port: config.port
  });

  app.log.info(
    {
      port: config.port,
      version: config.version,
      providerMode: providerGateway.mode,
      provider: providerGateway.provider
    },
    "API started"
  );
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    void shutdown(signal).finally(() => process.exit(0));
  });
}

main().catch(async (error: unknown) => {
  app.log.fatal({ err: error }, "API failed to start");
  await database.$disconnect().catch(() => undefined);
  process.exit(1);
});
