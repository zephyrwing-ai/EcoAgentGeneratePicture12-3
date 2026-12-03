import type { FastifyRequest } from "fastify";

export function securityHeaders(request: FastifyRequest): Readonly<Record<string, string>> {
  const headers: Record<string, string> = {
    "content-security-policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
    "cross-origin-resource-policy": "same-origin",
    "referrer-policy": "no-referrer",
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY"
  };

  if (request.headers["x-forwarded-proto"] === "https") {
    headers["strict-transport-security"] = "max-age=31536000; includeSubDomains";
  }

  return headers;
}
