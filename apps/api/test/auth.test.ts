import { describe, expect, it } from "vitest";
import { sessionTokenFromCookie } from "../src/auth.js";

describe("session cookie parsing", () => {
  it("reads and decodes the session token", () => {
    expect(sessionTokenFromCookie("eco_session=abc%2Fdef; other=value")).toBe(
      "abc/def"
    );
  });

  it("returns null when the cookie is missing", () => {
    expect(sessionTokenFromCookie(undefined)).toBeNull();
    expect(sessionTokenFromCookie("other=value")).toBeNull();
  });

  it("does not throw on malformed percent encoding", () => {
    expect(sessionTokenFromCookie("eco_session=%E0%A4%A")).toBe("%E0%A4%A");
  });
});
