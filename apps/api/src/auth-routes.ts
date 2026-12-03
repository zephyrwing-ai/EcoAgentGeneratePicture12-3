import {
  createUserRequestSchema,
  loginRequestSchema,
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

  app.get("/api/auth/session", async (request) => {
    const context = await requireAuthContext(request, authService, false);
    const session: AuthSession = {
      user: context.user,
      csrfToken: context.csrfToken,
      expiresAt: context.session.expiresAt.toISOString()
    };
    return session;
  });

  app.post("/api/auth/logout", async (request, reply) => {
    const context = await requireAuthContext(request, authService, true);
    const cookie = await authService.logout(context);
    reply.header("set-cookie", cookie);
    return { ok: true };
  });

  app.post("/api/admin/users", async (request, reply) => {
    const context = await requireAuthContext(request, authService, true);
    const body = parseBody(createUserRequestSchema, request.body);
    const user = await authService.createUser(context, body);
    return reply.status(201).send({ user });
  });
}
