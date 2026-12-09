# MOB-03 — Nút hành động ngữ cảnh

## Cách xử lý

Nút tròn 80 px ở góc dưới phải dùng cùng safe-area và cài đặt cảm ứng với HUD. Bridge đọc mục tiêu hợp lệ gần nhất từ cảnh 3D và kiểm tra lại mục tiêu khi người chơi chạm. Nút ẩn khi ngoài tầm, đang tải cảnh hoặc đang lái.

- Xe đã đỗ dùng lại lệnh lên xe. Bảng xe vẫn dùng để gọi xe khi chưa có xe đỗ gần đó và để xuống xe khi đang lái.
- Nút Gieo hạt, Chăm cây và Thu hoạch mở bảng của ô đất tương ứng, nơi người chơi chọn thao tác. Nút Nhà & Vườn mở bảng nhà khi đứng trước hiên.
- NPC, cửa, showroom và bàn chơi dùng lại các luồng mở bảng hoặc phòng hiện có. Nút Ngồi ghế gửi cùng biểu cảm Ngồi qua realtime.

[Tiêu chí MOB-03](https://app.notion.com/p/431c4975382581f0ad63eac8139c1434)

## Kiểm chứng Local

Chrome giả lập cảm ứng với DPR 1 và WebGL2. Fixture dùng cảnh 3D, HUD và bridge thật, đặt nhân vật gần các mục tiêu và nạp trạng thái ô đất chín để ảnh có thể lặp lại.

| Cảnh              | 375 × 812                       | 812 × 375                         |
| ----------------- | ------------------------------- | --------------------------------- |
| Cạnh xe đỗ        | [Ảnh dọc](xe-do-375x812.png)    | [Ảnh ngang](xe-do-812x375.png)    |
| Cạnh NPC          | [Ảnh dọc](npc-375x812.png)      | [Ảnh ngang](npc-812x375.png)      |
| Cạnh ô đất chín   | [Ảnh dọc](o-dat-375x812.png)    | [Ảnh ngang](o-dat-812x375.png)    |
| Đang ở chế độ lái | [Ảnh dọc](dang-lai-375x812.png) | [Ảnh ngang](dang-lai-812x375.png) |

- Nút đặt đúng vị trí trong cả hai hướng màn hình, kể cả khi tăng safe-area mô phỏng. Chạm nút mở đúng NPC và ô đất. Chạm Lên xe sau khi đỗ đưa nhân vật trở lại chế độ lái và ẩn nút trước cụm Ga/Phanh.
- Nút ẩn ở vị trí trống. Với viewport 1440 × 900 dùng chuột và bàn phím, phím E vẫn mở đúng NPC.
- Hai test mới trong `packages/game-client/test/context-interaction.spec.ts` kiểm lựa chọn gần nhất, mục tiêu cũ, ngoài tầm, tải cảnh và lái xe.
- `pnpm exec vitest run apps/web --testTimeout 20000` qua 160 test. Lượt chạy gộp `pnpm exec vitest run apps/web packages/game-client --testTimeout 20000 --maxWorkers 4` đạt 402/403 test. Lỗi trên nền `66af7527` ở `raincoat-assets.spec.ts` do GLB áo mưa có 4.852 tam giác, vượt mức 4.000.
- `pnpm --filter @avoria/game-client exec tsc -b --force` và `pnpm --filter @avoria/web build` đều qua. Build Web xuất 31 trang tĩnh. Script lint của hai workspace chạy thành công và hiện là lệnh no-op.
- `pnpm typecheck` qua 13 workspace sau khi generate Prisma Client và build dependency nội bộ.

QA dùng fixture Local với WebGL2. Chưa kiểm tra trên điện thoại thật hoặc xác nhận giao dịch với server từ fixture.
