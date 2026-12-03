"use client";

import type { AuthSession } from "@eco/contracts";
import { useState, type FormEvent } from "react";
import { AuthClientError, changePassword } from "../../lib/auth-client";
import styles from "./account.module.css";

export function PasswordChangeForm({
  forced = false,
  onUpdated,
  onComplete
}: {
  forced?: boolean;
  onUpdated?: ((session: AuthSession) => void) | undefined;
  onComplete?: (() => void) | undefined;
}) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    if (Array.from(newPassword).length < 10) {
      setError("新密码至少需要 10 个字符。");
      return;
    }
    if (newPassword !== confirmation) {
      setError("两次输入的新密码不一致。");
      return;
    }

    setPending(true);
    try {
      const updated = await changePassword(currentPassword, newPassword);
      onUpdated?.(updated);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmation("");

      if (onComplete !== undefined) {
        onComplete();
      } else {
        setSuccess("密码已更新，其他设备上的会话已撤销。");
      }
    } catch (caught) {
      if (caught instanceof AuthClientError && caught.code === "AUTH_REQUIRED") {
        window.location.assign(`/login?next=${encodeURIComponent("/account")}`);
        return;
      }
      setError(caught instanceof Error ? caught.message : "密码更新失败");
    } finally {
      setPending(false);
    }
  }

  return (
    <form className={styles.form} onSubmit={(event) => void submit(event)}>
      <label className={styles.field}>
        <span>{forced ? "当前临时密码" : "当前密码"}</span>
        <input
          autoComplete="current-password"
          type="password"
          value={currentPassword}
          onChange={(event) => setCurrentPassword(event.target.value)}
          required
        />
      </label>

      <label className={styles.field}>
        <span>新密码</span>
        <input
          autoComplete="new-password"
          type="password"
          value={newPassword}
          onChange={(event) => setNewPassword(event.target.value)}
          minLength={10}
          maxLength={128}
          aria-describedby="password-help"
          required
        />
        <small id="password-help">使用 10 至 128 个字符。</small>
      </label>

      <label className={styles.field}>
        <span>确认新密码</span>
        <input
          autoComplete="new-password"
          type="password"
          value={confirmation}
          onChange={(event) => setConfirmation(event.target.value)}
          minLength={10}
          maxLength={128}
          required
        />
      </label>

      {error !== null ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}

      {success !== null ? (
        <p className={styles.success} role="status">
          {success}
        </p>
      ) : null}

      <button className={styles.primaryButton} type="submit" disabled={pending}>
        {pending ? "正在更新…" : forced ? "修改并继续" : "更新密码"}
      </button>
    </form>
  );
}
