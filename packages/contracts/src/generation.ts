import { z } from "zod";

export const generationJobStatusSchema = z.enum([
  "queued",
  "preparing",
  "generating",
  "compositing",
  "saving",
  "succeeded",
  "partial",
  "failed",
  "cancelled"
]);

export type GenerationJobStatus = z.infer<typeof generationJobStatusSchema>;

export const generationSlotStatusSchema = z.enum([
  "queued",
  "generating",
  "compositing",
  "succeeded",
  "failed"
]);

export type GenerationSlotStatus = z.infer<typeof generationSlotStatusSchema>;

export const generationOutputVersionReasonSchema = z.enum([
  "initial",
  "slot_retry",
  "price_update"
]);

export type GenerationOutputVersionReason = z.infer<
  typeof generationOutputVersionReasonSchema
>;

export const generationOutputVersionStateSchema = z.enum([
  "rendering",
  "ready",
  "failed"
]);

export type GenerationOutputVersionState = z.infer<
  typeof generationOutputVersionStateSchema
>;

export const generationTemplateKeySchema = z.enum(["backpack", "tote", "generic"]);

export type GenerationTemplateKey = z.infer<typeof generationTemplateKeySchema>;

export const generationOutputProfileSchema = z.enum([
  "square_main",
  "portrait_main",
  "detail_portrait"
]);

export type GenerationOutputProfile = z.infer<typeof generationOutputProfileSchema>;

export const generationPromptSourceSchema = z.enum(["model", "fallback", "user_edit"]);

export type GenerationPromptSource = z.infer<typeof generationPromptSourceSchema>;

export const generationJobErrorSchema = z.object({
  code: z.string().min(1),
  message: z.string().min(1)
});

export type GenerationJobError = z.infer<typeof generationJobErrorSchema>;

export const generationJobFactSchema = z.object({
  group: z.string().min(1),
  label: z.string().min(1),
  value: z.string(),
  source: z.string().min(1),
  confirmed: z.boolean()
});

export type GenerationJobFact = z.infer<typeof generationJobFactSchema>;

export const generationJobPriceSchema = z.object({
  enabled: z.boolean(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  amount: z.number().nonnegative().nullable(),
  originalAmount: z.number().nonnegative().nullable(),
  targetSlotKeys: z.array(z.string().min(1))
});

export type GenerationJobPrice = z.infer<typeof generationJobPriceSchema>;

export const generationJobPromptSchema = z.object({
  versionNo: z.number().int().positive(),
  source: generationPromptSourceSchema,
  text: z.string().min(1),
  createdAt: z.string().datetime({ offset: true })
});

export type GenerationJobPrompt = z.infer<typeof generationJobPromptSchema>;

const nullableImageUrlSchema = z.string().min(1).nullable();

export const generationLayerUrlsSchema = z.object({
  referenceUrl: nullableImageUrlSchema,
  subjectUrl: nullableImageUrlSchema,
  sceneUrl: nullableImageUrlSchema
});

export type GenerationLayerUrls = z.infer<typeof generationLayerUrlsSchema>;

export const generationOutputVersionSchema = z.object({
  id: z.string().min(1),
  versionNo: z.number().int().positive(),
  reason: generationOutputVersionReasonSchema,
  state: generationOutputVersionStateSchema,
  createdAt: z.string().datetime({ offset: true }),
  imageUrl: nullableImageUrlSchema,
  thumbnailUrl: nullableImageUrlSchema,
  width: z.number().int().positive().nullable(),
  height: z.number().int().positive().nullable(),
  layers: generationLayerUrlsSchema
});

export type GenerationOutputVersion = z.infer<typeof generationOutputVersionSchema>;

export const generationOutputSchema = z.object({
  id: z.string().min(1),
  slotKey: z.string().min(1),
  position: z.number().int().min(1).max(4),
  status: generationSlotStatusSchema,
  attemptCount: z.number().int().nonnegative(),
  error: generationJobErrorSchema.nullable(),
  currentVersionId: z.string().min(1).nullable(),
  versions: z.array(generationOutputVersionSchema)
});

export type GenerationOutput = z.infer<typeof generationOutputSchema>;

export const generationJobWorkspaceSchema = z.object({
  schemaVersion: z.literal(1),
  id: z.string().min(1),
  status: generationJobStatusSchema,
  templateKey: generationTemplateKeySchema,
  outputProfile: generationOutputProfileSchema,
  createdAt: z.string().datetime({ offset: true }),
  finishedAt: z.string().datetime({ offset: true }).nullable(),
  queue: z
    .object({
      position: z.number().int().positive(),
      estimatedWaitSeconds: z.number().int().nonnegative()
    })
    .nullable(),
  error: generationJobErrorSchema.nullable(),
  facts: z.array(generationJobFactSchema),
  prompt: generationJobPromptSchema,
  price: generationJobPriceSchema.nullable(),
  outputs: z.array(generationOutputSchema).length(4)
});

export type GenerationJobWorkspace = z.infer<typeof generationJobWorkspaceSchema>;
