import type { GenerationJobWorkspace } from "@eco/contracts";
import {
  formatWait,
  jobPhaseIndex,
  jobPhases,
  jobStatusAnnouncement,
  jobStatusLabels,
  slotLabel
} from "../../lib/job-status";
import { SlotStatusBadge } from "./job-status-badge";

function phaseClassName(index: number, activeIndex: number, cancelled: boolean): string {
  if (cancelled) {
    return "job-timeline-step is-upcoming";
  }

  if (activeIndex >= jobPhases.length || index < activeIndex) {
    return "job-timeline-step is-complete";
  }

  if (index === activeIndex) {
    return "job-timeline-step is-active";
  }

  return "job-timeline-step is-upcoming";
}

export function JobProgress({ job }: { job: GenerationJobWorkspace }) {
  const activeIndex = jobPhaseIndex(job.status);
  const cancelled = job.status === "cancelled";

  return (
    <section className="job-progress-card" aria-labelledby="job-progress-title">
      <div className="job-progress-heading">
        <div>
          <p className="workspace-eyebrow">Processing trail</p>
          <h2 id="job-progress-title">生成进度</h2>
        </div>

        {job.queue !== null ? (
          <p className="queue-chip">
            队列第 {job.queue.position} 位 · {formatWait(job.queue.estimatedWaitSeconds)}
          </p>
        ) : (
          <p className="progress-state-copy">{jobStatusLabels[job.status]}</p>
        )}
      </div>

      <ol className="job-timeline">
        {jobPhases.map((phase, index) => (
          <li
            className={phaseClassName(index, activeIndex, cancelled)}
            aria-current={index === activeIndex ? "step" : undefined}
            key={phase.status}
          >
            <span className="job-timeline-index" aria-hidden="true">
              {String(index + 1).padStart(2, "0")}
            </span>
            <div>
              <strong>{phase.label}</strong>
              <p>{phase.detail}</p>
            </div>
          </li>
        ))}
      </ol>

      <div className="job-slot-strip" aria-label="四个输出槽位状态">
        {job.outputs.map((output) => (
          <div className="job-slot-mini" key={output.id}>
            <span>{String(output.position).padStart(2, "0")}</span>
            <strong>{slotLabel(output.slotKey)}</strong>
            <SlotStatusBadge status={output.status} />
          </div>
        ))}
      </div>

      <p className="sr-only" role="status" aria-live="polite">
        {jobStatusAnnouncement(job)}
      </p>
    </section>
  );
}
