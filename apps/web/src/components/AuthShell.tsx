import Link from "next/link";
import React from "react";

/** Khung chung màn đăng nhập/đăng ký: nền trời–ruộng, bảng giữa màn hình, link chuyển qua lại. */
export function AuthShell({
  title,
  subtitle,
  footer,
  children,
}: {
  title: string;
  subtitle: string;
  footer: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <main
      style={{
        minHeight: "100dvh",
        display: "grid",
        placeItems: "center",
        padding: "24px 16px",
        background:
          "linear-gradient(180deg, var(--bg-sky) 0%, #e8f0d8 55%, var(--bg-field) 55.2%, #7fa64a 100%)",
      }}
    >
      <div
        className="panel"
        style={{
          width: "100%",
          maxWidth: 420,
          padding: 24,
          display: "grid",
          gap: 18,
        }}
      >
        <header style={{ display: "grid", gap: 4 }}>
          <Link
            href="/"
            style={{
              color: "var(--gold)",
              fontWeight: 700,
              textDecoration: "none",
            }}
          >
            🌿 Avoria Life
          </Link>
          <h1 style={{ margin: 0, fontSize: 24 }}>{title}</h1>
          <p style={{ margin: 0, color: "var(--text-dim)", fontSize: 14 }}>
            {subtitle}
          </p>
        </header>
        {children}
        <footer
          style={{
            fontSize: 14,
            color: "var(--text-dim)",
            textAlign: "center",
          }}
        >
          {footer}
        </footer>
      </div>
    </main>
  );
}

export function PasswordInput(
  props: React.InputHTMLAttributes<HTMLInputElement>,
) {
  const [show, setShow] = React.useState(false);
  return (
    <div style={{ position: "relative" }}>
      <input
        {...props}
        type={show ? "text" : "password"}
        style={{ width: "100%", paddingRight: 64 }}
      />
      <button
        type="button"
        onClick={() => setShow(!show)}
        aria-label={show ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
        style={{
          position: "absolute",
          right: 4,
          top: 4,
          bottom: 4,
          padding: "0 10px",
          border: 0,
          borderRadius: 8,
          background: "transparent",
          color: "var(--text-dim)",
          cursor: "pointer",
          fontSize: 13,
        }}
      >
        {show ? "Ẩn" : "Hiện"}
      </button>
    </div>
  );
}
