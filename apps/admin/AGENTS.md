<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Avoria Life Admin

Follow the [repository rules](../../AGENTS.md), especially Admin API access, server-side RBAC and auditing.

- Use the dashboard's Tailwind styles and [shared Admin components](src/components/ui/), including the local Modal and dialog controls. Keep Web game components and styles out of this app.
- Check permission-denied and failure states. Hiding an action cannot replace authorization on the Admin endpoint.

## Quy tắc UX Admin

- Mỗi bước có một hành động chính gọi tên kết quả. Sau khi lưu, giữ đối tượng vừa sửa, báo trạng thái và chỉ rõ bước tiếp theo. Phân biệt lưu nháp, lên lịch và phát hành.
- Khi chuyển từ tra cứu sang sửa, giữ lựa chọn và đưa đúng trường vào tầm nhìn. Dùng chung nơi chỉnh sửa cho cùng một nghiệp vụ.
- Viết nhãn tiếng Việt theo công việc, ghi đơn vị và múi giờ tại ô nhập. Để mã kỹ thuật trong chi tiết có thể sao chép. Cho tìm đối tượng theo tên.
- Chia form dài theo tác vụ, giữ nút kiểm tra dễ tìm, dẫn đến lỗi đầu tiên. Giữ dữ liệu khi quay lại. Phân biệt rỗng, không khớp bộ lọc, thiếu quyền và lỗi tải.
- Trước thao tác hàng loạt, thay đổi số dư hoặc phát hành, cho xem lại đối tượng, phạm vi, thời gian, giá trị và lý do áp dụng. Yêu cầu chọn rõ khi tác động toàn bộ. Giữ kiểm tra và ghi nhật ký ở máy chủ.
- Chỉ hiển thị trạng thái môi trường và tính toàn vẹn khi có dữ liệu xác minh. Kiểm tra bảng ở 1440 px với mã dài và ngày giờ đầy đủ.
