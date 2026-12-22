# Nhắc chuyển bộ gõ khi di chuyển bằng WASD

[Task điều khiển](https://app.notion.com/p/432c497538258192bd60f7703d3b2b14) · 21/12/2026

## Kiểm tra tự động

Playwright chạy Chrome và Edge ở 1366 × 768 và 375 × 667. Trang kiểm thử gắn hook di chuyển, GameBridge và PlayToast thật trên ảnh vườn mẫu của dự án. Phím W bình thường không báo. Khi mô phỏng `KeyW` với `key=Process` và `isComposing`, phím vẫn được ghi nhận rồi nhả theo `code`. Ô nhập, textarea và vùng contenteditable không nhận lệnh đi và không hiện nhắc. Enter và chạm đóng được nhắc. Nhấn tiếp hoặc tải lại cùng tab không hiện lại.

Ảnh chụp từ bản Web export tại `/play` trên Chrome, giả lập refresh trả 401 để vào vườn khách và dùng Draco từ Three.js cục bộ. Nhắc nằm dưới thanh khách. Đã đóng bằng chuột trên PC và chạm giả lập ở 375px.

[Ảnh Chrome PC](pc.jpg) · [Ảnh Chrome 375px](mobile.jpg)

## PO cần thử bàn phím thật

Mở phiên mới cho mỗi tổ hợp Chrome hoặc Edge với UniKey hoặc EVKey ở Telex hoặc VNI. Vào `/play`, giữ rồi thả W, A, S, D, sau đó thử trong chat. Kiểm tra nhân vật có đi và dừng đúng không, có hiện nhắc khi bộ gõ can thiệp không và chat vẫn gõ được dấu. Chuyển V sang E rồi thử lại. Ghi kết quả từng tổ hợp vào task.

Chưa xác minh bộ gõ thật. Nếu bộ gõ giữ toàn bộ sự kiện hoặc trình duyệt không gửi mã phím vật lý, trò chơi không thể xác định đó là phím di chuyển. Nếu trình duyệt chặn sessionStorage, tải lại trang có thể hiện nhắc lần nữa.
