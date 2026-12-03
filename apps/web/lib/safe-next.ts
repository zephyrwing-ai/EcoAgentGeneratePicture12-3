const DEFAULT_NEXT = "/";
const MAX_NEXT_PATH_LENGTH = 2_048;

export function safeNextPath(value: string | undefined | null): string {
  if (
    value === undefined ||
    value === null ||
    value.length === 0 ||
    value.length > MAX_NEXT_PATH_LENGTH
  ) {
    return DEFAULT_NEXT;
  }

  const candidate = value.trim();

  if (
    !candidate.startsWith("/") ||
    candidate.startsWith("//") ||
    candidate.includes("\\") ||
    Array.from(candidate).some((character) => {
      const code = character.codePointAt(0) ?? 0;
      return code < 0x20 || code === 0x7f;
    })
  ) {
    return DEFAULT_NEXT;
  }

  try {
    const resolved = new URL(candidate, "https://local.invalid");
    return resolved.origin === "https://local.invalid"
      ? `${resolved.pathname}${resolved.search}${resolved.hash}`
      : DEFAULT_NEXT;
  } catch {
    return DEFAULT_NEXT;
  }
}
