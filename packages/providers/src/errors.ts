import {
  providerRetryability,
  type ProviderErrorCode,
  type ProviderFailure
} from "@eco/contracts";

const MAX_DIAGNOSTIC_LENGTH = 500;

export function redactProviderDiagnostic(value: string): string {
  return value
    .replace(/\bdata:[^\s"'<>]+/gi, "[redacted-data]")
    .replace(/\bhttps?:\/\/[^\s"'<>]+/gi, "[redacted-url]")
    .replace(/\bBearer\s+[^\s,;]+/gi, "Bearer [redacted]")
    .replace(
      /\b(api[_-]?key|access[_-]?key|secret[_-]?key|token|signature|credential)\b\s*[:=]\s*[^\s,;]+/gi,
      "$1=[redacted]"
    )
    .replace(/[A-Za-z0-9+/=]{80,}/g, "[redacted]")
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_DIAGNOSTIC_LENGTH);
}

export class AdapterProviderError extends Error {
  readonly code: ProviderErrorCode;
  readonly retryable: boolean;
  readonly summary: string;

  constructor(code: ProviderErrorCode, summary: string) {
    const redactedSummary = redactProviderDiagnostic(summary);
    super(redactedSummary);
    this.name = "AdapterProviderError";
    this.code = code;
    this.retryable = providerRetryability[code];
    this.summary = redactedSummary;
  }
}

export class ProviderGatewayError extends Error {
  readonly code: ProviderErrorCode;
  readonly retryable: boolean;
  readonly summary: string;
  readonly provider: string;
  readonly model: string;
  readonly requestId: string;

  constructor(input: {
    code: ProviderErrorCode;
    provider: string;
    model: string;
    requestId: string;
    summary: string;
  }) {
    super(`Provider call failed with ${input.code}`);
    this.name = "ProviderGatewayError";
    this.code = input.code;
    this.retryable = providerRetryability[input.code];
    this.summary = redactProviderDiagnostic(input.summary);
    this.provider = input.provider;
    this.model = input.model;
    this.requestId = input.requestId;
  }
}

export function toProviderFailure(error: ProviderGatewayError): ProviderFailure {
  return {
    code: error.code,
    message: error.summary || error.code,
    retryable: error.retryable
  };
}

export function normalizeUnknownError(error: unknown): {
  code: ProviderErrorCode;
  summary: string;
} {
  if (error instanceof AdapterProviderError) {
    return { code: error.code, summary: error.summary };
  }

  if (error instanceof ProviderGatewayError) {
    return { code: error.code, summary: error.summary };
  }

  if (error instanceof Error) {
    return {
      code: "PROVIDER_UNAVAILABLE",
      summary: redactProviderDiagnostic(error.message)
    };
  }

  return {
    code: "PROVIDER_UNAVAILABLE",
    summary: "Unknown provider failure"
  };
}
