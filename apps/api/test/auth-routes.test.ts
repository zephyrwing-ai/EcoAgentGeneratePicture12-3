import { afterEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { readApiConfig, SystemStatusService } from "@eco/core";
import type {
  AuditInput,
  AuditRecord,
  AuthUserRecord,
  PrismaAuthStore,
  SessionRecord
} from "@eco/db";
import { AuthService, hashPassword } from "../src/auth.js";
import { buildApiApp } from "../src/app.js";

let app: FastifyInstance | undefined;

function config() {
  return readApiConfig({
    NODE_ENV: "test",
    PROVIDER_MODE: "mock",
    DATABASE_URL: "postgresql://eco:eco@localhost:5432/eco?schema=public",
    MINIO_ENDPOINT: "minio",
    MINIO_ROOT_USER: "eco_minio",
    MINIO_ROOT_PASSWORD: "eco_minio_local_password",
    MINIO_BUCKET: "eco-agent-private",
    SESSION_SECRET: "test-session-secret-at-least-24-chars",
    BOOTSTRAP_ADMIN_USERNAME: "admin",
    BOOTSTRAP_ADMIN_PASSWORD: "eco-local-admin-password",
    BOOTSTRAP_ADMIN_DISPLAY_NAME: "管理员"
  });
}

async function createTestApp(): Promise<FastifyInstance> {
  const settings = config();
  const sessions = new Map<string, SessionRecord>();
  const audits: AuditRecord[] = [];
  const user: AuthUserRecord = {
    id: "00000000-0000-4000-8000-000000000001",
    username: "admin",
    displayName: "管理员",
    passwordHash: await hashPassword("eco-local-admin-password"),
    role: "admin" as const,
    status: "active" as const,
    mustChangePassword: false,
    passwordExpiresAt: null,
    createdAt: new Date(),
    updatedAt: new Date()
  };
  const store = {
    async findUserByUsername(username: string) {
      return username === user.username ? user : null;
    },
    async findUserById(id: string) {
      return id === user.id ? user : null;
    },
    async countEnabledAdmins() {
      return 1;
    },
    async createSession(input: {
      userId: string;
      tokenHash: string;
      csrfTokenHash: string;
      lastSeenAt: Date;
      expiresAt: Date;
    }) {
      const session: SessionRecord = {
        id: crypto.randomUUID(),
        userId: input.userId,
        tokenHash: input.tokenHash,
        csrfTokenHash: input.csrfTokenHash,
        createdAt: input.lastSeenAt,
        lastSeenAt: input.lastSeenAt,
        expiresAt: input.expiresAt,
        revokedAt: null,
        user
      };
      sessions.set(input.tokenHash, session);
      return session;
    },
    async findSessionByTokenHash(tokenHash: string) {
      return sessions.get(tokenHash) ?? null;
    },
    async touchSession() {},
    async revokeSession(sessionId: string) {
      for (const session of sessions.values()) {
        if (session.id === sessionId) {
          session.revokedAt = new Date();
        }
      }
    },
    async revokeOtherSessions(userId: string, currentSessionId: string) {
      for (const session of sessions.values()) {
        if (session.userId === userId && session.id !== currentSessionId) {
          session.revokedAt = new Date();
        }
      }
    },
    async updateDisplayName(userId: string, displayName: string) {
      if (userId !== user.id) {
        throw new Error("user missing");
      }
      user.displayName = displayName;
      return user;
    },
    async updatePassword(userId: string, passwordHash: string) {
      if (userId !== user.id) {
        throw new Error("user missing");
      }
      user.passwordHash = passwordHash;
      user.mustChangePassword = false;
      user.passwordExpiresAt = null;
      return user;
    },
    async listAuditEventsForUser(_userId: string, limit: number) {
      return audits.slice(0, limit);
    },
    async appendAudit(input: AuditInput) {
      audits.unshift({
        id: crypto.randomUUID(),
        action: input.action,
        targetType: input.targetType,
        targetId: input.targetId,
        result: input.result,
        metadata: (input.metadata ?? {}) as AuditRecord["metadata"],
        createdAt: new Date()
      });
    }
  } as unknown as PrismaAuthStore;

  const authService = new AuthService(store, settings);
  const statusService = new SystemStatusService({
    version: "test",
    startedAt: new Date().toISOString(),
    probes: {
      postgres: async () => ({ state: "up" }),
      objectStorage: async () => ({ state: "up" }),
      worker: async () => ({ state: "up" })
    }
  });

  app = buildApiApp({
    version: "test",
    nodeEnv: "test",
    logLevel: "silent",
    statusService,
    authService,
    logger: false
  });
  return app;
}

afterEach(async () => {
  await app?.close();
  app = undefined;
});

describe("auth routes", () => {
  it("logs in, reads the session and logs out", async () => {
    const instance = await createTestApp();
    const login = await instance.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: {
        username: "admin",
        password: "eco-local-admin-password"
      }
    });

    expect(login.statusCode).toBe(200);
    const cookie = login.headers["set-cookie"];
    expect(cookie).toContain("eco_session=");
    const csrfToken = login.json().csrfToken as string;

    const session = await instance.inject({
      method: "GET",
      url: "/api/auth/session",
      headers: {
        cookie: cookie?.split(";")[0] ?? ""
      }
    });
    expect(session.statusCode).toBe(200);
    expect(session.json().user.username).toBe("admin");

    const logout = await instance.inject({
      method: "POST",
      url: "/api/auth/logout",
      headers: {
        cookie: cookie?.split(";")[0] ?? "",
        "x-csrf-token": csrfToken
      }
    });
    expect(logout.statusCode).toBe(200);

    const afterLogout = await instance.inject({
      method: "GET",
      url: "/api/auth/session",
      headers: {
        cookie: cookie?.split(";")[0] ?? ""
      }
    });
    expect(afterLogout.statusCode).toBe(401);
  });

  it("updates the display name with CSRF protection", async () => {
    const instance = await createTestApp();
    const login = await instance.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: {
        username: "admin",
        password: "eco-local-admin-password"
      }
    });
    const cookie = login.headers["set-cookie"]?.split(";")[0] ?? "";
    const csrfToken = login.json().csrfToken as string;

    const rejected = await instance.inject({
      method: "PATCH",
      url: "/api/auth/profile",
      headers: { cookie },
      payload: { displayName: "新店长" }
    });
    expect(rejected.statusCode).toBe(403);

    const updated = await instance.inject({
      method: "PATCH",
      url: "/api/auth/profile",
      headers: {
        cookie,
        "x-csrf-token": csrfToken
      },
      payload: { displayName: "新店长" }
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json().user.displayName).toBe("新店长");
  });

  it("changes the password and revokes other sessions", async () => {
    const instance = await createTestApp();
    const first = await instance.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: {
        username: "admin",
        password: "eco-local-admin-password"
      }
    });
    const second = await instance.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: {
        username: "admin",
        password: "eco-local-admin-password"
      }
    });
    const firstCookie = first.headers["set-cookie"]?.split(";")[0] ?? "";
    const secondCookie = second.headers["set-cookie"]?.split(";")[0] ?? "";
    const csrfToken = second.json().csrfToken as string;

    const wrong = await instance.inject({
      method: "POST",
      url: "/api/auth/password",
      headers: {
        cookie: secondCookie,
        "x-csrf-token": csrfToken
      },
      payload: {
        currentPassword: "wrong-password",
        newPassword: "new-secure-password"
      }
    });
    expect(wrong.statusCode).toBe(422);

    const changed = await instance.inject({
      method: "POST",
      url: "/api/auth/password",
      headers: {
        cookie: secondCookie,
        "x-csrf-token": csrfToken
      },
      payload: {
        currentPassword: "eco-local-admin-password",
        newPassword: "new-secure-password"
      }
    });
    expect(changed.statusCode).toBe(200);

    const firstSession = await instance.inject({
      method: "GET",
      url: "/api/auth/session",
      headers: { cookie: firstCookie }
    });
    expect(firstSession.statusCode).toBe(401);

    const oldLogin = await instance.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: {
        username: "admin",
        password: "eco-local-admin-password"
      }
    });
    expect(oldLogin.statusCode).toBe(401);

    const newLogin = await instance.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: {
        username: "admin",
        password: "new-secure-password"
      }
    });
    expect(newLogin.statusCode).toBe(200);
  });

  it("returns the current user's security events", async () => {
    const instance = await createTestApp();
    const login = await instance.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: {
        username: "admin",
        password: "eco-local-admin-password"
      }
    });
    const cookie = login.headers["set-cookie"]?.split(";")[0] ?? "";

    const audit = await instance.inject({
      method: "GET",
      url: "/api/auth/audit",
      headers: { cookie }
    });
    expect(audit.statusCode).toBe(200);
    expect(audit.json().items[0].action).toBe("auth.login_succeeded");
  });
});
