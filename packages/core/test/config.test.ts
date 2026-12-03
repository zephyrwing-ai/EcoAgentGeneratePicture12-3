import { describe, expect, it } from "vitest";
import { readApiConfig, readWorkerConfig } from "../src/config.js";

const baseEnvironment: NodeJS.ProcessEnv = {
  DATABASE_URL: "postgresql://eco:eco@postgres:5432/eco?schema=public",
  MINIO_ENDPOINT: "minio",
  MINIO_ROOT_USER: "eco_minio",
  MINIO_ROOT_PASSWORD: "eco_minio_local_password",
  MINIO_BUCKET: "eco-agent-private"
};

const tosEnvironment: NodeJS.ProcessEnv = {
  TOS_ENDPOINT: "https://tos-s3-cn-beijing.volces.com",
  TOS_REGION: "cn-beijing",
  TOS_BUCKET_STAGING: "eco-provider-staging",
  TOS_ACCESS_KEY: "test-access-key",
  TOS_SECRET_KEY: "test-secret-key"
};

describe("provider configuration", () => {
  it("prefers service keys over the shared VOLC_API_KEY", () => {
    const config = readApiConfig({
      ...baseEnvironment,
      PROVIDER_MODE: "volcengine",
      VOLC_API_KEY: "shared-key",
      ARK_API_KEY: "ark-key",
      MEDIAKIT_API_KEY: "mediakit-key",
      SPEECH_API_KEY: "speech-key",
      ...tosEnvironment
    });

    expect(config.provider.mode).toBe("volcengine");
    expect(config.provider.keys).toEqual({
      ark: "ark-key",
      mediaKit: "mediakit-key",
      speech: "speech-key"
    });
  });

  it("uses VOLC_API_KEY for empty service-level keys", () => {
    const config = readWorkerConfig({
      ...baseEnvironment,
      PROVIDER_MODE: "volcengine",
      VOLC_API_KEY: "shared-key",
      ARK_API_KEY: "",
      MEDIAKIT_API_KEY: "",
      SPEECH_API_KEY: "",
      ...tosEnvironment
    });

    expect(config.provider.keys).toEqual({
      ark: "shared-key",
      mediaKit: "shared-key",
      speech: "shared-key"
    });
  });

  it("fails startup in live mode when provider credentials are missing", () => {
    expect(() =>
      readApiConfig({
        ...baseEnvironment,
        PROVIDER_MODE: "volcengine",
        ...tosEnvironment
      })
    ).toThrow(/ARK_API_KEY or VOLC_API_KEY/);
  });

  it("fails startup in live mode when TOS staging is missing", () => {
    expect(() =>
      readWorkerConfig({
        ...baseEnvironment,
        PROVIDER_MODE: "volcengine",
        VOLC_API_KEY: "shared-key"
      })
    ).toThrow(/TOS_ENDPOINT/);
  });

  it("starts in mock mode without provider or TOS credentials", () => {
    const api = readApiConfig({
      ...baseEnvironment,
      PROVIDER_MODE: "mock"
    });
    const worker = readWorkerConfig({
      ...baseEnvironment,
      PROVIDER_MODE: "mock"
    });

    expect(api.providerMode).toBe("mock");
    expect(worker.providerMode).toBe("mock");
    expect(api.provider.tos).toBeUndefined();
    expect(worker.provider.tos).toBeUndefined();
  });

  it("normalizes the legacy live mode name to volcengine", () => {
    const config = readApiConfig({
      ...baseEnvironment,
      PROVIDER_MODE: "live",
      VOLC_API_KEY: "shared-key",
      ...tosEnvironment
    });

    expect(config.providerMode).toBe("volcengine");
  });
});
