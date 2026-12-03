"use client";

import type { GenerationJobWorkspace } from "@eco/contracts";
import {
  formatDuration,
  formatJobTimestamp,
  formatPrice,
  outputProfileLabels,
  promptSourceLabels,
  slotLabel,
  templateLabels,
  versionReasonLabels
} from "../../lib/job-status.js";
import { buildVersionLedger } from "../../lib/job-view.js";

type JobDetailsRailProps = {
  job: GenerationJobWorkspace;
  selectedVersions: Readonly<Record<string, string>>;
  onSelectVersion: (outputId: string, versionId: string) => void;
};

export function JobDetailsRail({
  job,
  selectedVersions,
  onSelectVersion
}: JobDetailsRailProps) {
  const factGroups = new Map<string, typeof job.facts>();

  for (const fact of job.facts) {
    const group = factGroups.get(fact.group) ?? [];
    group.push(fact);
    factGroups.set(fact.group, group);
  }

  const duration = formatDuration(job.createdAt, job.finishedAt);

  return (
    <aside className="workspace-rail" aria-label="任务资料与版本记录">
      <section className="rail-card" aria-labelledby="snapshot-title">
        <div className="rail-card-heading">
          <p className="workspace-eyebrow">Frozen snapshot</p>
          <h2 id="snapshot-title">任务快照</h2>
        </div>

        <dl className="job-meta-grid">
          <div>
            <dt>形态</dt>
            <dd>{templateLabels[job.templateKey]}</dd>
          </div>
          <div>
            <dt>输出</dt>
            <dd>{outputProfileLabels[job.outputProfile]}</dd>
          </div>
          <div>
            <dt>创建</dt>
            <dd>{formatJobTimestamp(job.createdAt)}</dd>
          </div>
          <div>
            <dt>耗时</dt>
            <dd>{duration ?? "生成中"}</dd>
          </div>
        </dl>

        <div className="fact-groups">
          {Array.from(factGroups.entries()).map(([group, facts]) => (
            <section className="fact-group" key={group}>
              <h3>{group}</h3>
              <dl>
                {facts.map((fact) => (
                  <div key={`${fact.group}-${fact.label}`}>
                    <dt>
                      {fact.label}
                      <span className="fact-source">
                        {fact.confirmed ? "已确认" : fact.source}
                      </span>
                    </dt>
                    <dd>{fact.value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>

        {job.price !== null ? (
          <section className="price-snapshot" aria-labelledby="price-snapshot-title">
            <div>
              <p className="workspace-eyebrow">Price presentation</p>
              <h3 id="price-snapshot-title">
                {job.price.enabled ? "价格显示已开启" : "价格显示已关闭"}
              </h3>
            </div>
            {job.price.enabled ? (
              <div className="price-value">
                <strong>{formatPrice(job.price.currency, job.price.amount)}</strong>
                {job.price.originalAmount !== null ? (
                  <del>
                    {formatPrice(job.price.currency, job.price.originalAmount)}
                  </del>
                ) : null}
              </div>
            ) : null}
            {job.price.targetSlotKeys.length > 0 ? (
              <p>
                目标槽位：
                {job.price.targetSlotKeys.map(slotLabel).join("、")}
              </p>
            ) : null}
          </section>
        ) : null}

        <details className="prompt-snapshot">
          <summary>
            <span>
              <span className="workspace-eyebrow">Prompt snapshot</span>
              提示词 v{job.prompt.versionNo}
            </span>
            <span className="prompt-source">
              {promptSourceLabels[job.prompt.source]}
            </span>
          </summary>
          <p>{job.prompt.text}</p>
          <footer>{formatJobTimestamp(job.prompt.createdAt)}</footer>
        </details>

        <div className="job-identifier">
          <span>任务编号</span>
          <code>{job.id}</code>
        </div>
      </section>

      <VersionLedger
        job={job}
        selectedVersions={selectedVersions}
        onSelectVersion={onSelectVersion}
      />
    </aside>
  );
}

function VersionLedger({
  job,
  selectedVersions,
  onSelectVersion
}: JobDetailsRailProps) {
  const entries = buildVersionLedger(job);

  return (
    <section className="rail-card version-ledger" aria-labelledby="version-ledger-title">
      <div className="rail-card-heading">
        <p className="workspace-eyebrow">Version ledger</p>
        <h2 id="version-ledger-title">版本记录</h2>
        <p>初次生成、单张重试和价格更新按时间排列。</p>
      </div>

      {entries.length === 0 ? (
        <p className="rail-empty">图片生成后会在这里形成版本记录。</p>
      ) : (
        <ol>
          {entries.map(({ output, version, current }) => {
            const selected =
              (selectedVersions[output.id] ?? output.currentVersionId) === version.id;

            return (
              <li key={version.id}>
                <button
                  type="button"
                  className="version-ledger-entry"
                  onClick={() => onSelectVersion(output.id, version.id)}
                  aria-pressed={selected}
                >
                  <span className="version-ledger-index">
                    {String(output.position).padStart(2, "0")}
                  </span>
                  <span className="version-ledger-copy">
                    <strong>
                      {slotLabel(output.slotKey)} · v{version.versionNo}
                    </strong>
                    <span>
                      {versionReasonLabels[version.reason]} ·{" "}
                      {formatJobTimestamp(version.createdAt)}
                    </span>
                  </span>
                  {current ? <span className="current-chip">当前</span> : null}
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
