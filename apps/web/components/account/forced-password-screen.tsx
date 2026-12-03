"use client";

import type { AuthSession } from "@eco/contracts";
import { useEffect } from "react";
import { logout, seedSession } from "../../lib/auth-client";
import { PasswordChangeForm } from "./password-change-form";
import styles from "./account.module.css";

export function ForcedPasswordScreen({
  session,
  nextPath
}: {
  session: AuthSession;
  nextPath: string;
}) {
  useEffect(() => {
    seedSession(session);
  }, [session]);

  async function signOut(): Promise<void> {
    try {
      await logout();
    } finally {
      window.location.assign("/login");
    }
  }

  return (
    <main className={styles.forcedPage}>
      <section className={styles.forcedCard} aria-labelledby="forced-password-title">
        <a className={styles.wordmark} href="/" aria-label="EcoAgent 首页">
          <span>EA</span>
          EcoAgent
        </a>
        <p className={styles.eyebrow}>Secure your account</p>
        <h1 id="forced-password-title">先设置一个新密码</h1>
        <p className={styles.lede}>
          当前账号使用临时密码。完成修改后即可继续进入工作台。
        </p>
        <PasswordChangeForm
          forced
          onComplete={() => {
            window.location.assign(nextPath);
          }}
        />
        <button className={styles.quietButton} type="button" onClick={() => void signOut()}>
          退出登录
        </button>
      </section>
    </main>
  );
}
