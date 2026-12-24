import Link from "next/link";
import { HelpPage } from "../../components/public-site/HelpPage";

export const metadata = {
  title: "Liên hệ",
  description:
    "Cách liên hệ Ban quản trị game Xóm Vườn khi cần hỗ trợ tài khoản, báo lỗi hoặc góp ý.",
};

export default function ContactPage() {
  return (
    <HelpPage title="Liên hệ">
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
    </HelpPage>
  );
}
