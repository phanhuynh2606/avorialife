"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { hasSession, refreshSession } from "../../lib/api";
import styles from "./public-site.module.css";

export function PlayLink() {
  const router = useRouter();
  const [checking, setChecking] = useState(false);

  return (
    <Link
      className={styles.button}
      href="/register"
      prefetch={false}
      aria-busy={checking}
      onNavigate={async (event) => {
        event.preventDefault();
        if (checking) return;
        setChecking(true);
        try {
          router.push(
            hasSession() || (await refreshSession()) ? "/play" : "/register",
          );
        } catch {
          router.push("/login");
        } finally {
          setChecking(false);
        }
      }}
    >
      {checking ? (
        "Đang vào game…"
      ) : (
        <>
          Chơi ngay <span aria-hidden="true">↗</span>
        </>
      )}
    </Link>
  );
}
