import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { PlayLink } from "../components/public-site/PlayLink";
import { PublicAccountLink } from "../components/public-site/PublicAccountLink";
import { PublicHeader } from "../components/public-site/PublicHeader";
import styles from "../components/public-site/public-site.module.css";

const TITLE = "Avoria Life — Về vườn, ra phố";
const DESCRIPTION =
  "Trồng trọt, chăn nuôi, nấu ăn và dạo phố 3D quanh Hồ Gươm cùng bạn bè ngay trên trình duyệt.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  openGraph: {
    type: "website",
    locale: "vi_VN",
    siteName: "Avoria Life",
    title: TITLE,
    description: DESCRIPTION,
  },
};

const STORIES = [
  {
    eyebrow: "01 · Vườn nhà & Bếp ấm",
    title: "Chăm từng luống rau, đàn gà đến bữa cơm nhà",
    description:
      "Mỗi người chơi sở hữu một mảnh vườn riêng yên tĩnh. Gieo hạt, tưới nước, thu hoạch nông sản đúng vụ, chăm chuồng nuôi rồi mang vào bếp nấu món ăn hồi Thể lực.",
    points: [
      "Tự tay gieo trồng, bắt sâu, nhổ cỏ và mở rộng đất theo cấp độ",
      "Nuôi gà, vịt, bò, lợn với chu kỳ thu hoạch rõ ràng",
      "Nấu món nhà để hồi Thể lực, No bụng và giữ Tâm trạng tốt",
    ],
    image: "/images/landing/crops.webp",
    alt: "Nhìn từ trên xuống các ô đất và cây trồng trong Avoria Life",
    reverse: false,
  },
  {
    eyebrow: "02 · Phố cổ & Hồ Gươm 3D",
    title: "Đạp xe quanh hồ, ghé từng hàng quán quen",
    description:
      "Bước qua Cổng Xóm Vườn là không gian Hà Nội 3D lấy cảm hứng từ khu vực Hồ Hoàn Kiếm — đủ ánh sáng ngày đêm, cây xanh ven hồ và những điểm hẹn quen thuộc.",
    points: [
      "21 công trình & điểm check-in quanh Hồ Gươm từ Tháp Bút đến Nhà Thờ Lớn",
      "Ghé Trà Đá Bà Tư, Tiệm May Chị Lan, Chợ Trời Hàng Đào, Quán Ăn Vặt Dì Út",
      "Chạy trực tiếp trên trình duyệt với 3 mức đồ họa Thấp · Trung · Cao",
    ],
    image: "/images/landing/city.webp",
    alt: "Hàng cây và những dãy nhà bên Hồ Gươm trong Avoria Life",
    reverse: true,
  },
  {
    eyebrow: "03 · Hàng xóm & Cộng đồng",
    title: "Kết bạn, thăm vườn và trò chuyện ngoài phố",
    description:
      "Avoria Life giữ nhịp sống chậm rãi mà vẫn đông vui. Bạn có thể sang thăm vườn bạn bè, phụ nhau chăm ruộng hoặc gặp gỡ người chơi khác ngay tại quảng trường ven hồ.",
    points: [
      "Kết bạn, ghé thăm vườn riêng và hỗ trợ nhau chăm cây",
      "Trò chuyện thời gian thực cùng mọi người ở các khu phố chung",
      "Mua bán nông sản và vật phẩm qua Chợ Trời sôi động",
    ],
    image: "/images/landing/neighbors.webp",
    alt: "Góc vườn trong game với nhà, chuồng và lối vào cho khách",
    reverse: false,
  },
] as const;

const QUICK_STEPS = [
  {
    num: "01",
    title: "Tạo nhân vật",
    text: "Chọn dáng vẻ, trang phục yêu thích và đặt tên trong chưa đầy một phút — không cần cài đặt.",
  },
  {
    num: "02",
    title: "Gieo vụ đầu tiên",
    text: "Mở Nhiệm vụ ở xóm vườn, gieo luống hạt đầu tiên và thu hoạch để tích lũy Xu, kinh nghiệm.",
  },
  {
    num: "03",
    title: "Bước ra phố lớn",
    text: "Đi qua cổng xóm ra Hồ Gươm, ghé các hàng quán NPC, mua xe đạp và gặp gỡ hàng xóm.",
  },
] as const;

export default function HomePage() {
  return (
    <div className={styles.site}>
      <PublicHeader />
      <main>
        <section className={styles.heroWrap} aria-labelledby="home-title">
          <div className={styles.hero}>
            <div className={styles.heroCopy}>
              <p className={styles.kicker}>Thế giới mô phỏng đời sống 3D · Chơi trên trình duyệt</p>
              <h1 id="home-title">
                Về vườn,
                <br />
                <em>ra phố.</em>
              </h1>
              <p className={styles.heroLead}>
                Chăm một mảnh vườn yên tĩnh của riêng mình, rồi đạp xe ra phố cổ
                quanh Hồ Gươm gặp bạn bè. Mọi thứ chạy ngay trên trình duyệt.
              </p>
              <div className={styles.actions}>
                <PlayLink />
                <Link className={styles.ghostLink} href="/huong-dan" prefetch={false}>
                  Đọc cẩm nang <span aria-hidden="true">→</span>
                </Link>
              </div>
              <dl className={styles.heroFacts}>
                <div>
                  <dt>Nền tảng</dt>
                  <dd>Trình duyệt Web 3D</dd>
                </div>
                <div>
                  <dt>Không gian</dt>
                  <dd>Vườn riêng · Hồ Gươm</dd>
                </div>
                <div>
                  <dt>Đồ họa</dt>
                  <dd>Thấp · Trung · Cao</dd>
                </div>
              </dl>
            </div>
            <div className={styles.heroMedia}>
              <picture>
                <source
                  media="(max-width: 780px)"
                  srcSet="/images/landing/farm-mobile.webp"
                />
                <img
                  className={styles.heroImage}
                  src="/images/landing/farm.webp"
                  alt="Người chơi đứng trên lối đi giữa nhà, ruộng và chuồng nuôi trong Avoria Life"
                  width={1540}
                  height={930}
                  loading="eager"
                  fetchPriority="high"
                />
              </picture>
            </div>
          </div>
        </section>

        <section className={styles.stories} aria-labelledby="stories-title">
          <div className={styles.sectionHead}>
            <p className={styles.eyebrow}>Nhịp sống ở Avoria</p>
            <h2 id="stories-title">Hai nhịp sống trong một thế giới</h2>
          </div>
          <div className={styles.storyList}>
            {STORIES.map((item) => (
              <article
                key={item.eyebrow}
                className={
                  item.reverse
                    ? `${styles.storyRow} ${styles.storyReverse}`
                    : styles.storyRow
                }
              >
                <div className={styles.storyMedia}>
                  <Image
                    src={item.image}
                    alt={item.alt}
                    width={960}
                    height={600}
                    sizes="(max-width: 860px) 100vw, 56vw"
                  />
                </div>
                <div className={styles.storyBody}>
                  <p className={styles.eyebrow}>{item.eyebrow}</p>
                  <h3>{item.title}</h3>
                  <p>{item.description}</p>
                  <ul className={styles.bulletList}>
                    {item.points.map((point) => (
                      <li key={point}>{point}</li>
                    ))}
                  </ul>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section className={styles.stepsBand} aria-labelledby="steps-title">
          <div className={styles.container}>
            <div className={styles.sectionHead}>
              <p className={styles.eyebrow}>Bắt đầu nhẹ nhàng</p>
              <h2 id="steps-title">Vào xóm vườn trong 3 bước</h2>
            </div>
            <ol className={styles.stepGrid}>
              {QUICK_STEPS.map((step) => (
                <li key={step.num} className={styles.stepItem}>
                  <span className={styles.stepNum}>{step.num}</span>
                  <h3>{step.title}</h3>
                  <p>{step.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className={styles.ctaWrap} aria-labelledby="cta-title">
          <div className={styles.ctaBox}>
            <div>
              <p className={styles.kicker}>Sẵn sàng dọn về xóm vườn?</p>
              <h2 id="cta-title">Mảnh vườn nhỏ và phố Hồ Gươm đang đợi bạn</h2>
            </div>
            <div className={styles.actions}>
              <PlayLink />
              <Link className={styles.ghostLink} href="/huong-dan" prefetch={false}>
                Xem bảng số liệu <span aria-hidden="true">→</span>
              </Link>
            </div>
          </div>
        </section>
      </main>
      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <div className={styles.footerBrand}>
            <strong>Avoria Life</strong>
            <span>Về vườn, ra phố — game mô phỏng đời sống 3D trên trình duyệt.</span>
          </div>
          <nav className={styles.footerLinks} aria-label="Liên kết cuối trang">
            <Link href="/huong-dan" prefetch={false}>
              Cẩm nang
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
