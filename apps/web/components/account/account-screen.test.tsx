import type { AuthSession } from "@eco/contracts";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AccountScreen } from "./account-screen";
import { ForcedPasswordScreen } from "./forced-password-screen";

function session(mustChangePassword = false): AuthSession {
  return {
    user: {
      id: "00000000-0000-4000-8000-000000000001",
      username: "manager01",
      displayName: "王店长",
      role: "user",
      status: "active",
      mustChangePassword
    },
    csrfToken: "a".repeat(43),
    expiresAt: "2026-12-10T08:00:00.000Z",
    absoluteExpiresAt: "2027-01-02T08:00:00.000Z"
  };
}

describe("account screens", () => {
  it("renders identity, display-name and password controls", () => {
    const html = renderToStaticMarkup(
      <AccountScreen initialSession={session()} />
    );

    expect(html).toContain("王店长");
    expect(html).toContain("@manager01");
    expect(html).toContain("保存显示名称");
    expect(html).toContain("修改密码");
    expect(html).toContain("最近安全事件");
  });

  it("renders the forced password change screen", () => {
    const html = renderToStaticMarkup(
      <ForcedPasswordScreen session={session(true)} nextPath="/products" />
    );

    expect(html).toContain("先设置一个新密码");
    expect(html).toContain("当前临时密码");
    expect(html).toContain("修改并继续");
  });
});
