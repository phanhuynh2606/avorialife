"use client";

import { ChangePasswordRequestSchema } from "@avoria/contracts";
import { useId, useState, type FormEvent } from "react";
import { ApiError, changePassword } from "../lib/api";

interface ChangePasswordFormProps {
  onPasswordChanged: () => void;
  className?: string;
  buttonClassName?: string;
  errorClassName?: string;
}

export function ChangePasswordForm({
  onPasswordChanged,
  className,
  buttonClassName,
  errorClassName,
}: ChangePasswordFormProps) {
  const id = useId();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    const parsed = ChangePasswordRequestSchema.safeParse({
      currentPassword: values.get("currentPassword"),
      newPassword: values.get("newPassword"),
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Mật khẩu không hợp lệ");
      return;
    }
    if (parsed.data.newPassword !== values.get("confirmPassword")) {
      setError("Mật khẩu nhập lại không khớp");
      return;
    }
    setError("");
    setBusy(true);
    try {
      await changePassword(parsed.data);
      form.reset();
      onPasswordChanged();
    } catch (error) {
      setError(
        error instanceof ApiError ? error.message : "Không đổi được mật khẩu",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className={className} onSubmit={submit} noValidate>
      <label htmlFor={`${id}-current`}>Mật khẩu hiện tại</label>
      <input
        id={`${id}-current`}
        name="currentPassword"
        type="password"
        autoComplete="current-password"
        required
        disabled={busy}
      />
      <label htmlFor={`${id}-new`}>Mật khẩu mới</label>
      <input
        id={`${id}-new`}
        name="newPassword"
        type="password"
        autoComplete="new-password"
        required
        disabled={busy}
      />
      <label htmlFor={`${id}-confirm`}>Nhập lại mật khẩu mới</label>
      <input
        id={`${id}-confirm`}
        name="confirmPassword"
        type="password"
        autoComplete="new-password"
        required
        disabled={busy}
      />
      {error && (
        <p className={errorClassName} role="alert">
          {error}
        </p>
      )}
      <button className={buttonClassName} type="submit" disabled={busy}>
        {busy ? "Đang đổi mật khẩu…" : "Đổi mật khẩu"}
      </button>
    </form>
  );
}
