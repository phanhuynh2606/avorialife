import type { Metadata } from "next";
import Link from "next/link";
import { GuideTables } from "../../components/public-site/GuideTables";
import { PlayLink } from "../../components/public-site/PlayLink";
import { PublicAccountLink } from "../../components/public-site/PublicAccountLink";
import { PublicHeader } from "../../components/public-site/PublicHeader";
import styles from "../../components/public-site/public-site.module.css";

const TITLE = "Cẩm nang người chơi — Avoria Life";
const DESCRIPTION =
  "Hướng dẫn bắt đầu ở xóm vườn, trồng trọt, chăn nuôi, quản lý Thể lực, dạo phố Hồ Gươm và bảng số liệu trực tiếp trong Avoria Life.";
const WIKI_URL = "https://app.notion.com/p/415c49753825815fba9cd72f8c7b6845";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  openGraph: {
    type: "website",
    title: TITLE,
    description: DESCRIPTION,
    locale: "vi_VN",
    images: ["/images/landing/farm.webp"],
  },
};

const TOC = [
  { href: "#bat-dau", label: "Bắt đầu & Điều khiển" },
  { href: "#vuon-nha", label: "Vườn nhà & Vật nuôi" },
  { href: "#the-luc", label: "Thể lực · No bụng · Tâm trạng" },
  { href: "#ngoai-pho", label: "Phố Hồ Gươm & Bạn bè" },
  { href: "#giai-tri", label: "Làm thêm & Giải trí" },
  { href: "#so-lieu", label: "Bảng số liệu trong game" },
] as const;

export default function GuidePage() {
  return (
    <div className={styles.site}>
      <PublicHeader />
      <div className={styles.guideHero}>
        <div className={styles.guideHeroInner}>
          <p className={styles.eyebrow}>Cẩm nang Avoria Life</p>
          <h1>Hướng dẫn người chơi</h1>
          <p className={styles.guideLead}>
            Mọi điều cần biết để bắt đầu ở xóm vườn, chăm cây và vật nuôi, giữ
            nhịp Thể lực và khám phá khu phố Hồ Gươm 3D.
          </p>
        </div>
      </div>

      <div className={styles.guideShell}>
        <aside className={styles.guideAside} aria-label="Mục lục cẩm nang">
          <p className={styles.asideLabel}>Trong trang này</p>
          <nav className={styles.toc}>
            {TOC.map((item) => (
              <a key={item.href} href={item.href}>
                {item.label}
              </a>
            ))}
            <Link className={styles.tocHighlight} href="/huong-dan/do-hoa" prefetch={false}>
              Hỗ trợ đồ họa &amp; FPS →
            </Link>
          </nav>
        </aside>

        <main className={styles.guideMain}>
          <section id="bat-dau" className={styles.guideSection}>
            <h2>Bắt đầu ở xóm vườn</h2>
            <p>
              Sau khi tạo nhân vật, mở bảng <strong>Nhiệm vụ</strong> để làm quen
              từng bước đầu tiên. Toàn bộ thao tác cơ bản dùng được cả bàn phím lẫn
              chuột hoặc cảm ứng:
            </p>
            <div className={styles.keyGrid}>
              <div className={styles.keyCard}>
                <div className={styles.keyRow}>
                  <kbd>W</kbd>
                  <kbd>A</kbd>
                  <kbd>S</kbd>
                  <kbd>D</kbd>
                </div>
                <h3>Di chuyển</h3>
                <p>Đi bộ bằng phím mũi tên, WASD hoặc bấm thẳng vào điểm muốn đến.</p>
              </div>
              <div className={styles.keyCard}>
                <div className={styles.keyRow}>
                  <kbd>E</kbd>
                </div>
                <h3>Tương tác</h3>
                <p>Đứng gần ô đất, chuồng nuôi, bếp hoặc NPC rồi bấm E để mở thao tác.</p>
              </div>
              <div className={styles.keyCard}>
                <div className={styles.keyRow}>
                  <kbd>M</kbd>
                  <kbd>B</kbd>
                </div>
                <h3>Điện thoại &amp; Túi đồ</h3>
                <p>Mở bản đồ dẫn đường tới các hàng quán ngoài phố, xem túi đồ và nhiệm vụ.</p>
              </div>
              <div className={styles.keyCard}>
                <div className={styles.keyRow}>
                  <kbd>Thấp</kbd>
                  <kbd>Trung</kbd>
                  <kbd>Cao</kbd>
                </div>
                <h3>Mức đồ họa</h3>
                <p>
                  Đổi trong <strong>Cài đặt → Chơi</strong> cho hợp cấu hình máy.{" "}
                  <Link href="/huong-dan/do-hoa" prefetch={false}>
                    Xem hướng dẫn tối ưu
                  </Link>
                  .
                </p>
              </div>
            </div>
          </section>

          <section id="vuon-nha" className={styles.guideSection}>
            <h2>Chăm vườn và vật nuôi</h2>
            <div className={styles.splitCards}>
              <div className={styles.infoCard}>
                <h3>Trồng trọt theo vụ</h3>
                <ul className={styles.bulletList}>
                  <li>Gieo hạt vào ô đất trống — thời gian lớn tính theo thời gian thực ngay cả khi bạn thoát game.</li>
                  <li>Khi ô hiện biểu tượng thiếu nước, sâu hoặc cỏ, mở ô để chăm kịp thời giúp giữ năng suất.</li>
                  <li>Thu hoạch lúc cây chín. Nếu để quá lâu bị héo, dọn ô đất trước khi gieo vụ mới.</li>
                </ul>
              </div>
              <div className={styles.infoCard}>
                <h3>Chăn nuôi &amp; Bếp nhà</h3>
                <ul className={styles.bulletList}>
                  <li>Kiểm tra máng ăn và thức ăn trong chuồng trước khi thu sản phẩm trứng, sữa hay nông sản.</li>
                  <li>Nông sản thu hoạch có thể đem bán lấy Xu ở Trạm Thu Mua hoặc mang vào bếp nấu món ăn.</li>
                  <li>Mở <strong>Bảng số liệu</strong> bên dưới để tra cấp mở khóa, giá hạt và thời gian từng loại.</li>
                </ul>
              </div>
            </div>
          </section>

          <section id="the-luc" className={styles.guideSection}>
            <h2>Thể lực, No bụng và Tâm trạng</h2>
            <p>
              Mọi hoạt động lao động trong vườn đều gắn với 3 chỉ số sống của nhân
              vật — giữ cân bằng giúp bạn làm vườn hiệu quả mà không bị hụt sức:
            </p>
            <div className={styles.statGrid}>
              <div className={styles.statCard}>
                <span className={styles.statTag}>Thể lực</span>
                <p>
                  Tiêu hao khi gieo hạt, chăm cây, thu hoạch. Hồi tự nhiên theo
                  thời gian, khi ngồi nghỉ hoặc ăn món nấu tại bếp.
                </p>
              </div>
              <div className={styles.statCard}>
                <span className={styles.statTag}>No bụng</span>
                <p>
                  Đói làm Thể lực hồi chậm hơn. Một số nông sản ăn được ngay trong
                  túi. Sau khi ăn, đợi tiêu hóa xong rồi mới ăn tiếp.
                </p>
              </div>
              <div className={styles.statCard}>
                <span className={styles.statTag}>Tâm trạng</span>
                <p>
                  Tăng khi ngồi nghỉ, ăn uống, giúp bạn bè chăm vườn hoặc chơi xong
                  một ván với người thật. Tâm trạng cao giúp nhận thêm kinh nghiệm.
                </p>
              </div>
            </div>
          </section>

          <section id="ngoai-pho" className={styles.guideSection}>
            <h2>Ra phố Hồ Gươm và gặp bạn bè</h2>
            <p>
              Đi qua <strong>Cổng Xóm Vườn</strong> để bước ra khu phố 3D quanh Hồ
              Hoàn Kiếm, hoặc mở bản đồ trong điện thoại để định vị thẳng tới từng
              hàng quán:
            </p>
            <ul className={styles.bulletList}>
              <li>
                <strong>Hàng quán &amp; NPC mặt phố:</strong> Quán Trà Đá Bà Tư,
                Tiệm May Chị Lan (Hàng Gai), Chợ Trời Bác Ba (Hàng Đào), Nhà Văn
                Hóa Cô Hòa (Tràng Thi), Quán Ăn Vặt Dì Út, Phòng khám Thú y Bác
                sĩ Tâm, Cửa hàng Xe đạp Chú Bảy và Showroom Ô tô Anh Khoa.
              </li>
              <li>
                <strong>Cộng đồng &amp; Bạn bè:</strong> Mở mục{" "}
                <strong>Bạn bè</strong> để kết bạn, ghé thăm vườn riêng của nhau
                hoặc trò chuyện trực tiếp tại quảng trường ven hồ.
              </li>
              <li>
                <strong>Chợ Trời:</strong> Kiểm tra kỹ đơn giá và số lượng vật
                phẩm trước khi xác nhận đặt mua.
              </li>
            </ul>
          </section>

          <section id="giai-tri" className={styles.guideSection}>
            <h2>Làm thêm, chơi cùng bạn và đổi quà</h2>
            <ul className={styles.bulletList}>
              <li>
                <strong>Dọn rác:</strong> Nhận ca tại điểm dọn rồi đi qua từng túi rác.
                Hoàn thành ca góp điểm vào mục tiêu tuần Phố Sạch.
              </li>
              <li>
                <strong>Phát báo:</strong> Nhận báo ở Nhà Văn Hóa Phường rồi đi theo
                thứ tự các cột sáng. Đến đúng giờ chuẩn để nhận mức thưởng cao nhất.
              </li>
              <li>
                <strong>Phụ quán:</strong> Đến Quán Ăn Vặt Dì Út, nhìn hình món khách gọi
                và bấm nguyên liệu theo thứ tự. Bấm sai thì làm lại món đang chuẩn bị.
              </li>
              <li>
                <strong>Đuổi Chuột Đồng:</strong> Mở trò chơi trong sảnh Khu Trò Chơi,
                bấm vào chuột đồng khi chúng trồi lên và tránh bấm nhầm gà con.
              </li>
              <li>
                <strong>Phiếu Giải Trí:</strong> Hoàn thành ca, chơi Đuổi Chuột Đồng
                hoặc đối kháng với người thật để kiếm phiếu. Đổi phiếu tại quầy Anh Phúc để
                lấy đồ trang trí, danh hiệu hoặc biểu cảm.
              </li>
            </ul>
          </section>

          <section id="so-lieu" className={styles.guideSection}>
            <h2>Bảng số liệu trong game</h2>
            <GuideTables />
          </section>

          <div className={styles.guideEndBox}>
            <div>
              <h3>Cẩm nang đầy đủ trên Notion</h3>
              <p>
                Hướng dẫn trên trang này tóm tắt từ{" "}
                <a href={WIKI_URL} target="_blank" rel="noreferrer">
                  Cẩm Nang Thế Giới &amp; Cơ Chế Gameplay
                </a>
                .
              </p>
            </div>
            <PlayLink />
          </div>
        </main>
      </div>

      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <div className={styles.footerBrand}>
            <strong>Avoria Life</strong>
            <span>Cẩm nang người chơi — đồng bộ trực tiếp từ cấu hình game.</span>
          </div>
          <nav className={styles.footerLinks} aria-label="Liên kết cuối trang">
            <Link href="/" prefetch={false}>
              Trang chủ
            </Link>
            <Link href="/huong-dan/do-hoa" prefetch={false}>
              Hỗ trợ đồ họa
            </Link>
            <PublicAccountLink />
          </nav>
        </div>
      </footer>
    </div>
  );
}
