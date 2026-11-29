import Link from "next/link";
import styles from "./public-site.module.css";

export function PublicHeader() {
  return (
    <header className={styles.header}>
      <div className={styles.nav}>
        <Link className={styles.brand} href="/" prefetch={false}>
          <img src="/brand/icon.webp" alt="" width={38} height={38} />
          <span>Avoria Life</span>
        </Link>
        <nav aria-label="Điều hướng chính">
          <Link href="/huong-dan" prefetch={false}>
            Cẩm nang
          </Link>
          <Link href="/login" prefetch={false}>
            Đăng nhập
          </Link>
        </nav>
      </div>
    </header>
  );
}
