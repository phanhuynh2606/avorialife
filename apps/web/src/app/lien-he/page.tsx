import Link from "next/link";
import { PublicArticle } from "../../components/public-site/PublicArticle";

export const metadata = { title: "Liên hệ — Avoria Life" };

export default function ContactPage() {
  return (
    <PublicArticle title="Liên hệ">
      <p>
        Để báo lỗi, đề xuất tính năng hoặc gửi câu hỏi cho đội Avoria Life, hãy
        đăng bài ở trang <Link href="/gop-y">Góp ý</Link>. Phản hồi của Admin sẽ
        xuất hiện dưới bài đăng.
      </p>
      <p>
        Nếu cần hỗ trợ tài khoản hoặc dữ liệu, hãy mô tả loại yêu cầu. Giữ
        email, mật khẩu và thông tin riêng tư ngoài nội dung và ảnh công khai.
      </p>
    </PublicArticle>
  );
}
