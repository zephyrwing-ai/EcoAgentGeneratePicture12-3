import { PrismaClient } from "@prisma/client";

export type DatabaseClient = PrismaClient;

export type DatabaseProbeResult = {
  latencyMs: number;
  detail: string;
};

export function createDatabaseClient(databaseUrl: string): DatabaseClient {
  return new PrismaClient({
    datasources: {
      db: {
        url: databaseUrl
      }
    }
  });
}

export async function probeDatabase(client: DatabaseClient): Promise<DatabaseProbeResult> {
  const startedAt = performance.now();
  await client.$queryRaw`SELECT 1`;

  return {
    latencyMs: Math.max(0, Math.round(performance.now() - startedAt)),
    detail: "PostgreSQL accepted a query"
  };
}

export * from "./worker-heartbeats.js";
export * from "./provider-calls.js";
export * from "./product-store.js";
export * from "./asset-store.js";
export * from "./voice-store.js";
export * from "./auth-store.js";
