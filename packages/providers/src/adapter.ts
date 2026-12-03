import type {
  PromptExtractionRequest,
  ProviderConfigurationSnapshot,
  ProviderFailure,
  ProviderMode,
  ProviderUsage
} from "@eco/contracts";

export type AdapterCallContext = {
  requestId: string;
  model: string;
  signal?: AbortSignal;
};

export type AdapterMediaInput = {
  data: Buffer;
  mimeType: string;
  extension: string;
};

export type AdapterPromptResult = {
  text: string;
  structured: unknown;
  usage?: ProviderUsage;
};

export type AdapterTranscriptionResult = {
  text: string;
  language: "zh-CN";
  durationMs?: number;
};

export type AdapterArtifact =
  | {
      kind: "bytes";
      data: Buffer;
      declaredMimeType: string;
    }
  | {
      kind: "remote";
      url: string;
      declaredMimeType: string | undefined;
      expiresAt: Date;
    };

export type AdapterCutoutResult = {
  artifact: AdapterArtifact;
};

export type AdapterSceneResult = {
  artifacts: AdapterArtifact[];
  failures: ProviderFailure[];
  usage?: ProviderUsage;
};

export interface ProviderAdapter {
  readonly mode: ProviderMode;
  readonly provider: string;
  readonly configuration: ProviderConfigurationSnapshot;
  extractPrompt(
    request: PromptExtractionRequest,
    context: AdapterCallContext
  ): Promise<AdapterPromptResult>;
  transcribe(
    input: AdapterMediaInput,
    context: AdapterCallContext
  ): Promise<AdapterTranscriptionResult>;
  removeBackground(
    input: AdapterMediaInput,
    context: AdapterCallContext
  ): Promise<AdapterCutoutResult>;
  generateScenes(
    request: {
      prompt: string;
      references: readonly AdapterMediaInput[];
      count: number;
    },
    context: AdapterCallContext
  ): Promise<AdapterSceneResult>;
}
