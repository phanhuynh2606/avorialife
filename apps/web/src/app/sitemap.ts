import type { MetadataRoute } from "next";

export const dynamic = "force-static";

const PUBLIC_PATHS = [
  "/",
  "/huong-dan",
  "/huong-dan/do-hoa",
  "/luat-board-game",
  "/faq",
  "/gop-y",
  "/lien-he",
  "/dieu-khoan",
  "/chinh-sach-bao-mat",
];

/** Các trang công khai cần máy tìm kiếm biết; trang trong game không nằm ở đây. */
export default function sitemap(): MetadataRoute.Sitemap {
  return PUBLIC_PATHS.map((path) => ({ url: `https://xomvuon.online${path}` }));
}
