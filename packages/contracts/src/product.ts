import { z } from "zod";

export const productShapeSchema = z.enum(["backpack", "tote", "generic"]);
export type ProductShape = z.infer<typeof productShapeSchema>;

export const productStatusSchema = z.enum(["draft", "ready", "archived"]);
export type ProductStatus = z.infer<typeof productStatusSchema>;

export const productFactSourceSchema = z.enum([
  "user",
  "photo",
  "voice",
  "template",
  "admin"
]);
export type ProductFactSource = z.infer<typeof productFactSourceSchema>;

export const productFactConfirmationSchema = z.enum(["candidate", "confirmed"]);
export type ProductFactConfirmation = z.infer<
  typeof productFactConfirmationSchema
>;

export const productAssetPurposeSchema = z.enum([
  "front",
  "side",
  "back",
  "interior",
  "material",
  "zipper",
  "strap",
  "logo",
  "lifestyle",
  "detail"
]);
export type ProductAssetPurpose = z.infer<typeof productAssetPurposeSchema>;

export const productAssetKindSchema = z.enum([
  "original",
  "normalized",
  "thumbnail",
  "cutout"
]);
export type ProductAssetKind = z.infer<typeof productAssetKindSchema>;

export const productQualityStatusSchema = z.enum([
  "passed",
  "retake_suggested",
  "replace_required"
]);
export type ProductQualityStatus = z.infer<typeof productQualityStatusSchema>;

export const recordingStatusSchema = z.enum([
  "uploaded",
  "normalizing",
  "transcribing",
  "ready",
  "failed"
]);
export type RecordingStatus = z.infer<typeof recordingStatusSchema>;

export const PRODUCT_FIELD_KEYS = [
  "name",
  "brand",
  "shape",
  "colors",
  "modelNumber",
  "lengthCm",
  "widthCm",
  "heightCm",
  "capacityLiters",
  "weightGrams",
  "mealFit",
  "compartmentCount",
  "outerMaterial",
  "insulationMaterial",
  "liningMaterial",
  "closureType",
  "carryStructure",
  "waterproof",
  "performanceMode",
  "durationHours",
  "initialTemperatureC",
  "ambientTemperatureC",
  "thermalSource",
  "loadDescription",
  "testMethod",
  "useScenes",
  "currentPriceMinor",
  "originalPriceMinor",
  "currency",
  "promotionLabel",
  "targetPlatform",
  "foodContactStatement",
  "claimsSource",
  "logoAssetId"
] as const;

export const productFieldKeySchema = z.enum(PRODUCT_FIELD_KEYS);
export type ProductFieldKey = z.infer<typeof productFieldKeySchema>;

export const PRODUCT_FACT_GROUPS = [
  "basic",
  "dimensions",
  "materials",
  "performance",
  "scenes",
  "price",
  "platform",
  "compliance"
] as const;
export type ProductFactGroup = (typeof PRODUCT_FACT_GROUPS)[number];

export type ProductFieldType =
  | "text"
  | "textarea"
  | "number"
  | "integer"
  | "currency_minor"
  | "select"
  | "multi_text"
  | "asset";

export type ProductFieldOption = {
  value: string;
  label: string;
};

export type ProductFieldDefinition = {
  key: ProductFieldKey;
  group: ProductFactGroup;
  label: string;
  type: ProductFieldType;
  required: boolean;
  confirmedRequired: boolean;
  options?: readonly ProductFieldOption[];
  unit?: string;
  min?: number;
  max?: number;
  placeholder?: string;
};

export const PRODUCT_GROUP_LABELS: Readonly<Record<ProductFactGroup, string>> = {
  basic: "基本信息",
  dimensions: "尺寸与容量",
  materials: "材料与结构",
  performance: "保温与保冷",
  scenes: "使用场景",
  price: "价格",
  platform: "平台",
  compliance: "合规信息"
};

const shapeOptions: readonly ProductFieldOption[] = [
  { value: "backpack", label: "双肩包" },
  { value: "tote", label: "托特包" },
  { value: "generic", label: "通用保温包" }
];

const waterproofOptions: readonly ProductFieldOption[] = [
  { value: "none", label: "无" },
  { value: "surface", label: "表面防泼水" },
  { value: "waterproof", label: "防水" }
];

const performanceModeOptions: readonly ProductFieldOption[] = [
  { value: "hot", label: "保温" },
  { value: "cold", label: "保冷" },
  { value: "both", label: "保温与保冷" }
];

const define = (
  key: ProductFieldKey,
  group: ProductFactGroup,
  label: string,
  type: ProductFieldType,
  options: Partial<ProductFieldDefinition> = {}
): ProductFieldDefinition => ({
  key,
  group,
  label,
  type,
  required: false,
  confirmedRequired: false,
  ...options
});

export const PRODUCT_FIELD_DEFINITIONS: readonly ProductFieldDefinition[] = [
  define("name", "basic", "商品名称", "text", {
    required: true,
    confirmedRequired: true,
    max: 120
  }),
  define("brand", "basic", "品牌", "text", { max: 80 }),
  define("shape", "basic", "商品形态", "select", {
    required: true,
    confirmedRequired: true,
    options: shapeOptions
  }),
  define("colors", "basic", "颜色", "multi_text", {
    required: true,
    confirmedRequired: true
  }),
  define("modelNumber", "basic", "型号或货号", "text", { max: 80 }),
  define("lengthCm", "dimensions", "长度", "number", {
    confirmedRequired: true,
    unit: "cm",
    min: 0
  }),
  define("widthCm", "dimensions", "宽度", "number", {
    confirmedRequired: true,
    unit: "cm",
    min: 0
  }),
  define("heightCm", "dimensions", "高度", "number", {
    confirmedRequired: true,
    unit: "cm",
    min: 0
  }),
  define("capacityLiters", "dimensions", "容量", "number", {
    confirmedRequired: true,
    unit: "L",
    min: 0
  }),
  define("weightGrams", "dimensions", "净重", "integer", {
    unit: "g",
    min: 0
  }),
  define("mealFit", "dimensions", "装载说明", "text", { max: 200 }),
  define("compartmentCount", "dimensions", "隔层数量", "integer", {
    min: 0,
    max: 50
  }),
  define("outerMaterial", "materials", "外层面料", "text", {
    confirmedRequired: true,
    max: 160
  }),
  define("insulationMaterial", "materials", "隔热层材料", "text", {
    confirmedRequired: true,
    max: 160
  }),
  define("liningMaterial", "materials", "内衬材料", "text", {
    confirmedRequired: true,
    max: 160
  }),
  define("closureType", "materials", "封口方式", "text", { max: 120 }),
  define("carryStructure", "materials", "携带结构", "text", { max: 160 }),
  define("waterproof", "materials", "防水性能", "select", {
    options: waterproofOptions
  }),
  define("performanceMode", "performance", "性能类型", "select", {
    options: performanceModeOptions
  }),
  define("durationHours", "performance", "持续时间", "number", {
    confirmedRequired: true,
    unit: "小时",
    min: 0
  }),
  define("initialTemperatureC", "performance", "初始温度", "number", {
    unit: "℃"
  }),
  define("ambientTemperatureC", "performance", "环境温度", "number", {
    unit: "℃"
  }),
  define("thermalSource", "performance", "冷媒或热源", "text", { max: 160 }),
  define("loadDescription", "performance", "装载条件", "text", { max: 200 }),
  define("testMethod", "performance", "测试条件", "text", { max: 240 }),
  define("useScenes", "scenes", "使用场景", "multi_text"),
  define("currentPriceMinor", "price", "当前售价", "currency_minor", {
    confirmedRequired: true,
    min: 0
  }),
  define("originalPriceMinor", "price", "原价", "currency_minor", { min: 0 }),
  define("currency", "price", "币种", "text", { max: 3 }),
  define("promotionLabel", "price", "促销文案", "text", { max: 80 }),
  define("targetPlatform", "platform", "目标平台", "text", { max: 60 }),
  define("foodContactStatement", "compliance", "食品接触说明", "textarea", {
    max: 400
  }),
  define("claimsSource", "compliance", "宣称依据", "textarea", { max: 400 }),
  define("logoAssetId", "basic", "Logo 素材", "asset", {
    confirmedRequired: true
  })
];

export const PRODUCT_FIELD_DEFINITION_BY_KEY: Readonly<
  Record<ProductFieldKey, ProductFieldDefinition>
> = Object.fromEntries(
  PRODUCT_FIELD_DEFINITIONS.map((definition) => [definition.key, definition])
) as Record<ProductFieldKey, ProductFieldDefinition>;

export const productFactInputSchema = z.object({
  fieldKey: productFieldKeySchema,
  value: z.unknown(),
  sourceType: productFactSourceSchema.default("user"),
  sourceRef: z.string().max(200).nullable().optional(),
  confirmationStatus: productFactConfirmationSchema.default("candidate")
});
export type ProductFactInput = z.infer<typeof productFactInputSchema>;

export const saveProductFactsRequestSchema = z.object({
  revision: z.number().int().positive().optional(),
  facts: z.array(productFactInputSchema).max(100)
});
export type SaveProductFactsRequest = z.infer<
  typeof saveProductFactsRequestSchema
>;

export const updateProductRequestSchema = z.object({
  revision: z.number().int().positive(),
  name: z.string().trim().min(1).max(120).optional(),
  shape: productShapeSchema.optional(),
  targetPlatform: z.string().trim().min(1).max(60).optional(),
  currency: z.string().trim().regex(/^[A-Z]{3}$/).optional()
});
export type UpdateProductRequest = z.infer<typeof updateProductRequestSchema>;

export const productFactViewSchema = z.object({
  fieldKey: productFieldKeySchema,
  group: z.enum(PRODUCT_FACT_GROUPS),
  label: z.string(),
  value: z.unknown(),
  sourceType: productFactSourceSchema,
  sourceRef: z.string().nullable(),
  confirmationStatus: productFactConfirmationSchema,
  confirmedByUserId: z.string().uuid().nullable(),
  confirmedAt: z.string().datetime({ offset: true }).nullable(),
  updatedAt: z.string().datetime({ offset: true })
});
export type ProductFactView = z.infer<typeof productFactViewSchema>;

export const productAssetViewSchema = z.object({
  id: z.string().uuid(),
  kind: productAssetKindSchema,
  purpose: productAssetPurposeSchema,
  qualityStatus: productQualityStatusSchema,
  qualityIssues: z.array(z.string()),
  acceptedForUse: z.boolean(),
  mimeType: z.string(),
  byteSize: z.number().int().nonnegative(),
  checksumSha256: z.string(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  contentUrl: z.string(),
  thumbnailUrl: z.string().nullable(),
  createdAt: z.string().datetime({ offset: true })
});
export type ProductAssetView = z.infer<typeof productAssetViewSchema>;

export const productReadinessSchema = z.object({
  ready: z.boolean(),
  missing: z.array(z.string())
});
export type ProductReadiness = z.infer<typeof productReadinessSchema>;

export const productSummarySchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  shape: productShapeSchema,
  status: productStatusSchema,
  revision: z.number().int().positive(),
  currency: z.string(),
  currentPriceMinor: z.number().int().nonnegative().nullable(),
  thumbnailUrl: z.string().nullable(),
  assetCount: z.number().int().nonnegative(),
  updatedAt: z.string().datetime({ offset: true })
});
export type ProductSummary = z.infer<typeof productSummarySchema>;

export const productDetailSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  shape: productShapeSchema,
  status: productStatusSchema,
  revision: z.number().int().positive(),
  currency: z.string(),
  currentPriceMinor: z.number().int().nonnegative().nullable(),
  originalPriceMinor: z.number().int().nonnegative().nullable(),
  targetPlatform: z.string(),
  facts: z.array(productFactViewSchema),
  assets: z.array(productAssetViewSchema),
  readiness: productReadinessSchema,
  createdAt: z.string().datetime({ offset: true }),
  updatedAt: z.string().datetime({ offset: true })
});
export type ProductDetail = z.infer<typeof productDetailSchema>;

export const productListSchema = z.object({
  products: z.array(productSummarySchema)
});
export type ProductList = z.infer<typeof productListSchema>;

export const factCandidateSchema = z.object({
  id: z.string(),
  fieldKey: productFieldKeySchema,
  value: z.unknown(),
  evidenceText: z.string().min(1).max(1_000),
  confidence: z.number().min(0).max(1),
  requiresConfirmation: z.boolean()
});
export type FactCandidate = z.infer<typeof factCandidateSchema>;

export const factExtractionOutputSchema = z.object({
  candidates: z.array(factCandidateSchema.omit({ id: true })).max(100),
  missingFields: z.array(productFieldKeySchema).max(100)
});
export type FactExtractionOutput = z.infer<typeof factExtractionOutputSchema>;

export const voiceRecordingViewSchema = z.object({
  id: z.string().uuid(),
  productId: z.string().uuid(),
  status: recordingStatusSchema,
  errorCode: z.string().nullable(),
  durationMs: z.number().int().nonnegative().nullable(),
  mimeType: z.string(),
  byteSize: z.number().int().nonnegative(),
  audioUrl: z.string(),
  transcriptId: z.string().uuid().nullable(),
  createdAt: z.string().datetime({ offset: true }),
  updatedAt: z.string().datetime({ offset: true })
});
export type VoiceRecordingView = z.infer<typeof voiceRecordingViewSchema>;

export const voiceTranscriptViewSchema = z.object({
  id: z.string().uuid(),
  recordingId: z.string().uuid(),
  rawText: z.string(),
  editedText: z.string(),
  candidates: z.array(factCandidateSchema),
  missingFields: z.array(productFieldKeySchema),
  model: z.string(),
  createdAt: z.string().datetime({ offset: true }),
  updatedAt: z.string().datetime({ offset: true })
});
export type VoiceTranscriptView = z.infer<typeof voiceTranscriptViewSchema>;

export const productVoiceStateSchema = z.object({
  recordings: z.array(voiceRecordingViewSchema),
  transcripts: z.array(voiceTranscriptViewSchema)
});
export type ProductVoiceState = z.infer<typeof productVoiceStateSchema>;

export const updateTranscriptRequestSchema = z.object({
  editedText: z.string().min(1).max(20_000)
});
export type UpdateTranscriptRequest = z.infer<
  typeof updateTranscriptRequestSchema
>;

export const applyFactsRequestSchema = z.object({
  candidateIds: z.array(z.string().min(1)).min(1).max(100),
  revision: z.number().int().positive().optional()
});
export type ApplyFactsRequest = z.infer<typeof applyFactsRequestSchema>;

export const updateAssetRequestSchema = z.object({
  purpose: productAssetPurposeSchema.optional(),
  acceptedForUse: z.boolean().optional()
});
export type UpdateAssetRequest = z.infer<typeof updateAssetRequestSchema>;

export const manualTranscriptRequestSchema = z.object({
  text: z.string().trim().min(1).max(20_000)
});
export type ManualTranscriptRequest = z.infer<
  typeof manualTranscriptRequestSchema
>;
