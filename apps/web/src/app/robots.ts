import type { MetadataRoute } from "next";

export const dynamic = "force-static";

/** Không chặn trang nào ở đây: trang riêng tư dùng X-Robots-Tag trong _headers nên máy tìm kiếm phải đọc được. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/" },
    sitemap: "https://xomvuon.online/sitemap.xml",
  };
}
