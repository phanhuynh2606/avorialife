import type { Metadata } from "next";
import Link from "next/link";
import {
  COOKING_CONFIG,
  FISHING_CONFIG,
  MINIGAME_CONFIG,
  MOLE_MIN_LEVEL,
  POIS,
} from "@avoria/game-config";
import { GuideTables } from "../../components/public-site/GuideTables";
import { PlayLink } from "../../components/public-site/PlayLink";
import { PublicFooter } from "../../components/public-site/PublicFooter";
import { PublicHeader } from "../../components/public-site/PublicHeader";
import styles from "../../components/public-site/public-site.module.css";

const TITLE = "Cẩm nang người chơi — Avoria Life";
const DESCRIPTION =
  "Hướng dẫn bắt đầu ở xóm vườn, trồng trọt, chăn nuôi, quản lý Thể lực, dạo phố Hồ Gươm và tra bảng số liệu trong Avoria Life.";
const tableGames = Object.values(MINIGAME_CONFIG.games).filter((game) => game.enabled);
const FISHING_AREA = POIS.find((poi) => poi.code === FISHING_CONFIG.poi);
const EAST_FISHING_AREA = POIS.find((poi) => poi.code === FISHING_CONFIG.eastPoi);

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  openGraph: {
    type: "website",
    title: TITLE,
    description: DESCRIPTION,
    locale: "vi_VN",
    images: ["/images/landing/shot-vuon-sang.webp"],
  },
};

const TOC = [
  { href: "#bat-dau", label: "Bắt đầu & Điều khiển" },
  { href: "#nhiem-vu", label: "Nhiệm vụ & Lên cấp" },
  { href: "#nhan-vat", label: "Trang phục & Túi đồ" },
  { href: "#vuon-nha", label: "Vườn nhà & Vật nuôi" },
  { href: "#thoi-tiet", label: "Thời tiết" },
  { href: "#the-luc", label: "Thể lực & Sinh hoạt" },
  { href: "#ngoai-pho", label: "Bản đồ & Phương tiện" },
  { href: "#mua-ban", label: "Mua bán & Đơn hàng" },
  { href: "#shipper", label: "Nghề Shipper Crab" },
  { href: "#giai-tri", label: "Làm thêm & Giải trí" },
  { href: "#doi-song", label: "Đời sống & cộng đồng" },
  { href: "#thu-cung", label: "Thú cưng" },
  { href: "#su-kien", label: "Sự kiện, Thư & Mã quà" },
  { href: "#so-lieu", label: "Bảng số liệu trong game" },
] as const;

export default function GuidePage() {
  return (
    <div className={styles.site}>
      <PublicHeader />
      <div className={styles.guideHero}>
        <div className={styles.guideHeroInner}>
          <h1>Cẩm nang người chơi</h1>
          <p className={styles.guideLead}>
            Từ vụ thu hoạch đầu tiên đến việc đi lại, làm ăn và kết bạn ngoài
            phố. Chọn mục bạn muốn tìm hoặc mở bảng số liệu để tra cấp mở khóa
            và giá.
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
            <Link
              className={styles.tocHighlight}
              href="/huong-dan/do-hoa"
              prefetch={false}
            >
              Game giật / đồ họa →
            </Link>
            <Link href="/gop-y" prefetch={false}>Góp ý →</Link>
          </nav>
        </aside>

        <main className={styles.guideMain}>
          <section id="bat-dau" className={styles.guideSection}>
            <h2>Bắt đầu ở xóm vườn</h2>
            <p>
              Chọn <strong>Chơi ngay</strong>, tạo tài khoản và đặt tên nhân
              vật. Khi vào vườn, mở bảng <strong>Nhiệm vụ</strong> để làm quen
              từng bước đầu tiên. Toàn bộ thao tác cơ bản dùng được cả bàn phím
              lẫn chuột hoặc cảm ứng:
            </p>
            <ol className={styles.bulletList}>
              <li>Chọn một ô đất trống và gieo hạt.</li>
              <li>
                Kiểm tra ô đất khi hiện biểu tượng thiếu nước, sâu hoặc cỏ.
              </li>
              <li>Thu hoạch khi cây chín rồi xem nhiệm vụ tiếp theo.</li>
            </ol>
            <div className={styles.keyGrid}>
              <div className={styles.keyCard}>
                <div className={styles.keyRow}>
                  <kbd>W</kbd>
                  <kbd>A</kbd>
                  <kbd>S</kbd>
                  <kbd>D</kbd>
                </div>
                <h3>Di chuyển</h3>
                <p>
                  Đi bộ bằng phím mũi tên, WASD hoặc bấm thẳng vào điểm muốn
                  đến.
                </p>
              </div>
              <div className={styles.keyCard}>
                <div className={styles.keyRow}>
                  <kbd>E</kbd>
                </div>
                <h3>Tương tác</h3>
                <p>
                  Đứng gần ô đất, chuồng nuôi, bếp hoặc NPC rồi bấm E để mở thao
                  tác.
                </p>
              </div>
              <div className={styles.keyCard}>
                <div className={styles.keyRow}><kbd>H</kbd></div>
                <h3>Bấm còi / chuông</h3>
                <p>Khi đang lái xe, bấm H để phát còi hoặc chuông xe đạp.</p>
              </div>
              <div className={styles.keyCard}>
                <div className={styles.keyRow}>
                  <kbd>M</kbd>
                </div>
                <h3>Mở bản đồ</h3>
                <p>Bấm phím M ngoài phố để mở hoặc đóng bản đồ dẫn đường.</p>
              </div>
              <div className={styles.keyCard}>
                <div className={styles.keyRow}><kbd>B</kbd></div>
                <h3>Lên xe và đi cùng nhau</h3>
                <p>Bấm B ngoài phố để lên hoặc xuống xe. Khi xe còn chỗ, chọn bạn bè hoặc vợ chồng ở gần rồi bấm Mời đi cùng xe. Người đi cùng có thể chạm Xuống xe bất cứ lúc nào.</p>
              </div>
              <div className={styles.keyCard}>
                <div className={styles.keyRow}><kbd>O</kbd></div>
                <h3>Radio trên xe</h3>
                <p>Khi ngồi trên xe ngoài phố, bấm O hoặc nút Radio cạnh đồng hồ xe để chuyển Tắt → Sáng Hà Nội → Phố Đêm → Tắt. Âm lượng theo thanh Nhạc. Xuống xe hoặc vào nhà sẽ tắt; lần lên xe sau cần tự bật lại.</p>
              </div>
              <div className={styles.keyCard}>
                <div className={styles.keyRow}>
                  <kbd>Thấp</kbd>
                  <kbd>Trung</kbd>
                  <kbd>Cao</kbd>
                </div>
                <h3>Mức đồ họa</h3>
                <p>
                  Đổi trong <strong>Cài đặt → Chơi</strong> cho hợp cấu hình
                  máy.{" "}
                  <Link href="/huong-dan/do-hoa" prefetch={false}>
                    Xem hướng dẫn tối ưu
                  </Link>
                  .
                </p>
              </div>
            </div>
          </section>

          <section id="nhiem-vu" className={styles.guideSection}>
            <h2>Nhiệm vụ và lên cấp</h2>
            <p>
              Mở Nhiệm vụ → Hằng ngày, tìm dòng Cốt truyện để xem việc đang làm
              hoặc cấp cần đạt. Muốn nghe chuyện hàng xóm, chuyển sang Ngoài phố,
              tìm Chuyện riêng NPC rồi chạm tên người bạn muốn gặp để chỉ đường.
              Nếu họ đang vắng mặt, hãy quay lại sau.
            </p>
            <ul className={styles.bulletList}>
              <li>
                Xem nhiệm vụ ngày và tuần để biết việc cần làm rồi quay lại nhận
                thưởng. Hoàn thành nhiệm vụ ngày để tích điểm Chuyên Cần.
              </li>
              <li>
                Thu hoạch và hoàn thành nhiệm vụ giúp tích lũy kinh nghiệm. Khi
                lên cấp, xem các mốc mở khóa để chọn hoạt động tiếp theo.
              </li>
              <li>
                Mở Sổ sưu tập để xem những loài cây, vật nuôi và cá bạn đã ghi
                nhận.
              </li>
            </ul>
          </section>

          <section id="nhan-vat" className={styles.guideSection}>
            <h2>Trang phục và túi đồ</h2>
            <ul className={styles.bulletList}>
              <li>
                Thay đồ trong Tủ đồ hoặc ở Tiệm May Chị Lan. Bấm món nào thử món
                đó, mua từng món hay cả bộ phối sẵn. Đổi màu tóc miễn phí.
              </li>
              <li>
                Dùng túi để mang theo vật phẩm. Khi túi đầy, bán bớt hoặc cất
                vật phẩm vào rương ở nhà trước khi thu hoạch và nhận quà.
              </li>
            </ul>
          </section>

          <section id="vuon-nha" className={styles.guideSection}>
            <h2>Chăm vườn và vật nuôi</h2>
            <div className={styles.splitCards}>
              <div className={styles.infoCard}>
                <h3>Trồng trọt theo vụ</h3>
                <ul className={styles.bulletList}>
                  <li>
                    Gieo hạt vào ô đất trống — thời gian lớn tính theo thời gian
                    thực ngay cả khi bạn thoát game.
                  </li>
                  <li>
                    Khi ô hiện biểu tượng thiếu nước, sâu hoặc cỏ, mở ô để chăm
                    kịp thời giúp giữ năng suất.
                  </li>
                  <li>
                    Thu hoạch lúc cây chín. Nếu để quá lâu bị héo, dọn ô đất
                    trước khi gieo vụ mới.
                  </li>
                </ul>
              </div>
              <div className={styles.infoCard}>
                <h3>Chăn nuôi &amp; Bếp nhà</h3>
                <ul className={styles.bulletList}>
                  <li>
                    Kiểm tra máng ăn và thức ăn trong chuồng trước khi thu sản
                    phẩm trứng, sữa hay nông sản.
                  </li>
                  <li>
                    Nông sản thu hoạch có thể đem bán lấy Xu ở Sạp Anh Tín hoặc
                    mang vào bếp nấu món ăn.
                  </li>
                  <li>
                    Mở <strong>Bảng số liệu</strong> bên dưới để tra cấp mở
                    khóa, giá hạt và thời gian từng loại.
                  </li>
                </ul>
              </div>
              <div className={styles.infoCard}>
                <h3>Vườn cây và trang trí</h3>
                <ul className={styles.bulletList}>
                  <li>
                    Trồng cây ăn quả ở ô riêng rồi quay lại hái khi có quả.
                  </li>
                  <li>
                    Mở Trang trí trong vườn, chọn món trong túi rồi chọn ô trống
                    để đặt. Bấm vào món đã đặt để dời hoặc cất lại.
                  </li>
                </ul>
              </div>
              <div className={styles.infoCard}>
                <h3>Vào nhà và bày nội thất</h3>
                <p>
                  Chọn Nhà rồi bấm Vào nhà. Mở Nội thất, chọn món trong kho
                  hoặc mua món đã mở khóa. Bấm Đặt rồi chạm vào chỗ muốn đặt.
                  Muốn sắp lại, chọn món đó và bấm Dời hoặc Cất.
                </p>
              </div>
              <div
                id="thoi-tiet"
                className={`${styles.infoCard} ${styles.guideAnchor}`}
              >
                <h3>Thời tiết và mùa vụ</h3>
                <ul className={styles.bulletList}>
                  <li>
                    Xem dự báo để lên lịch chăm vườn. Mưa có thể giúp tưới cây,
                    còn nắng gắt làm đất khô nhanh hơn.
                  </li>
                  <li>
                    Tra cột mùa trong bảng Cây trồng khi chọn giống theo mùa.
                  </li>
                </ul>
              </div>
            </div>
          </section>

          <section id="the-luc" className={styles.guideSection}>
            <h2>Thể lực và sinh hoạt</h2>
            <p>
              Theo dõi các chỉ số của nhân vật để biết khi nào nên nghỉ, ăn hoặc
              tắm.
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
                  Đói làm Thể lực hồi chậm hơn. Một số nông sản ăn được ngay
                  trong túi. Sau khi ăn, đợi tiêu hóa xong rồi mới ăn tiếp.
                </p>
              </div>
              <div className={styles.statCard}>
                <span className={styles.statTag}>Tâm trạng</span>
                <p>
                  Tăng khi ngồi nghỉ, ăn uống, giúp bạn bè chăm vườn hoặc chơi
                  xong một ván với người thật. Tâm trạng cao giúp nhận thêm kinh
                  nghiệm.
                </p>
              </div>
              <div className={styles.statCard}>
                <span className={styles.statTag}>Sạch sẽ</span>
                <p>
                  Ghé giếng hoặc nhà tắm trong vườn. Ngoài phố, bạn có thể dùng
                  dịch vụ ở Tiệm Gội Đầu Chị Ngân khi mở khóa.
                </p>
              </div>
            </div>
          </section>

          <section id="ngoai-pho" className={styles.guideSection}>
            <h2>Bản đồ và phương tiện</h2>
            <p>
              <strong>Thi bằng lái.</strong> Đến Trung tâm Sát hạch Lái xe,
              chọn hạng A1 cho xe máy hoặc B cho ô tô. Xem lệ phí trước khi vào
              thi lý thuyết. Nhớ trả lời đúng câu điểm liệt. Khi đỗ, theo lối
              ra sân, dùng xe của trung tâm và dừng trong vòng vàng để bắt đầu
              bài thực hành.
            </p>
            <p>
              Đi qua <strong>Cổng Xóm Vườn</strong> để bước ra khu phố 3D quanh
              Hồ Hoàn Kiếm, hoặc mở bản đồ trong điện thoại để định vị thẳng tới
              từng hàng quán:
            </p>
            <ul className={styles.bulletList}>
              <li>
                <strong>Địa điểm trên bản đồ.</strong> Tìm Tiệm May Chị Lan,
                Chợ Trời Hoa Sữa, Nhà Văn Hóa Phường, Quán Ăn Vặt, Phòng khám
                Thú y, Cửa Hàng Xe Chú Bảy hoặc Showroom Ô Tô Anh Khoa.
              </li>
              <li>
                <strong>Đường đi:</strong> Chọn địa điểm trên bản đồ điện thoại
                để bật chỉ đường. Kiểm tra tên và giờ mở cửa khi ghé một dịch
                vụ.
              </li>
              <li>
                <strong>Phương tiện:</strong> Ghé cửa hàng xe khi đủ điều kiện
                mở khóa. Xe dùng xăng hoặc điện cần ghé điểm nạp phù hợp. Tra
                giá, cấp mở và quãng đường trong bảng Xe cộ.
              </li>
            </ul>
          </section>

          <section id="mua-ban" className={styles.guideSection}>
            <h2>Mua bán và đơn hàng</h2>
            <ul className={styles.bulletList}>
              <li>
                <strong>Sạp Anh Tín.</strong> Bấm dấu + cạnh Xu để bán nông sản. Kiểm tra yêu
                cầu ở Bảng Đơn Hàng trước khi bán hết vật phẩm đang có.
              </li>
              <li>
                <strong>Chợ Trời.</strong> Chọn sạp để xem hàng của người bán.
                Bấm Xem tất cả các sạp để quay lại. Muốn bán, mở Quầy của tôi,
                chọn món trong túi, nhập số lượng và đơn giá. Xem số Xu còn lại
                sau phí trước khi đăng. Khi bán được hàng, bạn sẽ nhận thư báo.
              </li>
            </ul>
          </section>

          <section id="shipper" className={styles.guideSection}>
            <h2>Nghề Shipper Crab</h2>
            <h3>Đăng ký và chạy thử</h3>
            <p>
              Ra phố, mở Crab trên điện thoại trong game và bấm dẫn đường tới
              Văn phòng Phường. Khi đủ cấp và có xe, đọc các cam kết rồi nộp
              phí đăng ký để vào Hạng Đạp. Chưa có xe thì ghé Cửa Hàng Xe
              Chú Bảy. Đăng ký xong, quay lại gặp Chú Bảy để nhận đồng phục, mũ
              và thùng hàng.
            </p>
            <p>
              Lên xe đạp trước tiệm Chú Bảy, chạy theo vạch tới cọc tiêu và
              dừng hẳn trong ô đỗ đến khi vòng xanh đầy. Crab tự xác nhận từng
              bước. Sau đó, mở Crab và bật <strong>Đang nhận đơn</strong> để
              bắt đầu ca tập sự.
            </p>

            <h3>Nhiệm vụ nhập môn</h3>
            <ul className={styles.bulletList}>
              <li>
                <strong>M1 · Chuyến rau đầu tiên.</strong> Lấy và kiểm bao rau
                ở Tiệm Hạt Giống Chú Sáu, đổi bao lỗi, buộc hàng rồi giao cho
                Bà Tư.
              </li>
              <li>
                <strong>M2 · Món của Dì Út.</strong> Chờ quán làm món, chọn
                túi khớp phiếu, đóng gói nước và món ăn rồi gọi khách, chọn mã
                khách đọc khi giao.
              </li>
              <li>
                <strong>M3 · Chuỗi sao.</strong> Giao liên tiếp các đơn đạt
                ngưỡng sao trong bảng. Đơn dưới ngưỡng làm chuỗi về lại từ đầu.
              </li>
              <li>
                <strong>M4 · Ca đầu có lãi.</strong> Kết một ca có lãi và có
                đơn tập sự đã giao để nhận thùng hàng cam và mở đơn thường.
              </li>
              <li>
                <strong>M5 · Chở Ông Năm đi câu.</strong> Khi lên Hạng Máy, đón
                Ông Năm ở Văn phòng Phường, đưa mũ cho khách và chở ông ra Khu
                Câu Cá.
              </li>
            </ul>

            <h3>Chạy ca, xử lý tình huống và kết ca</h3>
            <p>
              Ngồi trên xe phù hợp với hạng nghề ở ngoài phố rồi bật ca. Crab
              gửi lời mời có thời hạn. Bạn có thể nhận, bỏ qua và chờ lời mời
              tiếp, hoặc chọn trên bảng đơn. Làm theo chỉ dẫn trên HUD và dừng
              đến khi vòng xanh đầy. Crab tự mở bảng giao nhận cạnh nhân vật.
              Các nhiệm vụ có thao tác tập nghề được liệt kê trong bảng cước và
              quy định bên dưới. Với đơn giao nhận một chạm, bấm lấy hoặc giao
              hàng sau khi đã dừng. Đơn chở khách có bước đưa và thu mũ.
              Khi giao tận cửa, hãy đỗ xe, xuống xe rồi đi bộ tới cửa.
            </p>
            <p>
              Khi Crab báo tình huống, đọc phần thay đổi trước khi chọn nhận
              hoặc từ chối. Nếu khách vắng, chờ và gọi theo hướng dẫn. Bạn có thể
              giữ suất ăn đã lấy, còn đơn hàng cần hoàn về điểm lấy để được
              bồi hoàn. Tắt nhận đơn để xem lãi ròng, phí Crab, chi phí đi xe
              và tải ảnh báo cáo trong mục kết ca.
            </p>
            <h3>Cước, XP và sao</h3>
            <p>
              Crab tính cước gốc theo loại đơn và quãng đường. Cước thực nhận
              còn phụ thuộc hạng xe, giờ chạy và thời tiết, sau đó trừ phí
              dịch vụ. Đơn từ vườn tính riêng giá trị hàng. Với đơn ngoài
              nhập môn, số đơn đã giao trong ngày quyết định bậc cước và
              các mốc thưởng XP. Mở Crab để xem bậc hiện tại và tiến độ.
            </p>
            <p>
              Cách lái, giờ đến, độ êm và điểm lịch sự cùng quyết định số sao
              và tiền boa. Chọn sai mã hoặc từ chối tình huống rồi tiếp tục
              đơn làm giảm điểm lịch sự. Khi khách gọi lại nhắc mã, hãy chọn
              đúng mã để giao xong.
            </p>
            <p>
              Giao thành công tiêu Thể lực và làm giảm No bụng. Khi thiếu Thể
              lực, bạn vẫn có thể giao xong đơn đang chở và chỉ tiêu phần Thể
              lực còn lại. Hãy ăn để hồi sức trước khi nhận đơn mới.
            </p>

            <h3>Nâng hạng và tra số liệu</h3>
            <p>
              Hạng Đạp nhận đơn nông sản và đồ ăn. Cô Hòa gửi thư khi bạn sắp
              đủ cấp lên Hạng Máy. Để dùng xe máy hoặc xe điện chạy đơn chở
              khách, thi bằng A1 ở Trung Tâm Sát Hạch Lái Xe rồi nộp phí nâng
              Hạng Máy ở Văn phòng Phường. Hạng Ô tô cần bằng B.
              Tra cước, mốc XP, cách chấm sao và lệ phí thi trong bảng{" "}
              <a href="#nghe-shipper">Nghề Shipper giao hàng</a>. Xem tốc độ
              và tầm đi của từng xe trong bảng <a href="#xe-co">Xe cộ</a>.
            </p>
          </section>

          <section id="giai-tri" className={styles.guideSection}>
            <h2>Làm thêm, chơi cùng bạn và đổi quà</h2>
            <h3>Nhận ca ở quầy</h3>
            <p>
              Gặp chị Thu ở Trung tâm Giới thiệu Việc làm để ứng tuyển rồi theo
              chỉ đường đến ca thử. Chạm trực tiếp vào đồ trên quầy.
            </p>
            <ul className={styles.bulletList}>
              <li><strong>Nhà hàng.</strong> Chạm bàn để ghi món, xem khách gọi gì rồi mang đúng món đến bàn.</li>
              <li><strong>Pha chế.</strong> Đọc phiếu của khách, chọn nguyên liệu và canh mực nước khi rót.</li>
              <li><strong>Bán hàng.</strong> Bấm từng món để quét, bấm lần nữa để bỏ túi. Nếu khách chuyển khoản, kiểm tra điện thoại trước khi giao hàng.</li>
            </ul>
            <h3>Việc làm thêm và trò chơi</h3>
            <p>Mở Nhiệm vụ → Ngoài phố để tìm chỗ nhận ca. Khi rót trà đá, giữ ấm rồi nhả tay lúc nước tới vạch xanh.</p>
            <ul className={styles.bulletList}>
              <li>
                <strong>Dọn rác:</strong> Nhận ca tại điểm dọn rồi đi qua từng
                túi rác. Hoàn thành ca góp điểm vào mục tiêu tuần Phố Sạch.
              </li>
              <li>
                <strong>Phát báo:</strong> Nhận báo ở Nhà Văn Hóa Phường rồi đi
                theo thứ tự các cột sáng. Đến đúng giờ chuẩn để nhận mức thưởng
                cao nhất.
              </li>
              <li>
                <strong>Phụ quán:</strong> Đến Quán Ăn Vặt Dì Út, nhìn hình món
                khách gọi và bấm nguyên liệu theo thứ tự. Bấm sai thì làm lại
                món đang chuẩn bị.
              </li>
              <li>
                <strong>Đuổi Chuột Đồng:</strong> Từ Cấp {MOLE_MIN_LEVEL}, vào sảnh
                Cung Giải Trí, bấm vào chuột đồng khi chúng trồi lên và tránh bấm nhầm gà con.
                Rời lượt sớm sẽ không nhận Phiếu.
              </li>
              {FISHING_AREA && (
                <li>
                  <strong>
                    {FISHING_AREA.name}{EAST_FISHING_AREA && ` và ${EAST_FISHING_AREA.name}`} (Lv {FISHING_CONFIG.unlockLevel})
                  </strong>
                  <p>Lên sàn gỗ vòng quanh hồ ở lối phía Bến Sen. Đi trên sàn vòng rồi rẽ vào cầu nhánh dẫn đến chòi câu.</p>
                  <p>
                    Mở bảng câu tại một trong hai bờ để mua gói {FISHING_CONFIG.bait.packSize}{" "}
                    {FISHING_CONFIG.bait.name} giá{" "}
                    {FISHING_CONFIG.bait.packPriceXu} Xu. Bấm{" "}
                    <strong>Quăng câu</strong>, chờ phao giật rồi bấm ngay{" "}
                    <strong>Giật cần</strong>. Giữ nút Kéo cá để đưa cá vào bờ, nhả khi dây đỏ rồi kéo tiếp khi dây chùng.
                    Để trống một ô túi đồ trước khi câu. Mỗi lần quăng tốn mồi và{" "}
                    {FISHING_CONFIG.energyCost} Thể lực.
                  </p>
                  <p>
                    Cả cá thường và cá hiếm đều bán được cho Anh Tín hoặc Ông Năm để lấy Xu. Cá thường (
                    {FISHING_CONFIG.common.map(({ name }) => name).join(", ")})
                    có thể đăng bán lấy Xu ở Chợ Trời hoặc đem về bếp nấu{" "}
                    <strong>
                      {COOKING_CONFIG.recipes.dish_sour_fish_soup.name}
                    </strong>{" "}
                    để ăn hồi Thể lực. Cá hiếm xuất hiện từ cấp {FISHING_CONFIG.rareUnlockLevel} và không thể đăng bán ở Chợ Trời.
                    Khi bắt được cá, thẻ kết quả hiện cân nặng và hạng cỡ theo loài. Sổ Cá ghi các loài đã câu và cân nặng lớn nhất của từng loài.
                  </p>
                </li>
              )}
              <li>
                <strong>{tableGames.length} trò trên bàn.</strong>{" "}
                {tableGames.map((game) => game.name).join(", ")}.
                Hẹn bạn ở bàn đá Công Viên hoặc Khu Trò Chơi Anh Phúc.
                Nhập mã vào ô Mã bàn bạn bè rồi bấm Vào. Chọn Chơi vui nếu
                muốn tùy chỉnh luật.{" "}
                <Link href="/luat-board-game" prefetch={false}>
                  Xem cách vào bàn và luật từng trò
                </Link>
                .
              </li>
              <li>
                <strong>Phiếu Giải Trí:</strong> Hoàn thành ca, chơi Đuổi Chuột
                Đồng hoặc đối kháng với người thật để kiếm phiếu. Đổi phiếu tại
                quầy Anh Phúc để lấy đồ trang trí, danh hiệu hoặc biểu cảm.
              </li>
            </ul>
          </section>

          <section id="doi-song" className={styles.guideSection}>
            <h2>Đời sống và cộng đồng</h2>
            <div className={styles.splitCards}>
              <div className={styles.infoCard}>
                <h3>Bạn bè và hàng xóm</h3>
                <ul className={styles.bulletList}>
                  <li>
                    Mở mục Bạn bè để gửi lời mời, ghé vườn hoặc giúp chăm cây.
                  </li>
                  <li>Trong Bạn bè → Tìm, nhập ID dưới tên trên hồ sơ của bạn ấy. Khi đã kết bạn, bấm Nhắn tin cạnh tên để trò chuyện riêng.</li>
                </ul>
              </div>
              <div className={styles.infoCard}>
                <h3>Độ thân với NPC</h3>
                <ul className={styles.bulletList}>
                  <li>
                    Khi gặp NPC, xem Độ thân và các việc họ nhờ. Một số nhiệm vụ
                    riêng mở theo mốc Độ thân.
                  </li>
                </ul>
              </div>
              <div className={styles.infoCard}>
                <h3>Hợp tác xã và kết hôn</h3>
                <ul className={styles.bulletList}>
                  <li>
                    Mở mục Hợp tác xã trên điện thoại để tìm nhóm, xem quỹ và
                    chăm nông trại chung khi đã tham gia.
                  </li>
                  <li>
                    Mở tab Kết Hôn trong mục Bạn bè để xem điều kiện và các hoạt
                    động dành cho hai người.
                  </li>
                </ul>
              </div>
              <div
                id="thu-cung"
                className={`${styles.infoCard} ${styles.guideAnchor}`}
              >
                <h3>Thú cưng</h3>
                <ul className={styles.bulletList}>
                  <li>
                    Chăm sóc thú cưng và dắt đi dạo. Tra bảng Thú cưng để xem
                    các loài và điều kiện mở khóa.
                  </li>
                </ul>
              </div>
            </div>
          </section>

          <section id="su-kien" className={styles.guideSection}>
            <h2>Sự kiện, hộp thư và mã quà</h2>
            <ul className={styles.bulletList}>
              <li>
                Khi có sự kiện, mở bảng sự kiện trong game để xem thời hạn,
                nhiệm vụ, mục tiêu cộng đồng và quầy đổi quà đang mở.
              </li>
              <li>
                Kiểm tra Hộp thư để nhận quà và vật phẩm đính kèm. Nếu nhận chưa
                hết vì túi đầy, dọn túi rồi quay lại nhận phần còn lại.
              </li>
              <li>
                Khi có mã từ đội vận hành, mở bảng Quà và chọn Giftcode. Quà hợp
                lệ được gửi vào Hộp thư.
              </li>
            </ul>
          </section>

          <section id="so-lieu" className={styles.guideSection}>
            <h2>Bảng số liệu trong game</h2>
            <GuideTables />
          </section>

          <div className={styles.guideEndBox}>
            <div>
              <h3>Vào Xóm Vườn</h3>
              <p>Mở game để xem các mức giá và điều kiện đang áp dụng.</p>
            </div>
            <PlayLink />
          </div>
        </main>
      </div>

      <PublicFooter />
    </div>
  );
}
