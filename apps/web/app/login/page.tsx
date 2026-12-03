import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { safeNextPath } from "../../lib/safe-next";
import { getServerSession } from "../../lib/auth/server-session";
import { LoginForm } from "./login-form";

export const metadata: Metadata = {
  title: "登录 · EcoAgent"
};

type LoginPageProps = {
  searchParams: Promise<{ next?: string; reason?: string }>;
};

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const { next, reason } = await searchParams;
  const nextPath = safeNextPath(next);
  const current = await getServerSession();

  if (current.kind === "authenticated") {
    redirect(
      current.session.user.mustChangePassword
        ? `/account/password?next=${encodeURIComponent(nextPath)}`
        : nextPath
    );
  }

  return (
    <LoginForm
      next={nextPath}
      accountDisabled={reason === "account_disabled" || current.kind === "disabled"}
      bootstrapError={current.kind === "unavailable" ? current.message : null}
    />
  );
}
