import { describe, expect, it } from "vitest";
import {
  componentLabels,
  formatCheckedAt,
  formatLatency,
  overallLabels
} from "./status.js";

describe("status presentation", () => {
  it("uses explicit operator-facing labels", () => {
    expect(overallLabels.ok).toBe("全部正常");
    expect(componentLabels.down).toBe("不可用");
  });

  it("formats short and long latencies", () => {
    expect(formatLatency(42)).toBe("42 ms");
    expect(formatLatency(1_250)).toBe("1.3 s");
  });

  it("formats checks in the configured timezone", () => {
    expect(formatCheckedAt("2026-12-03T09:00:00.000Z")).toBe("17:00:00");
  });
});
