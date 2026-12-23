"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { ForgotPasswordSchema, ResetPasswordSchema } from "@avoria/contracts";
import { ApiError, recoverPassword } from "../lib/api";
import { AuthShell, PasswordInput } from "./AuthShell";

export function RecoveryForm({ reset }: { reset: boolean }) {
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (!reset || !location.hash) return;
    setToken(location.hash.slice(1));
    history.replaceState(history.state, "", location.pathname);
  }, [reset]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = String(new FormData(event.currentTarget).get("value") ?? "");
    const parsed = reset
      ? ResetPasswordSchema.safeParse({ token, newPassword: value })
      : ForgotPasswordSchema.safeParse({ email: value.trim() });
    if (!parsed.success) {
      setError(parsed.error.issues[0]!.message);
      return;
    }
    setBusy(true);
    setError("");
    try {
      setMessage((await recoverPassword(parsed.data)).message);
    } catch (e) {
      setError(
        e instanceof ApiError ? e.message : "Hãy kiểm tra mạng và thử lại.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell
      title={reset ? "Đặt mật khẩu mới" : "Quên mật khẩu?"}
      subtitle={
        reset
          ? "Dùng từ 8 đến 128 ký tự."
          : "Nhập email đăng ký để nhận liên kết có hiệu lực trong 30 phút."
      }
      footer={
        <>
          <Link href="/login">Đăng nhập</Link> ·{" "}
          <Link href="/lien-he">Liên hệ hỗ trợ</Link>
        </>
      }
    >
      {message ? (
        <p role="status">{message}</p>
      ) : reset && !ResetPasswordSchema.shape.token.safeParse(token).success ? (
        <p>
          Mở lại liên kết trong email hoặc{" "}
          <Link href="/forgot-password">yêu cầu liên kết mới</Link>.
        </p>
      ) : (
        <form onSubmit={submit} style={{ display: "grid", gap: 14 }} noValidate>
          <div className="field">
            <label htmlFor="value">{reset ? "Mật khẩu mới" : "Email"}</label>
            {reset ? (
              <PasswordInput
                id="value"
                name="value"
                autoComplete="new-password"
                required
              />
            ) : (
              <input
                id="value"
                name="value"
                type="email"
                autoComplete="email"
                required
              />
            )}
          </div>
          {error && (
            <div role="alert" className="alert">
              {error}{" "}
              {reset && <Link href="/forgot-password">Xin liên kết mới</Link>}
            </div>
          )}
          <button className="btn btn-primary" disabled={busy}>
            {busy ? "Đang xử lý…" : reset ? "Lưu mật khẩu mới" : "Gửi liên kết"}
          </button>
        </form>
      )}
    </AuthShell>
  );
}
