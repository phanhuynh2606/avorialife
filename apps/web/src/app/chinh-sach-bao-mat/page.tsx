import Link from "next/link";
import { HelpPage } from "../../components/public-site/HelpPage";

export const metadata = {
  title: "Chính sách bảo mật",
  description:
    "Xóm Vườn lưu những dữ liệu nào của người chơi, dùng để làm gì và cách yêu cầu xóa.",
};

export default function PrivacyPage() {
  return (
    <HelpPage title="Chính sách bảo mật">
      <h2>Dữ liệu tài khoản và trò chơi</h2>
      <p>
        Xóm Vườn lưu email, mật khẩu đã băm, tên nhân vật và tiến độ trong
        game, gồm cấp độ, vườn, túi đồ và số dư tiền tệ. Game dùng dữ liệu này
        để đăng nhập, lưu tiến độ và hỗ trợ xử lý sự cố.
      </p>
      <h2>Tin nhắn trò chuyện</h2>
      <p>
        Tin nhắn chat trong game được lưu lại để xử lý báo cáo vi phạm và chặn
        lời lẽ không phù hợp.
      </p>
      <h2>Phiên đăng nhập và cài đặt</h2>
      <p>
        Cookie giúp duy trì phiên đăng nhập. Tùy chọn đồ họa và điều khiển được
        lưu trong trình duyệt đang dùng.
      </p>
      <h2>Góp ý công khai</h2>
      <p>
        Tên nhân vật, nội dung và ảnh đính kèm xuất hiện trên trang Góp ý. Hãy
        che email, mật khẩu và dữ liệu riêng tư trước khi đăng. Xem cách gửi yêu
        cầu về dữ liệu tại trang <Link href="/lien-he">Liên hệ</Link>.
      </p>
    </HelpPage>
  );
}
