import {
  PRODUCT_FIELD_DEFINITION_BY_KEY,
  PRODUCT_FIELD_DEFINITIONS,
  PRODUCT_GROUP_LABELS,
  factCandidateSchema,
  factExtractionOutputSchema,
  productFactConfirmationSchema,
  productFactSourceSchema,
  type FactCandidate,
  type ProductAssetView,
  type ProductDetail,
  type ProductFactConfirmation,
  type ProductFactInput,
  type ProductFactSource,
  type ProductFactView,
  type ProductFieldDefinition,
  type ProductFieldKey,
  type ProductReadiness,
  type ProductShape,
  type ProductStatus,
  type ProductSummary,
  type VoiceTranscriptView
} from "@eco/contracts";

export type ProductRecord = {
  id: string;
  ownerUserId: string;
  name: string;
  shape: ProductShape;
  status: ProductStatus;
  revision: number;
  currency: string;
  currentPriceMinor: number | null;
  originalPriceMinor: number | null;
  targetPlatform: string;
  createdAt: Date;
  updatedAt: Date;
};

export type ProductFactRecord = {
  fieldKey: ProductFieldKey;
  value: unknown;
  sourceType: ProductFactSource;
  sourceRef: string | null;
  confirmationStatus: ProductFactConfirmation;
  confirmedByUserId: string | null;
  confirmedAt: Date | null;
  updatedAt: Date;
};

export type ProductAssetRecord = {
  id: string;
  productId: string;
  ownerUserId: string;
  kind: "original" | "normalized" | "thumbnail" | "cutout";
  purpose:
    | "front"
    | "side"
    | "back"
    | "interior"
    | "material"
    | "zipper"
    | "strap"
    | "logo"
    | "lifestyle"
    | "detail";
  sourceAssetId: string | null;
  objectKey: string;
  mimeType: string;
  byteSize: number;
  checksumSha256: string;
  width: number;
  height: number;
  qualityStatus: "passed" | "retake_suggested" | "replace_required";
  qualityIssues: readonly string[];
  acceptedForUse: boolean;
  createdAt: Date;
  deletedAt: Date | null;
};

export type ProductBundle = {
  product: ProductRecord;
  facts: readonly ProductFactRecord[];
  assets: readonly ProductAssetRecord[];
};

export type ProductListRecord = {
  product: ProductRecord;
  thumbnailAssetId: string | null;
  assetCount: number;
};

export type ProductStoreWriteResult =
  | { kind: "ok"; bundle: ProductBundle }
  | { kind: "not-found" }
  | { kind: "forbidden" }
  | { kind: "conflict"; bundle: ProductBundle };

export interface ProductStore {
  createProduct(ownerUserId: string): Promise<ProductBundle>;
  listProducts(ownerUserId: string): Promise<ProductListRecord[]>;
  getProduct(productId: string): Promise<ProductBundle | null>;
  updateProduct(
    productId: string,
    ownerUserId: string,
    expectedRevision: number,
    patch: {
      name?: string;
      shape?: ProductShape;
      targetPlatform?: string;
      currency?: string;
      currentPriceMinor?: number | null;
      originalPriceMinor?: number | null;
      revision: number;
    }
  ): Promise<ProductStoreWriteResult>;
  saveFacts(
    productId: string,
    ownerUserId: string,
    expectedRevision: number,
    facts: readonly NormalizedProductFact[],
    sync: ProductCoreSync
  ): Promise<ProductStoreWriteResult>;
  setStatus(productId: string, status: ProductStatus): Promise<void>;
}

export type NormalizedProductFact = {
  fieldKey: ProductFieldKey;
  value: unknown;
  sourceType: ProductFactSource;
  sourceRef: string | null;
  confirmationStatus: ProductFactConfirmation;
  confirmedByUserId: string | null;
  confirmedAt: Date | null;
};

export type ProductCoreSync = {
  name?: string;
  shape?: ProductShape;
  currentPriceMinor?: number | null;
  originalPriceMinor?: number | null;
  currency?: string;
  targetPlatform?: string;
};

export class ProductFactValidationError extends Error {
  readonly fieldKey: ProductFieldKey;

  constructor(fieldKey: ProductFieldKey, message: string) {
    super(`${PRODUCT_FIELD_DEFINITION_BY_KEY[fieldKey].label}：${message}`);
    this.name = "ProductFactValidationError";
    this.fieldKey = fieldKey;
  }
}

function optionalString(
  definition: ProductFieldDefinition,
  value: unknown
): string | null {
  if (value === null || value === undefined) {
    return null;
  }

  if (typeof value !== "string") {
    throw new ProductFactValidationError(definition.key, "需要文本");
  }

  const normalized = value.trim();
  if (normalized.length === 0) {
    return null;
  }

  if (definition.max !== undefined && normalized.length > definition.max) {
    throw new ProductFactValidationError(
      definition.key,
      `最多 ${definition.max} 个字符`
    );
  }

  return normalized;
}

function optionalNumber(
  definition: ProductFieldDefinition,
  value: unknown,
  integer: boolean
): number | null {
  if (value === null || value === undefined) {
    return null;
  }

  if (typeof value === "string" && value.trim() === "") {
    return null;
  }

  const parsed =
    typeof value === "number"
      ? value
      : typeof value === "string"
        ? Number(
            value
              .replace(/[,，\s]/g, "")
              .match(/^-?\d+(?:\.\d+)?/)?.[0] ?? Number.NaN
          )
        : Number.NaN;

  if (!Number.isFinite(parsed)) {
    throw new ProductFactValidationError(definition.key, "需要有效数字");
  }
  if (integer && !Number.isInteger(parsed)) {
    throw new ProductFactValidationError(definition.key, "需要整数");
  }
  if (definition.min !== undefined && parsed < definition.min) {
    throw new ProductFactValidationError(
      definition.key,
      `不能小于 ${definition.min}`
    );
  }
  if (definition.max !== undefined && parsed > definition.max) {
    throw new ProductFactValidationError(
      definition.key,
      `不能大于 ${definition.max}`
    );
  }

  return parsed;
}

function stringList(
  definition: ProductFieldDefinition,
  value: unknown
): string[] | null {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const rawValues = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(/[,，、\n]/)
      : null;

  if (rawValues === null) {
    throw new ProductFactValidationError(definition.key, "需要文本列表");
  }

  const normalized = [
    ...new Set(
      rawValues
        .filter((item): item is string => typeof item === "string")
        .map((item) => item.trim())
        .filter((item) => item.length > 0)
    )
  ];

  if (normalized.length === 0) {
    return null;
  }
  if (normalized.length > 30) {
    throw new ProductFactValidationError(definition.key, "最多 30 项");
  }

  return normalized;
}

export function normalizeFactValue(
  definition: ProductFieldDefinition,
  value: unknown
): unknown {
  if (definition.key === "currency") {
    const normalized = optionalString(definition, value)?.toUpperCase() ?? null;
    if (normalized !== null && !/^[A-Z]{3}$/.test(normalized)) {
      throw new ProductFactValidationError(definition.key, "需要三位币种代码");
    }
    return normalized;
  }

  switch (definition.type) {
    case "text":
    case "textarea":
      return optionalString(definition, value);
    case "number":
      return optionalNumber(definition, value, false);
    case "integer":
    case "currency_minor":
      return optionalNumber(definition, value, true);
    case "select": {
      const normalized = optionalString(definition, value);
      if (normalized === null) {
        return null;
      }
      if (!definition.options?.some((option) => option.value === normalized)) {
        throw new ProductFactValidationError(definition.key, "选项无效");
      }
      return normalized;
    }
    case "multi_text":
      return stringList(definition, value);
    case "asset": {
      const normalized = optionalString(definition, value);
      if (normalized === null) {
        return null;
      }
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(normalized)) {
        throw new ProductFactValidationError(definition.key, "素材标识无效");
      }
      return normalized;
    }
  }
}

export function normalizeProductFacts(
  facts: readonly ProductFactInput[],
  actorUserId: string,
  now: Date = new Date()
): NormalizedProductFact[] {
  const seen = new Set<ProductFieldKey>();

  return facts.map((fact) => {
    if (seen.has(fact.fieldKey)) {
      throw new ProductFactValidationError(fact.fieldKey, "字段重复");
    }
    seen.add(fact.fieldKey);

    const definition = PRODUCT_FIELD_DEFINITION_BY_KEY[fact.fieldKey];
    const value = normalizeFactValue(definition, fact.value);
    const confirmationStatus = fact.confirmationStatus ?? "candidate";
    const confirmed = confirmationStatus === "confirmed";

    if (confirmed && value === null && definition.required) {
      throw new ProductFactValidationError(definition.key, "确认值不能为空");
    }

    return {
      fieldKey: fact.fieldKey,
      value,
      sourceType: productFactSourceSchema.parse(fact.sourceType ?? "user"),
      sourceRef: fact.sourceRef ?? null,
      confirmationStatus: productFactConfirmationSchema.parse(
        confirmationStatus
      ),
      confirmedByUserId: confirmed ? actorUserId : null,
      confirmedAt: confirmed ? now : null
    };
  });
}

export function factValue(record: ProductFactRecord | undefined): unknown {
  return record?.value ?? null;
}

export function confirmedFactValue(
  facts: readonly ProductFactRecord[],
  fieldKey: ProductFieldKey
): unknown {
  const fact = facts.find(
    (candidate) =>
      candidate.fieldKey === fieldKey &&
      candidate.confirmationStatus === "confirmed"
  );
  return fact?.value ?? null;
}

export function computeReadiness(
  product: ProductRecord,
  facts: readonly ProductFactRecord[],
  assets: readonly ProductAssetRecord[]
): ProductReadiness {
  const missing: string[] = [];
  const name = confirmedFactValue(facts, "name");
  const shape = confirmedFactValue(facts, "shape");

  if (typeof name !== "string" || name.trim().length === 0) {
    missing.push("name");
  }
  if (typeof shape !== "string" || !["backpack", "tote", "generic"].includes(shape)) {
    missing.push("shape");
  }

  const hasFront = assets.some(
    (asset) =>
      asset.deletedAt === null &&
      asset.kind === "original" &&
      asset.purpose === "front" &&
      (asset.qualityStatus === "passed" ||
        (asset.qualityStatus === "retake_suggested" && asset.acceptedForUse))
  );

  if (!hasFront) {
    missing.push("frontAsset");
  }

  return {
    ready: missing.length === 0,
    missing: [...new Set(missing)]
  };
}

export function snapshotMissingFields(
  facts: readonly ProductFactRecord[]
): ProductFieldKey[] {
  return PRODUCT_FIELD_DEFINITIONS.filter(
    (definition) =>
      definition.confirmedRequired &&
      confirmedFactValue(facts, definition.key) === null
  ).map((definition) => definition.key);
}

export function syncCoreFromFacts(
  facts: readonly NormalizedProductFact[]
): ProductCoreSync {
  const values = new Map(facts.map((fact) => [fact.fieldKey, fact]));
  const confirmedValue = (key: ProductFieldKey): unknown => {
    const fact = values.get(key);
    return fact?.confirmationStatus === "confirmed" ? fact.value : undefined;
  };
  const sync: ProductCoreSync = {};
  const name = confirmedValue("name");
  const shape = confirmedValue("shape");
  const price = values.get("currentPriceMinor");
  const originalPrice = values.get("originalPriceMinor");
  const currency = confirmedValue("currency");
  const targetPlatform = confirmedValue("targetPlatform");

  if (typeof name === "string") {
    sync.name = name;
  }
  if (shape === "backpack" || shape === "tote" || shape === "generic") {
    sync.shape = shape;
  }
  if (price?.confirmationStatus === "confirmed") {
    sync.currentPriceMinor = typeof price.value === "number" ? price.value : null;
  }
  if (originalPrice?.confirmationStatus === "confirmed") {
    sync.originalPriceMinor =
      typeof originalPrice.value === "number" ? originalPrice.value : null;
  }
  if (typeof currency === "string") {
    sync.currency = currency.toUpperCase();
  }
  if (typeof targetPlatform === "string") {
    sync.targetPlatform = targetPlatform;
  }

  return sync;
}

function toFactView(record: ProductFactRecord): ProductFactView {
  const definition = PRODUCT_FIELD_DEFINITION_BY_KEY[record.fieldKey];

  return {
    fieldKey: record.fieldKey,
    group: definition.group,
    label: definition.label,
    value: record.value,
    sourceType: record.sourceType,
    sourceRef: record.sourceRef,
    confirmationStatus: record.confirmationStatus,
    confirmedByUserId: record.confirmedByUserId,
    confirmedAt: record.confirmedAt?.toISOString() ?? null,
    updatedAt: record.updatedAt.toISOString()
  };
}

function toAssetView(
  record: ProductAssetRecord,
  assets: readonly ProductAssetRecord[]
): ProductAssetView {
  const thumbnail = assets.find(
    (asset) =>
      asset.deletedAt === null &&
      asset.kind === "thumbnail" &&
      asset.sourceAssetId === record.id
  );

  return {
    id: record.id,
    kind: record.kind,
    purpose: record.purpose,
    qualityStatus: record.qualityStatus,
    qualityIssues: [...record.qualityIssues],
    acceptedForUse: record.acceptedForUse,
    mimeType: record.mimeType,
    byteSize: record.byteSize,
    checksumSha256: record.checksumSha256,
    width: record.width,
    height: record.height,
    contentUrl: `/api/assets/${record.id}/content`,
    thumbnailUrl: `/api/assets/${thumbnail?.id ?? record.id}/content`,
    createdAt: record.createdAt.toISOString()
  };
}

export function toProductDetail(bundle: ProductBundle): ProductDetail {
  const activeAssets = bundle.assets.filter((asset) => asset.deletedAt === null);

  return {
    id: bundle.product.id,
    name: bundle.product.name,
    shape: bundle.product.shape,
    status: bundle.product.status,
    revision: bundle.product.revision,
    currency: bundle.product.currency,
    currentPriceMinor: bundle.product.currentPriceMinor,
    originalPriceMinor: bundle.product.originalPriceMinor,
    targetPlatform: bundle.product.targetPlatform,
    facts: bundle.facts.map(toFactView),
    assets: activeAssets.map((asset) => toAssetView(asset, activeAssets)),
    readiness: computeReadiness(
      bundle.product,
      bundle.facts,
      activeAssets
    ),
    createdAt: bundle.product.createdAt.toISOString(),
    updatedAt: bundle.product.updatedAt.toISOString()
  };
}

export function toProductSummary(record: ProductListRecord): ProductSummary {
  return {
    id: record.product.id,
    name: record.product.name,
    shape: record.product.shape,
    status: record.product.status,
    revision: record.product.revision,
    currency: record.product.currency,
    currentPriceMinor: record.product.currentPriceMinor,
    thumbnailUrl:
      record.thumbnailAssetId === null
        ? null
        : `/api/assets/${record.thumbnailAssetId}/content`,
    assetCount: record.assetCount,
    updatedAt: record.product.updatedAt.toISOString()
  };
}

export function buildFactExtractionPrompt(
  existingFacts: readonly ProductFactRecord[],
  transcript: string
): string {
  const fields = PRODUCT_FIELD_DEFINITIONS.map((definition) => ({
    key: definition.key,
    label: definition.label,
    group: PRODUCT_GROUP_LABELS[definition.group],
    type: definition.type,
    unit: definition.unit ?? null,
    options: definition.options?.map((option) => option.value) ?? null
  }));
  const existing = existingFacts
    .filter((fact) => fact.confirmationStatus === "confirmed")
    .map((fact) => ({
      key: fact.fieldKey,
      value: fact.value
    }));

  return [
    "Extract product facts only from the transcript.",
    "Return JSON with candidates[] and missingFields[].",
    "Every candidate needs fieldKey, value, evidenceText, confidence 0..1, requiresConfirmation.",
    "Never invent a value. Use only transcript evidence.",
    "Prices are integer minor units; duration is hours; capacity is liters; dimensions are centimeters.",
    `Allowed fields: ${JSON.stringify(fields)}`,
    `Already confirmed facts: ${JSON.stringify(existing)}`,
    `Transcript: ${transcript}`
  ].join("\n");
}

export function parseFactExtraction(
  value: unknown,
  transcriptId: string,
  transcriptText: string,
  existingFacts: readonly ProductFactRecord[] = []
): { candidates: FactCandidate[]; missingFields: ProductFieldKey[] } {
  const parsed = factExtractionOutputSchema.safeParse(value);
  if (!parsed.success) {
    throw new Error("事实抽取结果结构不正确");
  }

  const existing = new Map(
    existingFacts
      .filter((fact) => fact.confirmationStatus === "confirmed")
      .map((fact) => [fact.fieldKey, fact.value])
  );
  const candidates: FactCandidate[] = [];

  parsed.data.candidates.forEach((candidate, index) => {
    if (existing.has(candidate.fieldKey)) {
      return;
    }
    const evidence = candidate.evidenceText.replace(/\s+/g, "");
    if (!transcriptText.replace(/\s+/g, "").includes(evidence)) {
      return;
    }

    const definition = PRODUCT_FIELD_DEFINITION_BY_KEY[candidate.fieldKey];
    let normalized: unknown;
    try {
      normalized = normalizeFactValue(definition, candidate.value);
    } catch {
      return;
    }
    if (normalized === null) {
      return;
    }

    candidates.push(
      factCandidateSchema.parse({
        id: `${transcriptId}:${candidate.fieldKey}:${index}`,
        fieldKey: candidate.fieldKey,
        value: normalized,
        evidenceText: candidate.evidenceText.trim(),
        confidence: candidate.confidence,
        requiresConfirmation:
          candidate.requiresConfirmation ||
          ["currentPriceMinor", "durationHours", "capacityLiters", "outerMaterial", "insulationMaterial", "liningMaterial"].includes(
            candidate.fieldKey
          )
      })
    );
  });

  return {
    candidates,
    missingFields: parsed.data.missingFields
  };
}

export function toTranscriptView(input: {
  id: string;
  recordingId: string;
  rawText: string;
  editedText: string;
  candidates: readonly FactCandidate[];
  missingFields: readonly ProductFieldKey[];
  model: string;
  createdAt: Date;
  updatedAt: Date;
}): VoiceTranscriptView {
  return {
    id: input.id,
    recordingId: input.recordingId,
    rawText: input.rawText,
    editedText: input.editedText,
    candidates: [...input.candidates],
    missingFields: [...input.missingFields],
    model: input.model,
    createdAt: input.createdAt.toISOString(),
    updatedAt: input.updatedAt.toISOString()
  };
}
