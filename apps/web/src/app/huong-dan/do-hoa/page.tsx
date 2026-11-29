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
      <main className={styles.guide}>
        <Link href="/huong-dan" prefetch={false}>
          ← Cẩm nang
        </Link>
        <h1>Game giật hoặc chạy chậm</h1>
        <p className={styles.guideLead}>
          Trong game, mở <strong>Cài đặt → Chơi → Đồ họa</strong> và chọn{" "}
          <strong>Thấp</strong>. Nếu máy Windows có card đồ họa rời, bạn cũng có
          thể chọn card đó cho trình duyệt.
        </p>
        <figure>
          <Image
            src="/images/landing/graphics-settings.webp"
            alt="Bảng Cài đặt trong game, tab Chơi có các mức đồ họa Thấp, Trung và Cao"
            width={504}
            height={506}
            sizes="(max-width: 550px) 100vw, 504px"
          />
          <figcaption>Mức đồ họa trong tab Chơi của game.</figcaption>
        </figure>
        <section>
          <h2>Chọn card đồ họa trên Windows 10/11</h2>
          <ol>
            <li>
              Mở Start, tìm <strong>Graphics settings</strong> (Cài đặt đồ họa).
              Bạn cũng có thể vào{" "}
              <strong>Cài đặt → Hệ thống → Màn hình → Đồ họa</strong>.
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
          <details>
            <summary>Vị trí file chạy của trình duyệt</summary>
            <ul>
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
                Edge thường đã có trong danh sách ứng dụng. Nếu cài ở vị trí
                khác, mở thuộc tính lối tắt để xem đường dẫn.
              </li>
            </ul>
          </details>
          <p>
            <a href="https://devblogs.microsoft.com/directx/navigating-the-redesigned-graphics-settings-page/#custom-settings-for-applications">
              Xem ảnh cài đặt theo từng ứng dụng của Microsoft
            </a>
          </p>
        </section>
        <section>
          <h2>Nếu vẫn còn giật</h2>
          <ul>
            <li>
              Đóng các tab video và ứng dụng nặng. Cắm sạc khi chơi trên laptop.
            </li>
            <li>
              Trong cài đặt Hệ thống của Chrome hoặc Edge, kiểm tra tùy chọn
              tăng tốc đồ họa, sau đó khởi động lại trình duyệt nếu vừa đổi.
            </li>
            <li>
              Trên MacBook Pro có hai GPU, xem tùy chọn chuyển đổi đồ họa trong
              mục Pin.
            </li>
          </ul>
          <p>
            <a href="https://support.apple.com/102265">
              Hướng dẫn đồ họa trên MacBook Pro của Apple
            </a>
          </p>
        </section>
      </main>
    </div>
  );
}
