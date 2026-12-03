"use client";

import { useEffect, useState } from "react";
import {
  systemStatusSchema,
  type ComponentState,
  type SystemStatus
} from "@eco/contracts";
import {
  componentLabels,
  formatCheckedAt,
  formatLatency,
  overallLabels
} from "../lib/status";

type StatusView =
  | { phase: "loading" }
  | { phase: "ready"; data: SystemStatus }
  | { phase: "error"; message: string };

const componentOrder = [
  ["postgres", "PostgreSQL"],
  ["objectStorage", "MinIO"],
  ["worker", "Worker"]
] as const;

function StatusBadge({ state }: { state: ComponentState }) {
  return (
    <span className={`status-badge status-${state}`}>
      <span aria-hidden="true" />
      {componentLabels[state]}
    </span>
  );
}

export function SystemStatusPanel() {
  const [view, setView] = useState<StatusView>({ phase: "loading" });
  const [refreshToken, setRefreshToken] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function load(): Promise<void> {
      try {
        const response = await fetch("/api/system/status", {
          cache: "no-store",
          headers: {
            Accept: "application/json"
          },
          signal: controller.signal
        });
        const payload: unknown = await response.json();

        if (!response.ok) {
          setView({
            phase: "error",
            message: "运行状态接口暂不可用，请检查 API 容器。"
          });
          return;
        }

        const parsed = systemStatusSchema.safeParse(payload);

        if (!parsed.success) {
          setView({
            phase: "error",
            message: "运行状态响应不符合契约。"
          });
          return;
        }

        setView({ phase: "ready", data: parsed.data });
      } catch (error) {
        if (controller.signal.aborted) {
          return;
        }

        setView({
          phase: "error",
          message: error instanceof Error ? error.message : "无法连接运行状态接口。"
        });
      }
    }

    void load();
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void load();
      }
    }, 10_000);

    function handleVisibility(): void {
      if (document.visibilityState === "visible") {
        void load();
      }
    }

    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      controller.abort();
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [refreshToken]);

  if (view.phase === "loading") {
    return (
      <div className="status-panel status-panel-loading" aria-live="polite">
        <span className="loading-rule" aria-hidden="true" />
        <div>
          <strong>正在读取运行状态</strong>
          <p>API、数据库、对象存储与 Worker 心跳正在汇总。</p>
        </div>
      </div>
    );
  }

  if (view.phase === "error") {
    return (
      <div className="status-panel status-panel-error" role="alert">
        <div>
          <strong>连接未建立</strong>
          <p>{view.message}</p>
        </div>
        <button type="button" onClick={() => setRefreshToken((value) => value + 1)}>
          重新检查
        </button>
      </div>
    );
  }

  const { data } = view;

  return (
    <div
      className={`status-panel tone-${data.status}`}
      role="status"
      aria-live="polite"
    >
      <div className="status-summary">
        <div>
          <span className="status-kicker">当前状态</span>
          <strong>{overallLabels[data.status]}</strong>
        </div>
        <div className="status-meta">
          <span>v{data.version}</span>
          <span>{formatCheckedAt(data.checkedAt)}</span>
        </div>
      </div>

      <div className="component-grid">
        {componentOrder.map(([key, label]) => {
          const component = data.components[key];

          return (
            <article className="component-card" key={key}>
              <header>
                <span>{label}</span>
                <StatusBadge state={component.state} />
              </header>
              <strong>{formatLatency(component.latencyMs)}</strong>
              <p>{component.detail ?? "检查完成，无附加说明。"}</p>
            </article>
          );
        })}
      </div>

      <footer className="status-footer">
        <span>Request ID</span>
        <code>{data.requestId}</code>
      </footer>
    </div>
  );
}
