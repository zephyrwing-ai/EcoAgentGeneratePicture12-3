"use client";

import { useEffect } from "react";
import { useGenerationJob } from "../../lib/use-generation-job";
import { JobWorkspace } from "./job-workspace";
import { WorkspaceLoading, WorkspaceProblem } from "./workspace-states";

export function JobWorkspaceScreen({ jobId }: { jobId: string }) {
  const { job, loading, error, refreshError, reload } = useGenerationJob(jobId);

  useEffect(() => {
    document.title =
      job === null ? "任务结果 · EcoAgent" : `任务 ${job.id} · EcoAgent`;
  }, [job]);

  if (loading && job === null) {
    return <WorkspaceLoading jobId={jobId} />;
  }

  if (error !== null && job === null) {
    return <WorkspaceProblem jobId={jobId} problem={error} onReload={reload} />;
  }

  if (job === null) {
    return <WorkspaceLoading jobId={jobId} />;
  }

  return (
    <JobWorkspace
      job={job}
      refreshError={refreshError}
      onReload={reload}
    />
  );
}
