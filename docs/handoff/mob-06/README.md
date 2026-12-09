# MOB-06 — Hiệu năng mobile

## Cách xử lý

- `GameCanvas` dùng chế độ Tự động hiện có. Thiết bị có con trỏ chính là cảm ứng khởi động ở mức Trung với DPR trần 1,1, bản đồ bóng 512 px và tầm vẽ ngoài phố 195 m. Mức Thấp dùng DPR trần 1, bóng tiếp xúc đơn giản và tầm vẽ 175 m. Các mức chọn tay vẫn giữ nguyên bậc đã lưu, kể cả sau khi trình duyệt đóng đột ngột.
- Governor hiện có hạ một bậc trong chế độ Tự động sau 5 cửa sổ khoảng 1 giây liên tiếp dưới 30 FPS trên mobile. Kết quả được lưu riêng cho thiết bị cảm ứng. Toast hiện khi áp dụng xong đồ họa. Chế độ Tự động có thể điều chỉnh DPR trong cùng bậc nhưng chỉ hạ bậc, tránh đổi bậc lên xuống liên tục.
- Vòng render hiện có giảm về 15 FPS sau 2 giây thiếu tương tác hoặc chuyển động của nhân vật và camera. Input đánh thức vòng render ở lần refresh kế tiếp theo giới hạn FPS đã chọn. Warm-up, tab ẩn và nhịp idle được tách khỏi phép đo tự hạ bậc. Desktop giữ preset và vòng render đang dùng.

## Đo trước và sau

Chrome Headless 158.0.8127.108, WebGPU, viewport 375 × 812, DPR thiết bị giả lập 2, CPU throttle 4×, cùng máy Windows với Intel Core i5-13600K và NVIDIA GeForce RTX 3060. Cảnh phố Local `/lab/city?at=-30,-45` dựng bản đồ thật ở khu Hàng Trống, phía tây Hồ Gươm. Hai lượt khóa bậc Trung để so sánh preset tại cùng bậc, với baseline ở commit `66af7527`. Sau warm-up, bật CPU throttle và lấy 13 mẫu FPS/draw calls cách nhau khoảng 1,1 giây trong lúc đổi hướng W/S, rồi 7 mẫu khi đứng yên sau khoảng chờ 3,5 giây. Hai ảnh chụp lúc đứng yên. Bộ điều khiển của lab được ẩn khi chụp để nhìn thấy cảnh 3D và thông số.

| Trung bình mẫu                     |  Trước |    Sau |
| ---------------------------------- | -----: | -----: |
| FPS khi di chuyển                  |  38,77 |  12,31 |
| Draw calls khi di chuyển           | 215,38 | 191,00 |
| Bộ nhớ GPU ước tính khi đi (MiB)   | 395,11 | 385,50 |
| JS heap khi đi (MiB)               | 418,54 | 411,39 |
| FPS khi đứng yên                   |  76,43 |  14,43 |
| Bộ nhớ GPU ước tính khi idle (MiB) | 397,50 | 384,27 |
| JS heap khi idle (MiB)             | 428,72 | 406,15 |

GPU lấy từ `renderer.info.memory.total`. JS heap lấy từ `performance.memory.usedJSHeapSize`. Bộ đếm draw calls của WebGPU được đọc theo giây, có thể rơi vào giữa hai frame idle và hiện 0, nên bảng dùng số draw calls lúc di chuyển. Lượt khóa bậc Trung giảm draw calls và bộ nhớ đo được. FPS di chuyển giảm và dao động mạnh ở lượt trước (7–113 FPS), nên phép đo này chưa xác nhận mức cải thiện FPS khi di chuyển.

[Ảnh trước](before.png) · [Ảnh sau](after.png) · [Mẫu trước](before.json) · [Mẫu sau](after.json)

## Kiểm chứng

- `pnpm typecheck` qua 13 workspace sau khi generate Prisma Client và build các package nội bộ.
- `pnpm --filter @avoria/web build` qua, xuất 31 trang tĩnh. Build ghi cảnh báo hiện có về `metadataBase` và `localStorage`.
- Hai file test của vòng render và governor qua 32 test. Các chuỗi kiểm tra bao gồm 30 FPS đúng ngưỡng, chuỗi FPS thấp bị ngắt, idle, stall lẻ và khôi phục giới hạn FPS khi hoạt động.
- `pnpm exec vitest run apps/web packages/game-client --maxWorkers=2 --testTimeout=30000` qua 404/405 test. Test ngân sách mesh áo mưa trên nền `66af7527` đang lỗi do có 4.852 tam giác trên giới hạn 4.000. File test và GLB áo mưa giống HEAD.
- Chrome WebGPU giữ mức Trung khi chọn tay dưới tải giả lập khoảng 22 FPS. Đổi sang Tự động với cùng tải làm hạ xuống Thấp (DPR 1, tầm vẽ 175 m), rồi phát đúng một toast sau sự kiện hoàn tất dựng cảnh. Khi bỏ tải giả lập, bậc giữ ở Thấp. Mẫu desktop cùng viewport nhận con trỏ thường, DPR 1,25, bóng 1024 px, tầm vẽ 750 m và ghi 142 FPS khi đứng yên. WebGL2 được kiểm tra ở mức khởi tạo renderer.

Phép đo chạy ở Local với NPC của bản đồ lab. Số liệu mô phỏng CPU dùng để so sánh render. Nhiệt độ, pin và FPS trên điện thoại thật cần đo trực tiếp.
