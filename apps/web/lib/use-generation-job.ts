"use client";

import type { GenerationJobWorkspace } from "@eco/contracts";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  fetchGenerationJob,
  type GenerationApiProblem
} from "./generation-api";
import { isTerminalJobStatus } from "./job-status";

export type UseGenerationJobResult = {
  job: GenerationJobWorkspace | null;
  loading: boolean;
  error: GenerationApiProblem | null;
  refreshError: GenerationApiProblem | null;
  reload: () => void;
};

export function useGenerationJob(jobId: string): UseGenerationJobResult {
  const [job, setJob] = useState<GenerationJobWorkspace | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<GenerationApiProblem | null>(null);
  const [refreshError, setRefreshError] = useState<GenerationApiProblem | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const jobRef = useRef<GenerationJobWorkspace | null>(null);
  const etagRef = useRef<string | null>(null);

  const reload = useCallback(() => {
    setReloadKey((value) => value + 1);
  }, []);

  useEffect(() => {
    jobRef.current = null;
    etagRef.current = null;
    setJob(null);
    setLoading(true);
    setError(null);
    setRefreshError(null);
  }, [jobId]);

  useEffect(() => {
    const controller = new AbortController();
    let pollTimer: number | undefined;
    let inFlight = false;
    let disposed = false;

    function stopPolling(): void {
      if (pollTimer !== undefined) {
        window.clearInterval(pollTimer);
        pollTimer = undefined;
      }
    }

    function acceptJob(nextJob: GenerationJobWorkspace): void {
      jobRef.current = nextJob;
      setJob(nextJob);
      setError(null);
      setRefreshError(null);

      if (isTerminalJobStatus(nextJob.status)) {
        stopPolling();
      }
    }

    function reject(errorValue: GenerationApiProblem): void {
      if (jobRef.current === null) {
        setError(errorValue);
      } else {
        setRefreshError(errorValue);
      }
    }

    async function tick(): Promise<void> {
      if (
        disposed ||
        inFlight ||
        document.visibilityState === "hidden" ||
        (jobRef.current !== null && isTerminalJobStatus(jobRef.current.status))
      ) {
        return;
      }

      inFlight = true;

      if (jobRef.current === null) {
        setLoading(true);
      }

      try {
        const result = await fetchGenerationJob(jobId, {
          etag: etagRef.current,
          signal: controller.signal
        });

        if (disposed) {
          return;
        }

        if (result.kind === "found") {
          etagRef.current = result.etag;
          acceptJob(result.job);
        } else if (result.kind === "problem") {
          reject(result.problem);
        }
      } catch (caught) {
        if (disposed || controller.signal.aborted) {
          return;
        }

        reject({
          code: "INTERNAL_ERROR",
          message:
            caught instanceof Error
              ? caught.message
              : "应用暂时无法加载这个任务。",
          requestId: "client",
          status: 0
        });
      } finally {
        inFlight = false;

        if (!disposed) {
          setLoading(false);
        }
      }
    }

    function syncPolling(): void {
      stopPolling();

      if (document.visibilityState === "hidden") {
        return;
      }

      void tick();
      pollTimer = window.setInterval(() => {
        void tick();
      }, 2_000);
    }

    syncPolling();
    document.addEventListener("visibilitychange", syncPolling);

    return () => {
      disposed = true;
      stopPolling();
      controller.abort();
      document.removeEventListener("visibilitychange", syncPolling);
    };
  }, [jobId, reloadKey]);

  return {
    job,
    loading,
    error,
    refreshError,
    reload
  };
}
