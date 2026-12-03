import Link from "next/link";
import { PublicArticle } from "../../components/public-site/PublicArticle";

export const metadata = { title: "Câu hỏi thường gặp — Avoria Life" };

export default function FaqPage() {
  return (
    <PublicArticle title="Câu hỏi thường gặp">
      <h2>Bắt đầu chơi thế nào?</h2>
      <p>
        <Link href="/register">Tạo tài khoản</Link>, đặt tên nhân vật rồi làm
        nhiệm vụ đầu tiên ở vườn. Bạn có thể tra thao tác trong{" "}
        <Link href="/huong-dan">cẩm nang</Link>.
      </p>
      <h2>Yêu cầu cấu hình</h2>
      <p>
        Dùng phiên bản mới của Chrome, Edge, Cốc Cốc hoặc Safari, có hỗ trợ
        WebGPU hoặc WebGL2. Máy cần ít nhất 4 GB RAM.
      </p>
      <p>
        Nếu game giật hoặc không tải được cảnh 3D, xem trang{" "}
        <Link href="/huong-dan/do-hoa">Game giật / đồ họa</Link>.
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
