import {
  REQUEST_ID_HEADER,
  apiErrorSchema,
  authSessionSchema,
  sessionCookieName,
  type AuthSession
} from "@eco/contracts";
import { cookies } from "next/headers";
import { cache } from "react";

export type ServerSessionResult =
  | {
      kind: "authenticated";
      session: AuthSession;
    }
  | {
      kind: "anonymous";
    }
  | {
      kind: "disabled";
    }
  | {
      kind: "unavailable";
      message: string;
    };

function apiInternalUrl(): string {
  return process.env.API_INTERNAL_URL ?? "http://127.0.0.1:3001";
}

export const getServerSession = cache(async (): Promise<ServerSessionResult> => {
  const cookieStore = await cookies();
  const cookie = cookieStore.get(sessionCookieName);

  if (cookie === undefined || cookie.value.length === 0) {
    return { kind: "anonymous" };
  }

  const requestId = `web_${crypto.randomUUID().replaceAll("-", "")}`;

  try {
    const response = await fetch(`${apiInternalUrl()}/api/auth/session`, {
      headers: {
        accept: "application/json",
        cookie: `${sessionCookieName}=${cookie.value}`,
        [REQUEST_ID_HEADER]: requestId
      },
      cache: "no-store",
      signal: AbortSignal.timeout(3_000)
    });

    if (response.status === 401) {
      return { kind: "anonymous" };
    }

    if (response.status === 403) {
      const payload = await response.json().catch(() => null);
      const parsed = apiErrorSchema.safeParse(payload);
      if (parsed.success && parsed.data.error.code === "ACCOUNT_DISABLED") {
        return { kind: "disabled" };
      }
    }

    if (!response.ok) {
      return {
        kind: "unavailable",
        message: "登录服务暂时不可用。"
      };
    }

    const parsed = authSessionSchema.safeParse(await response.json().catch(() => null));
    if (!parsed.success) {
      return {
        kind: "unavailable",
        message: "登录服务返回了无法识别的响应。"
      };
    }

    return {
      kind: "authenticated",
      session: parsed.data
    };
  } catch {
    return {
      kind: "unavailable",
      message: "登录服务暂时不可用。"
    };
  }
});
