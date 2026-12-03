import { createHash, randomUUID } from "node:crypto";
import type {
  FactCandidate,
  ProductFieldKey,
  ProviderGateway
} from "@eco/contracts";
import {
  buildFactExtractionPrompt,
  parseFactExtraction,
  type ProductStore
} from "@eco/core";
import {
  PrismaVoiceStore,
  type VoiceRecordingRecord
} from "@eco/db";
import type { ObjectStore } from "@eco/storage";
import type { AudioNormalizer } from "./audio-normalizer.js";
import type { WorkerLogger } from "./logger.js";

const MAX_AUDIO_BYTES = 50 * 1024 * 1024;

export type VoiceProcessingLoopOptions = {
  voiceStore: PrismaVoiceStore;
  productStore: ProductStore;
  storage: ObjectStore;
  providerGateway: ProviderGateway;
  normalizer: AudioNormalizer;
  logger: WorkerLogger;
  intervalMs?: number;
};

function sha256(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

export class VoiceProcessingLoop {
  readonly #voiceStore: PrismaVoiceStore;
  readonly #productStore: ProductStore;
  readonly #storage: ObjectStore;
  readonly #providerGateway: ProviderGateway;
  readonly #normalizer: AudioNormalizer;
  readonly #logger: WorkerLogger;
  readonly #intervalMs: number;
  #timer: NodeJS.Timeout | undefined;
  #inFlight: Promise<void> | undefined;
  #running = false;

  constructor(options: VoiceProcessingLoopOptions) {
    this.#voiceStore = options.voiceStore;
    this.#productStore = options.productStore;
    this.#storage = options.storage;
    this.#providerGateway = options.providerGateway;
    this.#normalizer = options.normalizer;
    this.#logger = options.logger;
    this.#intervalMs = options.intervalMs ?? 2_000;
  }

  start(): void {
    if (this.#running) {
      return;
    }
    this.#running = true;
    this.#schedule(0);
  }

  async stop(): Promise<void> {
    this.#running = false;
    if (this.#timer !== undefined) {
      clearTimeout(this.#timer);
      this.#timer = undefined;
    }
    await this.#inFlight;
  }

  async tick(): Promise<void> {
    if (!this.#running || this.#inFlight !== undefined) {
      return;
    }

    this.#inFlight = this.#processNext().finally(() => {
      this.#inFlight = undefined;
      if (this.#running) {
        this.#schedule(this.#intervalMs);
      }
    });
    await this.#inFlight;
  }

  #schedule(delayMs: number): void {
    if (!this.#running) {
      return;
    }
    this.#timer = setTimeout(() => {
      this.#timer = undefined;
      void this.tick();
    }, delayMs);
  }

  async #processNext(): Promise<void> {
    let recording: VoiceRecordingRecord | null = null;

    try {
      recording = await this.#voiceStore.claimNextRecording();
      if (recording === null) {
        return;
      }

      await this.#processRecording(recording);
    } catch (error) {
      if (recording !== null) {
        await this.#voiceStore
          .updateRecording(recording.id, {
            status: "failed",
            errorCode: errorCodeFrom(error)
          })
          .catch(() => undefined);
      }
      this.#logger.error("worker.voice.failed", {
        recordingId: recording?.id ?? null,
        error
      });
    }
  }

  async #processRecording(recording: VoiceRecordingRecord): Promise<void> {
    const source = await this.#storage.readObject(
      recording.sourceObjectKey,
      MAX_AUDIO_BYTES,
      { signal: AbortSignal.timeout(60_000) }
    );
    const normalized = await this.#normalizer.normalize(
      source,
      recording.mimeType
    );
    const normalizedObjectKey = `recordings/${recording.productId}/${recording.id}/normalized.ogg`;

    await this.#storage.putObject(
      normalizedObjectKey,
      normalized.data,
      normalized.mimeType,
      { "x-amz-meta-sha256": sha256(normalized.data) },
      { signal: AbortSignal.timeout(30_000) }
    );
    await this.#voiceStore.updateRecording(recording.id, {
      status: "transcribing",
      normalizedObjectKey,
      durationMs: normalized.durationMs,
      errorCode: null
    });

    const transcription = await this.#providerGateway.transcribe(
      {
        audio: {
          objectKey: normalizedObjectKey,
          mimeType: normalized.mimeType
        },
        language: "zh-CN"
      },
      {
        requestId: `voice_${recording.id}_${Date.now()}`,
        ownerUserId: recording.ownerUserId,
        recordingId: recording.id
      }
    );
    const bundle = await this.#productStore.getProduct(recording.productId);
    if (bundle === null) {
      throw new Error("商品不存在");
    }

    let candidates: FactCandidate[] = [];
    let missingFields: ProductFieldKey[] = [];

    try {
      const extraction = await this.#providerGateway.extractPrompt(
        {
          task: "fact_extraction",
          facts: Object.fromEntries(
            bundle.facts
              .filter((fact) => fact.confirmationStatus === "confirmed")
              .map((fact) => [fact.fieldKey, JSON.stringify(fact.value)])
          ),
          transcript: transcription.text,
          userMessage: buildFactExtractionPrompt(
            bundle.facts,
            transcription.text
          )
        },
        {
          requestId: `voice_extract_${recording.id}_${Date.now()}`,
          ownerUserId: recording.ownerUserId,
          recordingId: recording.id
        }
      );
      const parsed = parseFactExtraction(
        extraction.structured,
        recording.id,
        transcription.text,
        bundle.facts
      );
      candidates = parsed.candidates;
      missingFields = parsed.missingFields;
    } catch (error) {
      this.#logger.error("worker.voice.extraction_failed", {
        recordingId: recording.id,
        error
      });
    }

    await this.#voiceStore.upsertTranscript({
      id: randomUUID(),
      recordingId: recording.id,
      ownerUserId: recording.ownerUserId,
      rawText: transcription.text,
      editedText: transcription.text,
      candidates,
      missingFields,
      model: transcription.model
    });
    await this.#voiceStore.updateRecording(recording.id, {
      status: "ready",
      errorCode: null
    });
    this.#logger.info("worker.voice.ready", {
      recordingId: recording.id,
      durationMs: normalized.durationMs,
      candidateCount: candidates.length
    });
  }
}

function errorCodeFrom(error: unknown): string {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string"
  ) {
    return error.code;
  }
  return "VOICE_PROCESSING_FAILED";
}
