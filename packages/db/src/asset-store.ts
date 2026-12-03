import type {
  ProductAssetKind,
  ProductAssetPurpose,
  ProductQualityStatus
} from "@eco/contracts";
import type { ProductAssetRecord } from "@eco/core";
import type { DatabaseClient } from "./index.js";

export type NewAssetRecord = {
  id: string;
  productId: string;
  ownerUserId: string;
  kind: ProductAssetKind;
  purpose: ProductAssetPurpose;
  sourceAssetId: string | null;
  objectKey: string;
  mimeType: string;
  byteSize: number;
  checksumSha256: string;
  width: number;
  height: number;
  qualityStatus: ProductQualityStatus;
  qualityIssues: readonly string[];
  acceptedForUse: boolean;
};

function toAssetRecord(row: {
  id: string;
  productId: string;
  ownerUserId: string;
  kind: ProductAssetKind;
  purpose: ProductAssetPurpose;
  sourceAssetId: string | null;
  objectKey: string;
  mimeType: string;
  byteSize: bigint;
  checksumSha256: string;
  width: number;
  height: number;
  qualityStatus: ProductQualityStatus;
  qualityIssues: unknown;
  acceptedForUse: boolean;
  createdAt: Date;
  deletedAt: Date | null;
}): ProductAssetRecord {
  return {
    id: row.id,
    productId: row.productId,
    ownerUserId: row.ownerUserId,
    kind: row.kind,
    purpose: row.purpose,
    sourceAssetId: row.sourceAssetId,
    objectKey: row.objectKey,
    mimeType: row.mimeType,
    byteSize: Number(row.byteSize),
    checksumSha256: row.checksumSha256,
    width: row.width,
    height: row.height,
    qualityStatus: row.qualityStatus,
    qualityIssues: Array.isArray(row.qualityIssues)
      ? row.qualityIssues.filter(
          (value): value is string => typeof value === "string"
        )
      : [],
    acceptedForUse: row.acceptedForUse,
    createdAt: row.createdAt,
    deletedAt: row.deletedAt
  };
}

export class PrismaAssetStore {
  readonly #database: DatabaseClient;

  constructor(database: DatabaseClient) {
    this.#database = database;
  }

  async countActiveOriginals(productId: string): Promise<number> {
    return this.#database.productAsset.count({
      where: {
        productId,
        kind: "original",
        deletedAt: null
      }
    });
  }

  async createAssets(records: readonly NewAssetRecord[]): Promise<ProductAssetRecord[]> {
    if (records.length === 0) {
      return [];
    }

    return this.#database.$transaction(
      records.map((record) =>
        this.#database.productAsset.create({
          data: {
            id: record.id,
            productId: record.productId,
            ownerUserId: record.ownerUserId,
            kind: record.kind,
            purpose: record.purpose,
            sourceAssetId: record.sourceAssetId,
            objectKey: record.objectKey,
            mimeType: record.mimeType,
            byteSize: BigInt(record.byteSize),
            checksumSha256: record.checksumSha256,
            width: record.width,
            height: record.height,
            qualityStatus: record.qualityStatus,
            qualityIssues: [...record.qualityIssues],
            acceptedForUse: record.acceptedForUse
          }
        })
      )
    ).then((rows) => rows.map(toAssetRecord));
  }

  async findAsset(assetId: string): Promise<ProductAssetRecord | null> {
    const row = await this.#database.productAsset.findUnique({
      where: { id: assetId }
    });
    return row === null ? null : toAssetRecord(row);
  }

  async listAssets(productId: string): Promise<ProductAssetRecord[]> {
    const rows = await this.#database.productAsset.findMany({
      where: { productId },
      orderBy: { createdAt: "asc" }
    });
    return rows.map(toAssetRecord);
  }

  async updateAsset(
    assetId: string,
    patch: {
      purpose?: ProductAssetPurpose;
      acceptedForUse?: boolean;
    }
  ): Promise<ProductAssetRecord | null> {
    const row = await this.#database.productAsset.update({
      where: { id: assetId },
      data: patch
    });
    return toAssetRecord(row);
  }

  async softDeleteAsset(assetId: string): Promise<void> {
    const deletedAt = new Date();
    await this.#database.$transaction(async (tx) => {
      const asset = await tx.productAsset.findUnique({
        where: { id: assetId }
      });
      if (asset === null) {
        return;
      }

      await tx.productAsset.updateMany({
        where: {
          OR: [{ id: assetId }, { sourceAssetId: assetId }]
        },
        data: { deletedAt }
      });
    });
  }
}
