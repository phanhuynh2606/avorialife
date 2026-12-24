"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { AccountIdentity } from "@avoria/contracts";
import { PlayLink } from "./PlayLink";
import { PublicAccountLink } from "./PublicAccountLink";
import styles from "./public-site.module.css";

const NAV_LINKS = [
  { href: "/#kham-pha", label: "Khám phá" },
  { href: "/huong-dan", label: "Cẩm nang" },
  { href: "/faq", label: "Hỏi đáp" },
  { href: "/gop-y", label: "Góp ý" },
] as const;

interface PublicHeaderProps {
  account?: AccountIdentity | null;
}

/** Thanh điều hướng công khai cố định, đánh dấu trang hiện tại bằng aria-current="page". */
export function PublicHeader({ account }: PublicHeaderProps) {
  const pathname = usePathname() || "/";

  return (
    <header className={styles.header}>
      <div className={styles.nav}>
        <Link
          className={styles.brand}
          href="/"
          aria-label="Xóm Vườn — Trang chủ"
          prefetch={false}
        >
          <img src="/brand/xomvuon-icon.webp" alt="" width={36} height={36} />
          <span>Xóm Vườn</span>
        </Link>
        <nav aria-label="Điều hướng chính">
          <ul className={styles.navList}>
            {NAV_LINKS.map(({ href, label }) => {
              const active = pathname === href;
              return (
                <li key={href}>
                  <Link
                    href={href}
                    prefetch={false}
                    aria-current={active ? "page" : undefined}
                  >
                    {label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className={styles.headerActions}>
          <PublicAccountLink showName account={account} />
          {account === undefined && <PlayLink compact />}
        </div>
      </div>
    </header>
  );
}
