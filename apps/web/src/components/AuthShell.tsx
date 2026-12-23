import Link from "next/link";
import React from "react";
import styles from "./AuthShell.module.css";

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
    <main className={styles.screen}>
      <div className={`panel ${styles.card}`}>
        <Link href="/" className={styles.logo}>
          <img src="/brand/website_wordmark.webp" alt="Avoria Life" />
        </Link>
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
