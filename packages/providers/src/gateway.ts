import {
  cutoutRequestSchema,
  cutoutResultSchema,
  promptExtractionRequestSchema,
  promptExtractionResultSchema,
  sceneGenerationRequestSchema,
  sceneGenerationResultSchema,
  transcriptionRequestSchema,
  transcriptionResultSchema,
  type ProviderArtifact,
  type ProviderCallContext,
  type ProviderCallObserver,
  type ProviderCallStatus,
  type ProviderCapability,
  type ProviderConfigurationSnapshot,
  type ProviderFailure,
  type ProviderGateway,
  type ProviderMode,
  type ProviderUsage
} from "@eco/contracts";
import type { ObjectStore } from "@eco/storage";
import { z } from "zod";
import type { AdapterArtifact, AdapterMediaInput, ProviderAdapter } from "./adapter.js";
import { AdapterProviderError, ProviderGatewayError, redactProviderDiagnostic } from "./errors.js";
import {
  assertAudioInput,
  assertImageInput,
  assertImageOutput,
  extensionForImageMimeType,
  MAX_AUDIO_INPUT_BYTES,
  MAX_IMAGE_INPUT_BYTES,
  MAX_IMAGE_RESULT_BYTES,
  normalizeMimeType,
  sha256Hex,
  type ImageMimeType
} from "./media.js";
import { MockProviderAdapter, type MockProviderOptions } from "./mock.js";
import {
  createMediaKitInputStager,
  createTosInputStager,
  type TosStagerConfig
} from "./staging.js";
import { VolcProviderAdapter } from "./volc.js";

export type ProviderGatewaySettings = {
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
  tos: TosStagerConfig | undefined;
  requestTimeoutMs: number;
};

export type CreateProviderGatewayOptions = {
  settings: ProviderGatewaySettings;
  storage: ObjectStore;
  observer?: ProviderCallObserver;
  mock?: Omit<MockProviderOptions, "configuration">;
  fetchImpl?: typeof fetch;
  transferTimeoutMs?: number;
};

type Clock = {
  now(): Date;
};

type DeadlineSignal = {
  signal: AbortSignal;
  didTimeout(): boolean;
  didCancel(): boolean;
  dispose(): void;
};

const defaultClock: Clock = {
  now: () => new Date()
};

function createDeadlineSignal(
  parent: AbortSignal | undefined,
  timeoutMs: number
): DeadlineSignal {
  const controller = new AbortController();
  let timedOut = false;
  let cancelled = parent?.aborted === true;
  const onAbort = (): void => {
    cancelled = true;
    controller.abort();
  };
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  timer.unref();

  if (parent?.aborted === true) {
    controller.abort();
  } else {
    parent?.addEventListener("abort", onAbort, { once: true });
  }

  return {
    signal: controller.signal,
    didTimeout: () => timedOut,
    didCancel: () => cancelled,
    dispose: () => {
      clearTimeout(timer);
      parent?.removeEventListener("abort", onAbort);
    }
  };
}

function abortFailure(): { code: "PROVIDER_CANCELLED"; summary: string } {
  return {
    code: "PROVIDER_CANCELLED",
    summary: "Provider call was cancelled"
  };
}

function readResponseBody(response: Response, maxBytes: number): Promise<Buffer> {
  if (response.body === null) {
    return Promise.resolve(Buffer.alloc(0));
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let byteLength = 0;

  return (async () => {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        return Buffer.concat(chunks, byteLength);
      }

      byteLength += value.byteLength;
      if (byteLength > maxBytes) {
        await reader.cancel();
        throw new AdapterProviderError(
          "PROVIDER_INVALID_OUTPUT",
          `Provider result exceeds ${maxBytes} bytes`
        );
      }
      chunks.push(value);
    }
  })();
}

function resultKey(
  capability: ProviderCapability,
  sha256: string,
  mimeType: ImageMimeType
): string {
  return `provider-results/${capability}/${sha256.slice(0, 2)}/${sha256}.${extensionForImageMimeType(mimeType)}`;
}

class ProviderGatewayService implements ProviderGateway {
  readonly mode: ProviderMode;
  readonly provider: string;
  readonly configuration: ProviderConfigurationSnapshot;
  readonly #adapter: ProviderAdapter;
  readonly #storage: ObjectStore;
  readonly #observer: ProviderCallObserver | undefined;
  readonly #requestTimeoutMs: number;
  readonly #transferTimeoutMs: number;
  readonly #clock: Clock;
  readonly #fetch: typeof fetch;

  constructor(options: CreateProviderGatewayOptions, adapter: ProviderAdapter) {
    this.#adapter = adapter;
    this.#storage = options.storage;
    this.#observer = options.observer;
    this.#requestTimeoutMs = options.settings.requestTimeoutMs;
    this.#transferTimeoutMs = options.transferTimeoutMs ?? options.settings.requestTimeoutMs;
    this.#clock = defaultClock;
    this.#fetch = options.fetchImpl ?? globalThis.fetch;
    this.mode = options.settings.mode;
    this.provider = adapter.provider;
    this.configuration = adapter.configuration;
  }

  async extractPrompt(
    request: Parameters<ProviderGateway["extractPrompt"]>[0],
    context: ProviderCallContext
  ): Promise<Awaited<ReturnType<ProviderGateway["extractPrompt"]>>> {
    return this.#execute(
      "prompt_extraction",
      this.configuration.promptModel,
      context,
      async (signal) => {
        const validated = this.#validate(promptExtractionRequestSchema, request);
        const result = await this.#adapter.extractPrompt(validated, {
          requestId: context.requestId,
          model: this.configuration.promptModel,
          ...(signal === undefined ? {} : { signal })
        });
        const parsed = promptExtractionResultSchema.parse({
          ...result,
          model: this.configuration.promptModel
        });

        return {
          value: parsed,
          usage: parsed.usage,
          status: "succeeded" as const
        };
      }
    );
  }

  async transcribe(
    request: Parameters<ProviderGateway["transcribe"]>[0],
    context: ProviderCallContext
  ): Promise<Awaited<ReturnType<ProviderGateway["transcribe"]>>> {
    return this.#execute(
      "transcription",
      this.configuration.asrResourceId,
      context,
      async (signal) => {
        const validated = this.#validate(transcriptionRequestSchema, request);
        const input = await this.#loadAudio(validated.audio);
        const result = await this.#adapter.transcribe(input, {
          requestId: context.requestId,
          model: this.configuration.asrResourceId,
          ...(signal === undefined ? {} : { signal })
        });
        const parsed = transcriptionResultSchema.parse({
          ...result,
          model: this.configuration.asrResourceId
        });

        return {
          value: parsed,
          status: "succeeded" as const
        };
      }
    );
  }

  async removeBackground(
    request: Parameters<ProviderGateway["removeBackground"]>[0],
    context: ProviderCallContext
  ): Promise<Awaited<ReturnType<ProviderGateway["removeBackground"]>>> {
    return this.#execute(
      "cutout",
      "remove-image-background",
      context,
      async (signal) => {
        const validated = this.#validate(cutoutRequestSchema, request);
        const input = await this.#loadImage(validated.image);
        const result = await this.#adapter.removeBackground(input, {
          requestId: context.requestId,
          model: "remove-image-background",
          ...(signal === undefined ? {} : { signal })
        });
        const artifact = await this.#materializeArtifact(
          result.artifact,
          "cutout",
          true,
          signal
        );
        const parsed = cutoutResultSchema.parse({
          artifact,
          model: "remove-image-background"
        });

        return {
          value: parsed,
          status: "succeeded" as const
        };
      }
    );
  }

  async generateScenes(
    request: Parameters<ProviderGateway["generateScenes"]>[0],
    context: ProviderCallContext
  ): Promise<Awaited<ReturnType<ProviderGateway["generateScenes"]>>> {
    return this.#execute(
      "scene_generation",
      this.configuration.imageModel,
      context,
      async (signal) => {
        const validated = this.#validate(sceneGenerationRequestSchema, request);
        const references = await Promise.all(
          validated.references.map((reference) => this.#loadImage(reference))
        );
        const result = await this.#adapter.generateScenes(
          {
            prompt: validated.prompt,
            references,
            count: validated.count
          },
          {
            requestId: context.requestId,
            model: this.configuration.imageModel,
            ...(signal === undefined ? {} : { signal })
          }
        );
        const artifacts: ProviderArtifact[] = [];

        for (const source of result.artifacts) {
          artifacts.push(
            await this.#materializeArtifact(
              source,
              "scene_generation",
              false,
              signal
            )
          );
        }

        const failures: ProviderFailure[] = result.failures.map((failure) => ({
          ...failure,
          message: redactProviderDiagnostic(failure.message)
        }));
        const parsed = sceneGenerationResultSchema.parse({
          artifacts,
          failures,
          model: this.configuration.imageModel
        });

        return {
          value: parsed,
          ...(result.usage === undefined ? {} : { usage: result.usage }),
          status:
            failures.length > 0
              ? ("partial" as const)
              : ("succeeded" as const)
        };
      }
    );
  }

  async #execute<T>(
    capability: ProviderCapability,
    model: string,
    context: ProviderCallContext,
    operation: (
      signal: AbortSignal
    ) => Promise<{ value: T; usage?: ProviderUsage; status: ProviderCallStatus }>
  ): Promise<T> {
    const startedAt = this.#clock.now();
    const deadline = createDeadlineSignal(context.signal, this.#requestTimeoutMs);
    let status: ProviderCallStatus = "failed";
    let usage: ProviderUsage | undefined;
    let normalizedErrorCode: ProviderGatewayError["code"] | undefined;
    let rawErrorSummary: string | undefined;

    try {
      if (deadline.didCancel()) {
        throw new AdapterProviderError(
          "PROVIDER_CANCELLED",
          "Provider call was cancelled before dispatch"
        );
      }

      const result = await operation(deadline.signal);
      status = result.status;
      usage = result.usage;
      return result.value;
    } catch (error) {
      const normalized = this.#normalizeError(error, deadline);
      normalizedErrorCode = normalized.code;
      rawErrorSummary = normalized.summary;
      status =
        normalized.code === "PROVIDER_CANCELLED" ? "cancelled" : "failed";
      throw new ProviderGatewayError({
        code: normalized.code,
        provider: this.provider,
        model,
        requestId: context.requestId,
        summary: normalized.summary
      });
    } finally {
      deadline.dispose();
      const finishedAt = this.#clock.now();

      if (this.#observer !== undefined) {
        const record = {
          requestId: context.requestId,
          ...(context.ownerUserId === undefined
            ? {}
            : { ownerUserId: context.ownerUserId }),
          ...(context.jobId === undefined ? {} : { jobId: context.jobId }),
          ...(context.outputId === undefined
            ? {}
            : { outputId: context.outputId }),
          capability,
          provider: this.provider,
          model,
          status,
          latencyMs: Math.max(
            0,
            Math.round(finishedAt.getTime() - startedAt.getTime())
          ),
          ...(usage?.inputUnits === undefined
            ? {}
            : { inputUnits: usage.inputUnits }),
          ...(usage?.outputUnits === undefined
            ? {}
            : { outputUnits: usage.outputUnits }),
          ...(normalizedErrorCode === undefined
            ? {}
            : { normalizedErrorCode }),
          ...(rawErrorSummary === undefined
            ? {}
            : { rawErrorSummary: redactProviderDiagnostic(rawErrorSummary) }),
          startedAt: startedAt.toISOString(),
          finishedAt: finishedAt.toISOString()
        };

        await Promise.resolve()
          .then(() => this.#observer?.record(record))
          .catch(() => undefined);
      }
    }
  }

  #normalizeError(
    error: unknown,
    deadline: DeadlineSignal
  ): { code: ProviderGatewayError["code"]; summary: string } {
    if (deadline.didCancel()) {
      return abortFailure();
    }

    if (deadline.didTimeout()) {
      return {
        code: "PROVIDER_TIMEOUT",
        summary: `Provider call exceeded ${this.#requestTimeoutMs}ms`
      };
    }

    if (error instanceof AdapterProviderError) {
      return { code: error.code, summary: error.summary };
    }

    if (error instanceof ProviderGatewayError) {
      return { code: error.code, summary: error.summary };
    }

    if (error instanceof Error && error.name === "AbortError") {
      return {
        code: "PROVIDER_TIMEOUT",
        summary: "Provider call aborted before completion"
      };
    }

    return {
      code: "PROVIDER_UNAVAILABLE",
      summary:
        error instanceof Error
          ? error.message
          : "Unknown provider gateway failure"
    };
  }

  #validate<T>(schema: z.ZodType<T>, value: unknown): T {
    const result = schema.safeParse(value);

    if (result.success) {
      return result.data;
    }

    const details = result.error.issues
      .map((issue) => `${issue.path.join(".") || "request"}: ${issue.message}`)
      .join("; ");
    throw new AdapterProviderError(
      "PROVIDER_INVALID_INPUT",
      `Invalid provider request: ${details}`
    );
  }

  async #loadImage(reference: {
    objectKey: string;
    mimeType: string;
    byteLength?: number;
    sha256?: string;
  }): Promise<AdapterMediaInput> {
    const stat = await this.#storage.statObject(reference.objectKey);

    if (stat === null) {
      throw new AdapterProviderError(
        "PROVIDER_INVALID_INPUT",
        "Private image input does not exist"
      );
    }
    if (
      reference.byteLength !== undefined &&
      reference.byteLength !== stat.byteLength
    ) {
      throw new AdapterProviderError(
        "PROVIDER_INVALID_INPUT",
        "Private image input size no longer matches its metadata"
      );
    }

    if (stat.byteLength > MAX_IMAGE_INPUT_BYTES) {
      throw new AdapterProviderError(
        "PROVIDER_INVALID_INPUT",
        `Image input exceeds ${MAX_IMAGE_INPUT_BYTES} bytes`
      );
    }

    const data = await this.#storage.readObject(
      reference.objectKey,
      MAX_IMAGE_INPUT_BYTES
    );
    const mimeType = assertImageInput(data, reference.mimeType);
    const digest = sha256Hex(data);

    if (reference.sha256 !== undefined && reference.sha256 !== digest) {
      throw new AdapterProviderError(
        "PROVIDER_INVALID_INPUT",
        "Private image input checksum no longer matches its metadata"
      );
    }

    return {
      data,
      mimeType,
      extension: extensionForImageMimeType(mimeType)
    };
  }

  async #loadAudio(reference: {
    objectKey: string;
    mimeType: string;
    byteLength?: number;
    sha256?: string;
  }): Promise<AdapterMediaInput> {
    const stat = await this.#storage.statObject(reference.objectKey);

    if (stat === null) {
      throw new AdapterProviderError(
        "PROVIDER_INVALID_INPUT",
        "Private audio input does not exist"
      );
    }
    if (
      reference.byteLength !== undefined &&
      reference.byteLength !== stat.byteLength
    ) {
      throw new AdapterProviderError(
        "PROVIDER_INVALID_INPUT",
        "Private audio input size no longer matches its metadata"
      );
    }

    if (stat.byteLength > MAX_AUDIO_INPUT_BYTES) {
      throw new AdapterProviderError(
        "PROVIDER_INVALID_INPUT",
        `Audio input exceeds ${MAX_AUDIO_INPUT_BYTES} bytes`
      );
    }

    const data = await this.#storage.readObject(
      reference.objectKey,
      MAX_AUDIO_INPUT_BYTES
    );
    const mimeType = assertAudioInput(data, reference.mimeType);
    const digest = sha256Hex(data);

    if (reference.sha256 !== undefined && reference.sha256 !== digest) {
      throw new AdapterProviderError(
        "PROVIDER_INVALID_INPUT",
        "Private audio input checksum no longer matches its metadata"
      );
    }

    const extension =
      mimeType === "audio/wav"
        ? "wav"
        : mimeType === "audio/mpeg"
          ? "mp3"
          : mimeType === "audio/mp4"
            ? "m4a"
            : mimeType === "audio/aac"
              ? "aac"
              : "ogg";

    return {
      data,
      mimeType,
      extension
    };
  }

  async #materializeArtifact(
    artifact: AdapterArtifact,
    capability: "cutout" | "scene_generation",
    requirePng: boolean,
    signal: AbortSignal
  ): Promise<ProviderArtifact> {
    let data: Buffer;
    let declaredMimeType: string | undefined;

    if (artifact.kind === "bytes") {
      data = artifact.data;
      declaredMimeType = artifact.declaredMimeType;
    } else {
      if (artifact.expiresAt.getTime() <= this.#clock.now().getTime()) {
        throw new AdapterProviderError(
          "PROVIDER_TIMEOUT",
          "Provider result URL expired before transfer"
        );
      }

      let url: URL;

      try {
        url = new URL(artifact.url);
      } catch {
        throw new AdapterProviderError(
          "PROVIDER_INVALID_OUTPUT",
          "Provider returned an invalid result URL"
        );
      }

      if (url.protocol !== "https:" && url.protocol !== "http:") {
        throw new AdapterProviderError(
          "PROVIDER_INVALID_OUTPUT",
          "Provider result URL must use HTTP or HTTPS"
        );
      }

      const transferSignal = AbortSignal.any([
        signal,
        AbortSignal.timeout(this.#transferTimeoutMs)
      ]);
      const response = await this.#fetch(url, {
        method: "GET",
        signal: transferSignal,
        redirect: "follow"
      });

      if (!response.ok) {
        throw new AdapterProviderError(
          "PROVIDER_TIMEOUT",
          `Provider result URL was unavailable during transfer (HTTP ${response.status})`
        );
      }

      data = await readResponseBody(response, MAX_IMAGE_RESULT_BYTES);
      declaredMimeType =
        response.headers.get("content-type") ?? artifact.declaredMimeType;
    }

    const mimeType = assertImageOutput(data, declaredMimeType, requirePng);
    const digest = sha256Hex(data);
    const objectKey = resultKey(capability, digest, mimeType);
    const stored = await this.#storage.putObject(
      objectKey,
      data,
      mimeType,
      {
        sha256: digest
      }
    );

    try {
      const stat = await this.#storage.statObject(objectKey);

      if (stat === null || stat.byteLength !== data.byteLength) {
        throw new AdapterProviderError(
          "PROVIDER_INVALID_OUTPUT",
          "Provider result could not be confirmed in MinIO"
        );
      }
      if (
        stat.contentType !== undefined &&
        normalizeMimeType(stat.contentType) !== mimeType
      ) {
        throw new AdapterProviderError(
          "PROVIDER_INVALID_OUTPUT",
          "Stored provider result MIME type does not match"
        );
      }

      const readBack = await this.#storage.readObject(objectKey);
      const readBackDigest = sha256Hex(readBack);

      if (
        readBack.byteLength !== data.byteLength ||
        readBackDigest !== digest
      ) {
        throw new AdapterProviderError(
          "PROVIDER_INVALID_OUTPUT",
          "Provider result read-back verification failed"
        );
      }
    } catch (error) {
      await this.#storage.removeObject(objectKey).catch(() => undefined);
      throw error;
    }

    return {
      bucket: stored.bucket,
      objectKey,
      mimeType,
      byteLength: data.byteLength,
      sha256: digest
    };
  }
}

function providerSnapshot(
  settings: ProviderGatewaySettings
): ProviderConfigurationSnapshot {
  return {
    mode: settings.mode,
    provider: settings.mode === "mock" ? "mock" : "volcengine",
    arkBaseUrl: settings.arkBaseUrl,
    promptModel: settings.promptModel,
    imageModel: settings.imageModel,
    asrResourceId: settings.asrResourceId,
    inputStaging: settings.inputStaging
  };
}

function requireLiveValue(
  value: string | undefined,
  name: string
): string {
  if (value === undefined || value.length === 0) {
    throw new Error(`Provider configuration is missing ${name}`);
  }

  return value;
}

export function createProviderGateway(
  options: CreateProviderGatewayOptions
): ProviderGateway {
  const snapshot = providerSnapshot(options.settings);

  if (options.settings.mode === "mock") {
    return new ProviderGatewayService(
      options,
      new MockProviderAdapter({
        configuration: snapshot,
        ...options.mock
      })
    );
  }

  if (options.settings.tos === undefined) {
    throw new Error("Live provider mode requires TOS staging configuration");
  }

  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const arkApiKey = requireLiveValue(options.settings.keys.ark, "ARK_API_KEY");
  const mediaKitApiKey = requireLiveValue(
    options.settings.keys.mediaKit,
    "MEDIAKIT_API_KEY"
  );
  const speechApiKey = requireLiveValue(
    options.settings.keys.speech,
    "SPEECH_API_KEY"
  );
  const tosStager = createTosInputStager(options.settings.tos, fetchImpl);
  const mediaKitStager = createMediaKitInputStager(mediaKitApiKey, fetchImpl);
  const adapter = new VolcProviderAdapter({
    arkApiKey,
    mediaKitApiKey,
    speechApiKey,
    arkBaseUrl: options.settings.arkBaseUrl,
    promptModel: options.settings.promptModel,
    imageModel: options.settings.imageModel,
    asrResourceId: options.settings.asrResourceId,
    inputStaging: options.settings.inputStaging,
    mediaKitStager,
    tosStager,
    configuration: snapshot,
    fetchImpl
  });

  return new ProviderGatewayService(options, adapter);
}
