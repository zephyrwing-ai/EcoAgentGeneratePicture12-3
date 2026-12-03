import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ForcedPasswordScreen } from "../../../components/account/forced-password-screen";
import { getServerSession } from "../../../lib/auth/server-session";
import { safeNextPath } from "../../../lib/safe-next";
import styles from "../../../components/account/account.module.css";

export const metadata: Metadata = {
  title: "设置新密码 · EcoAgent"
};

type PasswordPageProps = {
  searchParams: Promise<{ next?: string }>;
};

export default async function PasswordPage({ searchParams }: PasswordPageProps) {
  const { next } = await searchParams;
  const nextPath = safeNextPath(next);
  const destination =
    nextPath === "/account/password" || nextPath.startsWith("/account/password?")
      ? "/account"
      : nextPath;
  const current = await getServerSession();

  if (current.kind === "anonymous") {
    redirect("/login?next=/account");
  }

  if (current.kind === "disabled") {
    redirect("/login?reason=account_disabled&next=/account");
  }

  if (current.kind === "unavailable") {
    return (
      <main className={styles.forcedPage}>
        <section className={styles.forcedCard}>
          <p className={styles.eyebrow}>Session unavailable</p>
          <h1>暂时无法读取账号</h1>
          <p className={styles.lede}>
            {current.message} 请检查 API 状态后重新打开密码设置。
          </p>
          <a className={styles.primaryButton} href="/account/password">
            重新加载
          </a>
        </section>
      </main>
    );
  }

  if (!current.session.user.mustChangePassword) {
    redirect(destination);
  }

  return <ForcedPasswordScreen session={current.session} nextPath={destination} />;
}
