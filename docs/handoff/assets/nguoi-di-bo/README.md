# Người đi bộ Hà Nội

Bốn người đi bộ lấy từ tủ đồ nhân vật người chơi (`characters/wardrobe`) và clip `walk` trong `characters/anims.glb`. Blender bỏ phần da bị áo quần che, giảm lưới, thay mắt và miệng bằng khối nhỏ, dựng vỏ giày theo từng bên và lấy 12 tư thế. Các tệp gốc giữ nguyên.

| Người | Trang phục | Gần | Xa |
| --- | --- | ---: | ---: |
| `nam` | áo phông, quần dài | 1.463 tam giác, 46 KB | 451, 17 KB |
| `nam-hoodie` | áo hoodie, quần bo gấu | 1.473, 43 KB | 437, 15 KB |
| `nu` | áo len khoác, tóc đuôi ngựa | 1.432, khoảng 45 KB | 410, 15 KB |
| `nu-aodai` | áo dài, nón lá, tóc dài | 1.464, khoảng 45 KB | 414, 15 KB |

Cả tám tệp nặng 236 KB.

## Dựng lại từ thư mục gốc trên Windows

```powershell
$work = Join-Path $env:TEMP "avoria-walker"
npm install --prefix $work @gltf-transform/core@4.5.1 @gltf-transform/extensions@4.5.1 meshoptimizer@1.3.0 sharp@0.35.6
$people = "nam", "nam-hoodie", "nu", "nu-aodai"
foreach ($p in $people) { & "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup --python-exit-code 1 -P docs/handoff/assets/nguoi-di-bo/bake.py -- $work $p }
node docs/handoff/assets/nguoi-di-bo/pack.mjs $work $people
```

Mỗi tệp có một mesh nén meshopt. Màu da, tóc và giày nằm ở đỉnh, kênh V đánh dấu áo và quần để game đổi màu theo từng người. Ảnh PNG trong ô base color chứa tọa độ XYZ theo từng tư thế, mỗi đỉnh một cột, nên trình xem GLB thông thường hiển thị sai màu. Mở trong game để kiểm tra bằng vật liệu của `createWalker`.

Trong lúc chân trụ, mắt cá đi khoảng 0,57 m sau 8 khung của clip dài 19,84 khung, nên một chu kỳ bước dài 1,41 m. Shader nội suy theo quãng đường thực đi, chia cho cỡ người. Từ 35 m game đổi sang bản xa. Mức Thấp không có người đi bộ. Mẫu chưa về hoặc tải lỗi thì vỉa hè để trống.

## Đo trong lab

Edge WebGPU trên máy tính, `/lab/hanoi?traffic=high`, 32 người và xe chạy như chơi thật, bật tắt xen kẽ riêng người đi bộ, mỗi lượt 1,8 giây.

| Khung nhìn | Có người | Ẩn người |
| --- | ---: | ---: |
| 1366 × 768 | 18,97–19,14 ms | 18,64–19,08 ms |
| 390 × 844 | 18,34–19,54 ms | 18,53–18,76 ms, một lượt nhiễu 42,23 ms |

Tối đa tám lượt vẽ cho cả đám đông. Chưa đo trên điện thoại thật.
