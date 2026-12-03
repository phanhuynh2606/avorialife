import Image from "next/image";
import Link from "next/link";
import { WHATS_NEW } from "../../lib/whats-new";
import { HeroWind } from "./HeroWind";
import { PlayLink } from "./PlayLink";
import { PublicAccountLink } from "./PublicAccountLink";
import { PublicHeader } from "./PublicHeader";
import home from "./home.module.css";
import styles from "./public-site.module.css";

const GUIDE_TOPICS = [
  {
    title: "Mới bắt đầu",
    icon: "/icons/map/quest.webp",
    links: [
      { href: "/huong-dan#bat-dau", label: "Hướng dẫn tân thủ" },
      { href: "/huong-dan#nhiem-vu", label: "Nhiệm vụ và lên cấp" },
      { href: "/huong-dan#nhan-vat", label: "Trang phục và túi đồ" },
    ],
  },
  {
    title: "Vườn nhà",
    icon: "/icons/map/nong_trai.webp",
    links: [
      { href: "/huong-dan#vuon-nha", label: "Trồng trọt, chăn nuôi và bếp" },
      { href: "/huong-dan#the-luc", label: "Thể lực và sinh hoạt" },
      { href: "/huong-dan#thoi-tiet", label: "Thời tiết và mùa vụ" },
    ],
  },
  {
    title: "Ngoài phố",
    icon: "/icons/map/quang_truong.webp",
    links: [
      { href: "/huong-dan#ngoai-pho", label: "Bản đồ và phương tiện" },
      { href: "/huong-dan#mua-ban", label: "Chợ Trời, đơn hàng và giao hàng" },
      { href: "/huong-dan#giai-tri", label: "Làm thêm và giải trí" },
    ],
  },
  {
    title: "Cộng đồng",
    icon: "/icons/map/friend.webp",
    links: [
      { href: "/huong-dan#doi-song", label: "Bạn bè, kết hôn và hợp tác xã" },
      { href: "/huong-dan#thu-cung", label: "Thú cưng" },
      { href: "/huong-dan#su-kien", label: "Sự kiện, thư và mã quà" },
    ],
  },
] as const;

const ACTIVITIES = [
  {
    title: "Chăm vườn, nấu bữa nhà",
    description:
      "Gieo hạt, chăm vườn cây ăn quả, nuôi gà vịt rồi dùng nông sản để nấu ăn.",
    image: "/images/landing/avoria-garden.webp",
    alt: "Minh họa người chơi hái rau trước nhà mái ngói",
    href: "/huong-dan#vuon-nha",
  },
  {
    title: "Dạo phố Hồ Gươm",
    description: "Đạp xe ven hồ, ghé hàng quán phố cổ và mua bán ở Chợ Trời.",
    image: "/images/landing/avoria-lake.webp",
    alt: "Minh họa người đi xe đạp ven Hồ Gươm",
    href: "/huong-dan#ngoai-pho",
  },
  {
    title: "Ghé thăm hàng xóm",
    description:
      "Kết bạn, giúp nhau chăm vườn hoặc hẹn một ván ở bàn đá Công Viên.",
    image: "/images/landing/avoria-neighbors.webp",
    alt: "Minh họa hàng xóm trò chuyện ở quán trà ven đường",
    href: "/huong-dan#doi-song",
  },
] as const;

const GAME_SCREENSHOTS = [
  { image: "/images/landing/farm.webp", caption: "Đường về vườn" },
  { image: "/images/landing/city.webp", caption: "Cầu Thê Húc" },
  { image: "/images/landing/crops.webp", caption: "Các luống cây" },
  { image: "/images/landing/neighbors.webp", caption: "Nhà và ao cá" },
] as const;

export function HomeContent() {
  return (
    <div className={styles.site}>
      <PublicHeader />
      <main>
        <section className={home.heroWrap} aria-labelledby="home-title">
          <div className={home.hero}>
            <div className={home.heroCopy}>
              <p className={home.kicker}>Game mô phỏng đời sống 3D</p>
              <h1 id="home-title">
                Về vườn,
                <br />
                <em>ra phố.</em>
              </h1>
              <p className={home.heroLead}>
                Chăm mảnh vườn của riêng bạn, đạp xe quanh Hồ Gươm rồi ghé thăm
                hàng xóm. Chơi ngay trên trình duyệt.
              </p>
              <div className={home.actions}>
                <PlayLink />
                <a className={home.secondaryAction} href="#anh-gameplay">
                  Xem ảnh trong game <span aria-hidden="true">↓</span>
                </a>
              </div>
            </div>
            <div className={home.heroMedia}>
              <picture>
                <source
                  media="(max-width: 640px)"
                  srcSet="/images/landing/avoria-key-art-mobile.webp"
                />
                <img
                  className={home.heroImage}
                  src="/images/landing/avoria-key-art.webp"
                  alt="Minh họa người đi xe đạp qua vườn nhà bên Hồ Gươm và Tháp Rùa"
                  width={1440}
                  height={960}
                  fetchPriority="high"
                />
              </picture>
              <HeroWind />
              <small className={home.coverCaption}>Ảnh minh họa</small>
            </div>
          </div>
        </section>

        <section
          id="kham-pha"
          className={`${styles.container} ${home.homeSection}`}
          aria-labelledby="activities-title"
        >
          <h2 id="activities-title">Một ngày ở Avoria</h2>
          <div className={home.activityGrid}>
            {ACTIVITIES.map(({ title, description, image, alt, href }) => (
              <Link
                key={title}
                href={href}
                prefetch={false}
                className={home.activityCard}
              >
                <Image src={image} alt={alt} width={960} height={640} />
                <div>
                  <h3>
                    {title} <span aria-hidden="true">→</span>
                  </h3>
                  <p>{description}</p>
                </div>
              </Link>
            ))}
          </div>
        </section>

        <section
          id="anh-gameplay"
          className={`${styles.container} ${home.homeSection}`}
          aria-labelledby="gameplay-title"
        >
          <h2 id="gameplay-title">Ảnh chụp trong game</h2>
          <div className={home.gameplayGrid}>
            {GAME_SCREENSHOTS.map(({ image, caption }) => (
              <figure key={image}>
                <a href={image} aria-label={`Mở ảnh đầy đủ: ${caption}`}>
                  <Image
                    src={image.replace(".webp", "-thumb.webp")}
                    alt={caption}
                    width={480}
                    height={300}
                  />
                </a>
                <figcaption>{caption}</figcaption>
              </figure>
            ))}
          </div>
        </section>

        <section
          className={`${styles.container} ${home.homeSection}`}
          aria-labelledby="first-day-title"
        >
          <div className={home.firstDay}>
            <h2 id="first-day-title">Ngày đầu chơi gì?</h2>
            <ol>
              <li>
                <strong>Tạo nhân vật.</strong> Chọn ngoại hình và đặt tên trước
                khi vào xóm vườn.
              </li>
              <li>
                <strong>Gieo hạt.</strong> Mở Nhiệm vụ trong game để được hướng
                dẫn gieo và thu hoạch.
              </li>
              <li>
                <strong>Ra phố.</strong> Đi qua Cổng Xóm Vườn rồi mở bản đồ để
                tìm đường quanh Hồ Gươm.
              </li>
            </ol>
            <Link
              className={home.secondaryAction}
              href="/huong-dan#bat-dau"
              prefetch={false}
            >
              Xem hướng dẫn tân thủ <span aria-hidden="true">→</span>
            </Link>
          </div>
        </section>

        <section
          className={`${styles.container} ${home.homeSection}`}
          aria-labelledby="guide-links-title"
        >
          <h2 id="guide-links-title">Cẩm nang theo chủ đề</h2>
          <ul className={home.guideLinks}>
            {GUIDE_TOPICS.map(({ icon, title, links }) => (
              <li key={title} className={home.guideTopic}>
                <Image src={icon} alt="" width={44} height={44} />
                <h3>{title}</h3>
                <ul>
                  {links.map(({ href, label }) => (
                    <li key={href}>
                      <Link href={href} prefetch={false}>
                        {label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
          <div className={home.guideUtilities}>
            <Link href="/huong-dan" prefetch={false}>
              Cẩm nang đầy đủ →
            </Link>
            <Link href="/huong-dan#so-lieu" prefetch={false}>
              Bảng số liệu →
            </Link>
            <Link href="/huong-dan/do-hoa" prefetch={false}>
              Hỗ trợ đồ họa →
            </Link>
          </div>
        </section>

        <section
          id="cap-nhat"
          className={`${styles.container} ${home.homeSection}`}
          aria-labelledby="updates-title"
        >
          <h2 id="updates-title">Có gì mới?</h2>
          <div className={home.updates}>
            {WHATS_NEW.map(({ version, date, items }, index) => (
              <details key={version} open={index === 0 || undefined}>
                <summary>{date}</summary>
                <ul className={styles.bulletList}>
                  {items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </details>
            ))}
          </div>
        </section>

        <section className={home.ctaWrap} aria-labelledby="cta-title">
          <div className={home.ctaBox}>
            <h2 id="cta-title">Gieo vụ đầu tiên ở xóm vườn</h2>
            <div className={home.actions}>
              <PlayLink />
              <Link
                className={styles.ghostLink}
                href="/huong-dan#bat-dau"
                prefetch={false}
              >
                Hướng dẫn tân thủ <span aria-hidden="true">→</span>
              </Link>
            </div>
          </div>
        </section>
      </main>
      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <div className={styles.footerBrand}>
            <strong>Avoria Life</strong>
          </div>
          <nav className={styles.footerLinks} aria-label="Liên kết cuối trang">
            <Link href="/huong-dan" prefetch={false}>
              Cẩm nang
            </Link>
            <a href="#cap-nhat">Có gì mới</a>
            <Link href="/huong-dan#so-lieu" prefetch={false}>
              Bảng số liệu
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
