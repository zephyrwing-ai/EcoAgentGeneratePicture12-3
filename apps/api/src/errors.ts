import {
  apiErrorSchema,
  httpStatusByErrorCode,
  type ApiError,
  type ApiErrorCode
} from "@eco/contracts";

export class ProblemError extends Error {
  readonly code: ApiErrorCode;
  readonly statusCode: number;
  readonly details?: Record<string, unknown>;

  constructor(
    code: ApiErrorCode,
    message: string,
    options: {
      details?: Record<string, unknown>;
      cause?: unknown;
    } = {}
  ) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = "ProblemError";
    this.code = code;
    this.statusCode = httpStatusByErrorCode[code];

    if (options.details !== undefined) {
      this.details = options.details;
    }
  }
}

export function createErrorEnvelope(input: {
  code: ApiErrorCode;
  message: string;
  requestId: string;
  details?: Record<string, unknown>;
}): ApiError {
  return apiErrorSchema.parse({
    error: {
      code: input.code,
      message: input.message,
      requestId: input.requestId,
      ...(input.details === undefined ? {} : { details: input.details })
    }
  });
}
