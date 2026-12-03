import { readWorkerConfig } from "@eco/core";
import { createDatabaseClient, createWorkerHeartbeatStore } from "@eco/db";

async function main(): Promise<void> {
  const config = readWorkerConfig();
  const database = createDatabaseClient(config.databaseUrl);

  try {
    const store = createWorkerHeartbeatStore(database);
    const latest = await store.latest();

    if (latest === null || latest.stoppedAt !== null) {
      process.exitCode = 1;
      return;
    }

    const ageMs = Date.now() - latest.lastHeartbeatAt.getTime();

    if (ageMs > config.heartbeatStaleMs) {
      process.exitCode = 1;
    }
  } finally {
    await database.$disconnect();
  }
}

main().catch(() => {
  process.exitCode = 1;
});
