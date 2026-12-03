import {
  Prisma,
  type Product as PrismaProduct,
  type ProductAsset as PrismaProductAsset,
  type ProductFactValue as PrismaProductFactValue
} from "@prisma/client";
import type {
  ProductAssetRecord,
  ProductBundle,
  ProductFactRecord,
  ProductListRecord,
  ProductRecord,
  ProductStore,
  ProductStoreWriteResult
} from "@eco/core";
import type { ProductFieldKey } from "@eco/contracts";
import type { DatabaseClient } from "./index.js";

type ProductDb = Pick<
  DatabaseClient,
  "product" | "productFactValue" | "productAsset"
>;

function numberFromBigInt(value: bigint | null): number | null {
  return value === null ? null : Number(value);
}

function toProductRecord(row: PrismaProduct): ProductRecord {
  return {
    id: row.id,
    ownerUserId: row.ownerUserId,
    name: row.name,
    shape: row.shape,
    status: row.status,
    revision: row.revision,
    currency: row.currency,
    currentPriceMinor: numberFromBigInt(row.currentPriceMinor),
    originalPriceMinor: numberFromBigInt(row.originalPriceMinor),
    targetPlatform: row.targetPlatform,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  };
}

function toFactRecord(row: PrismaProductFactValue): ProductFactRecord {
  return {
    fieldKey: row.fieldKey as ProductFieldKey,
    value: row.valueJson,
    sourceType: row.sourceType,
    sourceRef: row.sourceRef,
    confirmationStatus: row.confirmationStatus,
    confirmedByUserId: row.confirmedByUserId,
    confirmedAt: row.confirmedAt,
    updatedAt: row.updatedAt
  };
}

function qualityIssues(value: Prisma.JsonValue): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function toAssetRecord(row: PrismaProductAsset): ProductAssetRecord {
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
    qualityIssues: qualityIssues(row.qualityIssues),
    acceptedForUse: row.acceptedForUse,
    createdAt: row.createdAt,
    deletedAt: row.deletedAt
  };
}

async function readBundle(
  database: ProductDb,
  productId: string
): Promise<ProductBundle | null> {
  const product = await database.product.findUnique({
    where: { id: productId },
    include: {
      facts: true,
      assets: {
        orderBy: { createdAt: "asc" }
      }
    }
  });

  if (product === null) {
    return null;
  }

  return {
    product: toProductRecord(product),
    facts: product.facts.map(toFactRecord),
    assets: product.assets.map(toAssetRecord)
  };
}

function valueForJson(value: unknown): Prisma.InputJsonValue | typeof Prisma.JsonNull {
  if (value === null || value === undefined) {
    return Prisma.JsonNull;
  }

  return value as Prisma.InputJsonValue;
}

export class PrismaProductStore implements ProductStore {
  readonly #database: DatabaseClient;

  constructor(database: DatabaseClient) {
    this.#database = database;
  }

  async createProduct(ownerUserId: string): Promise<ProductBundle> {
    const product = await this.#database.product.create({
      data: {
        ownerUserId,
        name: "",
        shape: "generic",
        status: "draft",
        revision: 1
      },
      include: {
        facts: true,
        assets: true
      }
    });

    return {
      product: toProductRecord(product),
      facts: product.facts.map(toFactRecord),
      assets: product.assets.map(toAssetRecord)
    };
  }

  async listProducts(ownerUserId: string): Promise<ProductListRecord[]> {
    const products = await this.#database.product.findMany({
      where: {
        ownerUserId,
        status: { not: "archived" }
      },
      include: {
        assets: {
          where: {
            deletedAt: null,
            kind: { in: ["original", "thumbnail"] }
          },
          orderBy: { createdAt: "asc" }
        }
      },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }]
    });

    return products.map((product) => {
      const originals = product.assets.filter(
        (asset) => asset.kind === "original"
      );
      const front = originals.find((asset) => asset.purpose === "front");
      const source = front ?? originals[0];
      const thumbnail =
        source === undefined
          ? undefined
          : product.assets.find(
              (asset) =>
                asset.kind === "thumbnail" &&
                asset.sourceAssetId === source.id
            );

      return {
        product: {
          id: product.id,
          ownerUserId: product.ownerUserId,
          name: product.name,
          shape: product.shape,
          status: product.status,
          revision: product.revision,
          currency: product.currency,
          currentPriceMinor: numberFromBigInt(product.currentPriceMinor),
          originalPriceMinor: numberFromBigInt(product.originalPriceMinor),
          targetPlatform: product.targetPlatform,
          createdAt: product.createdAt,
          updatedAt: product.updatedAt
        },
        thumbnailAssetId: thumbnail?.id ?? null,
        assetCount: originals.length
      };
    });
  }

  async getProduct(productId: string): Promise<ProductBundle | null> {
    return readBundle(this.#database, productId);
  }

  async updateProduct(
    productId: string,
    ownerUserId: string,
    expectedRevision: number,
    patch: {
      name?: string;
      shape?: "backpack" | "tote" | "generic";
      targetPlatform?: string;
      currency?: string;
      currentPriceMinor?: number | null;
      originalPriceMinor?: number | null;
      revision: number;
    }
  ): Promise<ProductStoreWriteResult> {
    return this.#database.$transaction(async (tx) => {
      const product = await tx.product.findUnique({
        where: { id: productId }
      });
      if (product === null) {
        return { kind: "not-found" };
      }
      if (product.ownerUserId !== ownerUserId) {
        return { kind: "forbidden" };
      }
      if (product.revision !== expectedRevision) {
        const bundle = await readBundle(tx as unknown as ProductDb, productId);
        return bundle === null
          ? { kind: "not-found" }
          : { kind: "conflict", bundle };
      }

      const updated = await tx.product.updateMany({
        where: {
          id: productId,
          ownerUserId,
          revision: expectedRevision
        },
        data: {
          ...(patch.name === undefined ? {} : { name: patch.name }),
          ...(patch.shape === undefined ? {} : { shape: patch.shape }),
          ...(patch.targetPlatform === undefined
            ? {}
            : { targetPlatform: patch.targetPlatform }),
          ...(patch.currency === undefined
            ? {}
            : { currency: patch.currency }),
          ...(patch.currentPriceMinor === undefined
            ? {}
            : {
                currentPriceMinor:
                  patch.currentPriceMinor === null
                    ? null
                    : BigInt(patch.currentPriceMinor)
              }),
          ...(patch.originalPriceMinor === undefined
            ? {}
            : {
                originalPriceMinor:
                  patch.originalPriceMinor === null
                    ? null
                    : BigInt(patch.originalPriceMinor)
              }),
          revision: patch.revision
        }
      });

      if (updated.count === 0) {
        const bundle = await readBundle(tx as unknown as ProductDb, productId);
        return bundle === null
          ? { kind: "not-found" }
          : { kind: "conflict", bundle };
      }

      const bundle = await readBundle(tx as unknown as ProductDb, productId);
      return bundle === null
        ? { kind: "not-found" }
        : { kind: "ok", bundle };
    });
  }

  async saveFacts(
    productId: string,
    ownerUserId: string,
    expectedRevision: number,
    facts: readonly import("@eco/core").NormalizedProductFact[],
    sync: import("@eco/core").ProductCoreSync
  ): Promise<ProductStoreWriteResult> {
    return this.#database.$transaction(async (tx) => {
      const product = await tx.product.findUnique({
        where: { id: productId }
      });
      if (product === null) {
        return { kind: "not-found" };
      }
      if (product.ownerUserId !== ownerUserId) {
        return { kind: "forbidden" };
      }
      if (product.revision !== expectedRevision) {
        const bundle = await readBundle(tx as unknown as ProductDb, productId);
        return bundle === null
          ? { kind: "not-found" }
          : { kind: "conflict", bundle };
      }

      const updated = await tx.product.updateMany({
        where: {
          id: productId,
          ownerUserId,
          revision: expectedRevision
        },
        data: {
          ...(sync.name === undefined ? {} : { name: sync.name }),
          ...(sync.shape === undefined ? {} : { shape: sync.shape }),
          ...(sync.targetPlatform === undefined
            ? {}
            : { targetPlatform: sync.targetPlatform }),
          ...(sync.currency === undefined ? {} : { currency: sync.currency }),
          ...(sync.currentPriceMinor === undefined
            ? {}
            : {
                currentPriceMinor:
                  sync.currentPriceMinor === null
                    ? null
                    : BigInt(sync.currentPriceMinor)
              }),
          ...(sync.originalPriceMinor === undefined
            ? {}
            : {
                originalPriceMinor:
                  sync.originalPriceMinor === null
                    ? null
                    : BigInt(sync.originalPriceMinor)
              }),
          revision: expectedRevision + 1
        }
      });

      if (updated.count === 0) {
        const bundle = await readBundle(tx as unknown as ProductDb, productId);
        return bundle === null
          ? { kind: "not-found" }
          : { kind: "conflict", bundle };
      }

      for (const fact of facts) {
        await tx.productFactValue.upsert({
          where: {
            productId_fieldKey: {
              productId,
              fieldKey: fact.fieldKey
            }
          },
          create: {
            productId,
            fieldKey: fact.fieldKey,
            valueJson: valueForJson(fact.value),
            sourceType: fact.sourceType,
            sourceRef: fact.sourceRef,
            confirmationStatus: fact.confirmationStatus,
            confirmedByUserId: fact.confirmedByUserId,
            confirmedAt: fact.confirmedAt
          },
          update: {
            valueJson: valueForJson(fact.value),
            sourceType: fact.sourceType,
            sourceRef: fact.sourceRef,
            confirmationStatus: fact.confirmationStatus,
            confirmedByUserId: fact.confirmedByUserId,
            confirmedAt: fact.confirmedAt
          }
        });
      }

      const bundle = await readBundle(tx as unknown as ProductDb, productId);
      return bundle === null
        ? { kind: "not-found" }
        : { kind: "ok", bundle };
    });
  }

  async setStatus(
    productId: string,
    status: "draft" | "ready" | "archived"
  ): Promise<void> {
    await this.#database.product.update({
      where: { id: productId },
      data: {
        status,
        ...(status === "archived" ? { archivedAt: new Date() } : {})
      }
    });
  }
}
