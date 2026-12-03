import Fastify, {
  type FastifyError,
  type FastifyInstance,
  type FastifyRequest
} from "fastify";
import {
  REQUEST_ID_HEADER,
  liveHealthSchema,
  readinessSchema,
  systemStatusSchema
} from "@eco/contracts";
import {
  ProductAccessError,
  ProductFactValidationError,
  type SystemStatusService
} from "@eco/core";
import { ImageProcessingError } from "@eco/imaging";
import { ProviderGatewayError } from "@eco/providers";
import { AuthProblem, type AuthService } from "./auth.js";
import { registerAuthRoutes } from "./auth-routes.js";
import { createErrorEnvelope, ProblemError } from "./errors.js";
import { MultipartError } from "./multipart.js";
import {
  registerProductRoutes,
  type ProductRouteDependencies
} from "./product-routes.js";
import { resolveRequestId } from "./request-id.js";
import { securityHeaders } from "./security-headers.js";

export type ApiAppOptions = {
  version: string;
  nodeEnv: "development" | "test" | "production";
  logLevel: "fatal" | "error" | "warn" | "info" | "debug" | "trace" | "silent";
  statusService: SystemStatusService;
  logger?: false;
  authService?: AuthService;
  productDependencies?: ProductRouteDependencies;
};

function requestId(request: FastifyRequest): string {
  return String(request.id);
}

export function buildApiApp(options: ApiAppOptions): FastifyInstance {
  const app = Fastify({
    logger:
      options.logger === false
        ? false
        : {
            level: options.logLevel,
            redact: {
              paths: [
                "req.headers.authorization",
                "req.headers.cookie",
                "res.headers.set-cookie",
                "req.headers.x-api-key",
                "*.apiKey",
                "*.secretKey"
              ],
              censor: "[REDACTED]"
            }
          },
    genReqId: (request) => resolveRequestId(request.headers[REQUEST_ID_HEADER])
  });

  app.addHook("onRequest", async (request, reply) => {
    reply.header(REQUEST_ID_HEADER, requestId(request));

    for (const [name, value] of Object.entries(securityHeaders(request))) {
      reply.header(name, value);
    }
  });

  app.setNotFoundHandler(async (request, reply) => {
    return reply
      .status(404)
      .send(
        createErrorEnvelope({
          code: "NOT_FOUND",
          message: "请求的资源不存在。",
          requestId: requestId(request)
        })
      );
  });

  app.setErrorHandler(
    async (error: FastifyError | ProblemError, request, reply) => {
      if (error instanceof ProblemError) {
        return reply
          .status(error.statusCode)
          .send(
            createErrorEnvelope({
              code: error.code,
              message: error.message,
              requestId: requestId(request),
              ...(error.details === undefined ? {} : { details: error.details })
            })
          );
      }

      if ("validation" in error && error.validation !== undefined) {
        return reply.status(422).send(
          createErrorEnvelope({
            code: "VALIDATION_FAILED",
            message: "请求参数校验失败。",
            requestId: requestId(request),
            details: {
              issues: error.validation
            }
          })
        );
      }

      if (error instanceof AuthProblem) {
        if (
          error.code === "RATE_LIMITED" &&
          typeof error.details?.retryAfterSeconds === "number"
        ) {
          reply.header("retry-after", String(error.details.retryAfterSeconds));
        }

        return reply
          .status(error.statusCode)
          .send(
            createErrorEnvelope({
              code: error.code,
              message: error.message,
              requestId: requestId(request),
              ...(error.details === undefined ? {} : { details: error.details })
            })
          );
      }

      if (error instanceof ProductAccessError) {
        const statusCode =
          error.code === "NOT_FOUND"
            ? 404
            : error.code === "FORBIDDEN"
              ? 403
              : 409;
        return reply.status(statusCode).send(
          createErrorEnvelope({
            code: error.code,
            message: error.message,
            requestId: requestId(request)
          })
        );
      }

      if (error instanceof ProductFactValidationError) {
        return reply.status(422).send(
          createErrorEnvelope({
            code: "VALIDATION_FAILED",
            message: error.message,
            requestId: requestId(request),
            details: { fieldKey: error.fieldKey }
          })
        );
      }

      if (error instanceof MultipartError) {
        return reply.status(error.statusCode).send(
          createErrorEnvelope({
            code: "VALIDATION_FAILED",
            message: error.message,
            requestId: requestId(request)
          })
        );
      }

      if (error instanceof ImageProcessingError) {
        return reply.status(422).send(
          createErrorEnvelope({
            code: "VALIDATION_FAILED",
            message: error.message,
            requestId: requestId(request)
          })
        );
      }

      if (error instanceof ProviderGatewayError) {
        return reply.status(503).send(
          createErrorEnvelope({
            code: "PROVIDER_UNAVAILABLE",
            message: error.summary,
            requestId: requestId(request)
          })
        );
      }

      request.log.error({ err: error }, "Unhandled API error");

      return reply.status(500).send(
        createErrorEnvelope({
          code: "INTERNAL_ERROR",
          message: "系统暂时无法处理该请求。",
          requestId: requestId(request)
        })
      );
    }
  );

  app.addContentTypeParser(
    /^multipart\/form-data/i,
    {
      parseAs: "buffer",
      bodyLimit: 52 * 1024 * 1024
    },
    (_request, body, done) => {
      done(null, body);
    }
  );

  if (options.authService !== undefined) {
    registerAuthRoutes(app, options.authService);
  }

  if (options.productDependencies !== undefined) {
    registerProductRoutes(app, options.productDependencies);
  }

  app.get("/api/health/live", async (request, reply) => {
    reply.header("cache-control", "no-store");

    return liveHealthSchema.parse({
      status: "ok",
      service: "api",
      version: options.version,
      requestId: requestId(request),
      checkedAt: new Date().toISOString()
    });
  });

  app.get("/api/health/ready", async (request, reply) => {
    const readiness = await options.statusService.readiness(requestId(request));
    reply.header("cache-control", "no-store");
    reply.status(readiness.ready ? 200 : 503);

    return readinessSchema.parse(readiness);
  });

  app.get("/api/system/status", async (request, reply) => {
    const status = await options.statusService.inspect(requestId(request));
    reply.header("cache-control", "no-store");

    return systemStatusSchema.parse(status);
  });

  return app;
}
