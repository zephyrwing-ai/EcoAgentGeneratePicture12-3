import type { ReactNode } from "react";

export function WorkspaceHeader({ action }: { action?: ReactNode }) {
  return (
    <header className="workspace-topbar">
      <a className="wordmark" href="/" aria-label="EcoAgent 首页">
        <span className="wordmark-mark" aria-hidden="true">
          EA
        </span>
        <span>EcoAgent</span>
      </a>

      <div className="workspace-topbar-right">
        <span className="workspace-context">生成任务</span>
        {action}
      </div>
    </header>
  );
}
