import type { Metadata } from "next";
import { HomeContent } from "../components/public-site/HomeContent";

const TITLE = "Avoria Life — Về vườn, ra phố";
const DESCRIPTION =
  "Game đời sống 3D Việt Nam trên trình duyệt: trồng rau, nuôi gà, làm Shipper, sắm xe dạo Hồ Gươm, câu cá và chơi cờ cùng bạn bè. Không cần cài.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  openGraph: {
    type: "website",
    locale: "vi_VN",
    siteName: "Avoria Life",
    title: TITLE,
    description: DESCRIPTION,
    images: ["/images/landing/avoria-key-art.webp"],
  },
};

export default function HomePage() {
  return <HomeContent />;
}
