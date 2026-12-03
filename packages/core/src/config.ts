import { z } from "zod";

const logLevelSchema = z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]);
const providerModeSchema = z.enum(["mock", "live"]);

const apiConfigSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_VERSION: z.string().min(1).default("dev"),
  LOG_LEVEL: logLevelSchema.default("info"),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  DATABASE_URL: z.string().url(),
  MINIO_ENDPOINT: z.string().min(1),
  MINIO_PORT: z.coerce.number().int().min(1).max(65535).default(9000),
  MINIO_USE_SSL: z.enum(["true", "false"]).default("false"),
  MINIO_ROOT_USER: z.string().min(1),
  MINIO_ROOT_PASSWORD: z.string().min(1),
  MINIO_BUCKET: z.string().min(3),
  PROVIDER_MODE: providerModeSchema.default("mock"),
  WORKER_HEARTBEAT_STALE_MS: z.coerce.number().int().positive().default(45_000)
});

const workerConfigSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_VERSION: z.string().min(1).default("dev"),
  LOG_LEVEL: logLevelSchema.default("info"),
  DATABASE_URL: z.string().url(),
  WORKER_HEARTBEAT_INTERVAL_MS: z.coerce.number().int().min(1_000).default(15_000),
  WORKER_HEARTBEAT_STALE_MS: z.coerce.number().int().positive().default(45_000)
});

export type ApiConfig = {
  nodeEnv: "development" | "test" | "production";
  version: string;
  logLevel: z.infer<typeof logLevelSchema>;
  port: number;
  databaseUrl: string;
  storage: {
    endPoint: string;
    port: number;
    useSSL: boolean;
    accessKey: string;
    secretKey: string;
    bucket: string;
  };
  providerMode: "mock" | "live";
  workerHeartbeatStaleMs: number;
};

export type WorkerConfig = {
  nodeEnv: "development" | "test" | "production";
  version: string;
  logLevel: z.infer<typeof logLevelSchema>;
  databaseUrl: string;
  heartbeatIntervalMs: number;
  heartbeatStaleMs: number;
};

function parseOrThrow<T>(schema: z.ZodType<T>, env: NodeJS.ProcessEnv): T {
  const result = schema.safeParse(env);

  if (result.success) {
    return result.data;
  }

  const details = result.error.issues
    .map((issue) => `${issue.path.join(".") || "environment"}: ${issue.message}`)
    .join("; ");

  throw new Error(`Invalid environment configuration: ${details}`);
}

export function readApiConfig(env: NodeJS.ProcessEnv = process.env): ApiConfig {
  const parsed = parseOrThrow(apiConfigSchema, env);

  return {
    nodeEnv: parsed.NODE_ENV,
    version: parsed.APP_VERSION,
    logLevel: parsed.LOG_LEVEL,
    port: parsed.API_PORT,
    databaseUrl: parsed.DATABASE_URL,
    storage: {
      endPoint: parsed.MINIO_ENDPOINT,
      port: parsed.MINIO_PORT,
      useSSL: parsed.MINIO_USE_SSL === "true",
      accessKey: parsed.MINIO_ROOT_USER,
      secretKey: parsed.MINIO_ROOT_PASSWORD,
      bucket: parsed.MINIO_BUCKET
    },
    providerMode: parsed.PROVIDER_MODE,
    workerHeartbeatStaleMs: parsed.WORKER_HEARTBEAT_STALE_MS
  };
}

export function readWorkerConfig(env: NodeJS.ProcessEnv = process.env): WorkerConfig {
  const parsed = parseOrThrow(workerConfigSchema, env);

  return {
    nodeEnv: parsed.NODE_ENV,
    version: parsed.APP_VERSION,
    logLevel: parsed.LOG_LEVEL,
    databaseUrl: parsed.DATABASE_URL,
    heartbeatIntervalMs: parsed.WORKER_HEARTBEAT_INTERVAL_MS,
    heartbeatStaleMs: parsed.WORKER_HEARTBEAT_STALE_MS
  };
}
