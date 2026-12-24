import type { Metadata } from "next";
import { HomeContent } from "../components/public-site/HomeContent";

const DESCRIPTION =
  "Xóm Vườn (xomvuon) là game đời sống 3D Việt Nam, miễn phí trên trình duyệt: trồng rau, nuôi gà, làm Shipper, dạo Hồ Gươm, câu cá và chơi cờ cùng bạn bè.";

export const metadata: Metadata = {
  title: { absolute: "Xóm Vườn – Game nông trại, dạo phố Hà Nội 3D | xomvuon" },
  description: DESCRIPTION,
};

const URL = "https://xomvuon.online/";
// Khai báo tên game để máy tìm kiếm hiểu "Xóm Vườn" và "xomvuon" là một.
const STRUCTURED_DATA = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      name: "Xóm Vườn",
      alternateName: ["xomvuon", "Xom Vuon", "xomvuon.online"],
      url: URL,
      inLanguage: "vi",
    },
    {
      "@type": "VideoGame",
      name: "Xóm Vườn",
      alternateName: "xomvuon",
      url: URL,
      image: `${URL}brand/xomvuon-chia-se.jpg`,
      description: DESCRIPTION,
      inLanguage: "vi",
      genre: ["Mô phỏng đời sống", "Nông trại"],
      gamePlatform: "Trình duyệt web",
      playMode: "MultiPlayer",
      offers: { "@type": "Offer", price: 0, priceCurrency: "VND" },
    },
  ],
};

export default function HomePage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(STRUCTURED_DATA) }}
      />
      <HomeContent />
    </>
  );
}
