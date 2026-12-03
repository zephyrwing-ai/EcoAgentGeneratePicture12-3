import {
  apiErrorSchema,
  authAuditPageSchema,
  authSessionSchema,
  profileUpdateResponseSchema,
  type AuthAuditPage,
  type AuthSession
} from "@eco/contracts";

let cachedSession: AuthSession | null = null;

export class AuthClientError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details: Record<string, unknown> | undefined;

  constructor(
    code: string,
    status: number,
    message: string,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "AuthClientError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

async function parseError(response: Response): Promise<AuthClientError> {
  const payload = await response.json().catch(() => null);
  const parsed = apiErrorSchema.safeParse(payload);

  if (parsed.success) {
    return new AuthClientError(
      parsed.data.error.code,
      response.status,
      parsed.data.error.message,
      parsed.data.error.details
    );
  }

  return new AuthClientError(
    response.status === 401 ? "AUTH_REQUIRED" : "INTERNAL_ERROR",
    response.status,
    "请求失败，请稍后重试"
  );
}

function remember(session: AuthSession): AuthSession {
  cachedSession = session;
  return session;
}

export function seedSession(session: AuthSession): AuthSession {
  return remember(session);
}

export async function loadSession(): Promise<AuthSession | null> {
  const response = await fetch("/api/auth/session", {
    credentials: "same-origin",
    cache: "no-store"
  });

  if (response.status === 401) {
    cachedSession = null;
    return null;
  }
  if (!response.ok) {
    throw await parseError(response);
  }

  const parsed = authSessionSchema.safeParse(await response.json());
  if (!parsed.success) {
    throw new Error("登录状态格式不正确");
  }
  return remember(parsed.data);
}

export async function login(username: string, password: string): Promise<AuthSession> {
  const response = await fetch("/api/auth/login", {
    method: "POST",
    credentials: "same-origin",
    headers: {
      "content-type": "application/json"
    },
    body: JSON.stringify({ username, password })
  });

  if (!response.ok) {
    throw await parseError(response);
  }

  const parsed = authSessionSchema.safeParse(await response.json());
  if (!parsed.success) {
    throw new Error("登录响应格式不正确");
  }
  return remember(parsed.data);
}

export async function updateDisplayName(displayName: string): Promise<AuthSession> {
  if (cachedSession === null) {
    throw new AuthClientError("AUTH_REQUIRED", 401, "登录状态已失效");
  }

  const response = await fetch("/api/auth/profile", {
    method: "PATCH",
    credentials: "same-origin",
    cache: "no-store",
    headers: {
      "content-type": "application/json",
      "x-csrf-token": cachedSession.csrfToken
    },
    body: JSON.stringify({ displayName })
  });

  if (!response.ok) {
    throw await parseError(response);
  }

  const parsed = profileUpdateResponseSchema.safeParse(await response.json());
  if (!parsed.success) {
    throw new AuthClientError("INTERNAL_ERROR", 502, "资料响应格式不正确");
  }

  return remember({
    ...cachedSession,
    user: parsed.data.user
  });
}

export async function changePassword(
  currentPassword: string,
  newPassword: string
): Promise<AuthSession> {
  if (cachedSession === null) {
    throw new AuthClientError("AUTH_REQUIRED", 401, "登录状态已失效");
  }

  const response = await fetch("/api/auth/password", {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    headers: {
      "content-type": "application/json",
      "x-csrf-token": cachedSession.csrfToken
    },
    body: JSON.stringify({ currentPassword, newPassword })
  });

  if (!response.ok) {
    throw await parseError(response);
  }

  const parsed = authSessionSchema.safeParse(await response.json());
  if (!parsed.success) {
    throw new AuthClientError("INTERNAL_ERROR", 502, "登录响应格式不正确");
  }

  return remember(parsed.data);
}

export async function logout(): Promise<void> {
  if (cachedSession === null) {
    return;
  }

  const response = await fetch("/api/auth/logout", {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    headers: {
      "x-csrf-token": cachedSession.csrfToken
    }
  });
  cachedSession = null;

  if (!response.ok) {
    throw await parseError(response);
  }
}

export async function loadAuthAuditEvents(limit = 20): Promise<AuthAuditPage> {
  const response = await fetch(`/api/auth/audit?limit=${limit}`, {
    credentials: "same-origin",
    cache: "no-store"
  });

  if (!response.ok) {
    throw await parseError(response);
  }

  const parsed = authAuditPageSchema.safeParse(await response.json());
  if (!parsed.success) {
    throw new AuthClientError("INTERNAL_ERROR", 502, "安全事件响应格式不正确");
  }
  return parsed.data;
}

