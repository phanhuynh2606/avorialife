import Link from "next/link";
import { PublicArticle } from "../../components/public-site/PublicArticle";

export const metadata = { title: "Liên hệ — Avoria Life" };

export default function ContactPage() {
  return (
    <PublicArticle title="Liên hệ">
      <p>
        Nếu cần hỗ trợ riêng tư về tài khoản, mất đồ hoặc mất tiền, hãy{" "}
        <Link href="/play">vào game</Link>, mở <strong>Cài đặt → Hỗ trợ</strong>{" "}
        và gửi phiếu cho Ban quản trị.
      </p>
      <p>
        Để báo lỗi công khai, đề xuất tính năng hoặc gửi câu hỏi cho cộng đồng,
        hãy đăng ở trang <Link href="/gop-y">Góp ý</Link>. Phản hồi của Ban quản
        trị sẽ xuất hiện dưới bài đăng. Giữ email, mật khẩu và thông tin riêng
        tư ngoài nội dung và ảnh công khai.
      </p>
    </PublicArticle>
  );
}
