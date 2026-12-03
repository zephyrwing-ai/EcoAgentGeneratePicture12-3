import { describe, expect, it } from "vitest";
import {
  authSessionSchema,
  passwordChangeRequestSchema,
  profileUpdateRequestSchema
} from "../src/auth.js";

describe("auth contracts", () => {
  it("requires both idle and absolute session deadlines", () => {
    const result = authSessionSchema.safeParse({
      user: {
        id: "00000000-0000-4000-8000-000000000001",
        username: "manager01",
        displayName: "店长",
        role: "user",
        status: "active",
        mustChangePassword: false
      },
      csrfToken: "a".repeat(43),
      expiresAt: "2026-12-10T08:00:00.000Z"
    });

    expect(result.success).toBe(false);
  });

  it("validates password and display-name length by Unicode code point", () => {
    expect(
      passwordChangeRequestSchema.safeParse({
        currentPassword: "current-password",
        newPassword: "密".repeat(10)
      }).success
    ).toBe(true);
    expect(
      profileUpdateRequestSchema.safeParse({
        displayName: "店".repeat(64)
      }).success
    ).toBe(true);
    expect(
      profileUpdateRequestSchema.safeParse({
        displayName: "店".repeat(65)
      }).success
    ).toBe(false);
  });
});
