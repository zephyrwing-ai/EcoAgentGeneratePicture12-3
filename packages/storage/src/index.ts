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

export type ObjectStoreOperation = {
  signal?: AbortSignal;
};

export interface ObjectStore {
  ensureBucket(): Promise<void>;
  probe(): Promise<StorageProbeResult>;
  putObject(
    objectKey: string,
    body: Buffer,
    contentType: string,
    metadata?: Readonly<Record<string, string>>,
    operation?: ObjectStoreOperation
  ): Promise<StoredObject>;
  getObject(
    objectKey: string,
    operation?: ObjectStoreOperation
  ): Promise<Readable>;
  statObject(
    objectKey: string,
    operation?: ObjectStoreOperation
  ): Promise<ObjectStat | null>;
  readObject(
    objectKey: string,
    maxBytes?: number,
    operation?: ObjectStoreOperation
  ): Promise<Buffer>;
  removeObject(
    objectKey: string,
    operation?: ObjectStoreOperation
  ): Promise<void>;
}

interface MinioClient {
  bucketExists(bucket: string): Promise<boolean>;
  makeBucket(bucket: string): Promise<void>;
  putObject(
    bucket: string,
    objectKey: string,
    body: Buffer,
    size: number,
    metadata: Readonly<Record<string, string>>
  ): Promise<{ etag?: string }>;
  getObject(bucket: string, objectKey: string): Promise<Readable>;
  statObject(
    bucket: string,
    objectKey: string
  ): Promise<{
    size: number;
    etag?: string;
    metaData: Record<string, string>;
  }>;
  removeObject(bucket: string, objectKey: string): Promise<void>;
}

function isNotFound(error: unknown): boolean {
  if (typeof error !== "object" || error === null) {
    return false;
  }

  const code = "code" in error ? error.code : undefined;
  return code === "NoSuchKey" || code === "NotFound" || code === "NoSuchBucket";
}

function abortReason(signal: AbortSignal): unknown {
  return (
    signal.reason ??
    new DOMException("The storage operation was aborted", "AbortError")
  );
}

function abortError(signal: AbortSignal): Error {
  const reason = signal.reason;
  return reason instanceof Error
    ? reason
    : new DOMException("The storage operation was aborted", "AbortError");
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted === true) {
    throw abortReason(signal);
  }
}

function abortable<T>(
  operation: Promise<T>,
  signal: AbortSignal | undefined
): Promise<T> {
  if (signal === undefined) {
    return operation;
  }

  if (signal.aborted) {
    void operation.catch(() => undefined);
    return Promise.reject(abortReason(signal));
  }

  return new Promise<T>((resolve, reject) => {
    const onAbort = (): void => {
      cleanup();
      reject(abortReason(signal));
    };
    const cleanup = (): void => {
      signal.removeEventListener("abort", onAbort);
    };

    signal.addEventListener("abort", onAbort, { once: true });
    operation.then(
      (value) => {
        cleanup();
        resolve(value);
      },
      (error: unknown) => {
        cleanup();
        reject(error);
      }
    );
  });
}

async function collectStream(
  stream: Readable,
  maxBytes: number | undefined,
  signal: AbortSignal | undefined
): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let byteLength = 0;
  let aborted = false;
  const onAbort = (): void => {
    aborted = true;
    if (signal !== undefined) {
      stream.destroy(abortError(signal));
    }
  };

  throwIfAborted(signal);
  signal?.addEventListener("abort", onAbort, { once: true });

  try {
    for await (const chunk of stream) {
      throwIfAborted(signal);
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      byteLength += buffer.byteLength;

      if (maxBytes !== undefined && byteLength > maxBytes) {
        stream.destroy();
        throw new Error(`Object exceeds the ${maxBytes}-byte read limit`);
      }

      chunks.push(buffer);
    }

    throwIfAborted(signal);
    return Buffer.concat(chunks, byteLength);
  } catch (error) {
    if (aborted && signal !== undefined) {
      throw abortReason(signal);
    }

    throw error;
  } finally {
    signal?.removeEventListener("abort", onAbort);
  }
}

export class MinioObjectStore implements ObjectStore {
  readonly #client: MinioClient;
  readonly #bucket: string;

  constructor(config: StorageConfig, client?: MinioClient) {
    this.#client =
      client ??
      new Minio.Client({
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
    metadata: Readonly<Record<string, string>> = {},
    operation: ObjectStoreOperation = {}
  ): Promise<StoredObject> {
    throwIfAborted(operation.signal);
    const write = this.#client.putObject(
      this.#bucket,
      objectKey,
      body,
      body.byteLength,
      {
        "Content-Type": contentType,
        ...metadata
      }
    );
    let result: { etag?: string };

    try {
      result = await abortable(write, operation.signal);
    } catch (error) {
      if (operation.signal?.aborted === true) {
        void write
          .then(() => this.#client.removeObject(this.#bucket, objectKey))
          .catch(() => undefined);
      }
      throw error;
    }

    return {
      bucket: this.#bucket,
      objectKey,
      byteLength: body.byteLength,
      contentType,
      ...(result.etag === undefined ? {} : { etag: result.etag })
    };
  }

  async getObject(
    objectKey: string,
    operation: ObjectStoreOperation = {}
  ): Promise<Readable> {
    throwIfAborted(operation.signal);
    const streamOperation = this.#client.getObject(this.#bucket, objectKey);
    const stream = await abortable(streamOperation, operation.signal);

    if (operation.signal?.aborted === true) {
      stream.destroy(abortError(operation.signal));
      throw abortReason(operation.signal);
    }

    return stream;
  }

  async statObject(
    objectKey: string,
    operation: ObjectStoreOperation = {}
  ): Promise<ObjectStat | null> {
    throwIfAborted(operation.signal);

    try {
      const stat = await abortable(
        this.#client.statObject(this.#bucket, objectKey),
        operation.signal
      );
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

  async readObject(
    objectKey: string,
    maxBytes?: number,
    operation: ObjectStoreOperation = {}
  ): Promise<Buffer> {
    return collectStream(
      await this.getObject(objectKey, operation),
      maxBytes,
      operation.signal
    );
  }

  async removeObject(
    objectKey: string,
    operation: ObjectStoreOperation = {}
  ): Promise<void> {
    throwIfAborted(operation.signal);
    await abortable(
      this.#client.removeObject(this.#bucket, objectKey),
      operation.signal
    );
  }
}
