import type { ProviderCallObserver, ProviderCallRecord } from "@eco/contracts";
import type { DatabaseClient } from "./index.js";

export function createProviderCallStore(
  database: DatabaseClient
): ProviderCallObserver {
  return {
    async record(call: ProviderCallRecord): Promise<void> {
      await database.providerCall.create({
        data: {
          kind: call.capability,
          provider: call.provider,
          model: call.model,
          requestId: call.requestId,
          status: call.status,
          latencyMs: call.latencyMs,
          ...(call.ownerUserId === undefined
            ? {}
            : { ownerUserId: call.ownerUserId }),
          ...(call.jobId === undefined ? {} : { jobId: call.jobId }),
          ...(call.recordingId === undefined
            ? {}
            : { recordingId: call.recordingId }),
          ...(call.inputUnits === undefined
            ? {}
            : { inputUnits: call.inputUnits }),
          ...(call.outputUnits === undefined
            ? {}
            : { outputUnits: call.outputUnits }),
          ...(call.normalizedErrorCode === undefined
            ? {}
            : { normalizedErrorCode: call.normalizedErrorCode }),
          ...(call.rawErrorSummary === undefined
            ? {}
            : { rawErrorSummary: call.rawErrorSummary }),
          createdAt: new Date(call.startedAt),
          finishedAt: new Date(call.finishedAt)
        }
      });
    }
  };
}
