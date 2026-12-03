import Link from "next/link";
import { PublicAccountLink } from "./PublicAccountLink";
import styles from "./public-site.module.css";

const LINKS = [
  { href: "/", label: "Trang chủ" },
  { href: "/huong-dan", label: "Cẩm nang" },
  { href: "/#cap-nhat", label: "Có gì mới" },
  { href: "/huong-dan#so-lieu", label: "Bảng số liệu" },
  { href: "/huong-dan/do-hoa", label: "Game giật / đồ họa" },
  { href: "/gop-y", label: "Góp ý" },
  { href: "/faq", label: "Câu hỏi thường gặp" },
  { href: "/chinh-sach-bao-mat", label: "Chính sách bảo mật" },
  { href: "/dieu-khoan", label: "Điều khoản" },
  { href: "/lien-he", label: "Liên hệ" },
] as const;

export function PublicFooter() {
  return (
    <footer className={styles.footer}>
      <div className={styles.footerInner}>
        <div className={styles.footerBrand}>
          <strong>Avoria Life</strong>
        </div>
        <nav className={styles.footerLinks} aria-label="Liên kết cuối trang">
          {LINKS.map(({ href, label }) => (
            <Link key={href} href={href} prefetch={false}>
              {label}
            </Link>
          ))}
          <PublicAccountLink />
        </nav>
      </div>
    </footer>
  );
}
