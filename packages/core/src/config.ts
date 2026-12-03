import {
  DEFAULT_PROVIDER_REQUEST_TIMEOUT_MS,
  type ProviderMode
} from "@eco/contracts";
import { z } from "zod";

const logLevelSchema = z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]);
const providerModeInputSchema = z
  .enum(["mock", "volcengine", "live"])
  .default("mock")
  .transform((mode): ProviderMode => (mode === "live" ? "volcengine" : mode));
const optionalEnvironmentValue = z
  .string()
  .optional()
  .transform((value) => {
    const normalized = value?.trim();
    return normalized === "" || normalized === undefined ? undefined : normalized;
  });

const providerEnvironmentSchema = z.object({
  PROVIDER_MODE: providerModeInputSchema,
  VOLC_API_KEY: optionalEnvironmentValue,
  ARK_API_KEY: optionalEnvironmentValue,
  MEDIAKIT_API_KEY: optionalEnvironmentValue,
  SPEECH_API_KEY: optionalEnvironmentValue,
  ARK_BASE_URL: z
    .string()
    .url()
    .default("https://ark.cn-beijing.volces.com/api/v3"),
  ARK_PROMPT_MODEL: z.string().min(1).default("doubao-seed-2-1-lite-260915"),
  ARK_IMAGE_MODEL: z.string().min(1).default("doubao-seedream-5-0-flash-260915"),
  VOLC_ASR_RESOURCE_ID: z.string().min(1).default("volc.bigasr.auc_turbo"),
  VOLC_INPUT_STAGING: z.enum(["provider_upload", "tos"]).default("tos"),
  TOS_ENDPOINT: optionalEnvironmentValue,
  TOS_REGION: optionalEnvironmentValue,
  TOS_BUCKET_STAGING: optionalEnvironmentValue,
  TOS_ACCESS_KEY: optionalEnvironmentValue,
  TOS_SECRET_KEY: optionalEnvironmentValue,
  PROVIDER_REQUEST_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(1_000)
    .default(DEFAULT_PROVIDER_REQUEST_TIMEOUT_MS)
});

const storageEnvironmentSchema = z.object({
  MINIO_ENDPOINT: z.string().min(1),
  MINIO_PORT: z.coerce.number().int().min(1).max(65535).default(9000),
  MINIO_USE_SSL: z.enum(["true", "false"]).default("false"),
  MINIO_ROOT_USER: z.string().min(1),
  MINIO_ROOT_PASSWORD: z.string().min(1),
  MINIO_BUCKET: z.string().min(3)
});

const apiConfigSchema = providerEnvironmentSchema
  .extend({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    APP_VERSION: z.string().min(1).default("dev"),
    LOG_LEVEL: logLevelSchema.default("info"),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(3001),
    DATABASE_URL: z.string().url(),
    WORKER_HEARTBEAT_STALE_MS: z.coerce.number().int().positive().default(45_000),
    SESSION_SECRET: z
      .string()
      .min(32)
      .default("eco-local-session-secret-change-me-32"),
    AUTH_COOKIE_SECURE: z.enum(["true", "false"]).default("false"),
    BOOTSTRAP_ADMIN_USERNAME: z.string().trim().min(3).max(32).default("admin"),
    BOOTSTRAP_ADMIN_PASSWORD: z.string().min(10).max(128).default("eco-local-admin-password"),
    BOOTSTRAP_ADMIN_DISPLAY_NAME: z.string().trim().min(1).max(80).default("管理员")
  })
  .extend(storageEnvironmentSchema.shape);

const workerConfigSchema = providerEnvironmentSchema
  .extend({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    APP_VERSION: z.string().min(1).default("dev"),
    LOG_LEVEL: logLevelSchema.default("info"),
    DATABASE_URL: z.string().url(),
    WORKER_HEARTBEAT_INTERVAL_MS: z.coerce.number().int().min(1_000).default(15_000),
    WORKER_HEARTBEAT_STALE_MS: z.coerce.number().int().positive().default(45_000)
  })
  .extend(storageEnvironmentSchema.shape);

export type StorageConfig = {
  endPoint: string;
  port: number;
  useSSL: boolean;
  accessKey: string;
  secretKey: string;
  bucket: string;
};

export type TosConfig = {
  endpoint: string;
  region: string;
  bucket: string;
  accessKey: string;
  secretKey: string;
};

export type ProviderConfig = {
  mode: ProviderMode;
  keys: {
    ark: string | undefined;
    mediaKit: string | undefined;
    speech: string | undefined;
  };
  arkBaseUrl: string;
  promptModel: string;
  imageModel: string;
  asrResourceId: string;
  inputStaging: "provider_upload" | "tos";
  tos: TosConfig | undefined;
  requestTimeoutMs: number;
};

export type ApiConfig = {
  nodeEnv: "development" | "test" | "production";
  version: string;
  logLevel: z.infer<typeof logLevelSchema>;
  port: number;
  databaseUrl: string;
  storage: StorageConfig;
  providerMode: ProviderMode;
  provider: ProviderConfig;
  workerHeartbeatStaleMs: number;
  sessionSecret: string;
  authCookieSecure: boolean;
  bootstrapAdmin: {
    username: string;
    password: string;
    displayName: string;
  };
};

export type WorkerConfig = {
  nodeEnv: "development" | "test" | "production";
  version: string;
  logLevel: z.infer<typeof logLevelSchema>;
  databaseUrl: string;
  storage: StorageConfig;
  providerMode: ProviderMode;
  provider: ProviderConfig;
  heartbeatIntervalMs: number;
  heartbeatStaleMs: number;
};

type ParsedProviderEnvironment = z.infer<typeof providerEnvironmentSchema>;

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

function resolveProviderConfig(parsed: ParsedProviderEnvironment): ProviderConfig {
  const sharedKey = parsed.VOLC_API_KEY;
  const keys = {
    ark: parsed.ARK_API_KEY ?? sharedKey,
    mediaKit: parsed.MEDIAKIT_API_KEY ?? sharedKey,
    speech: parsed.SPEECH_API_KEY ?? sharedKey
  };
  const tos = {
    endpoint: parsed.TOS_ENDPOINT,
    region: parsed.TOS_REGION,
    bucket: parsed.TOS_BUCKET_STAGING,
    accessKey: parsed.TOS_ACCESS_KEY,
    secretKey: parsed.TOS_SECRET_KEY
  };

  if (parsed.PROVIDER_MODE === "volcengine") {
    const missing: string[] = [];

    if (keys.ark === undefined) {
      missing.push("ARK_API_KEY or VOLC_API_KEY");
    }
    if (keys.mediaKit === undefined) {
      missing.push("MEDIAKIT_API_KEY or VOLC_API_KEY");
    }
    if (keys.speech === undefined) {
      missing.push("SPEECH_API_KEY or VOLC_API_KEY");
    }
    if (tos.endpoint === undefined) {
      missing.push("TOS_ENDPOINT");
    }
    if (tos.region === undefined) {
      missing.push("TOS_REGION");
    }
    if (tos.bucket === undefined) {
      missing.push("TOS_BUCKET_STAGING");
    }
    if (tos.accessKey === undefined) {
      missing.push("TOS_ACCESS_KEY");
    }
    if (tos.secretKey === undefined) {
      missing.push("TOS_SECRET_KEY");
    }

    if (missing.length > 0) {
      throw new Error(
        `Invalid provider configuration: missing ${missing.join(", ")}`
      );
    }
  }

  return {
    mode: parsed.PROVIDER_MODE,
    keys,
    arkBaseUrl: parsed.ARK_BASE_URL.replace(/\/+$/, ""),
    promptModel: parsed.ARK_PROMPT_MODEL,
    imageModel: parsed.ARK_IMAGE_MODEL,
    asrResourceId: parsed.VOLC_ASR_RESOURCE_ID,
    inputStaging: parsed.VOLC_INPUT_STAGING,
    tos:
      tos.endpoint === undefined ||
      tos.region === undefined ||
      tos.bucket === undefined ||
      tos.accessKey === undefined ||
      tos.secretKey === undefined
        ? undefined
        : {
            endpoint: tos.endpoint,
            region: tos.region,
            bucket: tos.bucket,
            accessKey: tos.accessKey,
            secretKey: tos.secretKey
          },
    requestTimeoutMs: parsed.PROVIDER_REQUEST_TIMEOUT_MS
  };
}

function readStorageConfig(parsed: z.infer<typeof storageEnvironmentSchema>): StorageConfig {
  return {
    endPoint: parsed.MINIO_ENDPOINT,
    port: parsed.MINIO_PORT,
    useSSL: parsed.MINIO_USE_SSL === "true",
    accessKey: parsed.MINIO_ROOT_USER,
    secretKey: parsed.MINIO_ROOT_PASSWORD,
    bucket: parsed.MINIO_BUCKET
  };
}

export function readApiConfig(env: NodeJS.ProcessEnv = process.env): ApiConfig {
  const parsed = parseOrThrow(apiConfigSchema, env);
  const provider = resolveProviderConfig(parsed);

  return {
    nodeEnv: parsed.NODE_ENV,
    version: parsed.APP_VERSION,
    logLevel: parsed.LOG_LEVEL,
    port: parsed.API_PORT,
    databaseUrl: parsed.DATABASE_URL,
    storage: readStorageConfig(parsed),
    providerMode: provider.mode,
    provider,
    workerHeartbeatStaleMs: parsed.WORKER_HEARTBEAT_STALE_MS,
    sessionSecret: parsed.SESSION_SECRET,
    authCookieSecure: parsed.AUTH_COOKIE_SECURE === "true",
    bootstrapAdmin: {
      username: parsed.BOOTSTRAP_ADMIN_USERNAME,
      password: parsed.BOOTSTRAP_ADMIN_PASSWORD,
      displayName: parsed.BOOTSTRAP_ADMIN_DISPLAY_NAME
    }
  };
}

export function readWorkerConfig(env: NodeJS.ProcessEnv = process.env): WorkerConfig {
  const parsed = parseOrThrow(workerConfigSchema, env);
  const provider = resolveProviderConfig(parsed);

  return {
    nodeEnv: parsed.NODE_ENV,
    version: parsed.APP_VERSION,
    logLevel: parsed.LOG_LEVEL,
    databaseUrl: parsed.DATABASE_URL,
    storage: readStorageConfig(parsed),
    providerMode: provider.mode,
    provider,
    heartbeatIntervalMs: parsed.WORKER_HEARTBEAT_INTERVAL_MS,
    heartbeatStaleMs: parsed.WORKER_HEARTBEAT_STALE_MS
  };
}
