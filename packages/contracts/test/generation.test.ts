import { describe, expect, it } from "vitest";
import { generationJobWorkspaceSchema } from "../src/generation.js";

function workspaceFixture() {
  return {
    schemaVersion: 1,
    id: "job_01",
    status: "succeeded",
    templateKey: "generic",
    outputProfile: "square_main",
    createdAt: "2026-12-03T08:00:00.000Z",
    finishedAt: "2026-12-03T08:03:00.000Z",
    queue: null,
    error: null,
    facts: [
      {
        group: "基本信息",
        label: "容量",
        value: "12 L",
        source: "用户确认",
        confirmed: true
      }
    ],
    prompt: {
      versionNo: 2,
      source: "user_edit",
      text: "保持保温包主体结构，放置在冬日早餐场景。",
      createdAt: "2026-12-03T08:01:00.000Z"
    },
    price: {
      enabled: true,
      currency: "CNY",
      amount: 129,
      originalAmount: 159,
      targetSlotKeys: ["hero"]
    },
    outputs: Array.from({ length: 4 }, (_, index) => ({
      id: `output_${index + 1}`,
      slotKey: ["hero", "scene", "feature", "structure"][index],
      position: index + 1,
      status: "succeeded",
      attemptCount: 1,
      error: null,
      currentVersionId: `version_${index + 1}`,
      versions: [
        {
          id: `version_${index + 1}`,
          versionNo: 1,
          reason: "initial",
          state: "ready",
          createdAt: "2026-12-03T08:02:00.000Z",
          imageUrl: `/api/generation-jobs/job_01/outputs/output_${index + 1}/image`,
          thumbnailUrl: `/api/generation-jobs/job_01/outputs/output_${index + 1}/thumbnail`,
          width: 1600,
          height: 1600,
          layers: {
            referenceUrl: `/api/generation-jobs/job_01/outputs/output_${index + 1}/reference`,
            subjectUrl: `/api/generation-jobs/job_01/outputs/output_${index + 1}/subject`,
            sceneUrl: `/api/generation-jobs/job_01/outputs/output_${index + 1}/scene`
          }
        }
      ]
    }))
  };
}

describe("generationJobWorkspaceSchema", () => {
  it("accepts a complete four-output workspace response", () => {
    const result = generationJobWorkspaceSchema.safeParse(workspaceFixture());

    expect(result.success).toBe(true);
    expect(result.data?.outputs).toHaveLength(4);
  });

  it("rejects a workspace without four output slots", () => {
    const fixture = workspaceFixture();
    fixture.outputs = fixture.outputs.slice(0, 3);

    expect(generationJobWorkspaceSchema.safeParse(fixture).success).toBe(false);
  });

  it("rejects an unknown job status", () => {
    const fixture = workspaceFixture();
    fixture.status = "rendering";

    expect(generationJobWorkspaceSchema.safeParse(fixture).success).toBe(false);
  });
});
