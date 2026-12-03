import * as Minio from "minio";
import type { Readable } from "node:stream";

export type StorageConfig = {
  endPoint: string;
  port: number;
  useSSL: boolean;
  accessKey: string;
  secretKey: string;
  bucket: string;
};

export type StoredObject = {
  bucket: string;
  objectKey: string;
  byteLength: number;
  contentType: string;
  etag?: string;
};

export type ObjectStat = {
  bucket: string;
  objectKey: string;
  byteLength: number;
  contentType: string | undefined;
  etag?: string;
};

export type StorageProbeResult = {
  state: "up" | "down";
  latencyMs: number;
  detail: string;
};

export interface ObjectStore {
  ensureBucket(): Promise<void>;
  probe(): Promise<StorageProbeResult>;
  putObject(
    objectKey: string,
    body: Buffer,
    contentType: string,
    metadata?: Readonly<Record<string, string>>
  ): Promise<StoredObject>;
  getObject(objectKey: string): Promise<Readable>;
  statObject(objectKey: string): Promise<ObjectStat | null>;
  readObject(objectKey: string, maxBytes?: number): Promise<Buffer>;
  removeObject(objectKey: string): Promise<void>;
}

function isNotFound(error: unknown): boolean {
  if (typeof error !== "object" || error === null) {
    return false;
  }

  const code = "code" in error ? error.code : undefined;
  return code === "NoSuchKey" || code === "NotFound" || code === "NoSuchBucket";
}

async function collectStream(
  stream: Readable,
  maxBytes: number | undefined
): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let byteLength = 0;

  for await (const chunk of stream) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    byteLength += buffer.byteLength;

    if (maxBytes !== undefined && byteLength > maxBytes) {
      stream.destroy();
      throw new Error(`Object exceeds the ${maxBytes}-byte read limit`);
    }

    chunks.push(buffer);
  }

  return Buffer.concat(chunks, byteLength);
}

export class MinioObjectStore implements ObjectStore {
  readonly #client: Minio.Client;
  readonly #bucket: string;

  constructor(config: StorageConfig) {
    this.#client = new Minio.Client({
      endPoint: config.endPoint,
      port: config.port,
      useSSL: config.useSSL,
      accessKey: config.accessKey,
      secretKey: config.secretKey
    });
    this.#bucket = config.bucket;
  }

  async ensureBucket(): Promise<void> {
    if (!(await this.#client.bucketExists(this.#bucket))) {
      await this.#client.makeBucket(this.#bucket);
    }
  }

  async probe(): Promise<StorageProbeResult> {
    const startedAt = performance.now();
    const exists = await this.#client.bucketExists(this.#bucket);

    return {
      state: exists ? "up" : "down",
      latencyMs: Math.max(0, Math.round(performance.now() - startedAt)),
      detail: exists ? `Bucket ${this.#bucket} is reachable` : "Object storage bucket is missing"
    };
  }

  async putObject(
    objectKey: string,
    body: Buffer,
    contentType: string,
    metadata: Readonly<Record<string, string>> = {}
  ): Promise<StoredObject> {
    const result = await this.#client.putObject(
      this.#bucket,
      objectKey,
      body,
      body.byteLength,
      {
        "Content-Type": contentType,
        ...metadata
      }
    );

    return {
      bucket: this.#bucket,
      objectKey,
      byteLength: body.byteLength,
      contentType,
      ...(result.etag === undefined ? {} : { etag: result.etag })
    };
  }

  async getObject(objectKey: string): Promise<Readable> {
    return this.#client.getObject(this.#bucket, objectKey);
  }

  async statObject(objectKey: string): Promise<ObjectStat | null> {
    try {
      const stat = await this.#client.statObject(this.#bucket, objectKey);
      const contentType = stat.metaData["content-type"];

      return {
        bucket: this.#bucket,
        objectKey,
        byteLength: stat.size,
        contentType: typeof contentType === "string" ? contentType : undefined,
        ...(stat.etag === undefined ? {} : { etag: stat.etag })
      };
    } catch (error) {
      if (isNotFound(error)) {
        return null;
      }

      throw error;
    }
  }

  async readObject(objectKey: string, maxBytes?: number): Promise<Buffer> {
    return collectStream(await this.getObject(objectKey), maxBytes);
  }

  async removeObject(objectKey: string): Promise<void> {
    await this.#client.removeObject(this.#bucket, objectKey);
  }
}
