import { createHash, createHmac } from "node:crypto";
import type { ProviderCallContext } from "@eco/contracts";
import { AdapterProviderError } from "./errors.js";

export type StagedProviderInput = {
  uri: string;
  expiresAt: Date;
  dispose(): Promise<void>;
};

export type StagingInput = {
  data: Buffer;
  mimeType: string;
  extension: string;
};

export interface ProviderInputStager {
  stage(
    input: StagingInput,
    context: ProviderCallContext
  ): Promise<StagedProviderInput>;
}

export type TosStagerConfig = {
  endpoint: string;
  region: string;
  bucket: string;
  accessKey: string;
  secretKey: string;
};

const STAGING_TTL_SECONDS = 15 * 60;

function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (character) => {
    return `%${character.charCodeAt(0).toString(16).toUpperCase()}`;
  });
}

function sha256Hex(value: string | Buffer): string {
  return createHash("sha256").update(value).digest("hex");
}

function hmac(key: Buffer | string, value: string): Buffer {
  return createHmac("sha256", key).update(value).digest();
}

function amzDate(date: Date): string {
  return date.toISOString().replace(/[:-]|\.\d{3}/g, "");
}

function dayStamp(date: Date): string {
  return amzDate(date).slice(0, 8);
}

function canonicalUri(objectKey: string): string {
  return `/${objectKey
    .split("/")
    .map(encodeRfc3986)
    .join("/")}`;
}

function canonicalQuery(parameters: ReadonlyArray<readonly [string, string]>): string {
  return [...parameters]
    .sort(([leftKey, leftValue], [rightKey, rightValue]) => {
      if (leftKey !== rightKey) {
        return leftKey < rightKey ? -1 : 1;
      }
      if (leftValue === rightValue) {
        return 0;
      }
      return leftValue < rightValue ? -1 : 1;
    })
    .map(([key, value]) => `${encodeRfc3986(key)}=${encodeRfc3986(value)}`)
    .join("&");
}

class S3CompatibleTosStager implements ProviderInputStager {
  readonly #endpoint: URL;
  readonly #region: string;
  readonly #bucket: string;
  readonly #accessKey: string;
  readonly #secretKey: string;
  readonly #fetch: typeof fetch;

  constructor(config: TosStagerConfig, fetchImpl: typeof fetch) {
    this.#endpoint = new URL(
      config.endpoint.includes("://")
        ? config.endpoint
        : `https://${config.endpoint}`
    );
    this.#region = config.region;
    this.#bucket = config.bucket;
    this.#accessKey = config.accessKey;
    this.#secretKey = config.secretKey;
    this.#fetch = fetchImpl;
  }

  async stage(
    input: StagingInput,
    context: ProviderCallContext
  ): Promise<StagedProviderInput> {
    const digest = sha256Hex(input.data);
    const objectKey = `provider-input/${digest.slice(0, 2)}/${digest}.${input.extension}`;
    const now = new Date();
    const uploadUrl = this.#presign("PUT", objectKey, now, STAGING_TTL_SECONDS);
    const response = await this.#fetch(uploadUrl, {
      method: "PUT",
      headers: {
        "content-type": input.mimeType
      },
      body: new Uint8Array(input.data),
      ...(context.signal === undefined ? {} : { signal: context.signal })
    });

    if (!response.ok) {
      throw new AdapterProviderError(
        response.status === 401 || response.status === 403
          ? "PROVIDER_AUTH_FAILED"
          : "PROVIDER_UNAVAILABLE",
        `TOS staging upload failed with HTTP ${response.status}`
      );
    }

    const readUrl = this.#presign("GET", objectKey, now, STAGING_TTL_SECONDS);

    return {
      uri: readUrl,
      expiresAt: new Date(now.getTime() + STAGING_TTL_SECONDS * 1_000),
      dispose: async () => {
        const deleteUrl = this.#presign("DELETE", objectKey, new Date(), STAGING_TTL_SECONDS);
        await this.#fetch(deleteUrl, {
          method: "DELETE",
          signal: AbortSignal.timeout(5_000)
        }).catch(() => undefined);
      }
    };
  }

  #presign(
    method: "PUT" | "GET" | "DELETE",
    objectKey: string,
    now: Date,
    expiresSeconds: number
  ): string {
    const host = `${this.#bucket}.${this.#endpoint.host}`;
    const date = amzDate(now);
    const scope = `${dayStamp(now)}/${this.#region}/s3/aws4_request`;
    const parameters: Array<[string, string]> = [
      ["X-Amz-Algorithm", "AWS4-HMAC-SHA256"],
      ["X-Amz-Credential", `${this.#accessKey}/${scope}`],
      ["X-Amz-Date", date],
      ["X-Amz-Expires", String(expiresSeconds)],
      ["X-Amz-SignedHeaders", "host"]
    ];
    const query = canonicalQuery(parameters);
    const requestPath = canonicalUri(objectKey);
    const canonicalRequest = [
      method,
      requestPath,
      query,
      `host:${host}\n`,
      "host",
      "UNSIGNED-PAYLOAD"
    ].join("\n");
    const stringToSign = [
      "AWS4-HMAC-SHA256",
      date,
      scope,
      sha256Hex(canonicalRequest)
    ].join("\n");
    const signingKey = hmac(
      hmac(
        hmac(hmac(`AWS4${this.#secretKey}`, dayStamp(now)), this.#region),
        "s3"
      ),
      "aws4_request"
    );
    const signature = createHmac("sha256", signingKey)
      .update(stringToSign)
      .digest("hex");

    return `${this.#endpoint.protocol}//${host}${requestPath}?${query}&X-Amz-Signature=${signature}`;
  }
}

type MediaKitUploadResponse = {
  success?: unknown;
  result?: {
    file_id?: unknown;
    method?: unknown;
    upload_url?: unknown;
    upload_headers?: unknown;
  };
  error?: {
    code?: unknown;
    message?: unknown;
  };
};

class MediaKitInputStager implements ProviderInputStager {
  readonly #apiKey: string;
  readonly #fetch: typeof fetch;

  constructor(apiKey: string, fetchImpl: typeof fetch) {
    this.#apiKey = apiKey;
    this.#fetch = fetchImpl;
  }

  async stage(
    input: StagingInput,
    context: ProviderCallContext
  ): Promise<StagedProviderInput> {
    const response = await this.#fetch(
      "https://mediakit.cn-beijing.volces.com/api/v1/tools-sync/request-media-upload-url",
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${this.#apiKey}`,
          "content-type": "application/json"
        },
        body: "{}",
        ...(context.signal === undefined ? {} : { signal: context.signal })
      }
    );
    const payload = (await response.json().catch(() => ({}))) as MediaKitUploadResponse;

    if (!response.ok || payload.success !== true || payload.result === undefined) {
      throw new AdapterProviderError(
        response.status === 401 || response.status === 403
          ? "PROVIDER_AUTH_FAILED"
          : "PROVIDER_UNAVAILABLE",
        `MediaKit upload preparation failed with HTTP ${response.status}`
      );
    }

    const uploadUrl = payload.result.upload_url;
    const fileId = payload.result.file_id;
    const method = payload.result.method;
    const rawHeaders = payload.result.upload_headers;

    if (
      typeof uploadUrl !== "string" ||
      typeof fileId !== "string" ||
      method !== "PUT"
    ) {
      throw new AdapterProviderError(
        "PROVIDER_INVALID_OUTPUT",
        "MediaKit upload preparation returned an invalid payload"
      );
    }

    const headers: Record<string, string> = {
      "content-type": input.mimeType
    };

    if (Array.isArray(rawHeaders)) {
      for (const header of rawHeaders) {
        if (
          typeof header === "object" &&
          header !== null &&
          "key" in header &&
          "value" in header &&
          typeof header.key === "string" &&
          typeof header.value === "string"
        ) {
          headers[header.key] = header.value;
        }
      }
    }

    const upload = await this.#fetch(uploadUrl, {
      method: "PUT",
      headers,
      body: new Uint8Array(input.data),
      ...(context.signal === undefined ? {} : { signal: context.signal })
    });

    if (!upload.ok) {
      throw new AdapterProviderError(
        upload.status === 401 || upload.status === 403
          ? "PROVIDER_AUTH_FAILED"
          : "PROVIDER_UNAVAILABLE",
        `MediaKit upload failed with HTTP ${upload.status}`
      );
    }

    return {
      uri: fileId.startsWith("mediakit://") ? fileId : `mediakit://${fileId}`,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1_000),
      dispose: async () => undefined
    };
  }
}

export function createTosInputStager(
  config: TosStagerConfig,
  fetchImpl: typeof fetch = globalThis.fetch
): ProviderInputStager {
  return new S3CompatibleTosStager(config, fetchImpl);
}

export function createMediaKitInputStager(
  apiKey: string,
  fetchImpl: typeof fetch = globalThis.fetch
): ProviderInputStager {
  return new MediaKitInputStager(apiKey, fetchImpl);
}
