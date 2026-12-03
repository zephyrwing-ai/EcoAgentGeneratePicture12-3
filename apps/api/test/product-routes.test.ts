import { afterEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import type { ProductDetail } from "@eco/contracts";
import { SystemStatusService } from "@eco/core";
import { buildApiApp } from "../src/app.js";
import type { ProductRouteDependencies } from "../src/product-routes.js";
import type { AuthContext } from "../src/auth.js";

let app: FastifyInstance | undefined;

const product: ProductDetail = {
  id: "00000000-0000-4000-8000-000000000001",
  name: "",
  shape: "generic",
  status: "draft",
  revision: 1,
  currency: "CNY",
  currentPriceMinor: null,
  originalPriceMinor: null,
  targetPlatform: "douyin",
  facts: [],
  assets: [],
  readiness: {
    ready: false,
    missing: ["name", "shape", "frontAsset"]
  },
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString()
};

function context(): AuthContext {
  return {
    user: {
      id: "00000000-0000-4000-8000-000000000002",
      username: "admin",
      displayName: "管理员",
      role: "admin",
      status: "active",
      mustChangePassword: false
    },
    session: {
      id: "00000000-0000-4000-8000-000000000003",
      userId: "00000000-0000-4000-8000-000000000002",
      tokenHash: "token",
      csrfTokenHash: "csrf",
      createdAt: new Date(),
      lastSeenAt: new Date(),
      expiresAt: new Date(Date.now() + 60_000),
      revokedAt: null,
      user: {
        id: "00000000-0000-4000-8000-000000000002",
        username: "admin",
        displayName: "管理员",
        passwordHash: "hash",
        role: "admin",
        status: "active",
        mustChangePassword: false,
        passwordExpiresAt: null,
        createdAt: new Date(),
        updatedAt: new Date()
      }
    },
    csrfToken: "csrf-token-value"
  };
}

function dependencies(): ProductRouteDependencies {
  const productService = {
    create: vi.fn(async () => product),
    list: vi.fn(async () => ({ products: [] })),
    get: vi.fn(async () => product),
    update: vi.fn(async () => product),
    saveFacts: vi.fn(async () => ({
      ...product,
      revision: 2,
      name: "12L 通勤保温包",
      facts: [
        {
          fieldKey: "name" as const,
          group: "basic" as const,
          label: "商品名称",
          value: "12L 通勤保温包",
          sourceType: "user" as const,
          sourceRef: null,
          confirmationStatus: "confirmed" as const,
          confirmedByUserId: context().user.id,
          confirmedAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        }
      ]
    }))
  };
  const authService = {
    authenticate: vi.fn(async () => context()),
    assertSameOrigin: vi.fn(),
    assertCsrf: vi.fn()
  };

  return {
    authService: authService as unknown as ProductRouteDependencies["authService"],
    authStore: {} as ProductRouteDependencies["authStore"],
    productService:
      productService as unknown as ProductRouteDependencies["productService"],
    productStore: {} as ProductRouteDependencies["productStore"],
    assetStore: {} as ProductRouteDependencies["assetStore"],
    voiceStore: {} as ProductRouteDependencies["voiceStore"],
    storage: {} as ProductRouteDependencies["storage"],
    providerGateway: {} as ProductRouteDependencies["providerGateway"]
  };
}

afterEach(async () => {
  await app?.close();
  app = undefined;
});

describe("product routes", () => {
  it("creates a draft for the authenticated user", async () => {
    const deps = dependencies();
    const statusService = new SystemStatusService({
      version: "test",
      startedAt: new Date().toISOString(),
      probes: {
        postgres: async () => ({ state: "up" }),
        objectStorage: async () => ({ state: "up" }),
        worker: async () => ({ state: "up" })
      }
    });
    app = buildApiApp({
      version: "test",
      nodeEnv: "test",
      logLevel: "silent",
      statusService,
      productDependencies: deps,
      logger: false
    });

    const response = await app.inject({
      method: "POST",
      url: "/api/products"
    });

    expect(response.statusCode).toBe(201);
    expect(response.headers.etag).toBe('"1"');
    expect(deps.productService.create).toHaveBeenCalledOnce();
  });

  it("saves facts with an explicit revision", async () => {
    const deps = dependencies();
    const statusService = new SystemStatusService({
      version: "test",
      startedAt: new Date().toISOString(),
      probes: {
        postgres: async () => ({ state: "up" }),
        objectStorage: async () => ({ state: "up" }),
        worker: async () => ({ state: "up" })
      }
    });
    app = buildApiApp({
      version: "test",
      nodeEnv: "test",
      logLevel: "silent",
      statusService,
      productDependencies: deps,
      logger: false
    });

    const response = await app.inject({
      method: "PUT",
      url: `/api/products/${product.id}/facts`,
      payload: {
        revision: 1,
        facts: [
          {
            fieldKey: "name",
            value: "12L 通勤保温包",
            confirmationStatus: "confirmed"
          }
        ]
      }
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers.etag).toBe('"2"');
    expect(deps.productService.saveFacts).toHaveBeenCalledWith(
      expect.anything(),
      product.id,
      expect.objectContaining({ revision: 1 })
    );
  });
});
