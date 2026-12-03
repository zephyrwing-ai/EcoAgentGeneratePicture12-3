import type {
  GenerationJobWorkspace,
  GenerationOutput,
  GenerationOutputVersion
} from "@eco/contracts";
import { isCurrentVersion, selectedVersionForOutput } from "./job-status";

export type ResolvedOutput = {
  output: GenerationOutput;
  version: GenerationOutputVersion | undefined;
  historical: boolean;
};

export type VersionLedgerEntry = {
  output: GenerationOutput;
  version: GenerationOutputVersion;
  current: boolean;
};

export function resolveOutputs(
  job: GenerationJobWorkspace,
  selectedVersions: Readonly<Record<string, string>>
): ResolvedOutput[] {
  return job.outputs.map((output) => {
    const version = selectedVersionForOutput(output, selectedVersions[output.id]);

    return {
      output,
      version,
      historical:
        version !== undefined &&
        output.currentVersionId !== null &&
        !isCurrentVersion(output, version)
    };
  });
}

export function buildVersionLedger(job: GenerationJobWorkspace): VersionLedgerEntry[] {
  return job.outputs
    .flatMap((output) =>
      output.versions.map((version) => ({
        output,
        version,
        current: isCurrentVersion(output, version)
      }))
    )
    .sort((left, right) => {
      const createdAtDifference =
        new Date(right.version.createdAt).getTime() -
        new Date(left.version.createdAt).getTime();

      if (createdAtDifference !== 0) {
        return createdAtDifference;
      }

      const versionDifference = right.version.versionNo - left.version.versionNo;

      return versionDifference !== 0
        ? versionDifference
        : left.output.position - right.output.position;
    });
}
