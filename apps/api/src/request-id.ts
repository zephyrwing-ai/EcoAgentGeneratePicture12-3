import { randomUUID } from "node:crypto";
import { isValidRequestId } from "@eco/contracts";

export function resolveRequestId(header: string | string[] | undefined): string {
  const candidate = Array.isArray(header) ? header[0] : header;

  if (candidate !== undefined && isValidRequestId(candidate)) {
    return candidate;
  }

  return `req_${randomUUID().replaceAll("-", "")}`;
}
