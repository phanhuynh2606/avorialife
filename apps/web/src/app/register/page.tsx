"use client";

import { REFERRAL_QUERY_PARAM, ReferralCodeSchema } from "@avoria/contracts";
import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useEffect, useState } from "react";
import { AuthShell, PasswordInput } from "../../components/AuthShell";
import { EmbeddedBrowserBanner } from "../../components/public-site/EmbeddedBrowserBanner";
import { ApiError, displayNameAvailable, register } from "../../lib/api";

// Luật hiện sẵn trước khi gõ và tick dần khi đạt (bài học Avatar); khớp RegisterRequestSchema ở API
const PASSWORD_RULES = [
  {
    text: "Ít nhất 8 ký tự",
    ok: (v: string) => v.length >= 8 && v.length <= 128,
  },
];
const NAME_RULES = [
  {
    text: "3–16 ký tự, có dấu được",
    ok: (v: string) => v.trim().length >= 3 && v.trim().length <= 16,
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
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [referralCode, setReferralCode] = useState("");
  const [check, setCheck] = useState<Check>({ state: "idle", text: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const nameRulesOk = NAME_RULES.every((r) => r.ok(displayName));
  const referral = referralCode.trim() ? ReferralCodeSchema.safeParse(referralCode) : null;

  useEffect(() => {
    setReferralCode(new URLSearchParams(window.location.search).get(REFERRAL_QUERY_PARAM) ?? "");
  }, []);

  // Tên nhân vật là duy nhất: kiểm tra trùng ngay khi gõ: chờ người chơi ngừng gõ 400 ms, bỏ kết quả cũ nếu tên đã đổi
  useEffect(() => {
    if (!nameRulesOk) return setCheck({ state: "idle", text: "" });
    setCheck({ state: "checking", text: "Đang kiểm tra…" });
    let stale = false;
    const id = setTimeout(async () => {
      try {
        const r = await displayNameAvailable(displayName.trim());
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
  }, [displayName, nameRulesOk]);

  const ready =
    EMAIL_OK(email) &&
    nameRulesOk &&
    check.state !== "bad" &&
    referral?.success !== false &&
    PASSWORD_RULES.every((r) => r.ok(password));

  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await register({
        email: email.trim(),
        displayName: displayName.trim(),
        password,
        referralCode: referral?.success ? referral.data : undefined,
      });
      router.replace("/create");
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
            aria-invalid={email.length > 0 && !EMAIL_OK(email)}
          />
          <span className="hint" data-tone="bad">
            {email.length > 3 && !EMAIL_OK(email)
              ? "Email chưa đúng định dạng, ví dụ ten@gmail.com"
              : ""}
          </span>
        </div>

        <div className="field">
          <label htmlFor="displayName">Tên nhân vật</label>
          <input
            id="displayName"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            aria-invalid={check.state === "bad"}
            aria-describedby="name-check"
          />
          <Rules rules={NAME_RULES} value={displayName} />
          <span id="name-check" className="hint" aria-live="polite" data-tone={check.state}>
            {check.text}
          </span>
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

        <div className="field">
          <label htmlFor="referral-code">Mã mời (không bắt buộc)</label>
          <input
            id="referral-code"
            autoCapitalize="none"
            value={referralCode}
            onChange={(e) => setReferralCode(e.target.value)}
            aria-invalid={referral?.success === false}
            aria-describedby="referral-code-hint"
          />
          {referral?.success === false && (
            <span id="referral-code-hint" className="hint" data-tone="bad">Mã mời không hợp lệ.</span>
          )}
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
