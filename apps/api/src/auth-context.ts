import type { FastifyRequest } from "fastify";
import { sessionTokenFromCookie, type AuthContext, type AuthService } from "./auth.js";

export async function requireAuthContext(
  request: FastifyRequest,
  authService: AuthService,
  mutation: boolean
): Promise<AuthContext> {
  if (mutation) {
    authService.assertSameOrigin(
      request.headers as Record<string, string | string[] | undefined>
    );
  }

  const context = await authService.authenticate(
    sessionTokenFromCookie(request.headers.cookie)
  );
  if (mutation) {
    authService.assertCsrf(context, request.headers["x-csrf-token"]);
  }
  return context;
}
