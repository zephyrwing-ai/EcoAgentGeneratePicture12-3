import type {
  GenerationJobWorkspace,
  GenerationOutput,
  GenerationOutputVersion
} from "@eco/contracts";

const slotKeys = ["hero", "scene", "feature", "structure"];

function readyVersion(
  outputIndex: number,
  versionNo = 1,
  reason: GenerationOutputVersion["reason"] = "initial"
): GenerationOutputVersion {
  const outputId = `output_${outputIndex + 1}`;
  const createdAt =
    reason === "slot_retry"
      ? "2026-12-03T08:04:00.000Z"
      : reason === "price_update"
        ? "2026-12-03T08:03:00.000Z"
        : "2026-12-03T08:02:00.000Z";

  return {
    id: `${outputId}_version_${versionNo}`,
    versionNo,
    reason,
    state: "ready",
    createdAt,
    imageUrl: `/api/generation-jobs/job_fixture/outputs/${outputId}/versions/${versionNo}/image`,
    thumbnailUrl: `/api/generation-jobs/job_fixture/outputs/${outputId}/versions/${versionNo}/thumbnail`,
    width: 1600,
    height: 1600,
    layers: {
      referenceUrl: `/api/generation-jobs/job_fixture/outputs/${outputId}/reference`,
      subjectUrl: `/api/generation-jobs/job_fixture/outputs/${outputId}/subject`,
      sceneUrl: `/api/generation-jobs/job_fixture/outputs/${outputId}/scene`
    }
  };
}

function successfulOutput(
  index: number,
  extraVersions: GenerationOutputVersion[] = []
): GenerationOutput {
  const outputId = `output_${index + 1}`;
  const initial = readyVersion(index);

  return {
    id: outputId,
    slotKey: slotKeys[index] ?? "feature",
    position: index + 1,
    status: "succeeded",
    attemptCount: 1,
    error: null,
    currentVersionId: extraVersions.at(-1)?.id ?? initial.id,
    versions: [initial, ...extraVersions]
  };
}

export function succeededJobFixture(): GenerationJobWorkspace {
  return {
    schemaVersion: 1,
    id: "job_fixture",
    status: "succeeded",
    templateKey: "generic",
    outputProfile: "square_main",
    createdAt: "2026-12-03T08:00:00.000Z",
    finishedAt: "2026-12-03T08:04:12.000Z",
    queue: null,
    error: null,
    facts: [
      {
        group: "基本信息",
        label: "商品名称",
        value: "晨野 12L 保温午餐包",
        source: "用户确认",
        confirmed: true
      },
      {
        group: "尺寸与容量",
        label: "容量",
        value: "12 L",
        source: "用户确认",
        confirmed: true
      },
      {
        group: "保温与保冷",
        label: "保温时长",
        value: "6 小时",
        source: "商品资料",
        confirmed: true
      }
    ],
    prompt: {
      versionNo: 3,
      source: "user_edit",
      text: "保持保温包主体结构、面料与 Logo，放入冬日清晨的通勤场景。光线从左前方进入，背景克制。",
      createdAt: "2026-12-03T08:01:00.000Z"
    },
    price: {
      enabled: true,
      currency: "CNY",
      amount: 129,
      originalAmount: 159,
      targetSlotKeys: ["hero"]
    },
    outputs: Array.from({ length: 4 }, (_, index) => {
      if (index === 0) {
        return successfulOutput(index, [
          readyVersion(index, 2, "price_update"),
          readyVersion(index, 3, "slot_retry")
        ]);
      }

      return successfulOutput(index);
    })
  };
}

export function partialJobFixture(): GenerationJobWorkspace {
  const job = succeededJobFixture();
  const failedOutput: GenerationOutput = {
    id: "output_4",
    slotKey: "structure",
    position: 4,
    status: "failed",
    attemptCount: 3,
    error: {
      code: "PROVIDER_RATE_LIMITED",
      message: "生成服务短时限流。"
    },
    currentVersionId: null,
    versions: []
  };

  return {
    ...job,
    status: "partial",
    outputs: [...job.outputs.slice(0, 3), failedOutput]
  };
}
