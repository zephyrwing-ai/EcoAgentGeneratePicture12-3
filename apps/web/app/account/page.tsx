import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AccountScreen } from "../../components/account/account-screen";
import { getServerSession } from "../../lib/auth/server-session";
import styles from "../../components/account/account.module.css";

export const metadata: Metadata = {
  title: "账号设置 · EcoAgent"
};

export default async function AccountPage() {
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
            {current.message} 请检查 API 状态后重新打开账号设置。
          </p>
          <a className={styles.primaryButton} href="/account">
            重新加载
          </a>
        </section>
      </main>
    );
  }

  if (current.session.user.mustChangePassword) {
    redirect("/account/password?next=/account");
  }

  return <AccountScreen initialSession={current.session} />;
}
