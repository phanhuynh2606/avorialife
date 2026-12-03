import type { Metadata } from "next";
import { HomeContent } from "../components/public-site/HomeContent";

const TITLE = "Avoria Life — Về vườn, ra phố";
const DESCRIPTION =
  "Chăm vườn, khám phá phố Hồ Gươm và gặp gỡ hàng xóm. Tìm hướng dẫn tân thủ, hoạt động và cẩm nang người chơi Avoria Life.";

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
