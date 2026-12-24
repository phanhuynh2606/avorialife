import Link from "next/link";
import { HelpPage } from "../../components/public-site/HelpPage";

export const metadata = {
  title: "Điều khoản",
  description:
    "Điều khoản sử dụng game Xóm Vườn: tài khoản, chơi công bằng, Xu và Kim cương trong game.",
};

export default function TermsPage() {
  return (
    <HelpPage title="Điều khoản sử dụng">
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
        Xu và Kim cương chỉ dùng trong Xóm Vườn và không quy đổi thành tiền
        thật.
      </p>
    </HelpPage>
  );
}
