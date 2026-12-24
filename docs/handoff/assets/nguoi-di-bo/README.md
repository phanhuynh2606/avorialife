# Người đi bộ Hà Nội

Mẫu nam đầu tiên dùng thân, tóc, áo phông, quần dài và giày trong `characters/wardrobe/nam` của nhân vật người chơi. Blender chỉ giữ các phần da lộ ra ngoài, đơn giản hóa mắt và miệng, dựng vỏ giày theo từng bên và lấy 12 tư thế từ clip `walk` trong `characters/anims.glb`. Các tệp gốc giữ nguyên.

## Dựng lại từ thư mục gốc trên Windows

```powershell
$work = Join-Path $env:TEMP "avoria-walker"
npm install --prefix $work @gltf-transform/core@4.5.1 @gltf-transform/extensions@4.5.1 meshoptimizer@1.3.0 sharp@0.35.6
& "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup --python-exit-code 1 -P docs/handoff/assets/nguoi-di-bo/bake.py -- $work
node docs/handoff/assets/nguoi-di-bo/pack.mjs $work
```

Đầu ra `apps/web/public/models/npcs/walkers/nam.glb` có 1.489 tam giác, 52.344 byte và một mesh nén meshopt. Màu da, tóc và giày nằm ở đỉnh. Kênh V đánh dấu áo và quần. Ảnh PNG trong ô base color chứa tọa độ XYZ tuyến tính theo từng tư thế, mỗi đỉnh một cột theo kênh U. Trình xem GLB thông thường sẽ hiển thị sai màu. Mở trong game để kiểm tra bằng vật liệu của `createWalker`.

Trong lúc chân trụ, mắt cá di chuyển khoảng 0,57 m sau 8 khung của clip dài 19,84 khung. Shader nội suy theo quãng đường thực đi với chu kỳ 1,41 m. Khi dừng, tư thế cũng dừng. Mức Thấp bỏ qua mẫu. Khi tải lỗi, game dùng người khối cũ. Xe đạp và xe điện tiếp tục dùng hai dáng ngồi trong `street-riders.glb`.

## Đo trong lab

Edge WebGPU, `/lab/hanoi?traffic=high`, trước tiệm xe. Trong bản thử tạm, cố định vị trí 32 người, ẩn xe nền và đổi qua lại giữa mesh cũ và mới trong cùng cảnh. Mỗi mẫu có bốn lượt, bỏ 32 khung đầu mỗi lượt rồi lấy trung bình 120 khoảng thời gian giữa hai lần render. Số lượt vẽ tính cho cả cảnh.

| Khung nhìn | Cũ | Mới | Lượt vẽ cũ → mới |
| --- | ---: | ---: | ---: |
| 1366 × 768 | 18,81 ms | 18,73 ms | 78 → 78 |
| 390 × 844 | 18,65 ms | 18,63 ms | 70 → 70 |

Hai kích thước đều chạy trên máy tính. Chưa đo trên điện thoại thật. Đây là mẫu chờ duyệt trước khi triển khai các dáng còn lại và đánh giá lưới xa.
