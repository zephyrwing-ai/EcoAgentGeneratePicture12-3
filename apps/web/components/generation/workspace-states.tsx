import type { GenerationApiProblem } from "../../lib/generation-api.js";
import { jobProblemCopy } from "../../lib/job-status.js";
import { WorkspaceHeader } from "./workspace-header.js";

export function WorkspaceLoading({ jobId }: { jobId: string }) {
  return (
    <main className="workspace-page workspace-loading" aria-busy="true">
      <WorkspaceHeader />

      <header className="workspace-hero">
        <div>
          <p className="workspace-eyebrow">Result workspace</p>
          <div className="workspace-title-line">
            <h1>任务 {jobId}</h1>
            <span className="job-state" data-tone="active">
              <span className="job-state-dot" aria-hidden="true" />
              正在读取
            </span>
          </div>
          <p className="workspace-lede">正在恢复任务阶段、图片版本和可下载结果。</p>
        </div>
      </header>

      <section className="job-progress-card loading-card" aria-label="任务加载中">
        <span className="loading-rule" aria-hidden="true" />
        <div>
          <strong>正在恢复任务状态</strong>
          <p>页面会读取已保存的阶段与槽位，随后只为发生变化的进度刷新内容。</p>
        </div>
      </section>

      <div className="result-grid" aria-hidden="true">
        {Array.from({ length: 4 }, (_, index) => (
          <div className="result-card result-card-skeleton" key={index}>
            <div className="result-skeleton-visual" />
            <div className="result-skeleton-line" />
            <div className="result-skeleton-line short" />
          </div>
        ))}
      </div>
    </main>
  );
}

export function WorkspaceProblem({
  jobId,
  problem,
  onReload
}: {
  jobId: string;
  problem: GenerationApiProblem;
  onReload: () => void;
}) {
  const copy = jobProblemCopy(problem.code, jobId, problem.message);
  const canReload = problem.code !== "FORBIDDEN" && problem.code !== "NOT_FOUND";

  return (
    <main className="workspace-page">
      <WorkspaceHeader />

      <section className="workspace-problem-card" aria-labelledby="workspace-problem-title">
        <p className="workspace-eyebrow">{copy.eyebrow}</p>
        <h1 id="workspace-problem-title">{copy.title}</h1>
        <p>{copy.description}</p>

        <div className="workspace-problem-actions">
          <a className="primary-action" href={copy.actionHref}>
            {copy.actionLabel}
          </a>
          {canReload ? (
            <button className="secondary-action" type="button" onClick={onReload}>
              重新加载
            </button>
          ) : null}
        </div>

        <footer>
          <span>任务 {jobId}</span>
          <span>请求编号 {problem.requestId}</span>
        </footer>
      </section>
    </main>
  );
}
