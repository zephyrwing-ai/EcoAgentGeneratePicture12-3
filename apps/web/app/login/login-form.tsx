"use client";

import { useState } from "react";
import { AuthClientError, login } from "../../lib/auth-client";
import { safeNextPath } from "../../lib/safe-next";
import styles from "./login.module.css";

export function LoginForm({
  next,
  accountDisabled = false,
  bootstrapError = null
}: {
  next: string;
  accountDisabled?: boolean;
  bootstrapError?: string | null;
}) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setPending(true);
    setError(null);

    try {
      const session = await login(username, password);
      const destination = session.user.mustChangePassword
        ? `/account/password?next=${encodeURIComponent(safeNextPath(next))}`
        : safeNextPath(next);
      window.location.assign(destination);
    } catch (caught) {
      if (caught instanceof AuthClientError) {
        setError(
          caught.code === "RATE_LIMITED"
            ? "登录失败次数过多，请稍后再试。"
            : caught.message
        );
      } else {
        setError("登录失败，请检查网络后重试。");
      }
      setPending(false);
    }
  }

  return (
    <main className={styles.page}>
      <section className={styles.card} aria-labelledby="login-title">
        <a className={styles.wordmark} href="/" aria-label="EcoAgent 首页">
          <span>EA</span>
          EcoAgent
        </a>
        <p className={styles.eyebrow}>Merchant workspace</p>
        <h1 id="login-title">登录商品工作台</h1>
        <p className={styles.lede}>
          使用管理员或店长账号进入商品录入。所有商品和素材都按账号隔离。
        </p>

        {accountDisabled ? (
          <p className={styles.notice} role="alert">
            账号已停用，请联系管理员启用后再登录。
          </p>
        ) : null}

        {bootstrapError !== null ? (
          <p className={styles.notice} role="status">
            {bootstrapError} 你仍然可以尝试登录。
          </p>
        ) : null}

        <form className={styles.form} onSubmit={(event) => void submit(event)}>
          <label>
            <span>用户名</span>
            <input
              autoComplete="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              autoFocus
              required
              minLength={3}
              maxLength={32}
            />
          </label>

          <label>
            <span>密码</span>
            <div className={styles.passwordRow}>
              <input
                autoComplete="current-password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
                minLength={10}
                maxLength={128}
              />
              <button
                type="button"
                className={styles.reveal}
                onClick={() => setShowPassword((current) => !current)}
                aria-pressed={showPassword}
              >
                {showPassword ? "隐藏" : "显示"}
              </button>
            </div>
          </label>

          {error !== null ? (
            <p className={styles.error} role="alert">
              {error}
            </p>
          ) : null}

          <button className={styles.submit} type="submit" disabled={pending}>
            {pending ? "正在登录…" : "登录"}
          </button>
        </form>

        <p className={styles.hint}>
          本地首次启动会创建配置中的管理员账号。管理员可以创建店长账号，也可以直接录入商品。
        </p>
      </section>
    </main>
  );
}
