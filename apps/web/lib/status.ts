import type { ComponentState, OverallState } from "@eco/contracts";

export const overallLabels: Readonly<Record<OverallState, string>> = {
  ok: "全部正常",
  degraded: "部分降级",
  down: "核心异常"
};

export const componentLabels: Readonly<Record<ComponentState, string>> = {
  up: "正常",
  degraded: "降级",
  down: "不可用"
};

export function formatLatency(latencyMs: number): string {
  if (latencyMs < 1_000) {
    return `${latencyMs} ms`;
  }

  return `${(latencyMs / 1_000).toFixed(1)} s`;
}

export function formatCheckedAt(isoTimestamp: string, timeZone = "Asia/Shanghai"): string {
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  }).format(new Date(isoTimestamp));
}
