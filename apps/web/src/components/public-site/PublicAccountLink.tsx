"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ApiError, api, hasSession, refreshSession } from "../../lib/api";
import styles from "./public-site.module.css";

interface PublicAccountLinkProps {
  showName?: boolean;
}

export function PublicAccountLink({
  showName = false,
}: PublicAccountLinkProps) {
  const [label, setLabel] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        if (!hasSession() && !(await refreshSession())) return;
        if (!active) return;
        setLabel("Vào game");
        if (showName) {
          const { player } = await api<{ player: { displayName: string } }>(
            "v1/characters/me",
          );
          if (active) setLabel(player.displayName || "Vào game");
        }
      } catch (error) {
        if (active && error instanceof ApiError && error.status === 401)
          setLabel(null);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [showName]);

  return (
    <Link
      className={showName ? styles.accountLink : undefined}
      href={label ? "/play" : "/login"}
      prefetch={false}
    >
      {label ?? "Đăng nhập"}
    </Link>
  );
}
