# MOB-06 — Hiệu năng mobile

## Cách xử lý

- `GameCanvas` dùng chế độ Tự động hiện có. Thiết bị có con trỏ chính là cảm ứng khởi động ở mức Trung với DPR trần 1,1, bản đồ bóng 512 px và tầm vẽ ngoài phố 195 m. Mức Trung mobile bỏ pass chỉnh màu toàn màn hình để giảm chi phí mỗi frame. Mức Thấp dùng DPR trần 1, bóng tiếp xúc đơn giản và tầm vẽ 175 m. Các mức chọn tay vẫn giữ nguyên bậc đã lưu, kể cả sau khi trình duyệt đóng đột ngột.
- Governor hiện có hạ một bậc trong chế độ Tự động sau 5 cửa sổ khoảng 1 giây liên tiếp dưới 30 FPS trên mobile. Kết quả được lưu riêng cho thiết bị cảm ứng. Toast hiện khi áp dụng xong đồ họa. Chế độ Tự động có thể điều chỉnh DPR trong cùng bậc nhưng chỉ hạ bậc, tránh đổi bậc lên xuống liên tục.
- Vòng render giảm về 15 FPS sau 2 giây thiếu tương tác hoặc chuyển động của nhân vật, xe và camera. Vòng render đọc cùng bộ phím di chuyển đang giữ với `PlayerController`, vì khi người chơi giữ phím ở chỗ bị cản thì vị trí có thể không đổi. Nhả phím bắt đầu lại khoảng chờ idle. Input đánh thức vòng render ở lần refresh kế tiếp theo giới hạn FPS đã chọn. Warm-up, tab ẩn và nhịp idle được tách khỏi phép đo tự hạ bậc. Desktop giữ preset và vòng render đang dùng.

## Chẩn đoán lượt đo cũ

Lượt đầu ghi 38,77 → 12,31 FPS khi đi và làm dấy lên nghi vấn vòng lặp đang áp trần 15 FPS. Khi đo lại commit `cb7b3108` với bộ đếm bên trong `use-game-frame-loop`, đoạn giữa mẫu W/S đầu và cuối ghi 317 callback `requestAnimationFrame`, 317 lần render và 0 callback bị phân loại idle. FPS theo giây có lúc 7 và lúc 83 trong cùng lượt. Lượt này xác nhận Chrome chỉ cung cấp ít callback ở các cửa sổ FPS thấp. Trường hợp giữ một phím lâu trong khi đứng tại vật cản là lỗi riêng vì code cũ chỉ nhớ thời điểm `keydown` hoặc lần cuối vị trí đổi.

## Đo trước và sau

Chrome Headless 158.0.8127.108, WebGPU, viewport 375 × 812, DPR giả lập 2 và CPU throttle 4×, trên máy Windows có Intel Core i5-13600K và NVIDIA GeForce RTX 3060. Cảnh Local `/lab/city?at=-30,-45` nằm ở khu Hàng Trống, phía tây Hồ Gươm. Chạy bốn lượt khóa mức Trung theo thứ tự bản sửa, `66af7527`, `66af7527`, bản sửa. Sau warm-up, bật CPU throttle và lấy 13 mẫu cách nhau khoảng 1,1 giây khi đổi hướng W/S, rồi 7 mẫu khi đứng yên sau khoảng chờ 3,5 giây. FPS của mỗi lượt là chênh lệch bộ đếm frame render chia thời gian giữa mẫu đầu và cuối của từng giai đoạn. Bảng lấy trung bình hai lượt mỗi phiên bản. Draw calls và bộ nhớ lấy trung bình các mẫu. Hai ảnh chụp lúc đứng yên ở lượt đầu của mỗi phiên bản.

| Chỉ số                             |  Trước |    Sau |
| ---------------------------------- | -----: | -----: |
| FPS khi di chuyển                  |  12,66 |  21,05 |
| Draw calls khi di chuyển           | 209,38 | 180,46 |
| Bộ nhớ GPU ước tính khi đi (MiB)   | 397,48 | 380,63 |
| JS heap khi đi (MiB)               | 441,94 | 446,18 |
| FPS khi đứng yên                   |  25,78 |  14,60 |
| Bộ nhớ GPU ước tính khi idle (MiB) | 395,53 | 379,37 |
| JS heap khi idle (MiB)             | 447,28 | 364,67 |

Hai cặp lượt đo FPS di chuyển là 5,81 → 22,73 và 19,51 → 19,37. Cặp thứ hai chênh 0,14 FPS, nhỏ hơn độ dao động giữa các lượt cùng phiên bản. Cả hai lượt của bản sửa render đủ 634/634 callback trong cửa sổ di chuyển, với 0 callback idle. Baseline mới thấp hơn mức 38,77 FPS của lượt đo ban đầu, nên kết quả chỉ so sánh trong đợt đo lại.

GPU lấy từ `renderer.info.memory.total`. JS heap lấy từ `performance.memory.usedJSHeapSize`. Bộ đếm draw calls của WebGPU có thể hiện 0 giữa hai frame, nên bảng dùng số draw calls khi di chuyển. Bộ điều khiển của lab được ẩn khi chụp để nhìn thấy cảnh 3D và thông số.

[Ảnh trước](before.png) · [Ảnh sau](after.png) · [Mẫu trước](before.json) · [Mẫu sau](after.json)

## Kiểm chứng

- `pnpm typecheck` qua 13 workspace sau khi generate Prisma Client và build các package nội bộ.
- `pnpm --filter @avoria/game-client build` qua sau bản sửa. Lượt MOB-06 ban đầu đã chạy `pnpm --filter @avoria/web build` và xuất 31 trang tĩnh, với cảnh báo hiện có về `metadataBase` và `localStorage`.
- Hai file test của vòng render và governor qua 33 test. Test mới giữ `KeyW` trong 4 giây mà không lặp phím hoặc đổi vị trí, rồi xác nhận vòng render hạ nhịp sau khi nhả phím.
- Trên Chrome CPU throttle 4×, giữ đồng thời W và S để nhân vật đứng nguyên vị trí. Từ giây 2,5 đến giây 4,0 của lần giữ phím, vòng lặp vẽ đủ 85/85 callback với 0 callback idle.
- `pnpm exec vitest run apps/web packages/game-client --maxWorkers=2 --testTimeout=30000` qua 405/406 test. Test ngân sách mesh áo mưa trên nền `66af7527` đang lỗi do có 4.852 tam giác trên giới hạn 4.000. File test và GLB áo mưa giữ nguyên.
- Chrome WebGPU giữ mức Trung khi chọn tay dưới tải giả lập khoảng 22 FPS. Đổi sang Tự động với cùng tải làm hạ xuống Thấp (DPR 1, tầm vẽ 175 m), rồi phát đúng một toast sau sự kiện hoàn tất dựng cảnh. Khi bỏ tải giả lập, bậc giữ ở Thấp. Mẫu desktop cùng viewport nhận con trỏ thường, DPR 1,25, bóng 1024 px, tầm vẽ 750 m và ghi 142 FPS khi đứng yên. WebGL2 được kiểm tra ở mức khởi tạo renderer.

Phép đo chạy ở Local với NPC của bản đồ lab. Số liệu mô phỏng CPU dùng để so sánh render. Nhiệt độ, pin và FPS trên điện thoại thật cần đo trực tiếp.
