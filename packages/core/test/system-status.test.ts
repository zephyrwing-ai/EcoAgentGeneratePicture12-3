import { describe, expect, it } from "vitest";
import { SystemStatusService } from "../src/index.js";

const version = "test";

describe("SystemStatusService", () => {
  it("reports readiness from core dependencies", async () => {
    const service = new SystemStatusService({
      version,
      probes: {
        postgres: async () => ({ state: "up" }),
        objectStorage: async () => ({ state: "up" }),
        worker: async () => ({ state: "down", detail: "stale" })
      }
    });

    const readiness = await service.readiness("req_12345678");

    expect(readiness.ready).toBe(true);
    expect(readiness.components.worker.state).toBe("down");
  });

  it("turns a rejected probe into a down component", async () => {
    const service = new SystemStatusService({
      version,
      probes: {
        postgres: async () => {
          throw new Error("database unavailable");
        },
        objectStorage: async () => ({ state: "up" }),
        worker: async () => ({ state: "up" })
      }
    });

    const status = await service.inspect("req_12345678");

    expect(status.status).toBe("down");
    expect(status.components.postgres.detail).toBe("database unavailable");
  });

  it("times out a probe that never settles", async () => {
    const service = new SystemStatusService({
      version,
      probeTimeoutMs: 10,
      probes: {
        postgres: async () => new Promise(() => undefined),
        objectStorage: async () => ({ state: "up" }),
        worker: async () => ({ state: "up" })
      }
    });

    const status = await service.inspect("req_12345678");

    expect(status.components.postgres.state).toBe("down");
    expect(status.components.postgres.detail).toContain("exceeded");
  });
});
