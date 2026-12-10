# Tiệm May Chị Lan — cửa ra và nội thất

Phản hồi người chơi: vào tiệm may nhưng không ra được; nội thất chưa đẹp.

Nguyên nhân xác nhận ở `/lab/city?room=tiem_may`: `useRoomDoor` phát `leaveInterior`, nhưng page chỉ lắng nghe sự kiện này cho Hàng Hành. Hook benchmark cũ thêm handler riêng, che mất lỗi trong bản không có hook. Handler thật nay xử lý mọi phòng; sân sát hạch quay về sảnh, các cửa hàng quay về phố. Đã bỏ handler thay thế khỏi patch đo để kiểm tra không còn tự sửa hành vi trang.

Nội thất giữ nguyên kích thước, vị trí quầy, vật cản và lối ra. Thay palette nâu tối bằng kem/hồng/gỗ ấm; trần sáng; bổ sung vòm trưng bày, áo có thân cong, tay áo, nút và hoa, bệ bo cạnh, đèn thả, ốp tường và đồ nghề may. Hình gộp theo bảy nhóm vật liệu, có cleanup geometry; test giới hạn dưới 20.000 tam giác cho phần bổ sung và kiểm tra lối đi hiện có vẫn thông.

Đã kiểm tra:

- Chrome nhúng Orca, bản production không `?profile`: từ điểm xuất hiện trong tiệm, giữ S để đi lùi ra cửa, nhả S; trang trở lại phố và hiện các điều khiển chọn POI. Không đặt lại vị trí nhân vật bằng JavaScript, không gọi `setPlace` hay bridge qua hook thử nghiệm.
- `pnpm exec vitest run apps/web/test/city-lab-transitions.spec.tsx packages/game-client/test/tailor-decor.spec.ts --maxWorkers 2`: 6/6 qua, gồm vào/ra cả bốn cửa hàng và sảnh/sân.
- `npc-assets.spec.ts` chạy cùng hai file trên ở lượt trước: tổng 7/7 qua.
- Build game-client và web production qua, gồm bản cuối sau khi chỉnh thân áo cong.
- WebGL2: mở lại phòng bằng `?room=tiem_may&gl=1`, chờ renderer sẵn sàng, giữ/nhả S để đi qua cửa. DOM sau đó có lựa chọn POI ngoài phố và không còn nút trở về của nội thất; renderer đã vẽ phố (314 draw, khoảng 1,30 triệu tam giác). Đây là kiểm tra chức năng, không phải số chứng nhận FPS của cửa sổ nhúng.

Ảnh: [trước](before.png), [nội thất mới](after.png), [phố sau khi đi ra bằng S trên WebGL2](exit-webgl.png). Ảnh nội thất mới tạm ẩn bảng điều khiển debug của lab để thấy rõ cảnh; đã bật lại bảng ngay sau khi chụp. Không ẩn điều khiển khi kiểm tra cửa ra.

Không thay đổi luật gameplay, economy, API hoặc realtime, không cần migration hay đồng bộ quy tắc ở Notion 27. Chưa dùng lượt lab để kết luận luồng `/play` có đăng nhập đã qua.
