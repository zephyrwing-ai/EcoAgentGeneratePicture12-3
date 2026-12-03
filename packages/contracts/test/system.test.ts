import { describe, expect, it } from "vitest";
import {
  deriveOverallState,
  isValidRequestId,
  systemStatusSchema,
  type SystemComponents
} from "../src/index.js";

const checkedAt = "2026-12-03T17:00:00+08:00";

const up = {
  state: "up" as const,
  checkedAt,
  latencyMs: 1
};

describe("system contracts", () => {
  it("accepts a complete healthy status", () => {
    const components: SystemComponents = {
      postgres: up,
      objectStorage: up,
      worker: up
    };

    expect(
      systemStatusSchema.parse({
        status: "ok",
        service: "api",
        version: "dev",
        startedAt: checkedAt,
        checkedAt,
        components,
        requestId: "req_12345678"
      }).status
    ).toBe("ok");
  });

  it("treats a missing worker as degraded without blocking readiness", () => {
    expect(
      deriveOverallState({
        postgres: up,
        objectStorage: up,
        worker: { ...up, state: "down" }
      })
    ).toBe("degraded");
  });

  it("treats a down core dependency as down", () => {
    expect(
      deriveOverallState({
        postgres: { ...up, state: "down" },
        objectStorage: up,
        worker: up
      })
    ).toBe("down");
  });

  it("rejects malformed request identifiers", () => {
    expect(isValidRequestId("short")).toBe(false);
    expect(isValidRequestId("req_12345678")).toBe(true);
  });
});
