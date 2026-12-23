import Link from "next/link";
import { PublicArticle } from "../../components/public-site/PublicArticle";

export const metadata = { title: "Câu hỏi thường gặp — Avoria Life" };

export default function FaqPage() {
  return (
    <PublicArticle title="Câu hỏi thường gặp">
      <h2>Có cần cài game không?</h2>
      <p>Không. Bạn chỉ cần kết nối mạng và mở trang chơi bằng trình duyệt.</p>
      <h2>Bắt đầu chơi thế nào?</h2>
      <p>
        <Link href="/register">Tạo tài khoản</Link>, đặt tên nhân vật rồi làm
        nhiệm vụ đầu tiên ở vườn. Bạn có thể tra thao tác trong{" "}
        <Link href="/huong-dan">cẩm nang</Link>.
      </p>
      <h2>Chơi trên điện thoại được không?</h2>
      <p>
        Được. Bạn nên xoay ngang để nhìn rõ đường đi và dễ chạm vào đồ trên
        quầy.
      </p>
      <h2>Chơi một mình được không?</h2>
      <p>Bạn có thể tự chăm vườn, làm nhiệm vụ và đi câu khi đủ cấp.</p>
      <h2>Cần máy và trình duyệt nào?</h2>
      <p>
        Dùng phiên bản mới của Chrome, Edge, Cốc Cốc hoặc Safari, có hỗ trợ
        WebGPU hoặc WebGL2 để hiển thị cảnh 3D.
      </p>
      <p>
        Nếu game giật hoặc không tải được cảnh 3D, xem trang{" "}
        <Link href="/huong-dan/do-hoa">Game giật / đồ họa</Link>.
      </p>
      <h2>Lần đầu vào vườn mất bao lâu?</h2>
      <p>
        Khi chơi thử trên máy tính, từ lúc bấm Bắt đầu đến khi thấy vườn mất
        khoảng 12 giây. Máy chậm hoặc mạng yếu có thể mất lâu hơn.
      </p>
      <h2>Làm gì trong 10 phút đầu?</h2>
      <p>
        Nghe Bà Tư hướng dẫn, chọn ô đất trống rồi gieo lúa mì. Khi lúa chín,
        gặt và bấm dấu + cạnh Xu để bán cho Anh Tín.
      </p>
      <h2>Đổi máy có mất tiến độ không?</h2>
      <p>
        Tiến độ được lưu theo tài khoản. Đăng nhập bằng email cũ trên máy mới để
        chơi tiếp. Máy cũ sẽ đăng xuất.
      </p>
      <h2>Quên mật khẩu thì làm sao?</h2>
      <p>
        Trang đăng nhập chưa có nút đặt lại mật khẩu. Nếu còn đăng nhập trên máy
        khác, mở Cài đặt → Hỗ trợ để gửi phiếu. Nếu đã đăng xuất hết, xem{" "}
        <Link href="/lien-he">cách liên hệ</Link> và nhớ giữ kín email, mật khẩu
        khi hỏi công khai.
      </p>
      <h2>Làm sao chơi cùng bạn?</h2>
      <p>
        Mở Bạn bè → Tìm, nhập ID của bạn rồi gửi lời mời. Khi bạn ấy đồng ý,
        chọn Thăm vườn hoặc Nhắn tin để hẹn nhau ra phố.
      </p>
      <h2>Xu và Kim cương dùng ở đâu?</h2>
      <p>Đây là tiền tệ trong Avoria Life, không quy đổi thành tiền thật.</p>
      <h2>Gửi báo lỗi ở đâu?</h2>
      <p>
        Mở trang <Link href="/gop-y">Góp ý</Link> và chọn loại Lỗi. Mô tả thao
        tác dẫn đến lỗi và đính kèm ảnh nếu có.
      </p>
    </PublicArticle>
  );
}
