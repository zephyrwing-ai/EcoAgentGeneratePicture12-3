import { describe, expect, it } from "vitest";
import {
  canDownloadJob,
  formatPrice,
  formatWait,
  isTerminalJobStatus,
  jobPhaseIndex,
  jobProblemCopy,
  outputFailureCopy,
  versionReasonLabels
} from "./job-status.js";
import { succeededJobFixture, partialJobFixture } from "./job-test-fixture.js";

describe("job status presentation", () => {
  it("uses the operator-facing status and version labels", () => {
    expect(versionReasonLabels.initial).toBe("初次生成");
    expect(isTerminalJobStatus("partial")).toBe(true);
    expect(isTerminalJobStatus("saving")).toBe(false);
  });

  it("maps active and terminal statuses onto the five-stage timeline", () => {
    expect(jobPhaseIndex("queued")).toBe(0);
    expect(jobPhaseIndex("compositing")).toBe(3);
    expect(jobPhaseIndex("succeeded")).toBe(5);
    expect(jobPhaseIndex("cancelled")).toBe(-1);
  });

  it("enables whole-set download only for downloadable terminal results", () => {
    expect(canDownloadJob(succeededJobFixture())).toBe(true);
    expect(canDownloadJob(partialJobFixture())).toBe(true);
    expect(canDownloadJob({ ...succeededJobFixture(), status: "failed" })).toBe(false);
  });

  it("formats prices and queue waits in Chinese", () => {
    expect(formatPrice("CNY", 129)).toContain("129");
    expect(formatPrice("CNY", null)).toBe("未填写");
    expect(formatWait(45)).toBe("约 45 秒");
    expect(formatWait(120)).toBe("约 2 分钟");
  });

  it("keeps failure guidance actionable", () => {
    expect(outputFailureCopy("PROVIDER_RATE_LIMITED", undefined)).toContain("稍后重试");
    expect(outputFailureCopy(undefined, "图片合成中断。")).toContain("其他成功图片保持可用");
  });

  it("routes permission failures back to the owner history", () => {
    const copy = jobProblemCopy("FORBIDDEN", "job_01");

    expect(copy.title).toBe("无法查看这个任务");
    expect(copy.actionHref).toBe("/history");
  });
});
