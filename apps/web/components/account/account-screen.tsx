"use client";

import type { AuthAuditEvent, AuthSession } from "@eco/contracts";
import { useEffect, useState } from "react";
import {
  AuthClientError,
  loadAuthAuditEvents,
  logout,
  seedSession,
  updateDisplayName
} from "../../lib/auth-client";
import { PasswordChangeForm } from "./password-change-form";
import styles from "./account.module.css";

const roleLabels = {
  user: "店长",
  admin: "管理员"
} as const;

const auditLabels: Record<string, string> = {
  "auth.login_succeeded": "登录成功",
  "auth.login_failed": "登录失败",
  "auth.logout": "退出登录",
  "auth.logout_succeeded": "退出登录",
  "auth.profile_updated": "修改显示名称",
  "auth.password_changed": "修改密码",
  "admin.user_created": "创建账号",
  "admin.bootstrap_admin_created": "创建引导管理员"
};

export function AccountScreen({ initialSession }: { initialSession: AuthSession }) {
  const [session, setSession] = useState(initialSession);
  const [displayName, setDisplayName] = useState(initialSession.user.displayName);
  const [savingName, setSavingName] = useState(false);
  const [nameMessage, setNameMessage] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [auditEvents, setAuditEvents] = useState<AuthAuditEvent[]>([]);
  const [auditError, setAuditError] = useState<string | null>(null);

  useEffect(() => {
    seedSession(initialSession);
  }, [initialSession]);

  useEffect(() => {
    let active = true;

    async function loadAudit(): Promise<void> {
      try {
        const page = await loadAuthAuditEvents(12);
        if (active) {
          setAuditEvents(page.items);
        }
      } catch (caught) {
        if (active) {
          setAuditError(
            caught instanceof Error ? caught.message : "无法读取安全事件"
          );
        }
      }
    }

    void loadAudit();
    return () => {
      active = false;
    };
  }, []);

  async function saveDisplayName(
    event: React.FormEvent<HTMLFormElement>
  ): Promise<void> {
    event.preventDefault();
    setSavingName(true);
    setNameError(null);
    setNameMessage(null);

    try {
      const updated = await updateDisplayName(displayName);
      setSession(updated);
      setDisplayName(updated.user.displayName);
      setNameMessage("显示名称已更新。");
    } catch (caught) {
      if (caught instanceof AuthClientError && caught.code === "AUTH_REQUIRED") {
        window.location.assign("/login?next=/account");
        return;
      }
      setNameError(caught instanceof Error ? caught.message : "显示名称更新失败");
    } finally {
      setSavingName(false);
    }
  }

  async function signOut(): Promise<void> {
    try {
      await logout();
    } finally {
      window.location.assign("/login");
    }
  }

  return (
    <main className={styles.page}>
      <header className={styles.topbar}>
        <a className={styles.wordmark} href="/products">
          <span>EA</span>
          EcoAgent
        </a>
        <nav className={styles.nav} aria-label="工作台导航">
          <a href="/">首页</a>
          <a href="/products">我的商品</a>
          <a className={styles.navActive} href="/account" aria-current="page">
            账号设置
          </a>
          <button type="button" onClick={() => void signOut()}>
            退出登录
          </button>
        </nav>
      </header>

      <section className={styles.hero}>
        <p className={styles.eyebrow}>Account & security</p>
        <h1>{session.user.displayName}</h1>
        <p>
          @{session.user.username} · {roleLabels[session.user.role]} ·{" "}
          {session.user.status === "active" ? "账号正常" : "账号已停用"}
        </p>
      </section>

      <div className={styles.grid}>
        <section className={styles.panel} aria-labelledby="profile-title">
          <div className={styles.panelHeading}>
            <p className={styles.eyebrow}>Identity</p>
            <h2 id="profile-title">显示名称</h2>
            <p>用户名和角色由管理员维护，显示名称可以自行更新。</p>
          </div>

          <dl className={styles.identity}>
            <div>
              <dt>用户名</dt>
              <dd>@{session.user.username}</dd>
            </div>
            <div>
              <dt>角色</dt>
              <dd>{roleLabels[session.user.role]}</dd>
            </div>
          </dl>

          <form className={styles.form} onSubmit={(event) => void saveDisplayName(event)}>
            <label className={styles.field}>
              <span>显示名称</span>
              <input
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                maxLength={64}
                required
              />
            </label>

            {nameError !== null ? (
              <p className={styles.error} role="alert">
                {nameError}
              </p>
            ) : null}

            {nameMessage !== null ? (
              <p className={styles.success} role="status">
                {nameMessage}
              </p>
            ) : null}

            <button className={styles.primaryButton} type="submit" disabled={savingName}>
              {savingName ? "正在保存…" : "保存显示名称"}
            </button>
          </form>
        </section>

        <section className={styles.panel} aria-labelledby="password-title">
          <div className={styles.panelHeading}>
            <p className={styles.eyebrow}>Credential</p>
            <h2 id="password-title">修改密码</h2>
            <p>更新后当前会话保持登录，其他设备上的会话立即失效。</p>
          </div>
          <PasswordChangeForm
            onUpdated={(updated) => {
              setSession(updated);
            }}
          />
        </section>

        <section className={`${styles.panel} ${styles.auditPanel}`} aria-labelledby="audit-title">
          <div className={styles.panelHeading}>
            <p className={styles.eyebrow}>Security events</p>
            <h2 id="audit-title">最近安全事件</h2>
            <p>登录、资料和密码变更记录会保留在当前账号的审计历史中。</p>
          </div>

          {auditError !== null ? (
            <p className={styles.error} role="alert">
              {auditError}
            </p>
          ) : auditEvents.length === 0 ? (
            <p className={styles.muted}>暂无安全事件。</p>
          ) : (
            <ol className={styles.auditList}>
              {auditEvents.map((event) => (
                <li key={event.id}>
                  <span>
                    <strong>{auditLabels[event.action] ?? event.action}</strong>
                    <small>
                      {new Intl.DateTimeFormat("zh-CN", {
                        month: "2-digit",
                        day: "2-digit",
                        hour: "2-digit",
                        minute: "2-digit",
                        hour12: false
                      }).format(new Date(event.createdAt))}
                    </small>
                  </span>
                  <span data-result={event.result}>
                    {event.result === "success" ? "成功" : "失败"}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </main>
  );
}
