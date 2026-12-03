import { createHash, randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import {
  applyFactsRequestSchema,
  manualTranscriptRequestSchema,
  productAssetPurposeSchema,
  productVoiceStateSchema,
  saveProductFactsRequestSchema,
  updateAssetRequestSchema,
  updateProductRequestSchema,
  updateTranscriptRequestSchema,
  type ApiErrorCode,
  type AuthUser,
  type ProductAssetPurpose,
  type ProviderGateway,
  type VoiceRecordingView,
  type VoiceTranscriptView
} from "@eco/contracts";
import {
  ProductService,
  buildFactExtractionPrompt,
  parseFactExtraction,
  toProductDetail,
  toTranscriptView,
  type ProductBundle,
  type ProductStore
} from "@eco/core";
import type {
  PrismaAssetStore,
  PrismaAuthStore,
  PrismaVoiceStore,
  VoiceRecordingRecord,
  VoiceTranscriptRecord
} from "@eco/db";
import { processImage } from "@eco/imaging";
import {
  assertAudioInput,
  normalizeMimeType
} from "@eco/providers";
import type { ObjectStore } from "@eco/storage";
import type { z } from "zod";
import type { AuthService } from "./auth.js";
import { requireAuthContext } from "./auth-context.js";
import { ProblemError } from "./errors.js";
import { MultipartError, parseMultipart } from "./multipart.js";

const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_AUDIO_BYTES = 50 * 1024 * 1024;

export type ProductRouteDependencies = {
  authService: AuthService;
  authStore: PrismaAuthStore;
  productService: ProductService;
  productStore: ProductStore;
  assetStore: PrismaAssetStore;
  voiceStore: PrismaVoiceStore;
  storage: ObjectStore;
  providerGateway: ProviderGateway;
};

function problem(
  code: ApiErrorCode,
  message: string,
  details?: Record<string, unknown>
): ProblemError {
  return new ProblemError(code, message, details === undefined ? {} : { details });
}

function parseBody<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (result.success) {
    return result.data;
  }

  throw problem("VALIDATION_FAILED", "请求参数校验失败", {
    issues: result.error.issues.map((issue) => ({
      path: issue.path.join("."),
      message: issue.message
    }))
  });
}

async function requireAuth(
  request: FastifyRequest,
  deps: ProductRouteDependencies,
  mutation: boolean
) {
  return requireAuthContext(request, deps.authService, mutation);
}

function requireOwner(bundle: ProductBundle, actor: AuthUser): void {
  if (bundle.product.ownerUserId !== actor.id) {
    throw problem("FORBIDDEN", "只能操作本人商品");
  }
}

function requireReadable(bundle: ProductBundle, actor: AuthUser): void {
  if (bundle.product.ownerUserId !== actor.id && actor.role !== "admin") {
    throw problem("FORBIDDEN", "无法访问其他用户的商品");
  }
}

async function auditAdminRead(
  deps: ProductRouteDependencies,
  actor: AuthUser,
  ownerUserId: string,
  action: string,
  targetType: "product" | "asset" | "output",
  targetId: string
): Promise<void> {
  if (actor.id !== ownerUserId && actor.role === "admin") {
    await deps.authStore.appendAudit({
      actorUserId: actor.id,
      action,
      targetType,
      targetId,
      result: "success"
    });
  }
}

function etagReply(reply: { header(name: string, value: string): unknown }, revision: number): void {
  reply.header("etag", `"${revision}"`);
}

function expectedRevision(
  request: FastifyRequest,
  bodyRevision: number | undefined
): number {
  const header = request.headers["if-match"];
  const fromHeader = Array.isArray(header) ? header[0] : header;
  const parsed =
    fromHeader === undefined
      ? undefined
      : Number(fromHeader.replaceAll('"', "").trim());
  const revision = bodyRevision ?? parsed;

  if (revision === undefined || !Number.isInteger(revision) || revision < 1) {
    throw problem("VALIDATION_FAILED", "缺少有效的商品修订号");
  }
  return revision;
}

function assetPurpose(value: string | undefined): ProductAssetPurpose {
  const parsed = productAssetPurposeSchema.safeParse(value);
  if (!parsed.success) {
    throw problem("VALIDATION_FAILED", "素材用途无效", {
      issues: [{ path: "purpose", message: "请选择有效用途" }]
    });
  }
  return parsed.data;
}

function recordingView(
  recording: VoiceRecordingRecord,
  transcript: VoiceTranscriptRecord | null
): VoiceRecordingView {
  return {
    id: recording.id,
    productId: recording.productId,
    status: recording.status,
    errorCode: recording.errorCode,
    durationMs: recording.durationMs,
    mimeType: recording.mimeType,
    byteSize: recording.byteSize,
    audioUrl: `/api/recordings/${recording.id}/audio`,
    transcriptId: transcript?.id ?? null,
    createdAt: recording.createdAt.toISOString(),
    updatedAt: recording.updatedAt.toISOString()
  };
}

function transcriptView(transcript: VoiceTranscriptRecord): VoiceTranscriptView {
  return toTranscriptView({
    id: transcript.id,
    recordingId: transcript.recordingId,
    rawText: transcript.rawText,
    editedText: transcript.editedText,
    candidates: transcript.candidates,
    missingFields: transcript.missingFields,
    model: transcript.model,
    createdAt: transcript.createdAt,
    updatedAt: transcript.updatedAt
  });
}

function audioExtension(mimeType: string): string {
  switch (mimeType) {
    case "audio/mpeg":
      return "mp3";
    case "audio/mp4":
      return "m4a";
    case "audio/webm":
      return "webm";
    case "audio/aac":
      return "aac";
    case "audio/ogg":
    case "audio/opus":
      return "ogg";
    default:
      return "wav";
  }
}

function sha256(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

async function readProtectedObject(
  request: FastifyRequest,
  reply: {
    header(name: string, value: string): unknown;
    send(payload: Buffer): unknown;
    type(value: string): unknown;
  },
  deps: ProductRouteDependencies,
  objectKey: string,
  contentType: string | undefined
): Promise<unknown> {
  const data = await deps.storage.readObject(objectKey, undefined, {
    signal: AbortSignal.timeout(30_000)
  });
  reply.header("cache-control", "private, max-age=60");
  reply.type(contentType ?? "application/octet-stream");
  return reply.send(data);
}

export function registerProductRoutes(
  app: FastifyInstance,
  deps: ProductRouteDependencies
): void {
  app.post("/api/products", async (request, reply) => {
    const context = await requireAuth(request, deps, true);
    const product = await deps.productService.create(context.user);
    etagReply(reply, product.revision);
    return reply.status(201).send(product);
  });

  app.get("/api/products", async (request) => {
    const context = await requireAuth(request, deps, false);
    return deps.productService.list(context.user);
  });

  app.get("/api/products/:id", async (request, reply) => {
    const context = await requireAuth(request, deps, false);
    const productId = (request.params as { id: string }).id;
    const product = await deps.productService.get(context.user, productId);
    etagReply(reply, product.revision);
    return product;
  });

  app.patch("/api/products/:id", async (request, reply) => {
    const context = await requireAuth(request, deps, true);
    const productId = (request.params as { id: string }).id;
    const body = parseBody(updateProductRequestSchema, request.body);
    const product = await deps.productService.update(context.user, productId, {
      ...body,
      revision: expectedRevision(request, body.revision)
    });
    etagReply(reply, product.revision);
    return product;
  });

  app.put("/api/products/:id/facts", async (request, reply) => {
    const context = await requireAuth(request, deps, true);
    const productId = (request.params as { id: string }).id;
    const body = parseBody(saveProductFactsRequestSchema, request.body);
    const revision = expectedRevision(request, body.revision);
    const product = await deps.productService.saveFacts(context.user, productId, {
      ...body,
      revision
    });
    etagReply(reply, product.revision);
    return product;
  });

  app.post("/api/products/:id/assets", async (request, reply) => {
    const context = await requireAuth(request, deps, true);
    const productId = (request.params as { id: string }).id;
    const bundle = await deps.productStore.getProduct(productId);
    if (bundle === null) {
      throw problem("NOT_FOUND", "商品不存在");
    }
    requireOwner(bundle, context.user);

    if ((await deps.assetStore.countActiveOriginals(productId)) >= 12) {
      throw problem("VALIDATION_FAILED", "每件商品最多保存 12 张参考图");
    }

    const contentType = request.headers["content-type"];
    if (typeof contentType !== "string") {
      throw new MultipartError("缺少上传类型");
    }
    const payload = parseMultipart(
      request.body as Buffer,
      contentType,
      MAX_IMAGE_BYTES
    );
    if (payload.file === null) {
      throw new MultipartError("缺少图片文件");
    }
    if (!/^image\/(jpeg|png|webp)$/i.test(payload.file.mimeType)) {
      throw problem("VALIDATION_FAILED", "只支持 JPEG、PNG、WebP 图片");
    }

    const purpose = assetPurpose(payload.fields.purpose ?? "front");
    const processed = await processImage(payload.file.data);
    const originalId = randomUUID();
    const normalizedId = randomUUID();
    const thumbnailId = randomUUID();
    const objectBase = `products/${productId}/assets/${originalId}`;
    const originalKey = `${objectBase}/original.${processed.format}`;
    const normalizedKey = `${objectBase}/normalized.png`;
    const thumbnailKey = `${objectBase}/thumbnail.webp`;
    const writtenKeys: string[] = [];

    try {
      await Promise.all([
        deps.storage.putObject(
          originalKey,
          processed.original,
          processed.mimeType,
          { "x-amz-meta-sha256": sha256(processed.original) },
          { signal: AbortSignal.timeout(30_000) }
        ),
        deps.storage.putObject(
          normalizedKey,
          processed.normalized,
          "image/png",
          { "x-amz-meta-sha256": sha256(processed.normalized) },
          { signal: AbortSignal.timeout(30_000) }
        ),
        deps.storage.putObject(
          thumbnailKey,
          processed.thumbnail,
          "image/webp",
          { "x-amz-meta-sha256": sha256(processed.thumbnail) },
          { signal: AbortSignal.timeout(30_000) }
        )
      ]);
      writtenKeys.push(originalKey, normalizedKey, thumbnailKey);

      await deps.assetStore.createAssets([
        {
          id: originalId,
          productId,
          ownerUserId: context.user.id,
          kind: "original",
          purpose,
          sourceAssetId: null,
          objectKey: originalKey,
          mimeType: processed.mimeType,
          byteSize: processed.original.byteLength,
          checksumSha256: sha256(processed.original),
          width: processed.width,
          height: processed.height,
          qualityStatus: processed.qualityStatus,
          qualityIssues: processed.qualityIssues,
          acceptedForUse: processed.qualityStatus === "passed"
        },
        {
          id: normalizedId,
          productId,
          ownerUserId: context.user.id,
          kind: "normalized",
          purpose,
          sourceAssetId: originalId,
          objectKey: normalizedKey,
          mimeType: "image/png",
          byteSize: processed.normalized.byteLength,
          checksumSha256: sha256(processed.normalized),
          width: processed.width,
          height: processed.height,
          qualityStatus: processed.qualityStatus,
          qualityIssues: processed.qualityIssues,
          acceptedForUse: processed.qualityStatus === "passed"
        },
        {
          id: thumbnailId,
          productId,
          ownerUserId: context.user.id,
          kind: "thumbnail",
          purpose,
          sourceAssetId: originalId,
          objectKey: thumbnailKey,
          mimeType: "image/webp",
          byteSize: processed.thumbnail.byteLength,
          checksumSha256: sha256(processed.thumbnail),
          width: processed.width,
          height: processed.height,
          qualityStatus: processed.qualityStatus,
          qualityIssues: processed.qualityIssues,
          acceptedForUse: processed.qualityStatus === "passed"
        }
      ]);

      if (purpose === "logo") {
        const current = await deps.productStore.getProduct(productId);
        if (current !== null) {
          try {
            await deps.productService.saveFacts(context.user, productId, {
              revision: current.product.revision,
              facts: [
                {
                  fieldKey: "logoAssetId",
                  value: originalId,
                  sourceType: "photo",
                  sourceRef: originalId,
                  confirmationStatus: "candidate"
                }
              ]
            });
          } catch (error) {
            request.log.warn(
              { err: error, productId, assetId: originalId },
              "logo fact candidate was not saved"
            );
          }
        }
      }
    } catch (error) {
      await Promise.all(
        writtenKeys.map((key) =>
          deps.storage
            .removeObject(key, { signal: AbortSignal.timeout(5_000) })
            .catch(() => undefined)
        )
      );
      throw error;
    }

    await deps.productService.refreshStatus(productId);
    const refreshed = await deps.productStore.getProduct(productId);
    if (refreshed === null) {
      throw problem("NOT_FOUND", "商品不存在");
    }
    const detail = toProductDetail(refreshed);
    etagReply(reply, detail.revision);
    return reply.status(201).send(detail);
  });

  app.patch(
    "/api/products/:productId/assets/:assetId",
    async (request, reply) => {
      const context = await requireAuth(request, deps, true);
      const { productId, assetId } = request.params as {
        productId: string;
        assetId: string;
      };
      const body = parseBody(updateAssetRequestSchema, request.body);
      const asset = await deps.assetStore.findAsset(assetId);
      if (asset === null || asset.productId !== productId) {
        throw problem("NOT_FOUND", "素材不存在");
      }
      const bundle = await deps.productStore.getProduct(productId);
      if (bundle === null) {
        throw problem("NOT_FOUND", "商品不存在");
      }
      requireOwner(bundle, context.user);

      if (
        body.acceptedForUse === true &&
        asset.qualityStatus === "replace_required"
      ) {
        throw problem("VALIDATION_FAILED", "这张照片必须替换，不能继续使用");
      }

      const updated = await deps.assetStore.updateAsset(assetId, {
        ...(body.purpose === undefined ? {} : { purpose: body.purpose }),
        ...(body.acceptedForUse === undefined
          ? {}
          : { acceptedForUse: body.acceptedForUse })
      });
      if (updated === null) {
        throw problem("NOT_FOUND", "素材不存在");
      }
      await deps.productService.refreshStatus(productId);
      const refreshed = await deps.productStore.getProduct(productId);
      if (refreshed === null) {
        throw problem("NOT_FOUND", "商品不存在");
      }
      const detail = toProductDetail(refreshed);
      etagReply(reply, detail.revision);
      return detail;
    }
  );

  app.delete(
    "/api/products/:productId/assets/:assetId",
    async (request, reply) => {
      const context = await requireAuth(request, deps, true);
      const { productId, assetId } = request.params as {
        productId: string;
        assetId: string;
      };
      const asset = await deps.assetStore.findAsset(assetId);
      if (asset === null || asset.productId !== productId) {
        throw problem("NOT_FOUND", "素材不存在");
      }
      const bundle = await deps.productStore.getProduct(productId);
      if (bundle === null) {
        throw problem("NOT_FOUND", "商品不存在");
      }
      requireOwner(bundle, context.user);
      await deps.assetStore.softDeleteAsset(assetId);
      await deps.productService.refreshStatus(productId);
      const refreshed = await deps.productStore.getProduct(productId);
      if (refreshed === null) {
        throw problem("NOT_FOUND", "商品不存在");
      }
      const detail = toProductDetail(refreshed);
      etagReply(reply, detail.revision);
      return detail;
    }
  );

  app.get("/api/assets/:assetId/content", async (request, reply) => {
    const context = await requireAuth(request, deps, false);
    const asset = await deps.assetStore.findAsset(
      (request.params as { assetId: string }).assetId
    );
    if (asset === null) {
      throw problem("NOT_FOUND", "素材不存在");
    }
    const bundle = await deps.productStore.getProduct(asset.productId);
    if (bundle === null) {
      throw problem("NOT_FOUND", "商品不存在");
    }
    requireReadable(bundle, context.user);
    await auditAdminRead(
      deps,
      context.user,
      bundle.product.ownerUserId,
      "admin.asset_viewed",
      "asset",
      asset.id
    );
    return readProtectedObject(
      request,
      reply,
      deps,
      asset.objectKey,
      asset.mimeType
    );
  });

  app.post("/api/products/:productId/recordings", async (request, reply) => {
    const context = await requireAuth(request, deps, true);
    const productId = (request.params as { productId: string }).productId;
    const bundle = await deps.productStore.getProduct(productId);
    if (bundle === null) {
      throw problem("NOT_FOUND", "商品不存在");
    }
    requireOwner(bundle, context.user);

    const contentType = request.headers["content-type"];
    if (typeof contentType !== "string") {
      throw new MultipartError("缺少上传类型");
    }
    const payload = parseMultipart(
      request.body as Buffer,
      contentType,
      MAX_AUDIO_BYTES
    );
    if (payload.file === null) {
      throw new MultipartError("缺少录音文件");
    }
    const mimeType = assertAudioInput(
      payload.file.data,
      normalizeMimeType(payload.file.mimeType)
    );
    const recordingId = randomUUID();
    const objectKey = `recordings/${productId}/${recordingId}/source.${audioExtension(mimeType)}`;
    const digest = sha256(payload.file.data);

    await deps.storage.putObject(
      objectKey,
      payload.file.data,
      mimeType,
      { "x-amz-meta-sha256": digest },
      { signal: AbortSignal.timeout(30_000) }
    );
    const recording = await deps.voiceStore.createRecording({
      id: recordingId,
      ownerUserId: context.user.id,
      productId,
      sourceObjectKey: objectKey,
      mimeType,
      byteSize: payload.file.data.byteLength,
      checksumSha256: digest
    });
    return reply.status(202).send(recordingView(recording, null));
  });

  app.get("/api/products/:productId/voice", async (request) => {
    const context = await requireAuth(request, deps, false);
    const productId = (request.params as { productId: string }).productId;
    const bundle = await deps.productStore.getProduct(productId);
    if (bundle === null) {
      throw problem("NOT_FOUND", "商品不存在");
    }
    requireReadable(bundle, context.user);
    await auditAdminRead(
      deps,
      context.user,
      bundle.product.ownerUserId,
      "admin.product_voice_viewed",
      "product",
      productId
    );
    const recordings = await deps.voiceStore.listRecordings(productId);
    const transcripts = await deps.voiceStore.listTranscriptsForProduct(productId);
    const byRecording = new Map(
      transcripts.map((transcript) => [transcript.recordingId, transcript])
    );
    return productVoiceStateSchema.parse({
      recordings: recordings.map((recording) =>
        recordingView(recording, byRecording.get(recording.id) ?? null)
      ),
      transcripts: transcripts.map(transcriptView)
    });
  });

  app.get("/api/recordings/:id", async (request) => {
    const context = await requireAuth(request, deps, false);
    const recording = await deps.voiceStore.findRecording(
      (request.params as { id: string }).id
    );
    if (recording === null) {
      throw problem("NOT_FOUND", "录音不存在");
    }
    const bundle = await deps.productStore.getProduct(recording.productId);
    if (bundle === null) {
      throw problem("NOT_FOUND", "商品不存在");
    }
    requireReadable(bundle, context.user);
    const transcript = await deps.voiceStore.findTranscriptByRecording(recording.id);
    return recordingView(recording, transcript);
  });

  app.get("/api/recordings/:id/audio", async (request, reply) => {
    const context = await requireAuth(request, deps, false);
    const recording = await deps.voiceStore.findRecording(
      (request.params as { id: string }).id
    );
    if (recording === null) {
      throw problem("NOT_FOUND", "录音不存在");
    }
    const bundle = await deps.productStore.getProduct(recording.productId);
    if (bundle === null) {
      throw problem("NOT_FOUND", "商品不存在");
    }
    requireReadable(bundle, context.user);
    await auditAdminRead(
      deps,
      context.user,
      bundle.product.ownerUserId,
      "admin.recording_viewed",
      "asset",
      recording.id
    );
    return readProtectedObject(
      request,
      reply,
      deps,
      recording.sourceObjectKey,
      recording.mimeType
    );
  });

  app.post("/api/recordings/:id/transcribe", async (request, reply) => {
    const context = await requireAuth(request, deps, true);
    const recording = await deps.voiceStore.findRecording(
      (request.params as { id: string }).id
    );
    if (recording === null) {
      throw problem("NOT_FOUND", "录音不存在");
    }
    const bundle = await deps.productStore.getProduct(recording.productId);
    if (bundle === null) {
      throw problem("NOT_FOUND", "商品不存在");
    }
    requireOwner(bundle, context.user);
    const updated = await deps.voiceStore.resetRecording(recording.id);
    if (updated === null) {
      throw problem("NOT_FOUND", "录音不存在");
    }
    return reply.status(202).send(recordingView(updated, null));
  });

  app.post("/api/recordings/:id/manual-transcript", async (request) => {
    const context = await requireAuth(request, deps, true);
    const recording = await deps.voiceStore.findRecording(
      (request.params as { id: string }).id
    );
    if (recording === null) {
      throw problem("NOT_FOUND", "录音不存在");
    }
    const bundle = await deps.productStore.getProduct(recording.productId);
    if (bundle === null) {
      throw problem("NOT_FOUND", "商品不存在");
    }
    requireOwner(bundle, context.user);
    const body = parseBody(manualTranscriptRequestSchema, request.body);
    const transcript = await deps.voiceStore.upsertTranscript({
      id: randomUUID(),
      recordingId: recording.id,
      ownerUserId: context.user.id,
      rawText: body.text,
      editedText: body.text,
      candidates: [],
      missingFields: [],
      model: "manual"
    });
    await deps.voiceStore.updateRecording(recording.id, { status: "ready" });
    return transcriptView(transcript);
  });

  app.get("/api/transcripts/:id", async (request) => {
    const context = await requireAuth(request, deps, false);
    const transcript = await deps.voiceStore.findTranscript(
      (request.params as { id: string }).id
    );
    if (transcript === null) {
      throw problem("NOT_FOUND", "转写不存在");
    }
    const recording = await deps.voiceStore.findRecording(transcript.recordingId);
    if (recording === null) {
      throw problem("NOT_FOUND", "录音不存在");
    }
    const bundle = await deps.productStore.getProduct(recording.productId);
    if (bundle === null) {
      throw problem("NOT_FOUND", "商品不存在");
    }
    requireReadable(bundle, context.user);
    return transcriptView(transcript);
  });

  app.patch("/api/transcripts/:id", async (request) => {
    const context = await requireAuth(request, deps, true);
    const transcript = await deps.voiceStore.findTranscript(
      (request.params as { id: string }).id
    );
    if (transcript === null) {
      throw problem("NOT_FOUND", "转写不存在");
    }
    const recording = await deps.voiceStore.findRecording(transcript.recordingId);
    if (recording === null) {
      throw problem("NOT_FOUND", "录音不存在");
    }
    const bundle = await deps.productStore.getProduct(recording.productId);
    if (bundle === null) {
      throw problem("NOT_FOUND", "商品不存在");
    }
    requireOwner(bundle, context.user);
    const body = parseBody(updateTranscriptRequestSchema, request.body);
    const updated = await deps.voiceStore.updateEditedText(
      transcript.id,
      body.editedText
    );
    if (updated === null) {
      throw problem("NOT_FOUND", "转写不存在");
    }
    return transcriptView(updated);
  });

  app.post("/api/transcripts/:id/extract", async (request) => {
    const context = await requireAuth(request, deps, true);
    const transcript = await deps.voiceStore.findTranscript(
      (request.params as { id: string }).id
    );
    if (transcript === null) {
      throw problem("NOT_FOUND", "转写不存在");
    }
    const recording = await deps.voiceStore.findRecording(transcript.recordingId);
    if (recording === null) {
      throw problem("NOT_FOUND", "录音不存在");
    }
    const bundle = await deps.productStore.getProduct(recording.productId);
    if (bundle === null) {
      throw problem("NOT_FOUND", "商品不存在");
    }
    requireOwner(bundle, context.user);
    const extracted = await deps.providerGateway.extractPrompt(
      {
        task: "fact_extraction",
        facts: Object.fromEntries(
          bundle.facts
            .filter((fact) => fact.confirmationStatus === "confirmed")
            .map((fact) => [fact.fieldKey, JSON.stringify(fact.value)])
        ),
        transcript: transcript.editedText,
        userMessage: buildFactExtractionPrompt(bundle.facts, transcript.editedText)
      },
      {
        requestId: request.id,
        ownerUserId: context.user.id
      }
    );
    const output = parseFactExtraction(
      extracted.structured,
      transcript.id,
      transcript.editedText,
      bundle.facts
    );
    const updated = await deps.voiceStore.updateCandidates(
      transcript.id,
      output.candidates,
      output.missingFields
    );
    if (updated === null) {
      throw problem("NOT_FOUND", "转写不存在");
    }
    return transcriptView(updated);
  });

  app.post("/api/transcripts/:id/apply", async (request, reply) => {
    const context = await requireAuth(request, deps, true);
    const transcript = await deps.voiceStore.findTranscript(
      (request.params as { id: string }).id
    );
    if (transcript === null) {
      throw problem("NOT_FOUND", "转写不存在");
    }
    const recording = await deps.voiceStore.findRecording(transcript.recordingId);
    if (recording === null) {
      throw problem("NOT_FOUND", "录音不存在");
    }
    const bundle = await deps.productStore.getProduct(recording.productId);
    if (bundle === null) {
      throw problem("NOT_FOUND", "商品不存在");
    }
    requireOwner(bundle, context.user);
    const body = parseBody(applyFactsRequestSchema, request.body);
    const selected = transcript.candidates.filter((candidate) =>
      body.candidateIds.includes(candidate.id)
    );
    if (selected.length !== body.candidateIds.length) {
      throw problem("VALIDATION_FAILED", "存在无法确认的事实候选");
    }
    const product = await deps.productService.saveFacts(
      context.user,
      bundle.product.id,
      {
        revision: body.revision ?? bundle.product.revision,
        facts: selected.map((candidate) => ({
          fieldKey: candidate.fieldKey,
          value: candidate.value,
          sourceType: "voice",
          sourceRef: transcript.id,
          confirmationStatus: "confirmed"
        }))
      }
    );
    etagReply(reply, product.revision);
    return product;
  });
}
