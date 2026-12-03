import {
  REQUEST_ID_HEADER,
  apiErrorSchema,
  generationJobWorkspaceSchema,
  type ApiErrorCode,
  type GenerationJobWorkspace
} from "@eco/contracts";

export type GenerationApiProblem = {
  code: ApiErrorCode;
  message: string;
  requestId: string;
  status: number;
};

export type GenerationJobRequestResult =
  | {
      kind: "not-modified";
    }
  | {
      kind: "found";
      job: GenerationJobWorkspace;
      etag: string | null;
    }
  | {
      kind: "problem";
      problem: GenerationApiProblem;
    };

export type FetchGenerationJobOptions = {
  etag?: string | null;
  signal?: AbortSignal;
  requestId?: string;
};

export function createWebRequestId(): string {
  const uuid = globalThis.crypto?.randomUUID?.();

  if (uuid !== undefined) {
    return `web_${uuid.replaceAll("-", "")}`;
  }

  return `web_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function fallbackErrorCode(status: number): ApiErrorCode {
  if (status === 401) {
    return "AUTH_REQUIRED";
  }

  if (status === 403) {
    return "FORBIDDEN";
  }

  if (status === 404) {
    return "NOT_FOUND";
  }

  if (status === 409) {
    return "CONFLICT";
  }

  if (status === 422) {
    return "VALIDATION_FAILED";
  }

  if (status === 429) {
    return "RATE_LIMITED";
  }

  if (status === 503) {
    return "PROVIDER_UNAVAILABLE";
  }

  return "INTERNAL_ERROR";
}

function fallbackErrorMessage(status: number): string {
  if (status === 401) {
    return "登录状态已失效，请重新登录。";
  }

  if (status === 403) {
    return "当前账号无法查看这个任务。";
  }

  if (status === 404) {
    return "任务不存在或已经清理。";
  }

  if (status === 429) {
    return "请求过于频繁，请稍后重试。";
  }

  if (status === 503) {
    return "应用接口暂时不可用。";
  }

  return "应用暂时无法加载这个任务。";
}

async function readProblem(
  response: Response,
  requestId: string
): Promise<GenerationApiProblem> {
  const payload = await response.json().catch(() => null);
  const parsed = apiErrorSchema.safeParse(payload);
  const fallbackCode = fallbackErrorCode(response.status);

  if (parsed.success) {
    return {
      code: parsed.data.error.code,
      message: parsed.data.error.message,
      requestId: parsed.data.error.requestId,
      status: response.status
    };
  }

  return {
    code: fallbackCode,
    message: fallbackErrorMessage(response.status),
    requestId: response.headers.get(REQUEST_ID_HEADER) ?? requestId,
    status: response.status
  };
}

export async function fetchGenerationJob(
  jobId: string,
  options: FetchGenerationJobOptions = {}
): Promise<GenerationJobRequestResult> {
  const requestId = options.requestId ?? createWebRequestId();
  const headers = new Headers({
    accept: "application/json",
    [REQUEST_ID_HEADER]: requestId
  });

  if (options.etag !== undefined && options.etag !== null) {
    headers.set("if-none-match", options.etag);
  }

  const response = await fetch(`/api/generation-jobs/${encodeURIComponent(jobId)}`, {
    method: "GET",
    headers,
    credentials: "same-origin",
    cache: "no-store",
    redirect: "manual",
    signal: options.signal ?? null
  });

  if (response.status === 304) {
    return { kind: "not-modified" };
  }

  if (!response.ok) {
    return {
      kind: "problem",
      problem: await readProblem(response, requestId)
    };
  }

  const payload = await response.json().catch(() => null);
  const parsed = generationJobWorkspaceSchema.safeParse(payload);

  if (!parsed.success) {
    return {
      kind: "problem",
      problem: {
        code: "INTERNAL_ERROR",
        message: "任务数据格式不正确，页面无法展示结果。",
        requestId: response.headers.get(REQUEST_ID_HEADER) ?? requestId,
        status: 502
      }
    };
  }

  return {
    kind: "found",
    job: parsed.data,
    etag: response.headers.get("etag")
  };
}
