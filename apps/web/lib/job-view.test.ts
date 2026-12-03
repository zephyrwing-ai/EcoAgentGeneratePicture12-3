import { describe, expect, it } from "vitest";
import { buildVersionLedger, resolveOutputs } from "./job-view";
import { succeededJobFixture } from "./job-test-fixture";

describe("job workspace view", () => {
  it("resolves the current version by default", () => {
    const job = succeededJobFixture();
    const outputs = resolveOutputs(job, {});

    expect(outputs[0]?.version?.versionNo).toBe(3);
    expect(outputs[0]?.historical).toBe(false);
  });

  it("marks an explicitly selected older version as historical", () => {
    const job = succeededJobFixture();
    const firstOutput = job.outputs[0];
    const initialVersion = firstOutput?.versions[0];
    const outputs = resolveOutputs(job, {
      output_1: initialVersion?.id ?? ""
    });

    expect(outputs[0]?.version?.reason).toBe("initial");
    expect(outputs[0]?.historical).toBe(true);
  });

  it("orders version history by time and identifies the current version", () => {
    const ledger = buildVersionLedger(succeededJobFixture());

    expect(ledger[0]?.version.reason).toBe("slot_retry");
    expect(ledger.filter((entry) => entry.current)).toHaveLength(4);
  });
});
