import {
  createHash,
  createHmac,
  randomBytes,
  scrypt as scryptCallback,
  type ScryptOptions,
  timingSafeEqual
} from "node:crypto";
import type { ApiConfig } from "@eco/core";
import type {
  AuthSession,
  AuthUser,
  LoginRequest
} from "@eco/contracts";
import type {
  AuthUserRecord,
  PrismaAuthStore,
  SessionRecord
} from "@eco/db";

const SESSION_COOKIE = "eco_session";
const IDLE_SESSION_MS = 7 * 24 * 60 * 60 * 1_000;
const ABSOLUTE_SESSION_MS = 30 * 24 * 60 * 60 * 1_000;
const TOUCH_INTERVAL_MS = 60 * 1_000;
const LOGIN_WINDOW_MS = 15 * 60 * 1_000;
const LOGIN_MAX_FAILURES = 5;
const UNKNOWN_AUDIT_TARGET = "00000000-0000-0000-0000-000000000000";

type ScryptParameters = {
  N: number;
  r: number;
  p: number;
};

const SCRYPT_PARAMETERS: ScryptParameters = {
  N: 16_384,
  r: 8,
  p: 1
};

export class AuthProblem extends Error {
  readonly code:
    | "AUTH_REQUIRED"
    | "FORBIDDEN"
    | "ACCOUNT_DISABLED"
    | "RATE_LIMITED"
    | "USERNAME_TAKEN"
    | "VALIDATION_FAILED";
  readonly statusCode: number;
  readonly details: Record<string, unknown> | undefined;

  constructor(
    code: AuthProblem["code"],
    statusCode: number,
    message: string,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "AuthProblem";
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

export type AuthContext = {
  user: AuthUser;
  session: SessionRecord;
  csrfToken: string;
};

export type LoginResult = {
  session: AuthSession;
  cookie: string;
};

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function toAuthUser(user: AuthUserRecord): AuthUser {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    role: user.role,
    status: user.status,
    mustChangePassword: user.mustChangePassword
  };
}

function passwordMaterial(
  password: string,
  salt: Buffer,
  parameters: ScryptParameters
): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const options: ScryptOptions = {
      N: parameters.N,
      r: parameters.r,
      p: parameters.p,
      maxmem: 64 * 1024 * 1024
    };
    scryptCallback(password, salt, 64, options, (error, key) => {
      if (error !== null) {
        reject(error);
        return;
      }
      resolve(key);
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await passwordMaterial(password, salt, SCRYPT_PARAMETERS);

  return [
    "scrypt",
    SCRYPT_PARAMETERS.N,
    SCRYPT_PARAMETERS.r,
    SCRYPT_PARAMETERS.p,
    salt.toString("base64url"),
    hash.toString("base64url")
  ].join("$");
}

export async function verifyPassword(
  password: string,
  stored: string
): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") {
    return false;
  }

  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const salt = Buffer.from(parts[4] ?? "", "base64url");
  const expected = Buffer.from(parts[5] ?? "", "base64url");

  if (
    !Number.isInteger(N) ||
    !Number.isInteger(r) ||
    !Number.isInteger(p) ||
    salt.length === 0 ||
    expected.length !== 64
  ) {
    return false;
  }

  try {
    const actual = await passwordMaterial(password, salt, { N, r, p });
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function parseCookies(header: string | undefined): Map<string, string> {
  const cookies = new Map<string, string>();
  if (header === undefined) {
    return cookies;
  }

  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator <= 0) {
      continue;
    }
    const name = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    if (name.length > 0) {
      cookies.set(name, decodeURIComponent(value));
    }
  }

  return cookies;
}

export function sessionTokenFromCookie(header: string | undefined): string | null {
  return parseCookies(header).get(SESSION_COOKIE) ?? null;
}

function cookieValue(
  token: string,
  secure: boolean,
  maxAgeSeconds: number
): string {
  return [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    "HttpOnly",
    "SameSite=Lax",
    "Path=/",
    `Max-Age=${maxAgeSeconds}`,
    ...(secure ? ["Secure"] : [])
  ].join("; ");
}

function clearCookie(secure: boolean): string {
  return [
    `${SESSION_COOKIE}=`,
    "HttpOnly",
    "SameSite=Lax",
    "Path=/",
    "Max-Age=0",
    ...(secure ? ["Secure"] : [])
  ].join("; ");
}

function clientIp(headers: Record<string, string | string[] | undefined>): string {
  const forwarded = headers["x-forwarded-for"];
  if (typeof forwarded === "string") {
    return forwarded.split(",")[0]?.trim() ?? "unknown";
  }
  return (
    (typeof headers["x-real-ip"] === "string" && headers["x-real-ip"]) ||
    "unknown"
  );
}

type LoginAttempt = {
  failures: number[];
  blockedUntil: number;
};

export class AuthService {
  readonly #store: PrismaAuthStore;
  readonly #config: ApiConfig;
  readonly #attempts = new Map<string, LoginAttempt>();

  constructor(store: PrismaAuthStore, config: ApiConfig) {
    this.#store = store;
    this.#config = config;
  }

  async ensureBootstrapAdmin(): Promise<void> {
    const existing = await this.#store.findUserByUsername(
      this.#config.bootstrapAdmin.username
    );
    if (existing !== null) {
      return;
    }
    if ((await this.#store.countEnabledAdmins()) > 0) {
      return;
    }

    await this.#store.createUser({
      username: this.#config.bootstrapAdmin.username,
      displayName: this.#config.bootstrapAdmin.displayName,
      passwordHash: await hashPassword(this.#config.bootstrapAdmin.password),
      role: "admin"
    });
  }

  async login(
    request: LoginRequest,
    headers: Record<string, string | string[] | undefined>
  ): Promise<LoginResult> {
    const username = request.username.trim().toLowerCase();
    const attemptKey = `${clientIp(headers)}:${username}`;
    this.#assertNotRateLimited(attemptKey);

    const user = await this.#store.findUserByUsername(username);
    const passwordMatches =
      user !== null && (await verifyPassword(request.password, user.passwordHash));

    if (user === null || !passwordMatches) {
      this.#recordFailure(attemptKey);
      await this.#store.appendAudit({
        actorUserId: user?.id ?? null,
        action: "auth.login_failed",
        targetType: "user",
        targetId: user?.id ?? UNKNOWN_AUDIT_TARGET,
        result: "failure",
        metadata: {
          ipAddress: clientIp(headers),
          userAgent: typeof headers["user-agent"] === "string" ? headers["user-agent"] : null
        }
      });
      throw new AuthProblem("AUTH_REQUIRED", 401, "用户名或密码错误");
    }

    if (user.status !== "active") {
      await this.#store.appendAudit({
        actorUserId: user.id,
        action: "auth.login_disabled",
        targetType: "user",
        targetId: user.id,
        result: "failure"
      });
      throw new AuthProblem("ACCOUNT_DISABLED", 403, "账号已停用");
    }

    if (
      user.mustChangePassword &&
      user.passwordExpiresAt !== null &&
      user.passwordExpiresAt.getTime() <= Date.now()
    ) {
      throw new AuthProblem(
        "AUTH_REQUIRED",
        401,
        "临时密码已过期，请联系管理员重置密码"
      );
    }

    const sessionToken = randomBytes(32).toString("base64url");
    const csrfToken = this.csrfFor(sessionToken);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + IDLE_SESSION_MS);
    await this.#store.createSession({
      userId: user.id,
      tokenHash: sha256(sessionToken),
      csrfTokenHash: sha256(csrfToken),
      lastSeenAt: now,
      expiresAt
    });
    this.#attempts.delete(attemptKey);
    await this.#store.appendAudit({
      actorUserId: user.id,
      action: "auth.login_succeeded",
      targetType: "user",
      targetId: user.id,
      result: "success",
      metadata: {
        ipAddress: clientIp(headers),
        userAgent: typeof headers["user-agent"] === "string" ? headers["user-agent"] : null
      }
    });

    return {
      session: {
        user: toAuthUser(user),
        csrfToken,
        expiresAt: expiresAt.toISOString()
      },
      cookie: cookieValue(
        sessionToken,
        this.#config.nodeEnv === "production",
        Math.floor(IDLE_SESSION_MS / 1_000)
      )
    };
  }

  async authenticate(sessionToken: string | null): Promise<AuthContext> {
    if (sessionToken === null || sessionToken.length < 20) {
      throw new AuthProblem("AUTH_REQUIRED", 401, "请先登录");
    }

    const session = await this.#store.findSessionByTokenHash(sha256(sessionToken));
    const now = new Date();

    if (
      session === null ||
      session.revokedAt !== null ||
      session.expiresAt.getTime() <= now.getTime() ||
      session.createdAt.getTime() + ABSOLUTE_SESSION_MS <= now.getTime()
    ) {
      throw new AuthProblem("AUTH_REQUIRED", 401, "登录状态已失效");
    }
    if (session.user.status !== "active") {
      throw new AuthProblem("ACCOUNT_DISABLED", 403, "账号已停用");
    }

    const csrfToken = this.csrfFor(sessionToken);
    if (sha256(csrfToken) !== session.csrfTokenHash) {
      throw new AuthProblem("AUTH_REQUIRED", 401, "登录状态已失效");
    }

    if (now.getTime() - session.lastSeenAt.getTime() >= TOUCH_INTERVAL_MS) {
      const nextExpiry = new Date(
        Math.min(
          session.createdAt.getTime() + ABSOLUTE_SESSION_MS,
          now.getTime() + IDLE_SESSION_MS
        )
      );
      await this.#store.touchSession(session.id, now, nextExpiry);
      return {
        user: toAuthUser(session.user),
        session: {
          ...session,
          lastSeenAt: now,
          expiresAt: nextExpiry
        },
        csrfToken
      };
    }

    return {
      user: toAuthUser(session.user),
      session,
      csrfToken
    };
  }

  async logout(context: AuthContext): Promise<string> {
    await this.#store.revokeSession(context.session.id, new Date());
    await this.#store.appendAudit({
      actorUserId: context.user.id,
      action: "auth.logout",
      targetType: "user",
      targetId: context.user.id,
      result: "success"
    });
    return clearCookie(this.#config.nodeEnv === "production");
  }

  async createUser(
    actor: AuthContext,
    input: {
      username: string;
      displayName: string;
      password: string;
    }
  ): Promise<AuthUser> {
    if (actor.user.role !== "admin") {
      throw new AuthProblem("FORBIDDEN", 403, "仅管理员可以创建账号");
    }

    const username = input.username.trim().toLowerCase();
    if ((await this.#store.findUserByUsername(username)) !== null) {
      throw new AuthProblem("USERNAME_TAKEN", 409, "用户名已存在");
    }

    try {
      const user = await this.#store.createUser({
        username,
        displayName: input.displayName.trim(),
        passwordHash: await hashPassword(input.password),
        role: "user"
      });
      await this.#store.appendAudit({
        actorUserId: actor.user.id,
        action: "admin.user_created",
        targetType: "user",
        targetId: user.id,
        result: "success"
      });
      return toAuthUser(user);
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "P2002"
      ) {
        throw new AuthProblem("USERNAME_TAKEN", 409, "用户名已存在");
      }
      throw error;
    }
  }

  assertCsrf(
    context: AuthContext,
    csrfHeader: string | string[] | undefined
  ): void {
    const token = Array.isArray(csrfHeader) ? csrfHeader[0] : csrfHeader;
    if (
      token === undefined ||
      token.length < 20 ||
      sha256(token) !== sha256(context.csrfToken)
    ) {
      throw new AuthProblem("FORBIDDEN", 403, "请求校验失败，请刷新页面后重试");
    }
  }

  assertSameOrigin(headers: Record<string, string | string[] | undefined>): void {
    if (this.#config.nodeEnv === "test") {
      return;
    }
    const origin = headers.origin;
    if (typeof origin !== "string" || origin.length === 0) {
      throw new AuthProblem("FORBIDDEN", 403, "请求来源无效");
    }
    const host = headers["x-forwarded-host"] ?? headers.host;
    const hostValue = Array.isArray(host) ? host[0] : host;
    if (typeof hostValue !== "string") {
      throw new AuthProblem("FORBIDDEN", 403, "请求来源无效");
    }
    try {
      const originUrl = new URL(origin);
      if (originUrl.host !== hostValue) {
        throw new AuthProblem("FORBIDDEN", 403, "请求来源无效");
      }
    } catch {
      throw new AuthProblem("FORBIDDEN", 403, "请求来源无效");
    }
  }

  csrfFor(sessionToken: string): string {
    return createHmac("sha256", this.#config.sessionSecret)
      .update(`csrf:${sessionToken}`)
      .digest("base64url");
  }

  clearCookie(): string {
    return clearCookie(this.#config.nodeEnv === "production");
  }

  #assertNotRateLimited(key: string): void {
    const attempt = this.#attempts.get(key);
    if (attempt === undefined) {
      return;
    }
    if (attempt.blockedUntil > Date.now()) {
      throw new AuthProblem(
        "RATE_LIMITED",
        429,
        "登录失败次数过多，请 15 分钟后再试"
      );
    }
    if (attempt.blockedUntil > 0) {
      this.#attempts.delete(key);
    }
  }

  #recordFailure(key: string): void {
    const now = Date.now();
    const attempt = this.#attempts.get(key) ?? {
      failures: [],
      blockedUntil: 0
    };
    attempt.failures = attempt.failures.filter(
      (timestamp) => now - timestamp < LOGIN_WINDOW_MS
    );
    attempt.failures.push(now);
    if (attempt.failures.length >= LOGIN_MAX_FAILURES) {
      attempt.blockedUntil = now + LOGIN_WINDOW_MS;
    }
    this.#attempts.set(key, attempt);
  }
}

export function authUserFromContext(context: AuthContext): AuthUser {
  return context.user;
}
