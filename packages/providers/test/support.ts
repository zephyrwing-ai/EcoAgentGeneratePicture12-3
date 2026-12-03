import { Readable } from "node:stream";
import type {
  ProviderCallObserver,
  ProviderCallRecord,
  ProviderGateway
} from "@eco/contracts";
import type {
  ObjectStat,
  ObjectStore,
  StorageProbeResult,
  StoredObject
} from "@eco/storage";
import {
  createProviderGateway,
  type ProviderGatewaySettings
} from "../src/index.js";
import { MOCK_IMAGE_PNG } from "../src/mock.js";

export const ONE_PIXEL_PNG = MOCK_IMAGE_PNG;

export function wavFixture(): Buffer {
  const buffer = Buffer.alloc(44);
  buffer.write("RIFF", 0, "ascii");
  buffer.writeUInt32LE(36, 4);
  buffer.write("WAVE", 8, "ascii");
  buffer.write("fmt ", 12, "ascii");
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(16_000, 24);
  buffer.writeUInt32LE(32_000, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36, "ascii");
  buffer.writeUInt32LE(0, 40);
  return buffer;
}

type StoredFixture = {
  body: Buffer;
  contentType: string;
  metadata: Readonly<Record<string, string>>;
};

export class MemoryObjectStore implements ObjectStore {
  readonly objects = new Map<string, StoredFixture>();
  readonly removals: string[] = [];
  corruptResultReads = false;

  seed(objectKey: string, body: Buffer, contentType: string): void {
    this.objects.set(objectKey, {
      body,
      contentType,
      metadata: {}
    });
  }

  async ensureBucket(): Promise<void> {}

  async probe(): Promise<StorageProbeResult> {
    return {
      state: "up",
      latencyMs: 0,
      detail: "memory"
    };
  }

  async putObject(
    objectKey: string,
    body: Buffer,
    contentType: string,
    metadata: Readonly<Record<string, string>> = {}
  ): Promise<StoredObject> {
    this.objects.set(objectKey, {
      body: Buffer.from(body),
      contentType,
      metadata
    });

    return {
      bucket: "test-bucket",
      objectKey,
      byteLength: body.byteLength,
      contentType,
      etag: "memory-etag"
    };
  }

  async getObject(objectKey: string): Promise<Readable> {
    const object = this.objects.get(objectKey);
    if (object === undefined) {
      throw new Error("Object not found");
    }

    return Readable.from([object.body]);
  }

  async statObject(objectKey: string): Promise<ObjectStat | null> {
    const object = this.objects.get(objectKey);
    if (object === undefined) {
      return null;
    }

    return {
      bucket: "test-bucket",
      objectKey,
      byteLength: object.body.byteLength,
      contentType: object.contentType,
      etag: "memory-etag"
    };
  }

  async readObject(objectKey: string, maxBytes?: number): Promise<Buffer> {
    const object = this.objects.get(objectKey);
    if (object === undefined) {
      throw new Error("Object not found");
    }
    if (maxBytes !== undefined && object.body.byteLength > maxBytes) {
      throw new Error("Object exceeds read limit");
    }

    if (this.corruptResultReads && objectKey.startsWith("provider-results/")) {
      const changed = Buffer.from(object.body);
      if (changed.length > 0) {
        changed[changed.length - 1] = (changed[changed.length - 1] ?? 0) ^ 0xff;
      }
      return changed;
    }

    return Buffer.from(object.body);
  }

  async removeObject(objectKey: string): Promise<void> {
    this.removals.push(objectKey);
    this.objects.delete(objectKey);
  }
}

export class CapturingObserver implements ProviderCallObserver {
  readonly calls: ProviderCallRecord[] = [];

  record(call: ProviderCallRecord): void {
    this.calls.push(call);
  }
}

export function mockSettings(
  overrides: Partial<ProviderGatewaySettings> = {}
): ProviderGatewaySettings {
  return {
    mode: "mock",
    keys: {
      ark: undefined,
      mediaKit: undefined,
      speech: undefined
    },
    arkBaseUrl: "https://ark.test/api/v3",
    promptModel: "doubao-seed-2.1-lite",
    imageModel: "doubao-seedream-5-5-261028",
    asrResourceId: "volc.bigasr.auc_turbo",
    inputStaging: "tos",
    tos: undefined,
    requestTimeoutMs: 10_000,
    ...overrides
  };
}

export function liveSettings(
  overrides: Partial<ProviderGatewaySettings> = {}
): ProviderGatewaySettings {
  return {
    mode: "volcengine",
    keys: {
      ark: "test-ark-key",
      mediaKit: "test-mediakit-key",
      speech: "test-speech-key"
    },
    arkBaseUrl: "https://ark.test/api/v3",
    promptModel: "doubao-seed-2.1-lite",
    imageModel: "doubao-seedream-5-5-261028",
    asrResourceId: "volc.bigasr.auc_turbo",
    inputStaging: "tos",
    tos: {
      endpoint: "https://staging.example.test",
      region: "cn-beijing",
      bucket: "eco-provider-staging",
      accessKey: "test-access-key",
      secretKey: "test-secret-key"
    },
    requestTimeoutMs: 10_000,
    ...overrides
  };
}

type CapturedRequest = {
  url: string;
  method: string;
  headers: Headers;
  body?: string | Uint8Array;
};

type FakeVolcOptions = {
  cutoutExpiresAt?: Date;
  cutoutResultMimeType?: string;
  cutoutResultBody?: Buffer;
  chatError?: {
    status: number;
    message: string;
  };
  invalidChatContent?: boolean;
};

function requestMethod(input: RequestInfo | URL, init: RequestInit | undefined): string {
  if (init?.method !== undefined) {
    return init.method;
  }

  return input instanceof Request ? input.method : "GET";
}

function requestUrl(input: RequestInfo | URL): string {
  return input instanceof Request ? input.url : input.toString();
}

function jsonResponse(value: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(value), {
    status: 200,
    headers: {
      "content-type": "application/json",
      ...headers
    }
  });
}

export function createVolcFixture(options: FakeVolcOptions = {}): {
  fetchImpl: typeof fetch;
  requests: CapturedRequest[];
} {
  const requests: CapturedRequest[] = [];
  const resultBody = options.cutoutResultBody ?? ONE_PIXEL_PNG;
  const resultMimeType = options.cutoutResultMimeType ?? "image/png";
  const fetchImpl = (async (
    input: RequestInfo | URL,
    init?: RequestInit
  ): Promise<Response> => {
    const url = requestUrl(input);
    const method = requestMethod(input, init);
    const headers = new Headers(init?.headers);
    const body =
      typeof init?.body === "string" || init?.body instanceof Uint8Array
        ? init.body
        : undefined;
    requests.push({
      url,
      method,
      headers,
      ...(body === undefined ? {} : { body })
    });
    const parsedUrl = new URL(url);

    if (parsedUrl.hostname.endsWith("staging.example.test")) {
      return new Response(null, { status: method === "DELETE" ? 204 : 200 });
    }

    if (url === "https://ark.test/api/v3/chat/completions") {
      if (options.chatError !== undefined) {
        return new Response(
          JSON.stringify({
            error: {
              message: options.chatError.message
            }
          }),
          {
            status: options.chatError.status,
            headers: {
              "content-type": "application/json"
            }
          }
        );
      }

      return jsonResponse({
        choices: [
          {
            message: {
              content: options.invalidChatContent
                ? "not-json"
                : JSON.stringify({
                    prompt: "A neutral studio scene",
                    facts: {
                      capacity: "12L"
                    }
                  })
            }
          }
        ],
        usage: {
          prompt_tokens: 120,
          completion_tokens: 45
        }
      });
    }

    if (url === "https://ark.test/api/v3/images/generations") {
      return jsonResponse({
        model: "doubao-seedream-5-5-261028",
        data: [
          {
            url: "https://results.example.test/scene.png",
            size: "2048x2048"
          }
        ],
        usage: {
          generated_images: 1
        }
      });
    }

    if (
      url ===
      "https://mediakit.cn-beijing.volces.com/api/v1/tools-sync/remove-image-background"
    ) {
      return jsonResponse({
        success: true,
        result: {
          image_url: "https://results.example.test/cutout.png",
          image_format: "png",
          image_size: resultBody.byteLength,
          image_width: 1,
          image_height: 1
        },
        expires_at: Math.floor(
          (options.cutoutExpiresAt ?? new Date(Date.now() + 86_400_000)).getTime() /
            1_000
        )
      });
    }

    if (url === "https://openspeech.bytedance.com/api/v3/auc/bigmodel/recognize/flash") {
      return jsonResponse(
        {
          audio_info: {
            duration: 6_400
          },
          result: {
            text: "保温包采用加厚内衬，适合通勤携带午餐。"
          }
        },
        {
          "x-api-status-code": "20000000",
          "x-api-message": "OK"
        }
      );
    }

    if (
      url === "https://results.example.test/cutout.png" ||
      url === "https://results.example.test/scene.png"
    ) {
      return new Response(resultBody, {
        status: 200,
        headers: {
          "content-type": resultMimeType
        }
      });
    }

    return new Response("unexpected fetch", { status: 500 });
  }) as typeof fetch;

  return { fetchImpl, requests };
}

export async function createMockFixture(options: {
  settings?: Partial<ProviderGatewaySettings>;
  mock?: Parameters<typeof createProviderGateway>[0]["mock"];
} = {}): Promise<{
  gateway: ProviderGateway;
  storage: MemoryObjectStore;
  observer: CapturingObserver;
  imageKey: string;
  audioKey: string;
}> {
  const storage = new MemoryObjectStore();
  const imageKey = "products/product.png";
  const audioKey = "recordings/voice.wav";
  storage.seed(imageKey, ONE_PIXEL_PNG, "image/png");
  storage.seed(audioKey, wavFixture(), "audio/wav");
  const observer = new CapturingObserver();
  const gateway = createProviderGateway({
    settings: mockSettings(options.settings),
    storage,
    observer,
    ...(options.mock === undefined ? {} : { mock: options.mock })
  });

  return { gateway, storage, observer, imageKey, audioKey };
}

export async function createVolcGatewayFixture(options: {
  settings?: Partial<ProviderGatewaySettings>;
  fake?: FakeVolcOptions;
} = {}): Promise<{
  gateway: ProviderGateway;
  storage: MemoryObjectStore;
  observer: CapturingObserver;
  imageKey: string;
  audioKey: string;
  requests: CapturedRequest[];
}> {
  const storage = new MemoryObjectStore();
  const imageKey = "products/product.png";
  const audioKey = "recordings/voice.wav";
  storage.seed(imageKey, ONE_PIXEL_PNG, "image/png");
  storage.seed(audioKey, wavFixture(), "audio/wav");
  const observer = new CapturingObserver();
  const fake = createVolcFixture(options.fake);
  const gateway = createProviderGateway({
    settings: liveSettings(options.settings),
    storage,
    observer,
    fetchImpl: fake.fetchImpl
  });

  return {
    gateway,
    storage,
    observer,
    imageKey,
    audioKey,
    requests: fake.requests
  };
}
