import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { PublicHeader } from "../../../components/public-site/PublicHeader";
import styles from "../../../components/public-site/public-site.module.css";

export const metadata: Metadata = {
  title: "Khắc phục game giật — Avoria Life",
  description:
    "Cách giảm chất lượng đồ họa và chọn card đồ họa hiệu năng cao cho trình duyệt trên Windows.",
};

export default function GraphicsGuidePage() {
  return (
    <div className={styles.site}>
      <PublicHeader />
      <main className={styles.guideSingle}>
        <Link className={styles.backLink} href="/huong-dan" prefetch={false}>
          ← Quay lại Cẩm nang
        </Link>
        <h1>Game giật hoặc chạy chậm</h1>
        <p className={styles.guideLead}>
          Trong game, mở <strong>Cài đặt → Chơi → Đồ họa</strong> và chọn{" "}
          <strong>Thấp</strong> (tắt đổ bóng công trình và thu gọn tầm hiển thị).
          Nếu máy Windows có card đồ họa rời, hãy chọn card đó cho trình duyệt.
        </p>
        <figure className={styles.figureCard}>
          <Image
            src="/images/landing/graphics-settings.webp"
            alt="Bảng Cài đặt trong game, tab Chơi có các mức đồ họa Thấp, Trung và Cao"
            width={504}
            height={506}
            sizes="(max-width: 550px) 100vw, 504px"
          />
          <figcaption>Mức đồ họa Thấp · Trung · Cao trong tab Chơi của game.</figcaption>
        </figure>
        <section className={styles.guideSection}>
          <h2>Chọn card đồ họa trên Windows 10/11</h2>
          <ol className={styles.orderedSteps}>
            <li>
              Mở Start, tìm <strong>Graphics settings</strong> (Cài đặt đồ họa),
              hoặc vào <strong>Cài đặt → Hệ thống → Màn hình → Đồ họa</strong>.
            </li>
            <li>
              Chọn trình duyệt trong danh sách. Nếu chưa có, chọn{" "}
              <strong>Add desktop app</strong> hoặc <strong>Browse</strong> và
              tìm file chạy của trình duyệt.
            </li>
            <li>
              Mở tùy chọn của trình duyệt, chọn{" "}
              <strong>High performance</strong> (Hiệu năng cao) rồi lưu nếu
              Windows hiện nút <strong>Save</strong>. Đóng hẳn và mở lại trình
              duyệt.
            </li>
          </ol>
          <div className={styles.accordionGroup}>
            <details>
              <summary>Vị trí file chạy của trình duyệt</summary>
              <div className={styles.detailsBody}>
                <ul className={styles.bulletList}>
                  <li>
                    Chrome:{" "}
                    <code>
                      C:\Program Files\Google\Chrome\Application\chrome.exe
                    </code>
                  </li>
                  <li>
                    Cốc Cốc:{" "}
                    <code>
                      C:\Program Files\CocCoc\Browser\Application\browser.exe
                    </code>
                  </li>
                  <li>
                    Edge thường đã có sẵn trong danh sách ứng dụng. Nếu cài ở vị
                    trí khác, mở thuộc tính lối tắt để xem đường dẫn.
                  </li>
                </ul>
              </div>
            </details>
          </div>
          <p className={styles.externalNote}>
            <a
              href="https://devblogs.microsoft.com/directx/navigating-the-redesigned-graphics-settings-page/#custom-settings-for-applications"
              target="_blank"
              rel="noreferrer"
            >
              Xem hướng dẫn cài đặt theo từng ứng dụng của Microsoft ↗
            </a>
          </p>
        </section>
        <section className={styles.guideSection}>
          <h2>Nếu vẫn còn giật</h2>
          <ul className={styles.bulletList}>
            <li>
              Đóng các tab video và ứng dụng nặng. Cắm sạc khi chơi trên laptop để
              máy không hạ xung GPU.
            </li>
            <li>
              Trong cài đặt Hệ thống của Chrome hoặc Edge, bật tùy chọn tăng tốc
              phần cứng (Hardware acceleration), sau đó khởi động lại trình duyệt.
            </li>
            <li>
              Trên MacBook Pro có hai GPU, kiểm tra tùy chọn chuyển đổi đồ họa
              trong mục Pin.
            </li>
          </ul>
          <p className={styles.externalNote}>
            <a
              href="https://support.apple.com/102265"
              target="_blank"
              rel="noreferrer"
            >
              Hướng dẫn đồ họa trên MacBook Pro của Apple ↗
            </a>
          </p>
        </section>
      </main>
      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <div className={styles.footerBrand}>
            <strong>Avoria Life</strong>
            <span>Hỗ trợ đồ họa &amp; tối ưu hiệu năng trình duyệt.</span>
          </div>
          <nav className={styles.footerLinks} aria-label="Liên kết cuối trang">
            <Link href="/" prefetch={false}>
              Trang chủ
            </Link>
            <Link href="/huong-dan" prefetch={false}>
              Cẩm nang
            </Link>
            <Link href="/login" prefetch={false}>
              Đăng nhập
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
