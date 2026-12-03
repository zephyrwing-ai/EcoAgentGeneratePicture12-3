import {
  providerRetryability,
  type ProviderErrorCode
} from "@eco/contracts";

const MAX_DIAGNOSTIC_LENGTH = 500;

const providerDiagnosticSummary: Readonly<Record<ProviderErrorCode, string>> = {
  PROVIDER_AUTH_FAILED: "Provider authentication failed",
  PROVIDER_QUOTA_EXCEEDED: "Provider quota was exceeded",
  PROVIDER_RATE_LIMITED: "Provider rate limit was reached",
  PROVIDER_TIMEOUT: "Provider call exceeded its deadline",
  PROVIDER_UNAVAILABLE: "Provider is temporarily unavailable",
  PROVIDER_CONTENT_REJECTED: "Provider rejected the content",
  PROVIDER_INVALID_INPUT: "Provider rejected the input",
  PROVIDER_INVALID_OUTPUT: "Provider returned an invalid result",
  PROVIDER_CANCELLED: "Provider call was cancelled"
};

function escapedForJson(value: string): string {
  return JSON.stringify(value).slice(1, -1);
}

export function providerErrorSummary(code: ProviderErrorCode): string {
  return providerDiagnosticSummary[code];
}

export function redactProviderDiagnostic(
  value: string,
  sensitiveValues: readonly string[] = []
): string {
  const uniqueSensitiveValues = [...new Set(sensitiveValues)]
    .filter((sensitiveValue) => sensitiveValue.length > 0)
    .sort((left, right) => right.length - left.length);
  let redacted = value;

  for (const sensitiveValue of uniqueSensitiveValues) {
    redacted = redacted
      .split(sensitiveValue)
      .join("[redacted-input]")
      .split(escapedForJson(sensitiveValue))
      .join("[redacted-input]");
  }

  const printable = Array.from(redacted, (character) => {
    const code = character.charCodeAt(0);
    return code < 32 || code === 127 ? " " : character;
  }).join("");

  return printable
    .replace(/\bdata:[^\s"'<>]+/gi, "[redacted-data]")
    .replace(/\bhttps?:\/\/[^\s"'<>]+/gi, "[redacted-url]")
    .replace(/\bBearer\s+[^\s,;]+/gi, "Bearer [redacted]")
    .replace(
      /\b(api[_-]?key|access[_-]?key|secret[_-]?key|token|signature|credential)\b\s*[:=]\s*[^\s,;]+/gi,
      "$1=[redacted]"
    )
    .replace(/[A-Za-z0-9+/=]{80,}/g, "[redacted]")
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
  }) {
    super(`Provider call failed with ${input.code}`);
    this.name = "ProviderGatewayError";
    this.code = input.code;
    this.retryable = providerRetryability[input.code];
    this.summary = providerErrorSummary(input.code);
    this.provider = input.provider;
    this.model = input.model;
    this.requestId = input.requestId;
  }
}
