export type ProviderMode = "mock" | "live";

export type ProviderCallContext = {
  requestId: string;
  jobId?: string;
  signal?: AbortSignal;
};

export type PromptOptimizationInput = {
  confirmedFacts: Readonly<Record<string, string>>;
  transcriptSummary: string;
  userDirection: string;
  model: string;
};

export type PromptOptimizationResult = {
  text: string;
  model: string;
  usage?: {
    inputTokens?: number;
    outputTokens?: number;
  };
};

export type TranscriptionInput = {
  objectKey: string;
  mimeType: string;
};

export type TranscriptionResult = {
  text: string;
  language: "zh-CN";
  durationMs?: number;
};

export type CutoutInput = {
  objectKey: string;
  mimeType: string;
};

export type CutoutResult = {
  objectKey: string;
  mimeType: "image/png";
};

export type SceneGenerationInput = {
  prompt: string;
  referenceObjectKeys: readonly string[];
  model: string;
};

export type SceneGenerationResult = {
  objectKey: string;
  mimeType: "image/png" | "image/jpeg" | "image/webp";
};

export interface PromptProvider {
  optimize(
    input: PromptOptimizationInput,
    context: ProviderCallContext
  ): Promise<PromptOptimizationResult>;
}

export interface TranscriptionProvider {
  transcribe(
    input: TranscriptionInput,
    context: ProviderCallContext
  ): Promise<TranscriptionResult>;
}

export interface CutoutProvider {
  removeBackground(
    input: CutoutInput,
    context: ProviderCallContext
  ): Promise<CutoutResult>;
}

export interface SceneProvider {
  generate(
    input: SceneGenerationInput,
    context: ProviderCallContext
  ): Promise<SceneGenerationResult>;
}

export interface ProviderGateway {
  readonly mode: ProviderMode;
  readonly prompts: PromptProvider;
  readonly transcription: TranscriptionProvider;
  readonly cutout: CutoutProvider;
  readonly scenes: SceneProvider;
}
