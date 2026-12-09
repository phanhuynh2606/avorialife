# Tán cây che camera ở Hồ Gươm

## Hiện trạng và cách xử lý

Camera góc ba có thể lùi vào tán phượng ven cầu gỗ, khiến lá và hoa che kín khung hình. Các tán instanced ở phố và ven hồ giờ tự ẩn theo từng cây khi bounds chạm đoạn từ camera đến nhân vật. Lá và hoa dùng chung bounds để ẩn và hiện lại cùng nhau. Thân, cành và các phép tính vị trí, FOV, collision của camera giữ nguyên.

## Ảnh và phép đo

Chrome, WebGL2, mức Thấp, viewport 1280 × 720 tại `/lab/city?gl=1&at=49,-53`. Cố định vị trí camera world `(255.1, 4.675, 468)`, điểm nhìn `(254, 1.475, 473)` và giờ Việt Nam. Tắt rồi bật lọc tán ngay trong cùng cảnh đã tải, lấy trung vị ba mẫu draw call của renderer cho mỗi trạng thái.

| Giờ | Trước | Sau | Draw call trước → sau |
| --- | --- | --- | --- |
| 12:00 | [Ảnh](truoc-ngay.png) | [Ảnh](sau-ngay.png) | 153 → 153 |
| 20:00 | [Ảnh](truoc-dem.png) | [Ảnh](sau-dem.png) | 154 → 154 |

Ở cả hai ảnh sau, batch thân phượng vẫn có 9 instance. Hai batch lá và hoa cùng giảm từ 2 xuống 1. WebGPU cũng ẩn đúng instance ở cùng pose.

Tại `/lab/city?gl=1&at=37,-47`, xe đạp tiến được khi giữ W và chuyển sang góc thứ nhất bằng V. Pose camera góc ba lúc dừng trước và sau lệch dưới 4 mm giữa hai lượt thử, cùng FOV 40° và near plane 0,35 m. Sau khi chuyển sang góc thứ nhất, near plane về 0,05 m và lọc tán ngừng hoạt động.

## Kiểm chứng

- `pnpm typecheck` qua 13 workspace sau khi build các package nội bộ và generate Prisma Client.
- `pnpm --filter @avoria/game-client build` và `pnpm --filter @avoria/web build` thành công. Web export đủ 31 trang tĩnh.
- `pnpm exec vitest run packages/game-client/test/nearby-instances.spec.ts packages/game-client/test/player-camera.spec.ts` qua 16 test.
- `pnpm exec vitest run apps/web packages/game-client` qua 409 test, còn một lỗi từ baseline trong `raincoat-assets.spec.ts`. Asset áo mưa có 4.852 tam giác với giới hạn 4.000.
- Bounds dạng AABB có thể ẩn cả tán khi camera nhìn qua một khe lớn. Thân và cành vẫn có thể nằm trước nhân vật ở một số góc.
