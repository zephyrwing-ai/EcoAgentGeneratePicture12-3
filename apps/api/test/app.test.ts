import { afterEach, describe, expect, it } from "vitest";
import { SystemStatusService } from "@eco/core";
import type { FastifyInstance } from "fastify";
import { buildApiApp } from "../src/app.js";

let app: FastifyInstance | undefined;

function createApp(input?: {
  postgres?: "up" | "down";
  objectStorage?: "up" | "down";
  worker?: "up" | "down";
}): FastifyInstance {
  const service = new SystemStatusService({
    version: "test",
    startedAt: "2026-12-03T17:00:00+08:00",
    probes: {
      postgres: async () => ({ state: input?.postgres ?? "up" }),
      objectStorage: async () => ({ state: input?.objectStorage ?? "up" }),
      worker: async () => ({ state: input?.worker ?? "up" })
    }
  });

  app = buildApiApp({
    version: "test",
    nodeEnv: "test",
    logLevel: "silent",
    statusService: service,
    logger: false
  });

  return app;
}

afterEach(async () => {
  await app?.close();
  app = undefined;
});

describe("API foundation", () => {
  it("serves a live health response with security and request headers", async () => {
    const response = await createApp().inject({
      method: "GET",
      url: "/api/health/live",
      headers: {
        "x-request-id": "req_external_1234"
      }
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers["x-request-id"]).toBe("req_external_1234");
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.headers["content-security-policy"]).toContain("default-src 'none'");
    expect(response.json()).toMatchObject({
      status: "ok",
      service: "api",
      requestId: "req_external_1234"
    });
  });

  it("returns 503 when a core dependency is unavailable", async () => {
    const response = await createApp({ objectStorage: "down" }).inject({
      method: "GET",
      url: "/api/health/ready"
    });

    expect(response.statusCode).toBe(503);
    expect(response.json()).toMatchObject({
      ready: false,
      components: {
        objectStorage: {
          state: "down"
        }
      }
    });
  });

  it("keeps readiness true when only the worker is stale", async () => {
    const response = await createApp({ worker: "down" }).inject({
      method: "GET",
      url: "/api/health/ready"
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      ready: true,
      components: {
        worker: {
          state: "down"
        }
      }
    });
  });

  it("returns the standard error envelope for unknown routes", async () => {
    const response = await createApp().inject({
      method: "GET",
      url: "/api/missing"
    });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toMatchObject({
      error: {
        code: "NOT_FOUND",
        requestId: expect.any(String)
      }
    });
  });
});
