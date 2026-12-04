"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ApiRoutes, type AccountIdentity } from "@avoria/contracts";
import { ApiError, api, hasSession, refreshSession } from "../../lib/api";
import { characterPortrait } from "./character-portrait";
import styles from "./public-site.module.css";

interface PublicAccountLinkProps {
  showName?: boolean;
  account?: AccountIdentity | null;
}

export function PublicAccountLink({
  showName = false,
  account,
}: PublicAccountLinkProps) {
  const pathname = usePathname();
  const [signedIn, setSignedIn] = useState(false);
  const [identity, setIdentity] = useState<AccountIdentity | null>(null);

  useEffect(() => {
    if (account !== undefined) return;
    let active = true;
    async function load() {
      try {
        if (!hasSession() && !(await refreshSession())) return;
        if (!active) return;
        setSignedIn(true);
        if (showName) {
          const result = await api<AccountIdentity>(
            `${ApiRoutes.ACCOUNT.BASE}/${ApiRoutes.ACCOUNT.OVERVIEW}?view=identity`,
          );
          if (active) setIdentity(result);
        }
      } catch (error) {
        if (active && error instanceof ApiError && error.status === 401) {
          setSignedIn(false);
          setIdentity(null);
        }
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [account, showName]);

  const character = account === undefined ? identity : account;
  const href = showName && (character || (account === undefined && signedIn))
    ? "/tai-khoan"
    : signedIn && !showName ? "/play" : "/login";
  return (
    <Link
      className={showName ? styles.accountLink : undefined}
      href={href}
      aria-current={href === "/tai-khoan" && pathname === href ? "page" : undefined}
      prefetch={false}
    >
      {showName && character && (
        <img src={characterPortrait(character.preset)} alt="" width={32} height={32} />
      )}
      <span>{href === "/tai-khoan" ? character?.displayName || "Tài khoản" : href === "/play" ? "Vào game" : "Đăng nhập"}</span>
    </Link>
  );
}
