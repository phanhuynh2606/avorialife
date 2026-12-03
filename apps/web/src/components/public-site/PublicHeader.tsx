"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { PlayLink } from "./PlayLink";
import { PublicAccountLink } from "./PublicAccountLink";
import styles from "./public-site.module.css";

const NAV_LINKS = [
  { href: "/#kham-pha", label: "Khám phá" },
  { href: "/huong-dan", label: "Cẩm nang" },
  { href: "/#cap-nhat", label: "Cập nhật" },
  { href: "/gop-y", label: "Góp ý" },
] as const;

/** Thanh điều hướng công khai cố định, đánh dấu trang hiện tại bằng aria-current="page". */
export function PublicHeader() {
  const pathname = usePathname() || "/";

  return (
    <header className={styles.header}>
      <div className={styles.nav}>
        <Link
          className={styles.brand}
          href="/"
          aria-label="Avoria Life — Trang chủ"
          prefetch={false}
        >
          <img src="/brand/icon.webp" alt="" width={36} height={36} />
          <span>Avoria Life</span>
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
          <PublicAccountLink showName />
          <PlayLink compact />
        </div>
      </div>
    </header>
  );
}
