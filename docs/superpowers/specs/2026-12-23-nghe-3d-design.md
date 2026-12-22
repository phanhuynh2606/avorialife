# Nghề và việc làm thêm chơi bằng quầy 3D

PO ngày 23/12/2026 giao Claude và Codex tự quyết và làm trong lúc PO ngủ. Epic Notion: 43ec497538258150b85de752bd678a5e.

## Vì sao

Ba nghề dịch vụ và các việc làm thêm tại quầy đang là bảng chữ và nút. Người chơi không thấy khách, không chạm vào đồ vật, nên nhanh chán.

## Mục tiêu

- Mỗi ca mở một quầy 3D: thấy khách, thấy đồ vật, bấm hoặc giữ thẳng lên đồ vật để làm việc.
- Đúng, sai, nhanh, chậm đều có phản hồi nhìn và nghe được. Kết ca có sao và câu nhận xét.
- Chạy được bằng chuột, bàn phím và cảm ứng ở khung 375 px.

Không làm: đổi Xu, XP, số ca, giao thức trả công; bắt người chơi học thêm bảng chữ mới; sửa Shipper.

## Các cách đã cân nhắc

1. **Quầy 3D mở trong bảng (chọn).** Một canvas riêng, camera cố định sát quầy, dùng lại toàn bộ lệnh và luật trả công trên máy chủ. Đổi giao diện từng nghề một, hỏng nghề nào lùi nghề đó.
2. Vào phòng 3D rồi tự đi lại. Nhập vai hơn, nhưng máy chủ đang chặn làm ca khi ở trong nhà, thời gian đi lại làm lệch Xu/giờ, và mỗi lần vào quán phải tải khu.
3. Giữ bảng 2D và thêm hiệu ứng. Rẻ nhất nhưng không giải quyết điều PO chê.

## Thiết kế

- `packages/game-client/src/work/`: `WorkStage` lo canvas, ánh sáng, camera, tạm dừng khi ẩn; `Prop` là đồ vật bấm hoặc giữ được, có nhãn cho trình đọc màn hình; `Customer` là khách đứng trước quầy, có nét mặt chờ, vui, bực.
- Mỗi nghề một tệp cảnh, nhận trạng thái ca từ máy chủ và gọi lại đúng lệnh đang có.
- Không có WebGPU/WebGL hoặc cảnh lỗi thì hiện bảng 2D hiện tại, ca không mất.
- Máy yếu: DPR tối đa 1,5, không bóng đổ thật, dưới 80 draw call.

## Trình tự

1. Khung quầy và Duyệt hồ sơ phường (hồ sơ có ảnh, tên, hạn, chữ ký, con dấu; khó dần).
2. Rót trà đá và Pha chế.
3. Nhà hàng và Phụ quán.
4. Bán hàng.
5. Sửa xe đạp, Gội đầu / cắt tóc.
