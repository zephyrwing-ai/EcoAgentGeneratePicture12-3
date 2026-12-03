import {
  PRODUCT_FIELD_DEFINITION_BY_KEY,
  type AuthUser,
  type ProductDetail,
  type ProductList,
  type ProductStatus,
  type ProductSummary,
  type SaveProductFactsRequest,
  type UpdateProductRequest
} from "@eco/contracts";
import {
  ProductFactValidationError,
  computeReadiness,
  normalizeProductFacts,
  syncCoreFromFacts,
  toProductDetail,
  toProductSummary,
  type ProductBundle,
  type ProductStore
} from "./facts.js";

export class ProductAccessError extends Error {
  readonly code: "FORBIDDEN" | "NOT_FOUND" | "CONFLICT";

  constructor(code: "FORBIDDEN" | "NOT_FOUND" | "CONFLICT", message: string) {
    super(message);
    this.name = "ProductAccessError";
    this.code = code;
  }
}

export type ProductAudit = (event: {
  actorUserId: string;
  action: string;
  targetType: "product";
  targetId: string;
  result: "success" | "failure";
}) => Promise<void>;

export class ProductService {
  readonly #store: ProductStore;
  readonly #audit: ProductAudit | undefined;

  constructor(store: ProductStore, audit?: ProductAudit) {
    this.#store = store;
    this.#audit = audit;
  }

  async create(actor: AuthUser): Promise<ProductDetail> {
    const bundle = await this.#store.createProduct(actor.id);
    return toProductDetail(bundle);
  }

  async list(actor: AuthUser): Promise<ProductList> {
    const records = await this.#store.listProducts(actor.id);
    return {
      products: records.map(toProductSummary)
    };
  }

  async get(actor: AuthUser, productId: string): Promise<ProductDetail> {
    const bundle = await this.#getAuthorizedBundle(actor, productId, "read");
    return toProductDetail(bundle);
  }

  async update(
    actor: AuthUser,
    productId: string,
    request: UpdateProductRequest
  ): Promise<ProductDetail> {
    const bundle = await this.#store.getProduct(productId);
    if (bundle === null) {
      throw new ProductAccessError("NOT_FOUND", "商品不存在");
    }
    if (bundle.product.ownerUserId !== actor.id) {
      throw new ProductAccessError("FORBIDDEN", "只能修改本人商品");
    }

    const result = await this.#store.updateProduct(
      productId,
      actor.id,
      request.revision,
      {
        ...(request.name === undefined ? {} : { name: request.name }),
        ...(request.shape === undefined ? {} : { shape: request.shape }),
        ...(request.targetPlatform === undefined
          ? {}
          : { targetPlatform: request.targetPlatform }),
        ...(request.currency === undefined
          ? {}
          : { currency: request.currency.toUpperCase() }),
        revision: request.revision + 1
      }
    );

    return this.#handleWriteResult(result);
  }

  async saveFacts(
    actor: AuthUser,
    productId: string,
    request: SaveProductFactsRequest
  ): Promise<ProductDetail> {
    const bundle = await this.#store.getProduct(productId);
    if (bundle === null) {
      throw new ProductAccessError("NOT_FOUND", "商品不存在");
    }
    if (bundle.product.ownerUserId !== actor.id) {
      throw new ProductAccessError("FORBIDDEN", "只能修改本人商品");
    }

    const now = new Date();
    const facts = normalizeProductFacts(request.facts, actor.id, now);
    const expectedRevision = request.revision ?? bundle.product.revision;
    const sync = syncCoreFromFacts(facts);
    const result = await this.#store.saveFacts(
      productId,
      actor.id,
      expectedRevision,
      facts,
      sync
    );
    const detail = await this.#handleWriteResult(result);
    const ready = detail.readiness.ready;
    const nextStatus = ready ? "ready" : "draft";
    if (detail.status !== nextStatus && detail.status !== "archived") {
      await this.#store.setStatus(productId, nextStatus);
      return { ...detail, status: nextStatus };
    }
    return detail;
  }

  async refreshStatus(productId: string): Promise<ProductStatus> {
    const bundle = await this.#store.getProduct(productId);
    if (bundle === null) {
      throw new ProductAccessError("NOT_FOUND", "商品不存在");
    }
    const readiness = computeReadiness(
      bundle.product,
      bundle.facts,
      bundle.assets
    );
    const status = readiness.ready ? "ready" : "draft";
    if (bundle.product.status !== status) {
      await this.#store.setStatus(productId, status);
    }
    return status;
  }

  async refuseInvalidField(error: unknown): Promise<never> {
    if (error instanceof ProductFactValidationError) {
      throw error;
    }
    throw error;
  }

  async #getAuthorizedBundle(
    actor: AuthUser,
    productId: string,
    action: "read" | "write"
  ): Promise<ProductBundle> {
    const bundle = await this.#store.getProduct(productId);
    if (bundle === null) {
      throw new ProductAccessError("NOT_FOUND", "商品不存在");
    }

    const owner = bundle.product.ownerUserId === actor.id;
    if (!owner && actor.role !== "admin") {
      throw new ProductAccessError("FORBIDDEN", "无法访问其他用户的商品");
    }
    if (!owner && action === "read" && this.#audit !== undefined) {
      await this.#audit({
        actorUserId: actor.id,
        action: "admin.product_viewed",
        targetType: "product",
        targetId: productId,
        result: "success"
      });
    }

    return bundle;
  }

  async #handleWriteResult(
    result: Awaited<ReturnType<ProductStore["saveFacts"]>>
  ): Promise<ProductDetail> {
    if (result.kind === "not-found") {
      throw new ProductAccessError("NOT_FOUND", "商品不存在");
    }
    if (result.kind === "forbidden") {
      throw new ProductAccessError("FORBIDDEN", "只能修改本人商品");
    }
    if (result.kind === "conflict") {
      const readiness = computeReadiness(
        result.bundle.product,
        result.bundle.facts,
        result.bundle.assets
      );
      throw new ProductAccessError(
        "CONFLICT",
        `商品已更新到修订 ${result.bundle.product.revision}；当前草稿仍有 ${readiness.missing.length} 项未完成`
      );
    }

    return toProductDetail(result.bundle);
  }
}

export function fieldDefinition(fieldKey: keyof typeof PRODUCT_FIELD_DEFINITION_BY_KEY) {
  return PRODUCT_FIELD_DEFINITION_BY_KEY[fieldKey];
}

export function summarizeProducts(products: ProductSummary[]): {
  total: number;
  ready: number;
  draft: number;
} {
  return {
    total: products.length,
    ready: products.filter((product) => product.status === "ready").length,
    draft: products.filter((product) => product.status === "draft").length
  };
}
