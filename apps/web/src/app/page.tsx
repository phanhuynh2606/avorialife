import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { PlayLink } from "../components/public-site/PlayLink";
import { PublicHeader } from "../components/public-site/PublicHeader";
import styles from "../components/public-site/public-site.module.css";

const TITLE = "Avoria Life — Về vườn, ra phố";
const DESCRIPTION =
  "Trồng trọt, chăn nuôi, nấu ăn và gặp gỡ bạn bè trong thế giới 3D của Avoria Life ngay trên trình duyệt.";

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

const features = [
  {
    title: "Vườn nhà",
    description:
      "Gieo hạt, chăm vườn cây và nuôi đàn vật nhỏ. Mang nông sản vào bếp để nấu món nhà.",
    image: "/images/landing/crops.webp",
    alt: "Nhìn từ trên xuống các ô đất và cây trồng trong Avoria Life",
  },
  {
    title: "Phố xá",
    description:
      "Đạp xe qua những dãy phố quanh Hồ Gươm, ghé hàng quán và mua bán ở Chợ Trời.",
    image: "/images/landing/city.webp",
    alt: "Hàng cây và những dãy nhà bên Hồ Gươm trong game",
  },
  {
    title: "Hàng xóm",
    description:
      "Kết bạn, sang thăm vườn và giúp nhau chăm ruộng. Khi ra phố, bạn có thể trò chuyện với những người đang chơi.",
    image: "/images/landing/neighbors.webp",
    alt: "Góc vườn trong game với nhà, chuồng và lối vào cho khách",
  },
] as const;

export default function HomePage() {
  return (
    <div className={styles.site}>
      <PublicHeader />
      <main>
        <section className={styles.hero} aria-labelledby="home-title">
          <div className={styles.heroCopy}>
            <p className={styles.kicker}>Game mô phỏng đời sống 3D</p>
            <h1 id="home-title">
              Về vườn,
              <br />
              <em>ra phố.</em>
            </h1>
            <p>
              Chăm một mảnh vườn của riêng mình, rồi ra phố gặp bạn bè. Avoria
              Life chơi ngay trên trình duyệt.
            </p>
            <div className={styles.actions}>
              <PlayLink />
              <Link href="/huong-dan" prefetch={false}>
                Xem cẩm nang <span aria-hidden="true">→</span>
              </Link>
            </div>
          </div>
          <picture>
            <source
              media="(max-width: 740px)"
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
        </section>
        <section className={styles.features} aria-labelledby="features-title">
          <h2 id="features-title">Cuộc sống ở Avoria</h2>
          <div className={styles.cards}>
            {features.map(({ title, description, image, alt }) => (
              <article className={styles.card} key={title}>
                <Image
                  src={image}
                  alt={alt}
                  width={960}
                  height={600}
                  sizes="(max-width: 740px) 100vw, 380px"
                />
                <div>
                  <h3>{title}</h3>
                  <p>{description}</p>
                </div>
              </article>
            ))}
          </div>
        </section>
      </main>
      <footer className={styles.footer}>
        <span>Avoria Life</span>
        <Link href="/huong-dan/do-hoa" prefetch={false}>
          Hỗ trợ đồ họa
        </Link>
      </footer>
    </div>
  );
}
