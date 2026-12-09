# MOB-02 — Điều khiển cảm ứng

Joystick nổi dùng hướng camera và tốc độ đi/chạy sẵn có. Vùng camera nằm ở nửa phải. Giữ chạm mặt đất trong 350 ms để đi tới. Điểm giữ chạm trong phòng lấy theo hệ tọa độ nội thất. Cài đặt **Hiển thị điều khiển cảm ứng** áp dụng cho cả joystick và cụm lái. [Tiêu chí MOB-02](https://app.notion.com/p/431c49753825812db5b6e51e9bdc798e)

## Kiểm chứng Local

Chạy `/play` với API, realtime, PostgreSQL và Redis riêng cho QA. Bật giả lập cảm ứng của Orca Browser rồi gửi Pointer Events cho các cử chỉ một và hai ngón.

- Vườn và phố hiện joystick ngay tại điểm chạm trên canvas ở hai hướng màn hình. Chạm nút HUD không hiện joystick. Hủy chạm làm joystick ẩn.
- Ngoài phố, lượt kéo 18 px và kéo 55 px trong cùng thời gian dịch chuyển lần lượt khoảng 0,58 m và 1,27 m theo các gói vị trí ghi nhận được. Sau khi vuốt nửa phải, cùng một hướng kéo đổi hướng di chuyển theo camera. Tách hai ngón làm nhân vật hiện lớn hơn trong khung hình.
- Trong Tiệm May Chị Lan, kéo joystick di chuyển nhân vật. Giữ ngón trên sàn ở tiệm và ngoài phố phát lệnh di chuyển trước khi nhả.
- Lên xe đạp hiện nút ga và ẩn joystick. Đồng hồ tốc độ báo xe chuyển động khi giữ ga. Xuống xe khôi phục joystick.
- Trong giả lập cảm ứng, **Tắt** ẩn joystick, **Bật** và **Tự động** cho phép dùng joystick. Trên viewport desktop với 0 điểm chạm, joystick ẩn và phím A vẫn di chuyển nhân vật.

| Cảnh | 375 × 812 | 812 × 375 |
| --- | --- | --- |
| Vườn | [Ảnh dọc](vuon-375x812.png) | [Ảnh ngang](vuon-812x375.png) |
| Phố | [Ảnh dọc](pho-375x812.png) | [Ảnh ngang](pho-812x375.png) |
| Đang lái xe | [Ảnh dọc](lai-xe-375x812.png) | [Ảnh ngang](lai-xe-812x375.png) |

Orca lưu ảnh ngang dư 1 px ở mép phải dù viewport báo 812 × 375. Đã cắt 1 cột đó để PNG đúng kích thước.

## Kiểm tra mã

- `pnpm typecheck` qua 13 workspace.
- `pnpm exec vitest run apps/web` qua 160 test trong 28 file, gồm test ngưỡng và hướng joystick.
- `pnpm --filter @avoria/game-client build` và `pnpm --filter @avoria/web build` đều thành công.
- `pnpm --filter @avoria/web --filter @avoria/game-client lint`, Prettier trên file mã mới và `git diff --check` đều thành công.

Chưa kiểm thử trên điện thoại vật lý. Ở 812 × 375, một số nút lái nằm cùng vùng với icon HUD. Việc sắp lại HUD thuộc MOB-04.
