"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { hasSession, refreshSession } from "../../lib/api";
import { prefetchGame } from "../../lib/loading-background";
import styles from "./public-site.module.css";

export function PlayLink({ compact = false }: { compact?: boolean }) {
  const router = useRouter();
  const [checking, setChecking] = useState(false);

  return (
    <Link
      className={compact ? `${styles.button} ${styles.buttonCompact}` : styles.button}
      href="/register"
      prefetch={false}
      aria-busy={checking}
      onPointerEnter={prefetchGame}
      onFocus={prefetchGame}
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
      {checking ? "Đang vào…" : "Chơi ngay"}
    </Link>
  );
}
