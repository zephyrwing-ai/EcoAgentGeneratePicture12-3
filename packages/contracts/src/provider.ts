import { z } from "zod";

export const providerModeSchema = z.enum(["mock", "volcengine"]);
export type ProviderMode = z.infer<typeof providerModeSchema>;

export const DEFAULT_PROVIDER_REQUEST_TIMEOUT_MS = 120_000;

export const providerCapabilitySchema = z.enum([
  "prompt_extraction",
  "transcription",
  "cutout",
  "scene_generation"
]);
export type ProviderCapability = z.infer<typeof providerCapabilitySchema>;

export const providerErrorCodeSchema = z.enum([
  "PROVIDER_AUTH_FAILED",
  "PROVIDER_QUOTA_EXCEEDED",
  "PROVIDER_RATE_LIMITED",
  "PROVIDER_TIMEOUT",
  "PROVIDER_UNAVAILABLE",
  "PROVIDER_CONTENT_REJECTED",
  "PROVIDER_INVALID_INPUT",
  "PROVIDER_INVALID_OUTPUT",
  "PROVIDER_CANCELLED"
]);
export type ProviderErrorCode = z.infer<typeof providerErrorCodeSchema>;

export const providerRetryability: Readonly<Record<ProviderErrorCode, boolean>> = {
  PROVIDER_AUTH_FAILED: false,
  PROVIDER_QUOTA_EXCEEDED: false,
  PROVIDER_RATE_LIMITED: true,
  PROVIDER_TIMEOUT: true,
  PROVIDER_UNAVAILABLE: true,
  PROVIDER_CONTENT_REJECTED: false,
  PROVIDER_INVALID_INPUT: false,
  PROVIDER_INVALID_OUTPUT: true,
  PROVIDER_CANCELLED: false
};

export const providerCallStatusSchema = z.enum([
  "succeeded",
  "partial",
  "failed",
  "cancelled"
]);
export type ProviderCallStatus = z.infer<typeof providerCallStatusSchema>;

export const providerUsageSchema = z.object({
  inputUnits: z.number().int().nonnegative().optional(),
  outputUnits: z.number().int().nonnegative().optional()
});
export type ProviderUsage = z.infer<typeof providerUsageSchema>;

export const providerFailureSchema = z.object({
  code: providerErrorCodeSchema,
  message: z.string().min(1).max(500),
  retryable: z.boolean()
});
export type ProviderFailure = z.infer<typeof providerFailureSchema>;

export const providerInputObjectSchema = z.object({
  objectKey: z.string().min(1),
  mimeType: z.string().min(1),
  byteLength: z.number().int().positive().optional(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/).optional()
});
export type ProviderInputObject = z.infer<typeof providerInputObjectSchema>;

export const providerArtifactSchema = z.object({
  bucket: z.string().min(3),
  objectKey: z.string().min(1),
  mimeType: z.enum(["image/png", "image/jpeg", "image/webp"]),
  byteLength: z.number().int().positive(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/)
});
export type ProviderArtifact = z.infer<typeof providerArtifactSchema>;

export const promptExtractionTaskSchema = z.enum([
  "prompt_plan",
  "fact_extraction"
]);
export type PromptExtractionTask = z.infer<typeof promptExtractionTaskSchema>;

export const promptExtractionRequestSchema = z.object({
  task: promptExtractionTaskSchema,
  facts: z.record(z.string(), z.string()),
  transcript: z.string().max(20_000),
  userMessage: z.string().max(20_000)
});
export type PromptExtractionRequest = z.infer<typeof promptExtractionRequestSchema>;

export const promptExtractionResultSchema = z.object({
  text: z.string().min(1),
  structured: z.unknown().nullable(),
  model: z.string().min(1),
  usage: providerUsageSchema.optional()
});
export type PromptExtractionResult = z.infer<typeof promptExtractionResultSchema>;

export const transcriptionRequestSchema = z.object({
  audio: providerInputObjectSchema,
  language: z.literal("zh-CN")
});
export type TranscriptionRequest = z.infer<typeof transcriptionRequestSchema>;

export const transcriptionResultSchema = z.object({
  text: z.string().min(1),
  language: z.literal("zh-CN"),
  durationMs: z.number().int().nonnegative().optional(),
  model: z.string().min(1)
});
export type TranscriptionResult = z.infer<typeof transcriptionResultSchema>;

export const cutoutRequestSchema = z.object({
  image: providerInputObjectSchema
});
export type CutoutRequest = z.infer<typeof cutoutRequestSchema>;

export const cutoutResultSchema = z.object({
  artifact: providerArtifactSchema,
  model: z.string().min(1)
});
export type CutoutResult = z.infer<typeof cutoutResultSchema>;

export const sceneGenerationRequestSchema = z.object({
  prompt: z.string().min(1).max(20_000),
  references: z.array(providerInputObjectSchema).max(10),
  count: z.number().int().min(1).max(4).default(1)
});
export type SceneGenerationRequest = z.infer<typeof sceneGenerationRequestSchema>;

export const sceneGenerationResultSchema = z.object({
  artifacts: z.array(providerArtifactSchema),
  failures: z.array(providerFailureSchema),
  model: z.string().min(1)
});
export type SceneGenerationResult = z.infer<typeof sceneGenerationResultSchema>;

export const providerConfigurationSnapshotSchema = z.object({
  mode: providerModeSchema,
  provider: z.string().min(1),
  arkBaseUrl: z.string().url(),
  promptModel: z.string().min(1),
  imageModel: z.string().min(1),
  asrResourceId: z.string().min(1),
  inputStaging: z.enum(["provider_upload", "tos"])
});
export type ProviderConfigurationSnapshot = z.infer<
  typeof providerConfigurationSnapshotSchema
>;

export type ProviderCallContext = {
  requestId: string;
  ownerUserId?: string;
  jobId?: string;
  recordingId?: string;
  signal?: AbortSignal;
};

export const providerCallRecordSchema = z.object({
  requestId: z.string().min(1),
  ownerUserId: z.string().min(1).optional(),
  jobId: z.string().min(1).optional(),
  recordingId: z.string().min(1).optional(),
  capability: providerCapabilitySchema,
  provider: z.string().min(1),
  model: z.string().min(1),
  status: providerCallStatusSchema,
  latencyMs: z.number().int().nonnegative(),
  inputUnits: z.number().int().nonnegative().optional(),
  outputUnits: z.number().int().nonnegative().optional(),
  normalizedErrorCode: providerErrorCodeSchema.optional(),
  rawErrorSummary: z.string().max(500).optional(),
  startedAt: z.string().datetime({ offset: true }),
  finishedAt: z.string().datetime({ offset: true })
});
export type ProviderCallRecord = z.infer<typeof providerCallRecordSchema>;

export interface ProviderCallObserver {
  record(call: ProviderCallRecord): void | Promise<void>;
}

export interface ProviderGateway {
  readonly mode: ProviderMode;
  readonly provider: string;
  readonly configuration: ProviderConfigurationSnapshot;
  extractPrompt(
    request: PromptExtractionRequest,
    context: ProviderCallContext
  ): Promise<PromptExtractionResult>;
  transcribe(
    request: TranscriptionRequest,
    context: ProviderCallContext
  ): Promise<TranscriptionResult>;
  removeBackground(
    request: CutoutRequest,
    context: ProviderCallContext
  ): Promise<CutoutResult>;
  generateScenes(
    request: SceneGenerationRequest,
    context: ProviderCallContext
  ): Promise<SceneGenerationResult>;
}
