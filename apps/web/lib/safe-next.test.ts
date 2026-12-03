import { describe, expect, it } from "vitest";
import { safeNextPath } from "./safe-next";

describe("safeNextPath", () => {
  it("keeps same-origin paths", () => {
    expect(safeNextPath("/products")).toBe("/products");
    expect(safeNextPath("/products/abc?tab=facts#price")).toBe(
      "/products/abc?tab=facts#price"
    );
  });

  it("falls back to home for external or ambiguous targets", () => {
    expect(safeNextPath(undefined)).toBe("/");
    expect(safeNextPath("")).toBe("/");
    expect(safeNextPath("https://example.com")).toBe("/");
    expect(safeNextPath("//example.com")).toBe("/");
    expect(safeNextPath("/\\example.com")).toBe("/");
    expect(safeNextPath("/products\\..\\example.com")).toBe("/");
    expect(safeNextPath("javascript:alert(1)")).toBe("/");
    expect(safeNextPath("/\nevil")).toBe("/");
    expect(safeNextPath(`/${"a".repeat(2_048)}`)).toBe("/");
  });
});
