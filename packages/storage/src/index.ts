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
    contentType: string
  ): Promise<StoredObject>;
  getObject(objectKey: string): Promise<Readable>;
  removeObject(objectKey: string): Promise<void>;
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
    contentType: string
  ): Promise<StoredObject> {
    const result = await this.#client.putObject(
      this.#bucket,
      objectKey,
      body,
      body.byteLength,
      {
        "Content-Type": contentType
      }
    );

    return {
      bucket: this.#bucket,
      objectKey,
      ...(result.etag === undefined ? {} : { etag: result.etag })
    };
  }

  async getObject(objectKey: string): Promise<Readable> {
    return this.#client.getObject(this.#bucket, objectKey);
  }

  async removeObject(objectKey: string): Promise<void> {
    await this.#client.removeObject(this.#bucket, objectKey);
  }
}
