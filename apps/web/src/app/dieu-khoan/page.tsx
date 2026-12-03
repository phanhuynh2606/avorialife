import Link from "next/link";
import { PublicArticle } from "../../components/public-site/PublicArticle";

export const metadata = { title: "Điều khoản — Avoria Life" };

export default function TermsPage() {
  return (
    <PublicArticle title="Điều khoản sử dụng">
      <h2>Tài khoản</h2>
      <p>
        Giữ an toàn cho thông tin đăng nhập của bạn và tôn trọng người chơi khác
        khi trò chuyện hoặc đăng nội dung.
      </p>
      <h2>Chơi công bằng</h2>
      <p>
        Cấm gian lận, lợi dụng lỗi, dùng công cụ tự động để kiếm lợi hoặc dùng
        tài khoản phụ để bơm Xu. Hãy báo lỗi qua trang{" "}
        <Link href="/gop-y">Góp ý</Link>.
      </p>
      <h2>Tiền tệ trong game</h2>
      <p>
        Xu và Kim cương chỉ dùng trong Avoria Life và không quy đổi thành tiền
        thật.
      </p>
    </PublicArticle>
  );
}
