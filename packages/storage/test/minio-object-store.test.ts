import { Readable } from "node:stream";
import { describe, expect, it } from "vitest";
import { MinioObjectStore, type StorageConfig } from "../src/index.js";

const config: StorageConfig = {
  endPoint: "minio.test",
  port: 9000,
  useSSL: false,
  accessKey: "test-access",
  secretKey: "test-secret",
  bucket: "private-bucket"
};

class FakeMinioClient {
  readonly putCalls: Array<{
    objectKey: string;
    body: Buffer;
    metadata: Readonly<Record<string, string>>;
  }> = [];
  readonly objects = new Map<string, Buffer>();
  readonly metadata = new Map<string, Record<string, string>>();
  readonly removeCalls: string[] = [];
  putObjectOverride:
    | ((bucket: string, objectKey: string) => Promise<{ etag: string }>)
    | undefined;
  getObjectOverride:
    | ((bucket: string, objectKey: string) => Promise<Readable>)
    | undefined;
  statObjectOverride:
    | ((
        bucket: string,
        objectKey: string
      ) => Promise<{
        size: number;
        etag: string;
        metaData: Record<string, string>;
      }>)
    | undefined;

  async bucketExists(): Promise<boolean> {
    return true;
  }

  async makeBucket(): Promise<void> {}

  async putObject(
    _bucket: string,
    objectKey: string,
    body: Buffer,
    _size: number,
    metadata: Readonly<Record<string, string>>
  ): Promise<{ etag: string }> {
    if (this.putObjectOverride !== undefined) {
      return this.putObjectOverride(_bucket, objectKey);
    }

    this.putCalls.push({ objectKey, body, metadata });
    this.objects.set(objectKey, Buffer.from(body));
    this.metadata.set(objectKey, {
      "content-type": metadata["Content-Type"] ?? "application/octet-stream",
      ...metadata
    });
    return { etag: "etag-1" };
  }

  async getObject(_bucket: string, objectKey: string): Promise<Readable> {
    if (this.getObjectOverride !== undefined) {
      return this.getObjectOverride(_bucket, objectKey);
    }

    const object = this.objects.get(objectKey);
    if (object === undefined) {
      throw Object.assign(new Error("missing"), { code: "NoSuchKey" });
    }
    return Readable.from([object.subarray(0, 2), object.subarray(2)]);
  }

  async statObject(
    _bucket: string,
    objectKey: string
  ): Promise<{
    size: number;
    etag: string;
    metaData: Record<string, string>;
  }> {
    if (this.statObjectOverride !== undefined) {
      return this.statObjectOverride(_bucket, objectKey);
    }

    const object = this.objects.get(objectKey);
    if (object === undefined) {
      throw Object.assign(new Error("missing"), { code: "NoSuchKey" });
    }
    return {
      size: object.byteLength,
      etag: "etag-1",
      metaData: this.metadata.get(objectKey) ?? {}
    };
  }

  async removeObject(_bucket: string, objectKey: string): Promise<void> {
    this.removeCalls.push(objectKey);
    this.objects.delete(objectKey);
  }
}

function deferred<T>(): {
  promise: Promise<T>;
  resolve(value: T): void;
} {
  let resolve: ((value: T) => void) | undefined;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });

  return {
    promise,
    resolve: (value) => resolve?.(value)
  };
}

describe("MinioObjectStore", () => {
  it("writes metadata and verifies reads through the private bucket client", async () => {
    const client = new FakeMinioClient();
    const store = new MinioObjectStore(config, client);
    const body = Buffer.from("private-image");

    const stored = await store.putObject(
      "provider-results/a.png",
      body,
      "image/png",
      {
        sha256: "abc"
      }
    );
    const stat = await store.statObject("provider-results/a.png");
    const readBack = await store.readObject("provider-results/a.png");

    expect(stored).toMatchObject({
      bucket: "private-bucket",
      objectKey: "provider-results/a.png",
      byteLength: body.byteLength,
      contentType: "image/png"
    });
    expect(stat).toMatchObject({
      byteLength: body.byteLength,
      contentType: "image/png"
    });
    expect(readBack).toEqual(body);
    expect(client.putCalls[0]?.metadata).toMatchObject({
      "Content-Type": "image/png",
      sha256: "abc"
    });
  });

  it("returns null for a missing object and enforces read limits", async () => {
    const client = new FakeMinioClient();
    const store = new MinioObjectStore(config, client);
    client.objects.set("large.bin", Buffer.alloc(8));

    expect(await store.statObject("missing.bin")).toBeNull();
    await expect(store.readObject("large.bin", 4)).rejects.toThrow(
      /read limit/
    );
  });

  it("settles a stalled stat when the request is aborted", async () => {
    const client = new FakeMinioClient();
    const store = new MinioObjectStore(config, client);
    const controller = new AbortController();
    client.statObjectOverride = () => new Promise(() => undefined);

    const stat = store.statObject("stalled.bin", {
      signal: controller.signal
    });
    controller.abort();

    await expect(stat).rejects.toMatchObject({
      name: "AbortError"
    });
  });

  it("cleans up a write that completes after abort", async () => {
    const client = new FakeMinioClient();
    const store = new MinioObjectStore(config, client);
    const controller = new AbortController();
    const write = deferred<{ etag: string }>();
    client.putObjectOverride = () => write.promise;

    const stored = store.putObject(
      "provider-results/late.png",
      Buffer.from("late"),
      "image/png",
      {},
      { signal: controller.signal }
    );
    controller.abort();

    await expect(stored).rejects.toMatchObject({
      name: "AbortError"
    });
    write.resolve({ etag: "etag-late" });
    await new Promise((resolve) => setImmediate(resolve));

    expect(client.removeCalls).toContain("provider-results/late.png");
  });

  it("destroys a stalled read stream when the request is aborted", async () => {
    const client = new FakeMinioClient();
    const store = new MinioObjectStore(config, client);
    const controller = new AbortController();
    const stream = new Readable({
      read() {}
    });
    client.getObjectOverride = async () => stream;

    const read = store.readObject("stalled.bin", undefined, {
      signal: controller.signal
    });
    await new Promise((resolve) => setImmediate(resolve));
    controller.abort();

    await expect(read).rejects.toMatchObject({
      name: "AbortError"
    });
    expect(stream.destroyed).toBe(true);
  });
});
