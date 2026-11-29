import type { Metadata } from "next";
import Link from "next/link";
import { GuideTables } from "../../components/public-site/GuideTables";
import { PublicHeader } from "../../components/public-site/PublicHeader";
import styles from "../../components/public-site/public-site.module.css";

const TITLE = "Cẩm nang người chơi — Avoria Life";
const DESCRIPTION =
  "Cách bắt đầu ở vườn, chăm cây và vật nuôi, hồi Thể lực và khám phá phố trong Avoria Life.";
const WIKI_URL = "https://app.notion.com/p/415c49753825815fba9cd72f8c7b6845";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  openGraph: { title: TITLE, description: DESCRIPTION, locale: "vi_VN" },
};

export default function GuidePage() {
  return (
    <div className={styles.site}>
      <PublicHeader />
      <main className={styles.guide}>
        <h1>Cẩm nang người chơi</h1>
        <p className={styles.guideLead}>
          Những việc đầu tiên ở xóm vườn, cách chăm nhân vật và các bảng số liệu
          lấy từ game.
        </p>
        <nav className={styles.contents} aria-label="Mục lục">
          <a href="#bat-dau">Bắt đầu</a>
          <a href="#vuon-nha">Vườn nhà</a>
          <a href="#the-luc">Thể lực</a>
          <a href="#ngoai-pho">Ngoài phố</a>
          <a href="#so-lieu">Bảng số liệu</a>
          <Link href="/huong-dan/do-hoa" prefetch={false}>
            Hỗ trợ đồ họa
          </Link>
        </nav>
        <section id="bat-dau">
          <h2>Bắt đầu ở xóm vườn</h2>
          <p>
            Sau khi tạo nhân vật, mở Nhiệm vụ để xem việc đầu tiên. Dùng WASD
            hoặc phím mũi tên để đi, hoặc bấm vào chỗ muốn đến. Đứng gần ô đất
            hay nhân vật trong game rồi bấm E để tương tác.
          </p>
        </section>
        <section id="vuon-nha">
          <h2>Chăm vườn và vật nuôi</h2>
          <p>
            Gieo hạt vào ô đất trống. Khi ô hiện dấu thiếu nước, sâu hoặc cỏ, mở
            ô để chăm. Thu hoạch khi cây chín. Nếu cây đã héo, dọn ô trước khi
            gieo lại.
          </p>
          <p>
            Kiểm tra máng và thức ăn của chuồng trước khi thu sản phẩm. Nông sản
            có thể dùng để nấu ăn hoặc đem bán. Xem Bảng số liệu để biết lúc nào
            mở được từng loại cây, vật nuôi hay món ăn.
          </p>
        </section>
        <section id="the-luc">
          <h2>Thể lực, No bụng và Tâm trạng</h2>
          <p>
            Lao động trong vườn tiêu Thể lực. Bạn có thể đợi hồi tự nhiên, ngồi
            nghỉ hoặc ăn. Một số nông sản ăn được ngay trong túi. Sau khi ăn,
            đợi tiêu hóa xong rồi mới ăn tiếp.
          </p>
          <p>
            Khi mở No bụng và Tâm trạng, các thanh này xuất hiện cạnh Thể lực.
            Đói làm Thể lực hồi chậm hơn. Ghé chỗ nghỉ hoặc dùng món ăn phù hợp
            trước khi tiếp tục làm việc.
          </p>
        </section>
        <section id="ngoai-pho">
          <h2>Ra phố và gặp bạn bè</h2>
          <p>
            Đi qua cổng để ra phố, hoặc mở bản đồ trong điện thoại để tìm đường
            tới hàng quán. Dùng mục Bạn bè để kết bạn và ghé thăm vườn. Ở Chợ
            Trời, xem giá và số lượng trước khi đặt mua.
          </p>
        </section>
        <section id="so-lieu">
          <h2>Bảng số liệu trong game</h2>
          <GuideTables />
        </section>
        <p className={styles.guideLead}>
          Xem thêm trong{" "}
          <a href={WIKI_URL}>Cẩm Nang Thế Giới &amp; Cơ Chế Gameplay</a>.
        </p>
      </main>
    </div>
  );
}
