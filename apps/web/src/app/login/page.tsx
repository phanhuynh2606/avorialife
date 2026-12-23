"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useEffect, useState } from "react";
import { AuthShell, PasswordInput } from "../../components/AuthShell";
import { EmbeddedBrowserBanner } from "../../components/public-site/EmbeddedBrowserBanner";
import { ApiError, login, recoveryEnabled } from "../../lib/api";
import { prefetchGame } from "../../lib/loading-background";

// Lỗi nói rõ nguyên nhân và cách xử lý (bài học Avatar, task 19)
function explain(e: unknown): { text: string; fix?: React.ReactNode } {
  if (!(e instanceof ApiError))
    return { text: "Có lỗi xảy ra, thử lại sau ít phút." };
  if (e.status === 0)
    return { text: e.message, fix: "Kiểm tra wifi/4G rồi bấm Đăng nhập lại." };
  if (e.status === 401)
    return {
      text: "Email hoặc mật khẩu không đúng.",
      fix: (
        <>
          Kiểm tra phím Caps Lock và bộ gõ tiếng Việt. Chưa có tài khoản?{" "}
          <Link href="/register">Đăng ký</Link>.
        </>
      ),
    };
  if (e.status === 403) return { text: e.message };
  if (e.status === 400)
    return { text: "Email chưa đúng định dạng, ví dụ ten@gmail.com." };
  return { text: e.message };
}

export default function LoginPage() {
  const router = useRouter();
  const [canReset, setCanReset] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ReturnType<typeof explain> | null>(null);
  // Bị máy khác đăng nhập đè (api.ts chuyển về đây kèm ?replaced=1)
  useEffect(() => {
    void recoveryEnabled().then(setCanReset, () => setCanReset(false));
    if (new URLSearchParams(window.location.search).has("replaced"))
      setError({
        text: "Tài khoản vừa đăng nhập ở máy khác.",
        fix: "Mỗi tài khoản chỉ chơi trên 1 máy. Đăng nhập lại ở đây thì máy kia sẽ thoát.",
      });
  }, []);

  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setBusy(true);
    setError(null);
    // Chỉ nhận đích công khai đã biết để query đăng nhập không thể chuyển ra ngoài site.
    const next = new URLSearchParams(window.location.search).get("next");
    const target = next === "/gop-y" || next === "/tai-khoan" ? next : "/play";
    router.prefetch(target);
    if (target === "/play") prefetchGame();
    try {
      await login(email.trim(), password);
      router.replace(target);
    } catch (e) {
      setError(explain(e));
      setBusy(false);
    }
  };

  return (
    <AuthShell
      title="Đăng nhập"
      subtitle="Vườn của bạn vẫn đang chờ."
      footer={
        <>
          Chưa có tài khoản? <Link href="/register">Tạo tài khoản mới</Link>
        </>
      }
    >
      <EmbeddedBrowserBanner />
      <form onSubmit={submit} style={{ display: "grid", gap: 14 }} noValidate>
        <div className="field">
          <label htmlFor="email">Email</label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>
        <div className="field">
          <label htmlFor="password">Mật khẩu</label>
          <PasswordInput
            id="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </div>
        {error && (
          <div className="alert" role="alert">
            <strong>{error.text}</strong>
            {error.fix && (
              <div style={{ marginTop: 4, color: "var(--text-dim)" }}>
                {error.fix}
              </div>
            )}
          </div>
        )}
        <button
          className="btn btn-primary"
          type="submit"
          disabled={busy || !email || !password}
        >
          {busy ? "Đang vào…" : "Đăng nhập"}
        </button>
        <Link href={canReset ? "/forgot-password" : "/lien-he"}>
          {canReset ? "Quên mật khẩu?" : "Liên hệ hỗ trợ"}
        </Link>
      </form>
    </AuthShell>
  );
}
