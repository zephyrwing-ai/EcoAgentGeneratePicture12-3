import type { GenerationJobStatus, GenerationSlotStatus } from "@eco/contracts";
import {
  jobStatusLabels,
  jobStatusTones,
  slotStatusLabels,
  slotStatusTones,
  type StatusTone
} from "../../lib/job-status.js";

type StatusBadgeProps = {
  label: string;
  tone: StatusTone;
  testId?: string;
};

export function StatusBadge({ label, tone, testId }: StatusBadgeProps) {
  return (
    <span className="job-state" data-tone={tone} data-testid={testId}>
      <span className="job-state-dot" aria-hidden="true" />
      {label}
    </span>
  );
}

export function JobStatusBadge({ status }: { status: GenerationJobStatus }) {
  return (
    <StatusBadge
      label={jobStatusLabels[status]}
      tone={jobStatusTones[status]}
      testId="job-status"
    />
  );
}

export function SlotStatusBadge({ status }: { status: GenerationSlotStatus }) {
  return <StatusBadge label={slotStatusLabels[status]} tone={slotStatusTones[status]} />;
}
