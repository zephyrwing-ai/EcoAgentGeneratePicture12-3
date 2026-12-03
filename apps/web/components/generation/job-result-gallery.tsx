"use client";

import type { GenerationOutput } from "@eco/contracts";
import { useEffect, useRef, useState } from "react";
import type { ResolvedOutput } from "../../lib/job-view.js";
import {
  formatJobTimestamp,
  outputFailureCopy,
  slotDescription,
  slotLabel,
  versionReasonLabels
} from "../../lib/job-status.js";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CloseIcon,
  DownloadIcon,
  RetryIcon
} from "./icons.js";
import { SlotStatusBadge } from "./job-status-badge.js";

type ResultGalleryProps = {
  jobId: string;
  resolvedOutputs: ResolvedOutput[];
  onSelectVersion: (outputId: string, versionId: string) => void;
  onRetry?: (output: GenerationOutput) => void;
  retryingOutputId?: string | null;
};

function sortedVersions(output: GenerationOutput) {
  return [...output.versions].sort((left, right) => right.versionNo - left.versionNo);
}

function downloadName(slotKey: string, outputProfile: string, versionNo: number): string {
  return `ecoagent-${slotKey}-${outputProfile}-v${versionNo}.png`;
}

export function JobResultGallery({
  jobId,
  resolvedOutputs,
  onSelectVersion,
  onRetry,
  retryingOutputId
}: ResultGalleryProps) {
  const [previewOutputId, setPreviewOutputId] = useState<string | null>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  const previewable = resolvedOutputs.filter(
    ({ version }) => version?.state === "ready" && version.imageUrl !== null
  );
  const previewIndex = previewable.findIndex(
    ({ output }) => output.id === previewOutputId
  );
  const preview =
    previewIndex >= 0 ? previewable[previewIndex] : undefined;

  function closePreview(): void {
    setPreviewOutputId(null);
  }

  function movePreview(direction: -1 | 1): void {
    if (previewable.length < 2 || previewIndex < 0) {
      return;
    }

    const nextIndex =
      (previewIndex + direction + previewable.length) % previewable.length;
    setPreviewOutputId(previewable[nextIndex]?.output.id ?? null);
  }

  useEffect(() => {
    if (preview === undefined) {
      return;
    }

    returnFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();

    return () => {
      document.body.style.overflow = previousOverflow;
      returnFocusRef.current?.focus();
    };
  }, [preview]);

  function trapDialogFocus(event: React.KeyboardEvent<HTMLElement>): void {
    if (event.key === "Escape") {
      event.preventDefault();
      closePreview();
      return;
    }

    if (event.key === "ArrowLeft") {
      event.preventDefault();
      movePreview(-1);
      return;
    }

    if (event.key === "ArrowRight") {
      event.preventDefault();
      movePreview(1);
      return;
    }

    if (event.key !== "Tab" || dialogRef.current === null) {
      return;
    }

    const focusable = Array.from(
      dialogRef.current.querySelectorAll<HTMLElement>(
        "button:not([disabled]), a[href], select:not([disabled])"
      )
    );

    if (focusable.length === 0) {
      return;
    }

    const first = focusable[0];
    const last = focusable.at(-1);

    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }

  return (
    <div className="result-gallery-shell">
      <div className="result-grid" aria-label="四张套图结果">
        {resolvedOutputs.map(({ output, version, historical }) => {
          const ready = version?.state === "ready" && version.imageUrl !== null;
          const versions = sortedVersions(output);

          return (
            <article
              className={`result-card result-card-${output.status}`}
              key={output.id}
              data-output-id={output.id}
            >
              <div className="result-card-visual">
                {ready && version.imageUrl !== null ? (
                  <button
                    className="result-image-button"
                    type="button"
                    onClick={() => setPreviewOutputId(output.id)}
                    aria-label={`全屏预览${slotLabel(output.slotKey)}，版本 ${version.versionNo}`}
                  >
                    <img
                      src={version.imageUrl}
                      alt={`${slotLabel(output.slotKey)}最终图，版本 ${version.versionNo}`}
                      loading="lazy"
                    />
                    <span className="result-zoom-hint" aria-hidden="true">
                      全屏查看
                    </span>
                  </button>
                ) : (
                  <div
                    className={`result-placeholder ${
                      output.status === "failed" ? "is-failed" : "is-pending"
                    }`}
                  >
                    <span aria-hidden="true">
                      {String(output.position).padStart(2, "0")}
                    </span>
                    <strong>
                      {output.status === "failed" ? "等待重试" : "正在准备图片"}
                    </strong>
                    <p>
                      {output.status === "failed"
                        ? "成功图片保持可用"
                        : "完成后会自动出现在这里"}
                    </p>
                  </div>
                )}

                <span className="result-position" aria-hidden="true">
                  {String(output.position).padStart(2, "0")}
                </span>
                <SlotStatusBadge status={output.status} />
              </div>

              <div className="result-card-body">
                <div className="result-card-heading">
                  <div>
                    <p className="result-slot-key">{output.slotKey}</p>
                    <h3>{slotLabel(output.slotKey)}</h3>
                  </div>
                  {version !== undefined && historical ? (
                    <span className="history-chip">历史版本</span>
                  ) : null}
                </div>

                <p className="result-card-description">
                  {slotDescription(output.slotKey)}
                </p>

                {output.error !== null ? (
                  <p className="result-error-copy">
                    {outputFailureCopy(output.error.code, output.error.message)}
                  </p>
                ) : null}

                <div className="result-card-controls">
                  {versions.length > 0 ? (
                    <label className="version-select">
                      <span>版本</span>
                      <select
                        value={version?.id ?? ""}
                        onChange={(event) =>
                          onSelectVersion(output.id, event.target.value)
                        }
                        aria-label={`${slotLabel(output.slotKey)}版本`}
                      >
                        {versions.map((candidate) => (
                          <option value={candidate.id} key={candidate.id}>
                            v{candidate.versionNo} ·{" "}
                            {versionReasonLabels[candidate.reason]}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : null}

                  {version !== undefined ? (
                    <span className="version-time">
                      {formatJobTimestamp(version.createdAt)}
                    </span>
                  ) : null}
                </div>

                <div className="result-card-actions">
                  {ready && version.imageUrl !== null ? (
                    <a
                      className="text-action"
                      href={version.imageUrl}
                      download={downloadName(
                        output.slotKey,
                        "result",
                        version.versionNo
                      )}
                    >
                      <DownloadIcon />
                      下载原图
                    </a>
                  ) : null}

                  {output.status === "failed" && onRetry !== undefined ? (
                    <button
                      className="text-action retry-action"
                      type="button"
                      onClick={() => onRetry(output)}
                      disabled={retryingOutputId === output.id}
                    >
                      <RetryIcon />
                      {retryingOutputId === output.id ? "正在重试" : "重试此图"}
                    </button>
                  ) : null}
                </div>
              </div>
            </article>
          );
        })}
      </div>

      <LayerComparison resolvedOutputs={resolvedOutputs} />

      {preview !== undefined &&
      preview.version !== undefined &&
      preview.version.imageUrl !== null ? (
        <div
          className="lightbox-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              closePreview();
            }
          }}
        >
          <section
            className="lightbox-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="lightbox-title"
            ref={dialogRef}
            onKeyDown={trapDialogFocus}
          >
            <header className="lightbox-header">
              <div>
                <p className="workspace-eyebrow">
                  {String(preview.output.position).padStart(2, "0")} /{" "}
                  {String(previewable.length).padStart(2, "0")}
                </p>
                <h2 id="lightbox-title">{slotLabel(preview.output.slotKey)}</h2>
                <p>
                  v{preview.version.versionNo} ·{" "}
                  {versionReasonLabels[preview.version.reason]}
                </p>
              </div>

              <div className="lightbox-tools">
                <a
                  className="icon-action"
                  href={preview.version.imageUrl}
                  download={downloadName(
                    preview.output.slotKey,
                    "result",
                    preview.version.versionNo
                  )}
                  aria-label="下载当前图片"
                >
                  <DownloadIcon />
                </a>
                <button
                  className="icon-action"
                  type="button"
                  onClick={closePreview}
                  aria-label="关闭全屏预览"
                  ref={closeButtonRef}
                >
                  <CloseIcon />
                </button>
              </div>
            </header>

            <div className="lightbox-stage">
              <button
                className="lightbox-nav is-previous"
                type="button"
                onClick={() => movePreview(-1)}
                aria-label="上一张图片"
                disabled={previewable.length < 2}
              >
                <ArrowLeftIcon />
              </button>

              <img
                src={preview.version.imageUrl}
                alt={`${slotLabel(preview.output.slotKey)}全屏预览`}
              />

              <button
                className="lightbox-nav is-next"
                type="button"
                onClick={() => movePreview(1)}
                aria-label="下一张图片"
                disabled={previewable.length < 2}
              >
                <ArrowRightIcon />
              </button>
            </div>

            <footer className="lightbox-footer">
              <span>方向键切换图片</span>
              <span>
                {preview.version.width ?? "—"} × {preview.version.height ?? "—"}
              </span>
            </footer>
          </section>
        </div>
      ) : null}

      <span className="sr-only" aria-live="polite">
        {preview === undefined
          ? ""
          : `正在查看${slotLabel(preview.output.slotKey)}，版本 ${
              preview.version?.versionNo ?? ""
            }。`}
      </span>

      <span className="sr-only" data-job-id={jobId} />
    </div>
  );
}

function LayerComparison({ resolvedOutputs }: { resolvedOutputs: ResolvedOutput[] }) {
  const [selectedOutputId, setSelectedOutputId] = useState(
    resolvedOutputs[0]?.output.id ?? ""
  );
  const active =
    resolvedOutputs.find(({ output }) => output.id === selectedOutputId) ??
    resolvedOutputs[0];

  if (active === undefined) {
    return null;
  }

  const version = active.version;
  const layers = [
    {
      label: "参考图",
      caption: "任务冻结的商品照片",
      url: version?.layers.referenceUrl ?? null
    },
    {
      label: "透明主体",
      caption: "背景移除后的商品层",
      url: version?.layers.subjectUrl ?? null
    },
    {
      label: "场景层",
      caption: "共享光线与环境的氛围层",
      url: version?.layers.sceneUrl ?? null
    },
    {
      label: "最终图",
      caption: "文字、价格与规则合成结果",
      url: version?.imageUrl ?? null
    }
  ];

  return (
    <section className="layer-compare" aria-labelledby="layer-compare-title">
      <div className="layer-compare-heading">
        <div>
          <p className="workspace-eyebrow">Layer inspection</p>
          <h2 id="layer-compare-title">逐层核对商品</h2>
          <p>对照当前槽位的参考照片、透明主体、场景层和最终图片。</p>
        </div>

        <label className="layer-output-select">
          <span>对照槽位</span>
          <select
            value={active.output.id}
            onChange={(event) => setSelectedOutputId(event.target.value)}
          >
            {resolvedOutputs.map(({ output }) => (
              <option value={output.id} key={output.id}>
                {String(output.position).padStart(2, "0")} ·{" "}
                {slotLabel(output.slotKey)}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="layer-grid">
        {layers.map((layer) => (
          <figure className="layer-card" key={layer.label}>
            <div className="layer-frame">
              {layer.url !== null ? (
                <img
                  src={layer.url}
                  alt={`${slotLabel(active.output.slotKey)}${layer.label}`}
                  loading="lazy"
                />
              ) : (
                <span className="layer-empty">当前版本没有这一层</span>
              )}
            </div>
            <figcaption>
              <strong>{layer.label}</strong>
              <span>{layer.caption}</span>
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}
