import {
  createUserRequestSchema,
  loginRequestSchema,
  passwordChangeRequestSchema,
  profileUpdateRequestSchema,
  type AuthSession
} from "@eco/contracts";
import type { FastifyInstance } from "fastify";
import type { ZodType } from "zod";
import type { AuthService } from "./auth.js";
import { requireAuthContext } from "./auth-context.js";
import { ProblemError } from "./errors.js";

function parseBody<T>(
  schema: ZodType<T>,
  body: unknown
): T {
  const result = schema.safeParse(body);
  if (result.success) {
    return result.data;
  }
  throw new ProblemError("VALIDATION_FAILED", "请求参数校验失败", {
    details: {
      issues: result.error.issues.map((issue) => ({
        path: issue.path.map(String).join("."),
        message: issue.message
      }))
    }
  });
}

export function registerAuthRoutes(
  app: FastifyInstance,
  authService: AuthService
): void {
  app.post("/api/auth/login", async (request, reply) => {
    authService.assertSameOrigin(
      request.headers as Record<string, string | string[] | undefined>
    );
    const body = parseBody(loginRequestSchema, request.body);
    const result = await authService.login(body, request.headers);
    reply.header("set-cookie", result.cookie);
    reply.header("cache-control", "no-store");
    return result.session;
  });

  app.get("/api/auth/session", async (request, reply) => {
    const context = await requireAuthContext(request, authService, false);
    const session: AuthSession = {
      user: context.user,
      csrfToken: context.csrfToken,
      expiresAt: context.session.expiresAt.toISOString(),
      absoluteExpiresAt: new Date(
        context.session.createdAt.getTime() + 30 * 24 * 60 * 60 * 1_000
      ).toISOString()
    };
    reply.header("cache-control", "no-store");
    return session;
  });

  app.post("/api/auth/logout", async (request, reply) => {
    const context = await requireAuthContext(request, authService, true);
    const cookie = await authService.logout(context);
    reply.header("set-cookie", cookie);
    return { ok: true };
  });

  app.patch("/api/auth/profile", async (request, reply) => {
    const context = await requireAuthContext(request, authService, true);
    const body = parseBody(profileUpdateRequestSchema, request.body);
    const user = await authService.updateProfile(context, body);
    reply.header("cache-control", "no-store");
    return { user };
  });

  app.post("/api/auth/password", async (request, reply) => {
    const context = await requireAuthContext(request, authService, true);
    const body = parseBody(passwordChangeRequestSchema, request.body);
    const session = await authService.changePassword(context, body);
    reply.header("cache-control", "no-store");
    return session;
  });

  app.get("/api/auth/audit", async (request, reply) => {
    const context = await requireAuthContext(request, authService, false);
    const query = request.query as { limit?: string };
    const limit = query.limit === undefined ? 20 : Number(query.limit);

    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      throw new ProblemError("VALIDATION_FAILED", "limit 需要在 1 至 100 之间");
    }

    reply.header("cache-control", "no-store");
    return authService.listAuditEvents(context, limit);
  });

  app.post("/api/admin/users", async (request, reply) => {
    const context = await requireAuthContext(request, authService, true);
    const body = parseBody(createUserRequestSchema, request.body);
    const user = await authService.createUser(context, body);
    return reply.status(201).send({ user });
  });
}
