import { randomUUID } from "node:crypto";
import { hostname } from "node:os";
import { readWorkerConfig } from "@eco/core";
import { createDatabaseClient, createWorkerHeartbeatStore } from "@eco/db";
import { HeartbeatLoop } from "./heartbeat-loop.js";
import { workerLogger } from "./logger.js";

const config = readWorkerConfig();
const database = createDatabaseClient(config.databaseUrl);
const store = createWorkerHeartbeatStore(database);
const instanceId = `${hostname()}:${process.pid}:${randomUUID()}`;

const loop = new HeartbeatLoop({
  store,
  instanceId,
  buildVersion: config.version,
  intervalMs: config.heartbeatIntervalMs,
  logger: workerLogger
});

let stopping = false;

async function shutdown(signal: string): Promise<void> {
  if (stopping) {
    return;
  }

  stopping = true;
  workerLogger.info("worker.stopping", { signal, instanceId });

  await loop.stop();
  await database.$disconnect();
}

async function main(): Promise<void> {
  await loop.start();
  workerLogger.info("worker.started", {
    instanceId,
    version: config.version,
    intervalMs: config.heartbeatIntervalMs
  });
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    void shutdown(signal)
      .then(() => process.exit(0))
      .catch((error: unknown) => {
        workerLogger.error("worker.shutdown.failed", { error });
        process.exit(1);
      });
  });
}

main().catch(async (error: unknown) => {
  workerLogger.error("worker.start.failed", { error, instanceId });
  await database.$disconnect().catch(() => undefined);
  process.exit(1);
});
