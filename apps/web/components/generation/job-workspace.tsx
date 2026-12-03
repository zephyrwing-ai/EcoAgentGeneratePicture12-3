"use client";

import type { GenerationJobWorkspace, GenerationOutput } from "@eco/contracts";
import { useState } from "react";
import type { GenerationApiProblem } from "../../lib/generation-api";
import {
  canDownloadJob,
  formatDuration,
  formatJobTimestamp,
  jobStatusLabels,
  outputFailureCopy,
  readyOutputCount
} from "../../lib/job-status";
import { resolveOutputs } from "../../lib/job-view";
import { DownloadIcon } from "./icons";
import { JobDetailsRail } from "./job-details-rail";
import { JobProgress } from "./job-progress";
import { JobResultGallery } from "./job-result-gallery";
import { JobStatusBadge } from "./job-status-badge";
import { WorkspaceHeader } from "./workspace-header";

export type JobWorkspaceProps = {
  job: GenerationJobWorkspace;
  refreshError?: GenerationApiProblem | null | undefined;
  onReload?: (() => void) | undefined;
  onRetryOutput?: ((output: GenerationOutput) => void) | undefined;
  retryingOutputId?: string | null | undefined;
};

export function JobWorkspace({
  job,
  refreshError,
  onReload,
  onRetryOutput,
  retryingOutputId
}: JobWorkspaceProps) {
  const [selectedVersions, setSelectedVersions] = useState<Record<string, string>>(
    {}
  );
  const resolvedOutputs = resolveOutputs(job, selectedVersions);
  const readyCount = readyOutputCount(job);
  const downloadable = canDownloadJob(job);
  const duration = formatDuration(job.createdAt, job.finishedAt);

  function selectVersion(outputId: string, versionId: string): void {
    setSelectedVersions((current) => ({
      ...current,
      [outputId]: versionId
    }));
  }

  return (
    <main className="workspace-page">
      <WorkspaceHeader
        action={
          <a className="quiet-action" href="/history">
            历史记录
          </a>
        }
      />

      <header className="workspace-hero">
        <div className="workspace-hero-copy">
          <p className="workspace-eyebrow">Result workspace</p>
          <div className="workspace-title-line">
            <h1>
              任务 <span>{job.id}</span>
            </h1>
            <JobStatusBadge status={job.status} />
          </div>
          <p className="workspace-lede">
            {jobStatusLabels[job.status]}，{readyCount} 张图片已保存
            {duration === null ? "" : `，本次用时 ${duration}`}。
          </p>
          <div className="workspace-meta">
            <span>创建 {formatJobTimestamp(job.createdAt)}</span>
            <span>{job.outputs.length} 个输出槽位</span>
            <span>{job.prompt.source === "user_edit" ? "提示词已编辑" : "提示词已规划"}</span>
          </div>
        </div>

        <div className="workspace-actions">
          {downloadable ? (
            <a
              className="primary-action"
              href={`/api/generation-jobs/${encodeURIComponent(job.id)}/download`}
            >
              <DownloadIcon />
              下载整套
            </a>
          ) : (
            <span className="primary-action is-disabled" aria-disabled="true">
              <DownloadIcon />
              暂无可下载结果
            </span>
          )}
          <a className="secondary-action" href="/history">
            返回历史记录
          </a>
        </div>
      </header>

      {refreshError !== null && refreshError !== undefined ? (
        <div className="refresh-warning" role="alert">
          <div>
            <strong>自动刷新没有完成</strong>
            <p>{refreshError.message} 页面保留最近一次成功读取的任务状态。</p>
          </div>
          {onReload !== undefined ? (
            <button className="text-action" type="button" onClick={onReload}>
              重新加载
            </button>
          ) : null}
        </div>
      ) : null}

      <JobProgress job={job} />

      {job.status === "partial" ? (
        <section className="job-outcome-banner" data-tone="warning">
          <div>
            <p className="workspace-eyebrow">Partial delivery</p>
            <h2>部分完成</h2>
            <p>
              {readyCount} 张图片已经保存并可下载，另有{" "}
              {job.outputs.length - readyCount} 个槽位保留了失败原因。
            </p>
          </div>
          <span className="outcome-count">{readyCount}/{job.outputs.length}</span>
        </section>
      ) : null}

      {job.status === "failed" ? (
        <section className="job-outcome-banner" data-tone="danger" role="alert">
          <div>
            <p className="workspace-eyebrow">Generation stopped</p>
            <h2>生成失败</h2>
            <p>
              {job.error === null
                ? "四个槽位都没有生成成功。可以查看任务快照并重新生成。"
                : outputFailureCopy(job.error.code, job.error.message)}
            </p>
          </div>
          <span className="outcome-count">0/{job.outputs.length}</span>
        </section>
      ) : null}

      {job.status === "cancelled" ? (
        <section className="job-outcome-banner" data-tone="neutral">
          <div>
            <p className="workspace-eyebrow">Generation cancelled</p>
            <h2>任务已取消</h2>
            <p>商品资料与提示词快照仍然保留，可以基于现有资料重新生成。</p>
          </div>
          <span className="outcome-count">已停止</span>
        </section>
      ) : null}

      <div className="workspace-layout">
        <section className="workspace-main" aria-labelledby="result-gallery-title">
          <div className="workspace-section-heading">
            <div>
              <p className="workspace-eyebrow">Four-slot suite</p>
              <h2 id="result-gallery-title">四图结果</h2>
              <p>选择任一版本查看，成功图片可以逐张下载。</p>
            </div>
            <div className="result-summary">
              <span>{readyCount} 张可用</span>
              <span>{job.outputs.filter((output) => output.status === "failed").length} 个失败</span>
            </div>
          </div>

          <JobResultGallery
            resolvedOutputs={resolvedOutputs}
            onSelectVersion={selectVersion}
            onRetry={onRetryOutput}
            retryingOutputId={retryingOutputId}
          />
        </section>

        <JobDetailsRail
          job={job}
          selectedVersions={selectedVersions}
          onSelectVersion={selectVersion}
        />
      </div>

      <footer className="workspace-footer">
        <span>EcoAgent 结果工作台</span>
        <span>
          任务编号 <code>{job.id}</code>
        </span>
      </footer>
    </main>
  );
}
