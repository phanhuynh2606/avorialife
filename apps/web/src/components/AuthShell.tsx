import Link from "next/link";
import React from "react";

/** Khung chung màn đăng nhập/đăng ký: logo chữ website_wordmark trên nền trắng, bảng nằm dưới logo, link chuyển qua lại. */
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
        // minmax(0,1fr): logo rộng không kéo cột vượt màn hình điện thoại
        gridTemplateColumns: "minmax(0, 1fr)",
        justifyItems: "center",
        alignContent: "center",
        gap: 16,
        padding: "24px 16px",
        background: "#fefefe", // trùng nền liền của website_wordmark để ảnh hòa vào trang
      }}
    >
      <Link href="/" style={{ width: "100%", maxWidth: 560 }}>
        <img src="/brand/website_wordmark.webp" alt="Avoria Life" style={{ width: "100%", height: "auto", display: "block" }} />
      </Link>
      <div
        className="panel"
        style={{
          width: "100%",
          maxWidth: 420,
          padding: "20px 14px",
          borderRadius: 34,
          display: "grid",
          gap: 18,
        }}
      >
        <header style={{ display: "grid", gap: 4, padding: "0 16px" }}>
          <h1 style={{ margin: 0, fontSize: 28, fontWeight: 700, letterSpacing: 0.38 }}>{title}</h1>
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

// Con mắt (hiện) / con mắt gạch (ẩn), nét 1.8 theo màu chữ
const EYE = "M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z";
function EyeIcon({ off }: { off: boolean }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
      <path d={EYE} />
      <circle cx="12" cy="12" r="3" />
      {off && <path d="M4 4l16 16" />}
    </svg>
  );
}

/** Ô mật khẩu có nút con mắt kính bên phải để hiện/ẩn. */
export function PasswordInput(
  props: React.InputHTMLAttributes<HTMLInputElement>,
) {
  const [show, setShow] = React.useState(false);
  return (
    <div style={{ position: "relative" }}>
      <input {...props} type={show ? "text" : "password"} style={{ paddingRight: 56 }} />
      <button
        type="button"
        className="btn btn-icon"
        onClick={() => setShow(!show)}
        aria-label={show ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
        aria-pressed={show}
        style={{ position: "absolute", right: 4, top: 4, width: 44, minHeight: 44, color: "var(--text-dim)" }}
      >
        <EyeIcon off={!show} />
      </button>
    </div>
  );
}
