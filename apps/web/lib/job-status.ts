import type {
  GenerationJobStatus,
  GenerationJobWorkspace,
  GenerationOutput,
  GenerationOutputProfile,
  GenerationOutputVersion,
  GenerationOutputVersionReason,
  GenerationPromptSource,
  GenerationSlotStatus,
  GenerationTemplateKey
} from "@eco/contracts";

export type StatusTone = "neutral" | "active" | "success" | "warning" | "danger";

export const jobStatusLabels: Readonly<Record<GenerationJobStatus, string>> = {
  queued: "排队中",
  preparing: "正在处理商品资料",
  generating: "正在生成场景",
  compositing: "正在合成套图",
  saving: "正在保存结果",
  succeeded: "已完成",
  partial: "部分完成",
  failed: "生成失败",
  cancelled: "已取消"
};

export const jobStatusTones: Readonly<Record<GenerationJobStatus, StatusTone>> = {
  queued: "neutral",
  preparing: "active",
  generating: "active",
  compositing: "active",
  saving: "active",
  succeeded: "success",
  partial: "warning",
  failed: "danger",
  cancelled: "neutral"
};

export const slotStatusLabels: Readonly<Record<GenerationSlotStatus, string>> = {
  queued: "排队中",
  generating: "生成中",
  compositing: "合成中",
  succeeded: "已完成",
  failed: "失败"
};

export const slotStatusTones: Readonly<Record<GenerationSlotStatus, StatusTone>> = {
  queued: "neutral",
  generating: "active",
  compositing: "active",
  succeeded: "success",
  failed: "danger"
};

export const versionReasonLabels: Readonly<
  Record<GenerationOutputVersionReason, string>
> = {
  initial: "初次生成",
  slot_retry: "单张重试",
  price_update: "价格更新"
};

export const promptSourceLabels: Readonly<Record<GenerationPromptSource, string>> = {
  model: "模型规划",
  fallback: "规则回退",
  user_edit: "用户编辑"
};

export const templateLabels: Readonly<Record<GenerationTemplateKey, string>> = {
  backpack: "双肩包",
  tote: "托特包",
  generic: "通用保温包"
};

export const outputProfileLabels: Readonly<Record<GenerationOutputProfile, string>> = {
  square_main: "正方形主图 · 1600 × 1600",
  portrait_main: "竖版主图 · 1200 × 1600",
  detail_portrait: "竖版详情图 · 1200 × 1600"
};

export const slotLabels: Readonly<Record<string, string>> = {
  hero: "主体与核心卖点",
  scene: "真实使用场景",
  capacity: "容量与隔层",
  insulation: "保温结构",
  craft: "工艺与细节",
  feature: "核心功能",
  structure: "结构与配件"
};

export const slotDescriptions: Readonly<Record<string, string>> = {
  hero: "完整商品外观与一个核心卖点",
  scene: "商品进入真实使用环境",
  capacity: "容量、隔层与装载表达",
  insulation: "内衬、隔热层与封口细节",
  craft: "手柄、车线、面料与五金",
  feature: "用户选择的核心功能",
  structure: "内衬、拉链、封口或肩带"
};

export const jobPhases = [
  {
    status: "queued",
    label: "排队等待",
    detail: "任务已进入生成队列"
  },
  {
    status: "preparing",
    label: "资料准备",
    detail: "整理商品事实与生成计划"
  },
  {
    status: "generating",
    label: "场景生成",
    detail: "生成四个槽位的商品场景"
  },
  {
    status: "compositing",
    label: "套图合成",
    detail: "叠加主体、文案、价格与规则"
  },
  {
    status: "saving",
    label: "保存结果",
    detail: "写入私有存储并准备下载"
  }
] as const;

const terminalStatuses = new Set<GenerationJobStatus>([
  "succeeded",
  "partial",
  "failed",
  "cancelled"
]);

export function isTerminalJobStatus(status: GenerationJobStatus): boolean {
  return terminalStatuses.has(status);
}

export function jobPhaseIndex(status: GenerationJobStatus): number {
  if (status === "cancelled") {
    return -1;
  }

  if (isTerminalJobStatus(status)) {
    return jobPhases.length;
  }

  return jobPhases.findIndex((phase) => phase.status === status);
}

export function currentVersionForOutput(
  output: GenerationOutput
): GenerationOutputVersion | undefined {
  const selected = output.versions.find(
    (version) => version.id === output.currentVersionId
  );

  if (selected !== undefined) {
    return selected;
  }

  return output.versions.reduce<GenerationOutputVersion | undefined>(
    (latest, candidate) =>
      latest === undefined || candidate.versionNo > latest.versionNo
        ? candidate
        : latest,
    undefined
  );
}

export function selectedVersionForOutput(
  output: GenerationOutput,
  selectedVersionId: string | undefined
): GenerationOutputVersion | undefined {
  if (selectedVersionId !== undefined) {
    const selected = output.versions.find((version) => version.id === selectedVersionId);

    if (selected !== undefined) {
      return selected;
    }
  }

  return currentVersionForOutput(output);
}

export function isCurrentVersion(
  output: GenerationOutput,
  version: GenerationOutputVersion
): boolean {
  return version.id === output.currentVersionId;
}

export function readyOutputCount(job: GenerationJobWorkspace): number {
  return job.outputs.filter((output) => {
    const version = currentVersionForOutput(output);
    return version?.state === "ready" && version.imageUrl !== null;
  }).length;
}

export function canDownloadJob(job: GenerationJobWorkspace): boolean {
  return (
    (job.status === "succeeded" || job.status === "partial") &&
    readyOutputCount(job) > 0
  );
}

export function slotLabel(slotKey: string): string {
  return slotLabels[slotKey] ?? slotKey;
}

export function slotDescription(slotKey: string): string {
  return slotDescriptions[slotKey] ?? "商品套图槽位";
}

export function formatJobTimestamp(isoTimestamp: string | null): string {
  if (isoTimestamp === null) {
    return "生成中";
  }

  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).format(new Date(isoTimestamp));
}

export function formatDuration(
  createdAt: string,
  finishedAt: string | null
): string | null {
  if (finishedAt === null) {
    return null;
  }

  const durationMs = new Date(finishedAt).getTime() - new Date(createdAt).getTime();

  if (!Number.isFinite(durationMs) || durationMs < 0) {
    return null;
  }

  const totalSeconds = Math.max(1, Math.round(durationMs / 1_000));

  if (totalSeconds < 60) {
    return `${totalSeconds} 秒`;
  }

  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;

  return seconds === 0 ? `${minutes} 分钟` : `${minutes} 分 ${seconds} 秒`;
}

export function formatWait(seconds: number): string {
  if (seconds < 60) {
    return `约 ${seconds} 秒`;
  }

  return `约 ${Math.max(1, Math.round(seconds / 60))} 分钟`;
}

export function formatPrice(currency: string, amount: number | null): string {
  if (amount === null) {
    return "未填写";
  }

  try {
    return new Intl.NumberFormat("zh-CN", {
      style: "currency",
      currency,
      currencyDisplay: "narrowSymbol",
      minimumFractionDigits: 0,
      maximumFractionDigits: 2
    }).format(amount);
  } catch {
    return `${currency} ${amount}`;
  }
}

export function jobStatusAnnouncement(job: GenerationJobWorkspace): string {
  const readyCount = readyOutputCount(job);

  if (job.status === "succeeded") {
    return "任务已完成，四张图片可以查看和下载。";
  }

  if (job.status === "partial") {
    return `任务部分完成，${readyCount} 张图片已保存，另有 ${
      job.outputs.length - readyCount
    } 个槽位需要处理。`;
  }

  if (job.status === "failed") {
    return `任务生成失败，${job.error?.message ?? "可以查看失败原因并重新生成。"}`;
  }

  if (job.status === "cancelled") {
    return "任务已取消，可以保留资料并重新生成。";
  }

  if (job.status === "queued" && job.queue !== null) {
    return `任务排队中，当前位置第 ${job.queue.position} 位，预计等待 ${formatWait(
      job.queue.estimatedWaitSeconds
    )}。`;
  }

  return `任务${jobStatusLabels[job.status]}。`;
}

export function outputFailureCopy(
  errorCode: string | undefined,
  errorMessage: string | undefined
): string {
  const prefixByCode: Readonly<Record<string, string>> = {
    PROVIDER_RATE_LIMITED: "生成服务短时限流，成功图片保持可用；稍后重试这个槽位。",
    PROVIDER_TIMEOUT: "生成服务响应超时，成功图片保持可用；稍后重试这个槽位。",
    PROVIDER_UNAVAILABLE: "生成服务暂时不可用，成功图片保持可用；稍后重试这个槽位。",
    PROVIDER_CONTENT_REJECTED: "该场景未通过内容校验，其他图片保持可用；可以调整提示词后重新生成。",
    PROVIDER_INVALID_INPUT: "参考图或资料未通过生成校验，其他图片保持可用；请检查资料后重新生成。",
    POLICY_LAYOUT_FAILED: "文字与商品区域未能安全排布，其他图片保持可用；可以调整价格或重新生成。",
    OUTPUT_NOT_RETRYABLE: "该槽位当前不能重试，成功图片保持可用；可以基于任务重新生成整套。"
  };

  if (errorCode !== undefined && prefixByCode[errorCode] !== undefined) {
    return prefixByCode[errorCode];
  }

  if (errorMessage !== undefined && errorMessage.trim().length > 0) {
    return `${errorMessage.trim()} 其他成功图片保持可用。`;
  }

  return "该槽位未生成成功，其他成功图片保持可用；可以稍后重试这个槽位。";
}

export type JobProblemCopy = {
  eyebrow: string;
  title: string;
  description: string;
  actionLabel: string;
  actionHref: string;
};

export function jobProblemCopy(
  code: string,
  jobId: string,
  serverMessage?: string
): JobProblemCopy {
  if (code === "AUTH_REQUIRED") {
    return {
      eyebrow: "Session required",
      title: "登录状态已失效",
      description: "当前会话无法读取这个任务。重新登录后会回到任务页面。",
      actionLabel: "重新登录",
      actionHref: `/login?next=${encodeURIComponent(`/jobs/${jobId}`)}`
    };
  }

  if (code === "FORBIDDEN") {
    return {
      eyebrow: "Permission denied",
      title: "无法查看这个任务",
      description:
        serverMessage?.trim() || "该任务属于其他账号。返回本人历史记录可以继续查看自己的图片。",
      actionLabel: "返回历史记录",
      actionHref: "/history"
    };
  }

  if (code === "NOT_FOUND") {
    return {
      eyebrow: "Job unavailable",
      title: "任务不存在或已清理",
      description: "这个任务编号没有可读取的记录。返回历史记录可以选择仍然保留的任务。",
      actionLabel: "返回历史记录",
      actionHref: "/history"
    };
  }

  if (code === "RATE_LIMITED") {
    return {
      eyebrow: "Request paused",
      title: "请求过于频繁",
      description: "服务器正在保护生成容量。稍等片刻后刷新这个任务。",
      actionLabel: "返回历史记录",
      actionHref: "/history"
    };
  }

  return {
    eyebrow: "Connection interrupted",
    title: "任务暂时无法加载",
    description:
      serverMessage?.trim() || "应用接口暂时不可用。网络恢复后可以刷新这个任务。",
    actionLabel: "返回历史记录",
    actionHref: "/history"
  };
}
