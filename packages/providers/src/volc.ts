import type {
  PromptExtractionRequest,
  ProviderConfigurationSnapshot,
  ProviderFailure
} from "@eco/contracts";
import type {
  AdapterArtifact,
  AdapterCallContext,
  AdapterCutoutResult,
  AdapterMediaInput,
  AdapterPromptResult,
  AdapterSceneResult,
  AdapterTranscriptionResult,
  ProviderAdapter
} from "./adapter.js";
import {
  AdapterProviderError,
  providerErrorSummary
} from "./errors.js";
import type { ProviderInputStager } from "./staging.js";

const MEDIAKIT_BASE_URL = "https://mediakit.cn-beijing.volces.com/api/v1";
const SPEECH_FLASH_URL =
  "https://openspeech.bytedance.com/api/v3/auc/bigmodel/recognize/flash";
const MAX_PROVIDER_JSON_BYTES = 2 * 1024 * 1024;
const PROVIDER_RESULT_LIFETIME_MS = 24 * 60 * 60 * 1_000;

export type VolcProviderOptions = {
  arkApiKey: string;
  mediaKitApiKey: string;
  speechApiKey: string;
  arkBaseUrl: string;
  promptModel: string;
  imageModel: string;
  asrResourceId: string;
  inputStaging: "provider_upload" | "tos";
  mediaKitStager: ProviderInputStager;
  tosStager: ProviderInputStager;
  configuration: ProviderConfigurationSnapshot;
  fetchImpl?: typeof fetch;
};

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringValue(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function numberValue(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

type ProviderHttpErrorDetails = {
  code?: string;
  message: string;
};

const contentPolicyPatterns: readonly RegExp[] = [
  /content[ _-]?policy(?:[ _-]?(?:violation|rejected|denied|error|failure))?/i,
  /\bcontent[ _-]?moderation\b/i,
  /\bcontent[ _-]?filter(?:ed|ing)?\b/i,
  /\bsafety[ _-]?(?:policy|filter)\b/i,
  /sensitive[ _-]?(?:content|input|text|image)(?:[ _-]?detected)?/i,
  /(?:内容|文本)(?:安全|审核|违规)/,
  /审核(?:不通过|拒绝|未通过)/,
  /(?:敏感|违规)(?:内容|信息|文本)/
];

const explicitInputCodePattern =
  /(?:invalid|malformed|unsupported|bad[_-]?request|missing[_-]?(?:parameter|input))/i;

function errorCodeFromPayload(payload: unknown): string | undefined {
  if (!isRecord(payload)) {
    return undefined;
  }

  const error = isRecord(payload.error) ? payload.error : undefined;
  return stringValue(error?.code) ?? stringValue(payload.code);
}

function messageFromPayload(payload: unknown): string {
  if (!isRecord(payload)) {
    return "";
  }

  const error = isRecord(payload.error) ? payload.error : undefined;
  return (
    stringValue(error?.message) ??
    stringValue(payload.message) ??
    stringValue(error?.code) ??
    ""
  );
}

function isContentPolicyFailure(details: ProviderHttpErrorDetails): boolean {
  const diagnostic = `${details.code ?? ""} ${details.message}`;
  return contentPolicyPatterns.some((pattern) => pattern.test(diagnostic));
}

function classifyHttpError(
  status: number,
  details: ProviderHttpErrorDetails
): AdapterProviderError["code"] {
  if (status === 401 || status === 403) {
    return "PROVIDER_AUTH_FAILED";
  }
  if (status === 402) {
    return "PROVIDER_QUOTA_EXCEEDED";
  }
  if (status === 408 || status === 504) {
    return "PROVIDER_TIMEOUT";
  }
  if (status === 429) {
    return "PROVIDER_RATE_LIMITED";
  }
  if (status >= 500) {
    return "PROVIDER_UNAVAILABLE";
  }
  if (status === 413) {
    return "PROVIDER_INVALID_INPUT";
  }
  if (
    details.code !== undefined &&
    isContentPolicyFailure({ message: details.code })
  ) {
    return "PROVIDER_CONTENT_REJECTED";
  }
  if (
    details.code !== undefined &&
    explicitInputCodePattern.test(details.code)
  ) {
    return "PROVIDER_INVALID_INPUT";
  }
  if (isContentPolicyFailure(details)) {
    return "PROVIDER_CONTENT_REJECTED";
  }
  if (
    status === 400 ||
    status === 404 ||
    status === 409 ||
    status === 422
  ) {
    return "PROVIDER_INVALID_INPUT";
  }

  return "PROVIDER_UNAVAILABLE";
}

async function readTextLimited(
  response: Response,
  maxBytes: number
): Promise<string> {
  if (response.body === null) {
    return "";
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let byteLength = 0;

  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }

    byteLength += value.byteLength;
    if (byteLength > maxBytes) {
      await reader.cancel();
      throw new AdapterProviderError(
        "PROVIDER_INVALID_OUTPUT",
        `Provider response exceeds ${maxBytes} bytes`
      );
    }
    chunks.push(value);
  }

  return Buffer.concat(chunks, byteLength).toString("utf8");
}

function audioFormat(mimeType: string): {
  format: string;
  codec?: string;
} {
  switch (mimeType) {
    case "audio/wav":
      return { format: "wav" };
    case "audio/mpeg":
      return { format: "mp3" };
    case "audio/ogg":
      return { format: "ogg" };
    case "audio/opus":
      return { format: "ogg", codec: "opus" };
    case "audio/aac":
      return { format: "aac" };
    case "audio/mp4":
      return { format: "m4a" };
    case "audio/webm":
      return { format: "webm" };
    default:
      throw new AdapterProviderError(
        "PROVIDER_INVALID_INPUT",
        "Unsupported audio format for Volc transcription"
      );
  }
}

export class VolcProviderAdapter implements ProviderAdapter {
  readonly mode = "volcengine" as const;
  readonly provider = "volcengine";
  readonly configuration: ProviderConfigurationSnapshot;
  readonly #arkApiKey: string;
  readonly #mediaKitApiKey: string;
  readonly #speechApiKey: string;
  readonly #arkBaseUrl: string;
  readonly #promptModel: string;
  readonly #imageModel: string;
  readonly #asrResourceId: string;
  readonly #inputStaging: "provider_upload" | "tos";
  readonly #mediaKitStager: ProviderInputStager;
  readonly #tosStager: ProviderInputStager;
  readonly #fetch: typeof fetch;

  constructor(options: VolcProviderOptions) {
    this.configuration = options.configuration;
    this.#arkApiKey = options.arkApiKey;
    this.#mediaKitApiKey = options.mediaKitApiKey;
    this.#speechApiKey = options.speechApiKey;
    this.#arkBaseUrl = options.arkBaseUrl.replace(/\/+$/, "");
    this.#promptModel = options.promptModel;
    this.#imageModel = options.imageModel;
    this.#asrResourceId = options.asrResourceId;
    this.#inputStaging = options.inputStaging;
    this.#mediaKitStager = options.mediaKitStager;
    this.#tosStager = options.tosStager;
    this.#fetch = options.fetchImpl ?? globalThis.fetch;
  }

  async extractPrompt(
    request: PromptExtractionRequest,
    context: AdapterCallContext
  ): Promise<AdapterPromptResult> {
    const payload = await this.#postJson(
      `${this.#arkBaseUrl}/chat/completions`,
      {
        authorization: `Bearer ${this.#arkApiKey}`
      },
      {
        model: this.#promptModel,
        messages: [
          {
            role: "system",
            content:
              "You extract confirmed ecommerce product facts and prompt plans. " +
              "Return one JSON object. Never invent numeric product facts."
          },
          {
            role: "user",
            content: JSON.stringify(request)
          }
        ],
        response_format: {
          type: "json_object"
        }
      },
      context.signal
    );
    const choices = Array.isArray(payload.choices) ? payload.choices : [];
    const firstChoice = isRecord(choices[0]) ? choices[0] : undefined;
    const message = isRecord(firstChoice?.message) ? firstChoice.message : undefined;
    const content = stringValue(message?.content);

    if (content === undefined) {
      throw new AdapterProviderError(
        "PROVIDER_INVALID_OUTPUT",
        "Prompt model returned no message content"
      );
    }

    let structured: unknown;

    try {
      structured = JSON.parse(content);
    } catch {
      throw new AdapterProviderError(
        "PROVIDER_INVALID_OUTPUT",
        "Prompt model returned malformed JSON"
      );
    }

    if (!isRecord(structured)) {
      throw new AdapterProviderError(
        "PROVIDER_INVALID_OUTPUT",
        "Prompt model did not return a JSON object"
      );
    }

    const usage = isRecord(payload.usage) ? payload.usage : undefined;
    const promptTokens = numberValue(usage?.prompt_tokens);
    const completionTokens = numberValue(usage?.completion_tokens);

    return {
      text: content,
      structured,
      ...(promptTokens === undefined && completionTokens === undefined
        ? {}
        : {
            usage: {
              ...(promptTokens === undefined ? {} : { inputUnits: promptTokens }),
              ...(completionTokens === undefined
                ? {}
                : { outputUnits: completionTokens })
            }
          })
    };
  }

  async transcribe(
    input: AdapterMediaInput,
    context: AdapterCallContext
  ): Promise<AdapterTranscriptionResult> {
    const staged = await this.#tosStager.stage(input, {
      requestId: context.requestId,
      ...(context.signal === undefined ? {} : { signal: context.signal })
    });
    const format = audioFormat(input.mimeType);

    try {
      const response = await this.#fetch(SPEECH_FLASH_URL, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": this.#speechApiKey,
          "x-api-resource-id": this.#asrResourceId,
          "x-api-request-id": context.requestId,
          "x-api-sequence": "-1"
        },
        body: JSON.stringify({
          audio: {
            url: staged.uri,
            language: "zh-CN",
            format: format.format,
            ...(format.codec === undefined ? {} : { codec: format.codec })
          },
          request: {
            model_name: "bigmodel",
            enable_itn: true,
            enable_punc: true,
            enable_ddc: true,
            show_utterances: true
          }
        }),
        ...(context.signal === undefined ? {} : { signal: context.signal })
      });
      const text = await readTextLimited(response, MAX_PROVIDER_JSON_BYTES);
      const statusCode = response.headers.get("x-api-status-code");
      const providerMessage = response.headers.get("x-api-message") ?? text;

      if (!response.ok || (statusCode !== null && statusCode !== "20000000")) {
        const code = classifyHttpError(response.status, {
          message: providerMessage
        });
        throw new AdapterProviderError(
          code,
          providerErrorSummary(code)
        );
      }

      const payload = this.#parseJson(text, "Volc transcription");
      const result = isRecord(payload.result) ? payload.result : undefined;
      const transcript = stringValue(result?.text);

      if (transcript === undefined) {
        throw new AdapterProviderError(
          "PROVIDER_INVALID_OUTPUT",
          "Volc transcription returned no text"
        );
      }

      const audioInfo = isRecord(payload.audio_info) ? payload.audio_info : undefined;
      const durationMs = numberValue(audioInfo?.duration);

      return {
        text: transcript,
        language: "zh-CN",
        ...(durationMs === undefined ? {} : { durationMs })
      };
    } finally {
      await staged.dispose();
    }
  }

  async removeBackground(
    input: AdapterMediaInput,
    context: AdapterCallContext
  ): Promise<AdapterCutoutResult> {
    const stager =
      this.#inputStaging === "provider_upload"
        ? this.#mediaKitStager
        : this.#tosStager;
    const staged = await stager.stage(input, {
      requestId: context.requestId,
      ...(context.signal === undefined ? {} : { signal: context.signal })
    });

    try {
      const payload = await this.#postJson(
        `${MEDIAKIT_BASE_URL}/tools-sync/remove-image-background`,
        {
          authorization: `Bearer ${this.#mediaKitApiKey}`
        },
        {
          image_url: staged.uri,
          scene: "product",
          need_crop_background: true
        },
        context.signal
      );
      const result = isRecord(payload.result) ? payload.result : undefined;
      const imageUrl = stringValue(result?.image_url);

      if (payload.success !== true || imageUrl === undefined) {
        const message = messageFromPayload(payload);
        const providerCode = errorCodeFromPayload(payload);
        const code = classifyHttpError(400, {
          ...(providerCode === undefined ? {} : { code: providerCode }),
          message
        });
        throw new AdapterProviderError(
          code,
          providerErrorSummary(code)
        );
      }

      const expiresAtSeconds = numberValue(payload.expires_at);
      const expiresAt =
        expiresAtSeconds === undefined
          ? new Date(Date.now() + PROVIDER_RESULT_LIFETIME_MS)
          : new Date(expiresAtSeconds * 1_000);

      return {
        artifact: {
          kind: "remote",
          url: imageUrl,
          declaredMimeType: "image/png",
          expiresAt
        }
      };
    } finally {
      await staged.dispose();
    }
  }

  async generateScenes(
    request: {
      prompt: string;
      references: readonly AdapterMediaInput[];
      count: number;
    },
    context: AdapterCallContext
  ): Promise<AdapterSceneResult> {
    const imageValues = request.references.map((reference) => {
      return `data:${reference.mimeType};base64,${reference.data.toString("base64")}`;
    });
    const artifacts: AdapterArtifact[] = [];
    const failures: ProviderFailure[] = [];

    for (let index = 0; index < request.count; index += 1) {
      if (context.signal?.aborted === true) {
        throw new AdapterProviderError(
          "PROVIDER_CANCELLED",
          "Volc scene generation was cancelled"
        );
      }

      try {
        const payload = await this.#postJson(
          `${this.#arkBaseUrl}/images/generations`,
          {
            authorization: `Bearer ${this.#arkApiKey}`
          },
          {
            model: this.#imageModel,
            prompt: request.prompt,
            ...(imageValues.length === 0
              ? {}
              : {
                  image:
                    imageValues.length === 1 ? imageValues[0] : imageValues
                }),
            size: "2K",
            output_format: "png",
            background: "opaque",
            response_format: "url",
            watermark: false
          },
          context.signal
        );
        const data = Array.isArray(payload.data) ? payload.data : [];
        const item = isRecord(data[0]) ? data[0] : undefined;
        const imageUrl = stringValue(item?.url);

        if (imageUrl === undefined) {
          throw new AdapterProviderError(
            "PROVIDER_INVALID_OUTPUT",
            providerErrorSummary("PROVIDER_INVALID_OUTPUT")
          );
        }

        artifacts.push({
          kind: "remote",
          url: imageUrl,
          declaredMimeType: "image/png",
          expiresAt: new Date(Date.now() + PROVIDER_RESULT_LIFETIME_MS)
        });
      } catch (error) {
        if (
          error instanceof AdapterProviderError &&
          (error.code === "PROVIDER_AUTH_FAILED" ||
            error.code === "PROVIDER_QUOTA_EXCEEDED" ||
            error.code === "PROVIDER_CANCELLED")
        ) {
          throw error;
        }

        const normalized =
          error instanceof AdapterProviderError
            ? error
            : new AdapterProviderError(
                "PROVIDER_UNAVAILABLE",
                error instanceof Error ? error.message : "Scene generation failed"
              );

        failures.push({
          code: normalized.code,
          message: providerErrorSummary(normalized.code),
          retryable: normalized.retryable
        });
      }
    }

    return {
      artifacts,
      failures,
      usage: {
        outputUnits: artifacts.length
      }
    };
  }

  async #postJson(
    url: string,
    headers: Readonly<Record<string, string>>,
    body: unknown,
    signal: AbortSignal | undefined
  ): Promise<JsonRecord> {
    const response = await this.#fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...headers
      },
      body: JSON.stringify(body),
      ...(signal === undefined ? {} : { signal })
    });
    const text = await readTextLimited(response, MAX_PROVIDER_JSON_BYTES);

    if (!response.ok) {
      let payload: unknown;

      try {
        payload = JSON.parse(text);
      } catch {
        payload = text;
      }

      const message =
        messageFromPayload(payload) ||
        (typeof payload === "string" ? payload : "");
      const providerCode = errorCodeFromPayload(payload);
      const code = classifyHttpError(response.status, {
        ...(providerCode === undefined ? {} : { code: providerCode }),
        message
      });
      throw new AdapterProviderError(
        code,
        providerErrorSummary(code)
      );
    }

    return this.#parseJson(text, "Provider response");
  }

  #parseJson(text: string, label: string): JsonRecord {
    let payload: unknown;

    try {
      payload = JSON.parse(text);
    } catch {
      throw new AdapterProviderError(
        "PROVIDER_INVALID_OUTPUT",
        `${label} was not valid JSON`
      );
    }

    if (!isRecord(payload)) {
      throw new AdapterProviderError(
        "PROVIDER_INVALID_OUTPUT",
        `${label} was not a JSON object`
      );
    }

    return payload;
  }
}
