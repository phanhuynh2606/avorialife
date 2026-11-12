"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { useAdminStore } from "../../lib/admin-store";

export default function LoginPage() {
  const router = useRouter();
  const { login, environment } = useAdminStore();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [selectedEnv, setSelectedEnv] = useState<"Production" | "Staging">(
    environment,
  );
  const [errorMsg, setErrorMsg] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    if (!otp || otp.length !== 6) {
      setErrorMsg("Vui lòng nhập đủ 6 chữ số mã xác thực MFA.");
      return;
    }
    const success = await login(email, password, otp, selectedEnv);
    if (success) {
      router.push("/dashboard");
    } else {
      setErrorMsg("Email, mật khẩu hoặc mã xác thực không đúng.");
    }
  };

  return (
    <div
      style={{
        fontFamily: "'Be Vietnam Pro', system-ui, sans-serif",
        color: "#161A17",
        backgroundColor: "#F6F7F5",
        minHeight: "100vh",
        display: "flex",
        flexWrap: "wrap",
      }}
    >
      {/* Brand & Security Notice Side */}
      <div
        style={{
          flex: "1 1 420px",
          backgroundColor: "#14211A",
          color: "#C9D3CC",
          padding: "48px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          gap: "40px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          <div
            style={{
              width: "40px",
              height: "40px",
              borderRadius: "10px",
              backgroundColor: "#2F8F5F",
              color: "#FFFFFF",
              fontWeight: 700,
              fontSize: "18px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            A
          </div>
          <div style={{ color: "#FFFFFF", fontWeight: 600, fontSize: "17px" }}>
            Avoria Admin
          </div>
        </div>

        <div style={{ maxWidth: "440px" }}>
          <h1
            style={{
              margin: 0,
              color: "#FFFFFF",
              fontSize: "32px",
              lineHeight: 1.25,
              fontWeight: 700,
              letterSpacing: "-0.01em",
            }}
          >
            Công cụ vận hành nội bộ cho Avoria Life
          </h1>
          <p
            style={{
              margin: "16px 0 0",
              fontSize: "15px",
              lineHeight: 1.6,
              color: "#C9D3CC",
            }}
          >
            Tra cứu người chơi, kiểm duyệt, quản lý ledger và publish cấu hình
            game. Mọi thao tác ảnh hưởng người chơi hoặc kinh tế đều được ghi
            vào Audit Log.
          </p>

          <ul
            style={{
              margin: "28px 0 0",
              padding: 0,
              listStyle: "none",
              display: "flex",
              flexDirection: "column",
              gap: "12px",
              fontSize: "14px",
            }}
          >
            <li style={{ display: "flex", gap: "10px", alignItems: "center" }}>
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#7DB596"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M20 6 9 17l-5-5" />
              </svg>
              <span>Phân quyền RBAC theo module và hành động</span>
            </li>
            <li style={{ display: "flex", gap: "10px", alignItems: "center" }}>
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#7DB596"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M20 6 9 17l-5-5" />
              </svg>
              <span>Cấu hình có version: Draft → Validated → Published</span>
            </li>
            <li style={{ display: "flex", gap: "10px", alignItems: "center" }}>
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#7DB596"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M20 6 9 17l-5-5" />
              </svg>
              <span>Tách biệt Staging và Production</span>
            </li>
          </ul>
        </div>

        <div style={{ fontSize: "13px", color: "#8A9A8F" }}>
          Không dùng chung tài khoản với game client. Yêu cầu Argon2id + TOTP 2
          lớp.
        </div>
      </div>

      {/* Login Form Side */}
      <div
        style={{
          flex: "999 1 480px",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "48px 24px",
        }}
      >
        <form
          onSubmit={handleSubmit}
          style={{
            width: "100%",
            maxWidth: "420px",
            backgroundColor: "#FFFFFF",
            border: "1px solid #E3E6E1",
            borderRadius: "16px",
            padding: "36px",
            display: "flex",
            flexDirection: "column",
            gap: "18px",
            boxShadow: "0 2px 10px rgba(0,0,0,0.03)",
          }}
        >
          <div>
            <h2
              style={{
                margin: 0,
                fontSize: "24px",
                fontWeight: 700,
                color: "#161A17",
              }}
            >
              Đăng nhập quản trị
            </h2>
            <p
              style={{ margin: "6px 0 0", color: "#59615A", fontSize: "14px" }}
            >
              Dùng tài khoản admin được cấp và mã xác thực TOTP.
            </p>
          </div>

          {errorMsg && (
            <div
              style={{
                backgroundColor: "#FDECEA",
                color: "#B42318",
                padding: "10px 14px",
                borderRadius: "8px",
                fontSize: "13px",
                fontWeight: 500,
              }}
            >
              {errorMsg}
            </div>
          )}

          {/* Environment */}
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <label
              htmlFor="env-select"
              style={{ fontSize: "13px", fontWeight: 600 }}
            >
              Môi trường
            </label>
            <select
              id="env-select"
              value={selectedEnv}
              onChange={(e) =>
                setSelectedEnv(e.target.value as "Production" | "Staging")
              }
              style={{
                height: "44px",
                border: "1px solid #D3D8D1",
                borderRadius: "8px",
                padding: "0 12px",
                fontSize: "14px",
                backgroundColor: "#FFFFFF",
              }}
            >
              <option value="Production">
                Production (Trực tiếp người chơi)
              </option>
              <option value="Staging">Staging (Môi trường kiểm thử)</option>
            </select>
          </div>

          {/* Email */}
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <label
              htmlFor="email-input"
              style={{ fontSize: "13px", fontWeight: 600 }}
            >
              Email quản trị
            </label>
            <input
              id="email-input"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="ten@avoria.vn"
              required
              style={{
                height: "44px",
                border: "1px solid #D3D8D1",
                borderRadius: "8px",
                padding: "0 12px",
                fontSize: "14px",
              }}
            />
          </div>

          {/* Password */}
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "baseline",
              }}
            >
              <label
                htmlFor="pw-input"
                style={{ fontSize: "13px", fontWeight: 600 }}
              >
                Mật khẩu
              </label>
              <span style={{ fontSize: "12px", color: "#59615A" }}>
                Argon2id
              </span>
            </div>
            <input
              id="pw-input"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              style={{
                height: "44px",
                border: "1px solid #D3D8D1",
                borderRadius: "8px",
                padding: "0 12px",
                fontSize: "14px",
              }}
            />
          </div>

          {/* TOTP 2-Factor Auth */}
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <label
              htmlFor="otp-input"
              style={{ fontSize: "13px", fontWeight: 600 }}
            >
              Mã xác thực 2 lớp (MFA / TOTP)
            </label>
            <input
              id="otp-input"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={otp}
              onChange={(e) => setOtp(e.target.value)}
              placeholder="123456"
              required
              style={{
                height: "44px",
                border: "1px solid #D3D8D1",
                borderRadius: "8px",
                padding: "0 12px",
                fontFamily: "'JetBrains Mono', ui-monospace, monospace",
                fontSize: "18px",
                letterSpacing: "0.25em",
                textAlign: "center",
              }}
            />
            <span style={{ fontSize: "12px", color: "#59615A" }}>
              Lấy mã 6 chữ số từ ứng dụng Google Authenticator hoặc 1Password.
            </span>
          </div>

          {/* Submit */}
          <button
            type="submit"
            style={{
              height: "48px",
              borderRadius: "8px",
              backgroundColor: "#1E6B47",
              color: "#FFFFFF",
              fontWeight: 600,
              fontSize: "15px",
              border: "none",
              cursor: "pointer",
              marginTop: "4px",
            }}
          >
            Đăng nhập quản trị
          </button>

          {/* Security footnote */}
          <div
            style={{
              display: "flex",
              gap: "10px",
              alignItems: "flex-start",
              backgroundColor: "#F6F7F5",
              borderRadius: "8px",
              padding: "12px",
              fontSize: "13px",
              color: "#3F4741",
              lineHeight: 1.5,
            }}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#59615A"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{ flexShrink: 0, marginTop: "2px" }}
            >
              <rect x="4" y="11" width="16" height="10" rx="2" />
              <path d="M8 11V7a4 4 0 0 1 8 0v4" />
            </svg>
            <span>
              Phiên quản trị hết hạn sau 2 giờ; đóng tab là đăng xuất.
            </span>
          </div>
        </form>
      </div>
    </div>
  );
}
