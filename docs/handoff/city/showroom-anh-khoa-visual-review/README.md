# Bản duyệt nội thất Showroom Ô tô Anh Khoa

Lối đỏ rượu viền đồng dẫn tới xe cổ 1936 trên bệ than hai tầng viền. Đèn rọi ấm và đèn viền trắng xanh làm nổi dáng xe. Bảng thông số nằm thấp bên phải và Coupe bạc lùi khỏi trục nhìn từ cửa. Vách sân khấu chia ba khoang với lam gỗ và đường sáng, còn đèn cửa chiếu sáng sàn và nhân vật lúc mới vào.

- [Góc nhìn Blender từ cửa](renders/tu-cua-vao.png) · [Mặt bằng](plans/mat-bang.png) · [Mặt bằng trần](plans/tran-phan-chieu.png)
- [WebGPU trên desktop](runtime/webgpu-desktop.png) · [WebGPU khung dọc](runtime/webgpu-mobile.png) · [WebGL2 trên desktop](runtime/webgl2-desktop.png) · [Lời nhắc khi đến gần trên khung dọc](runtime/webgl2-mobile-near.png)
- [File Blender chỉnh sửa được](showroom-anh-khoa.blend) · [Bản mô tả bố trí](room-brief.json) · [Hồ sơ cửa](openings.json)

File Blender dùng chín mẫu GLB hiện có của game và chạy được bằng Blender 5.3. Từ thư mục gốc, chạy Blender ở chế độ nền với `--python docs/handoff/city/showroom-anh-khoa-visual-review/build-preview.py` để dựng lại. Mã Three.js hiển thị giá, biển khu và lời nhắc tương tác trong game.

Hai tựa sofa lùi vào trong đệm để loại bỏ các mặt trùng nhau. Xe trưng bày có bóng ở chân bánh. Coupe bạc và Siêu xe dùng độ nhám thấp hơn trên atlas chung của thân và bánh. Đèn xe giảm độ chói và kính sáng được nhuộm xám xanh. [Ảnh cận ghế](runtime/ghe-sofa.png) · [Đối chiếu chín xe](runtime/chin-xe-trung-bay.jpg)

Mặt tiền ngoài phố có lối vào lùi giữa hai ô kính, hai bệ xe và biển chữ Anh Khoa trên diềm than viền đồng. Hai ảnh dưới đây dùng cùng mô hình Three.js với cảnh phố, dựng riêng để xem mặt tiền ban ngày và ban đêm. [Ban ngày](runtime/mat-tien-ngay.png) · [Ban đêm](runtime/mat-tien-dem.png)

Mốc Function đang chờ duyệt bố trí và cửa. Bộ kiểm tra của Build 3D Game Rooms cũng yêu cầu hồ sơ và ngân sách Meshy. Bản duyệt dùng geometry thủ tục và asset có sẵn với ngân sách Meshy bằng 0.

Blender Bridge yêu cầu tài khoản có trial hoặc subscription. File nguồn và ảnh dựng được tạo bằng Blender cài trên máy. SolidCraf MCP chưa kết nối trong phiên này.
