# Chị Ngân — Tiệm Gội Đầu

Chị Ngân có tên, có chuỗi Chuyện riêng nhưng trước đây chưa có mẫu 3D, quầy lễ tân để trống. `build.py` ghép chị từ tủ đồ nhân vật nữ (`characters/wardrobe/nu`): thân và khuôn mặt gốc, tóc xoăn dài, áo len khoác hồng, quần dài, dép. Phần da dưới áo quần bị bỏ, quần áo dùng màu trơn nằm chung ảnh với da nên cả người là một lượt vẽ.

```powershell
$work = Join-Path $env:TEMP "avoria-ngan"
New-Item -ItemType Directory -Force $work
& "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup --python-exit-code 1 -P docs/handoff/assets/chi-ngan/build.py -- $work
```

Đầu ra: `apps/web/public/models/npcs/npc_chi_ngan.glb`, khoảng 16,5 nghìn tam giác, clip `Walking` như các NPC khác, và `chan-dung.png` để cắt thành `icons/npc/npc_chi_ngan.webp`.

Chân dung hiện chụp từ mẫu 3D, còn các NPC khác là tranh vẽ. Thay bằng tranh cùng phong cách khi có hạn mức tạo ảnh.

Không dùng tóc búi: `NpcModel` đưa mọi NPC về cao 1,6 m tính cả tóc, búi cao làm người bị thu nhỏ sau quầy.
