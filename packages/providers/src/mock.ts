import type {
  PromptExtractionRequest,
  ProviderCapability,
  ProviderConfigurationSnapshot,
  ProviderFailure
} from "@eco/contracts";
import type {
  AdapterCallContext,
  AdapterCutoutResult,
  AdapterMediaInput,
  AdapterPromptResult,
  AdapterSceneResult,
  AdapterTranscriptionResult,
  ProviderAdapter
} from "./adapter.js";
import { AdapterProviderError } from "./errors.js";

export type MockProviderScenario =
  | "success"
  | "partial_success"
  | "timeout"
  | "rate_limited"
  | "content_rejected"
  | "invalid_output";

export type MockProviderOptions = {
  scenario?: MockProviderScenario;
  capabilityScenarios?: Partial<Record<ProviderCapability, MockProviderScenario>>;
  latencyMs?: number;
  configuration: ProviderConfigurationSnapshot;
};

export const MOCK_IMAGE_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64"
);

function abortError(): Error {
  const error = new Error("The provider call was cancelled");
  error.name = "AbortError";
  return error;
}

async function waitFor(milliseconds: number, signal: AbortSignal | undefined): Promise<void> {
  if (signal?.aborted === true) {
    throw abortError();
  }

  await new Promise<void>((resolve, reject) => {
    const cleanup = (): void => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    };
    const timer = setTimeout(() => {
      cleanup();
      resolve();
    }, milliseconds);
    timer.unref();
    const onAbort = (): void => {
      cleanup();
      reject(abortError());
    };

    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

async function waitForAbort(signal: AbortSignal | undefined): Promise<never> {
  if (signal === undefined) {
    throw new AdapterProviderError(
      "PROVIDER_TIMEOUT",
      "Mock timeout requires a provider call deadline"
    );
  }

  if (signal.aborted) {
    throw abortError();
  }

  return new Promise<never>((_resolve, reject) => {
    const onAbort = (): void => {
      signal.removeEventListener("abort", onAbort);
      reject(abortError());
    };

    signal.addEventListener("abort", onAbort, { once: true });
  });
}

function mockImage(index: number): Buffer {
  const suffix = Buffer.alloc(index + 1);
  return Buffer.concat([MOCK_IMAGE_PNG, suffix]);
}

export class MockProviderAdapter implements ProviderAdapter {
  readonly mode = "mock" as const;
  readonly provider = "mock";
  readonly configuration: ProviderConfigurationSnapshot;
  readonly #scenario: MockProviderScenario;
  readonly #capabilityScenarios: Partial<Record<ProviderCapability, MockProviderScenario>>;
  readonly #latencyMs: number;

  constructor(options: MockProviderOptions) {
    this.configuration = options.configuration;
    this.#scenario = options.scenario ?? "success";
    this.#capabilityScenarios = options.capabilityScenarios ?? {};
    this.#latencyMs = options.latencyMs ?? 0;
  }

  async extractPrompt(
    request: PromptExtractionRequest,
    context: AdapterCallContext
  ): Promise<AdapterPromptResult> {
    await this.#beforeCall("prompt_extraction", context);

    if (this.#modeFor("prompt_extraction") === "invalid_output") {
      throw new AdapterProviderError(
        "PROVIDER_INVALID_OUTPUT",
        "Mock prompt model returned malformed JSON"
      );
    }

    const structured =
      request.task === "fact_extraction"
        ? mockFactExtraction(request.transcript)
        : {
            prompt: "Use the confirmed product facts in a clean ecommerce scene.",
            facts: request.facts
          };

    return {
      text: JSON.stringify(structured),
      structured,
      usage: {
        inputUnits: Math.max(1, JSON.stringify(request).length),
        outputUnits: JSON.stringify(structured).length
      }
    };
  }

  async transcribe(
    _input: AdapterMediaInput,
    context: AdapterCallContext
  ): Promise<AdapterTranscriptionResult> {
    await this.#beforeCall("transcription", context);

    if (this.#modeFor("transcription") === "invalid_output") {
      throw new AdapterProviderError(
        "PROVIDER_INVALID_OUTPUT",
        "Mock transcription returned no text"
      );
    }

    return {
      text: "保温包采用加厚内衬，适合通勤携带午餐。",
      language: "zh-CN",
      durationMs: 6_400
    };
  }

  async removeBackground(
    _input: AdapterMediaInput,
    context: AdapterCallContext
  ): Promise<AdapterCutoutResult> {
    await this.#beforeCall("cutout", context);

    if (this.#modeFor("cutout") === "invalid_output") {
      return {
        artifact: {
          kind: "bytes",
          data: Buffer.from("not-an-image"),
          declaredMimeType: "image/png"
        }
      };
    }

    return {
      artifact: {
        kind: "bytes",
        data: mockImage(0),
        declaredMimeType: "image/png"
      }
    };
  }

  async generateScenes(
    request: {
      prompt: string;
      references: readonly AdapterMediaInput[];
      count: number;
    },
    context: AdapterCallContext
  ): Promise<AdapterSceneResult> {
    await this.#beforeCall("scene_generation", context);
    const mode = this.#modeFor("scene_generation");

    if (mode === "invalid_output") {
      return {
        artifacts: [
          {
            kind: "bytes",
            data: Buffer.from("not-an-image"),
            declaredMimeType: "image/png"
          }
        ],
        failures: []
      };
    }

    if (mode === "partial_success") {
      const successes = Math.max(0, request.count - 1);
      const failure: ProviderFailure = {
        code: "PROVIDER_RATE_LIMITED",
        message: "Mock scene provider rate-limited one image",
        retryable: true
      };

      return {
        artifacts: Array.from({ length: successes }, (_, index) => ({
          kind: "bytes" as const,
          data: mockImage(index),
          declaredMimeType: "image/png"
        })),
        failures: [failure],
        usage: {
          outputUnits: successes
        }
      };
    }

    return {
      artifacts: Array.from({ length: request.count }, (_, index) => ({
        kind: "bytes" as const,
        data: mockImage(index),
        declaredMimeType: "image/png"
      })),
      failures: [],
      usage: {
        outputUnits: request.count
      }
    };
  }

  #modeFor(capability: ProviderCapability): MockProviderScenario {
    return this.#capabilityScenarios[capability] ?? this.#scenario;
  }

  async #beforeCall(
    capability: ProviderCapability,
    context: AdapterCallContext
  ): Promise<void> {
    if (context.signal?.aborted === true) {
      throw abortError();
    }

    const mode = this.#modeFor(capability);

    if (mode === "timeout") {
      await waitForAbort(context.signal);
    }

    if (this.#latencyMs > 0) {
      await waitFor(this.#latencyMs, context.signal);
    }

    if (mode === "rate_limited") {
      throw new AdapterProviderError(
        "PROVIDER_RATE_LIMITED",
        "Mock provider rate limit"
      );
    }

    if (mode === "content_rejected") {
      throw new AdapterProviderError(
        "PROVIDER_CONTENT_REJECTED",
        "Mock provider rejected the content policy"
      );
    }
  }
}

function mockFactExtraction(transcript: string): {
  candidates: Array<{
    fieldKey: string;
    value: unknown;
    evidenceText: string;
    confidence: number;
    requiresConfirmation: boolean;
  }>;
  missingFields: string[];
} {
  const candidates: Array<{
    fieldKey: string;
    value: unknown;
    evidenceText: string;
    confidence: number;
    requiresConfirmation: boolean;
  }> = [];
  const patterns: Array<{
    fieldKey: string;
    expression: RegExp;
    value: (match: RegExpExecArray) => unknown;
  }> = [
    {
      fieldKey: "capacityLiters",
      expression: /(\d+(?:\.\d+)?)\s*(?:升|L|l)/,
      value: (match) => Number(match[1])
    },
    {
      fieldKey: "durationHours",
      expression: /(\d+(?:\.\d+)?)\s*(?:小时|h)/,
      value: (match) => Number(match[1])
    },
    {
      fieldKey: "currentPriceMinor",
      expression: /(?:售价|价格|¥|￥)\s*(\d+(?:\.\d+)?)/,
      value: (match) => Math.round(Number(match[1]) * 100)
    },
    {
      fieldKey: "outerMaterial",
      expression: /(牛津布|涤纶|尼龙|帆布)/,
      value: (match) => match[1]
    },
    {
      fieldKey: "insulationMaterial",
      expression: /(EPE|珍珠棉|铝箔|保温棉)/i,
      value: (match) => match[1]
    }
  ];

  for (const pattern of patterns) {
    const match = pattern.expression.exec(transcript);
    if (match === null) {
      continue;
    }
    const value = pattern.value(match);
    if (value === undefined) {
      continue;
    }
    candidates.push({
      fieldKey: pattern.fieldKey,
      value,
      evidenceText: match[0],
      confidence: 0.86,
      requiresConfirmation: true
    });
  }

  const present = new Set(candidates.map((candidate) => candidate.fieldKey));
  const missingFields = [
    "currentPriceMinor",
    "durationHours",
    "capacityLiters",
    "outerMaterial"
  ].filter((fieldKey) => !present.has(fieldKey));

  return { candidates, missingFields };
}
