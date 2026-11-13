"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useEffect, useState } from "react";
import { AuthShell, PasswordInput } from "../../components/AuthShell";
import { ApiError, register, usernameAvailable } from "../../lib/api";

// Luật hiện sẵn trước khi gõ và tick dần khi đạt (bài học Avatar); khớp RegisterRequestSchema ở API
const USERNAME_RULES = [
  { text: "3–24 ký tự", ok: (v: string) => v.length >= 3 && v.length <= 24 },
  {
    text: "Chỉ chữ không dấu, số và dấu _",
    ok: (v: string) => v.length > 0 && /^[a-zA-Z0-9_]+$/.test(v),
  },
];
const PASSWORD_RULES = [
  {
    text: "Ít nhất 8 ký tự",
    ok: (v: string) => v.length >= 8 && v.length <= 128,
  },
];
const NAME_RULES = [
  {
    text: "2–32 ký tự, có dấu được",
    ok: (v: string) => v.trim().length >= 2 && v.trim().length <= 32,
  },
];
const EMAIL_OK = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

function Rules({
  rules,
  value,
}: {
  rules: { text: string; ok: (v: string) => boolean }[];
  value: string;
}) {
  return (
    <ul className="rules">
      {rules.map((r) => (
        <li key={r.text} data-ok={r.ok(value)}>
          {r.text}
        </li>
      ))}
    </ul>
  );
}

type Check = { state: "idle" | "checking" | "ok" | "bad"; text: string };

export default function RegisterPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [check, setCheck] = useState<Check>({ state: "idle", text: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const usernameRulesOk = USERNAME_RULES.every((r) => r.ok(username));

  // Kiểm tra tên trùng ngay khi gõ: chờ người chơi ngừng gõ 400 ms, bỏ kết quả cũ nếu tên đã đổi
  useEffect(() => {
    if (!usernameRulesOk) return setCheck({ state: "idle", text: "" });
    setCheck({ state: "checking", text: "Đang kiểm tra…" });
    let stale = false;
    const id = setTimeout(async () => {
      try {
        const r = await usernameAvailable(username);
        if (!stale)
          setCheck(
            r.available
              ? { state: "ok", text: "Tên này dùng được" }
              : { state: "bad", text: r.reason ?? "" },
          );
      } catch {
        if (!stale)
          setCheck({
            state: "idle",
            text: "Chưa kiểm tra được tên, sẽ kiểm tra khi bấm Tạo tài khoản",
          });
      }
    }, 400);
    return () => {
      stale = true;
      clearTimeout(id);
    };
  }, [username, usernameRulesOk]);

  const ready =
    EMAIL_OK(email) &&
    usernameRulesOk &&
    check.state !== "bad" &&
    PASSWORD_RULES.every((r) => r.ok(password)) &&
    NAME_RULES.every((r) => r.ok(displayName));

  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await register({
        email: email.trim(),
        username,
        displayName: displayName.trim(),
        password,
      });
      router.replace("/play");
    } catch (e) {
      setError(
        e instanceof ApiError
          ? e.status === 409
            ? `${e.message}. ${e.message.includes("Email") ? "Bạn đăng nhập bằng email này nhé." : "Chọn tên khác."}`
            : e.details.length
              ? e.details.map((d) => d.replace(/^[^:]+:\s*/, "")).join(" · ")
              : e.message
          : "Có lỗi xảy ra, thử lại sau ít phút.",
      );
      setBusy(false);
    }
  };

  return (
    <AuthShell
      title="Tạo tài khoản"
      subtitle="Về xóm vườn của ông, bắt đầu với 200 Xu và 10 hạt Lúa Mì."
      footer={
        <>
          Đã có tài khoản? <Link href="/login">Đăng nhập</Link>
        </>
      }
    >
      <form onSubmit={submit} style={{ display: "grid", gap: 14 }} noValidate>
        <div className="field">
          <label htmlFor="email">Email</label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={email.length > 0 && !EMAIL_OK(email)}
          />
          <span className="hint" data-tone="bad">
            {email.length > 3 && !EMAIL_OK(email)
              ? "Email chưa đúng định dạng, ví dụ ten@gmail.com"
              : ""}
          </span>
        </div>

        <div className="field">
          <label htmlFor="username">Tên đăng nhập</label>
          <input
            id="username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            value={username}
            onChange={(e) => setUsername(e.target.value.trim())}
            aria-invalid={check.state === "bad"}
            aria-describedby="username-check"
          />
          <Rules rules={USERNAME_RULES} value={username} />
          <span
            id="username-check"
            className="hint"
            aria-live="polite"
            data-tone={check.state}
          >
            {check.text}
          </span>
        </div>

        <div className="field">
          <label htmlFor="displayName">Tên nhân vật</label>
          <input
            id="displayName"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
          />
          <Rules rules={NAME_RULES} value={displayName} />
        </div>

        <div className="field">
          <label htmlFor="password">Mật khẩu</label>
          <PasswordInput
            id="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <Rules rules={PASSWORD_RULES} value={password} />
        </div>

        {error && (
          <div className="alert" role="alert">
            {error}
          </div>
        )}
        <button
          className="btn btn-primary"
          type="submit"
          disabled={busy || !ready}
        >
          {busy ? "Đang tạo…" : "Tạo tài khoản"}
        </button>
      </form>
    </AuthShell>
  );
}
