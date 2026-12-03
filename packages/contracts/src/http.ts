import { z } from "zod";

export const REQUEST_ID_HEADER = "x-request-id";

export const apiErrorCodeSchema = z.enum([
  "AUTH_REQUIRED",
  "FORBIDDEN",
  "ACCOUNT_DISABLED",
  "NOT_FOUND",
  "CONFLICT",
  "VALIDATION_FAILED",
  "RATE_LIMITED",
  "INTERNAL_ERROR",
  "PROVIDER_UNAVAILABLE",
  "USERNAME_TAKEN",
  "LAST_ADMIN_PROTECTED",
  "IDEMPOTENCY_KEY_REUSED",
  "JOB_NOT_CANCELLABLE",
  "OUTPUT_NOT_RETRYABLE",
  "DOWNLOAD_NOT_READY",
  "POLICY_LAYOUT_FAILED"
]);

export type ApiErrorCode = z.infer<typeof apiErrorCodeSchema>;

export const apiErrorSchema = z.object({
  error: z.object({
    code: apiErrorCodeSchema,
    message: z.string().min(1),
    requestId: z.string().min(1),
    details: z.record(z.string(), z.unknown()).optional()
  })
});

export type ApiError = z.infer<typeof apiErrorSchema>;

export const httpStatusByErrorCode: Readonly<Record<ApiErrorCode, number>> = {
  AUTH_REQUIRED: 401,
  FORBIDDEN: 403,
  ACCOUNT_DISABLED: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  VALIDATION_FAILED: 422,
  RATE_LIMITED: 429,
  INTERNAL_ERROR: 500,
  PROVIDER_UNAVAILABLE: 503,
  USERNAME_TAKEN: 409,
  LAST_ADMIN_PROTECTED: 409,
  IDEMPOTENCY_KEY_REUSED: 409,
  JOB_NOT_CANCELLABLE: 409,
  OUTPUT_NOT_RETRYABLE: 409,
  DOWNLOAD_NOT_READY: 409,
  POLICY_LAYOUT_FAILED: 422
};

const requestIdPattern = /^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/;

export function isValidRequestId(value: string): boolean {
  return requestIdPattern.test(value);
}
