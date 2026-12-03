import { Prisma } from "@prisma/client";
import type {
  FactCandidate,
  ProductFieldKey,
  RecordingStatus
} from "@eco/contracts";
import type { DatabaseClient } from "./index.js";

export type VoiceRecordingRecord = {
  id: string;
  ownerUserId: string;
  productId: string;
  sourceObjectKey: string;
  normalizedObjectKey: string | null;
  mimeType: string;
  byteSize: number;
  durationMs: number | null;
  checksumSha256: string;
  status: RecordingStatus;
  errorCode: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type VoiceTranscriptRecord = {
  id: string;
  recordingId: string;
  ownerUserId: string;
  rawText: string;
  editedText: string;
  candidates: FactCandidate[];
  missingFields: ProductFieldKey[];
  model: string;
  createdAt: Date;
  updatedAt: Date;
};

const productFieldKeys = new Set<string>([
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
]);

function toRecordingRecord(row: {
  id: string;
  ownerUserId: string;
  productId: string;
  sourceObjectKey: string;
  normalizedObjectKey: string | null;
  mimeType: string;
  byteSize: bigint;
  durationMs: number | null;
  checksumSha256: string;
  status: RecordingStatus;
  errorCode: string | null;
  createdAt: Date;
  updatedAt: Date;
}): VoiceRecordingRecord {
  return {
    ...row,
    byteSize: Number(row.byteSize)
  };
}

function toTranscriptRecord(row: {
  id: string;
  recordingId: string;
  ownerUserId: string;
  rawText: string;
  editedText: string;
  candidatesJson: unknown;
  missingFieldsJson: unknown;
  model: string;
  createdAt: Date;
  updatedAt: Date;
}): VoiceTranscriptRecord {
  const candidates = Array.isArray(row.candidatesJson)
    ? (row.candidatesJson as FactCandidate[])
    : [];
  const missingFields = Array.isArray(row.missingFieldsJson)
    ? row.missingFieldsJson.filter(
        (value): value is ProductFieldKey =>
          typeof value === "string" && productFieldKeys.has(value)
      )
    : [];

  return {
    id: row.id,
    recordingId: row.recordingId,
    ownerUserId: row.ownerUserId,
    rawText: row.rawText,
    editedText: row.editedText,
    candidates,
    missingFields,
    model: row.model,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  };
}

export class PrismaVoiceStore {
  readonly #database: DatabaseClient;

  constructor(database: DatabaseClient) {
    this.#database = database;
  }

  async createRecording(input: {
    id: string;
    ownerUserId: string;
    productId: string;
    sourceObjectKey: string;
    mimeType: string;
    byteSize: number;
    checksumSha256: string;
  }): Promise<VoiceRecordingRecord> {
    const row = await this.#database.voiceRecording.create({
      data: {
        id: input.id,
        ownerUserId: input.ownerUserId,
        productId: input.productId,
        sourceObjectKey: input.sourceObjectKey,
        mimeType: input.mimeType,
        byteSize: BigInt(input.byteSize),
        checksumSha256: input.checksumSha256,
        status: "uploaded"
      }
    });
    return toRecordingRecord(row);
  }

  async findRecording(recordingId: string): Promise<VoiceRecordingRecord | null> {
    const row = await this.#database.voiceRecording.findUnique({
      where: { id: recordingId }
    });
    return row === null ? null : toRecordingRecord(row);
  }

  async listRecordings(productId: string): Promise<VoiceRecordingRecord[]> {
    const rows = await this.#database.voiceRecording.findMany({
      where: { productId },
      orderBy: { createdAt: "asc" }
    });
    return rows.map(toRecordingRecord);
  }

  async updateRecording(
    recordingId: string,
    patch: {
      status?: RecordingStatus;
      normalizedObjectKey?: string | null;
      durationMs?: number | null;
      errorCode?: string | null;
    }
  ): Promise<VoiceRecordingRecord | null> {
    try {
      const row = await this.#database.voiceRecording.update({
        where: { id: recordingId },
        data: patch
      });
      return toRecordingRecord(row);
    } catch {
      return null;
    }
  }

  async claimNextRecording(): Promise<VoiceRecordingRecord | null> {
    const candidate = await this.#database.voiceRecording.findFirst({
      where: { status: "uploaded" },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }]
    });
    if (candidate === null) {
      return null;
    }

    const claimed = await this.#database.voiceRecording.updateMany({
      where: {
        id: candidate.id,
        status: "uploaded"
      },
      data: {
        status: "normalizing",
        errorCode: null,
        updatedAt: new Date()
      }
    });
    if (claimed.count === 0) {
      return null;
    }

    return toRecordingRecord({
      ...candidate,
      status: "normalizing",
      errorCode: null,
      updatedAt: new Date()
    });
  }

  async resetRecording(recordingId: string): Promise<VoiceRecordingRecord | null> {
    return this.updateRecording(recordingId, {
      status: "uploaded",
      errorCode: null,
      normalizedObjectKey: null,
      durationMs: null
    });
  }

  async upsertTranscript(input: {
    id: string;
    recordingId: string;
    ownerUserId: string;
    rawText: string;
    editedText: string;
    candidates: readonly FactCandidate[];
    missingFields: readonly ProductFieldKey[];
    model: string;
  }): Promise<VoiceTranscriptRecord> {
    const row = await this.#database.voiceTranscript.upsert({
      where: { recordingId: input.recordingId },
      create: {
        id: input.id,
        recordingId: input.recordingId,
        ownerUserId: input.ownerUserId,
        rawText: input.rawText,
        editedText: input.editedText,
        candidatesJson: [...input.candidates] as Prisma.InputJsonValue,
        missingFieldsJson: [...input.missingFields] as Prisma.InputJsonValue,
        model: input.model
      },
      update: {
        rawText: input.rawText,
        editedText: input.editedText,
        candidatesJson: [...input.candidates] as Prisma.InputJsonValue,
        missingFieldsJson: [...input.missingFields] as Prisma.InputJsonValue,
        model: input.model
      }
    });
    return toTranscriptRecord(row);
  }

  async findTranscript(
    transcriptId: string
  ): Promise<VoiceTranscriptRecord | null> {
    const row = await this.#database.voiceTranscript.findUnique({
      where: { id: transcriptId }
    });
    return row === null ? null : toTranscriptRecord(row);
  }

  async findTranscriptByRecording(
    recordingId: string
  ): Promise<VoiceTranscriptRecord | null> {
    const row = await this.#database.voiceTranscript.findUnique({
      where: { recordingId }
    });
    return row === null ? null : toTranscriptRecord(row);
  }

  async listTranscriptsForProduct(
    productId: string
  ): Promise<VoiceTranscriptRecord[]> {
    const rows = await this.#database.voiceTranscript.findMany({
      where: {
        recording: {
          productId
        }
      },
      orderBy: { createdAt: "asc" }
    });
    return rows.map(toTranscriptRecord);
  }

  async updateEditedText(
    transcriptId: string,
    editedText: string
  ): Promise<VoiceTranscriptRecord | null> {
    try {
      const row = await this.#database.voiceTranscript.update({
        where: { id: transcriptId },
        data: { editedText }
      });
      return toTranscriptRecord(row);
    } catch {
      return null;
    }
  }

  async updateCandidates(
    transcriptId: string,
    candidates: readonly FactCandidate[],
    missingFields: readonly ProductFieldKey[]
  ): Promise<VoiceTranscriptRecord | null> {
    try {
      const row = await this.#database.voiceTranscript.update({
        where: { id: transcriptId },
        data: {
          candidatesJson: [...candidates] as Prisma.InputJsonValue,
          missingFieldsJson: [...missingFields] as Prisma.InputJsonValue
        }
      });
      return toTranscriptRecord(row);
    } catch {
      return null;
    }
  }
}
