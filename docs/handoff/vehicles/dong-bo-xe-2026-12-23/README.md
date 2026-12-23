# Đồng bộ xe · 23/12/2026

## Vòng 3 · Hình khối xe và hai điểm trưng bày

**Đã bỏ phần 16 xe người chơi** theo quyết định của PO ngày 23/12/2026, xe về lại dáng gốc. Chỉ xe NPC, người đi xe, showroom và tiệm Chú Bảy còn dùng.

Mốc gốc `98889f12`. Xe người chơi và ảnh mua xe, garage ở `3c49b149`. Xe phố và người lái ở `9307add0`. Tiệm Chú Bảy và showroom Anh Khoa ở `f88eb0bd`.

![Xe đạp, xe máy điện và sedan cạnh Strale](v3-pilot.webp)

**Tự đánh giá.** Ba mẫu đầu đã cùng họ ở khoảng cách chơi nhờ lốp dày, mảng sơn lớn và bóng đèn có viền tối. Xe đạp dùng tám nan mỗi bánh. Sedan bỏ ảnh chụp, chia lại nóc và kính, thêm hốc đèn, tay nắm, cản và mâm. Năm xe hai bánh được dựng lại theo các trục cũ. Chín ô tô giữ khung cửa, cabin và dáng cơ bản để dùng clip đã có. Strale và Falco là mẫu đối chiếu, giữ nguyên GLB. Coupe còn góc gãy ở trụ kính và vòm bánh trước. SUV vuông vẫn góc cạnh hơn Strale. Vạch ghép thân chưa đều trên toàn bộ xe.

![16 xe người chơi và 9 xe nền cùng tỉ lệ](v3-lineup.webp)

[Ảnh 16 thẻ xe](v3-thumbs.webp) · [Showroom Anh Khoa](v3-room.webp) · [Mặt tiền Chú Bảy](v3-shop.webp) · [Tràng Tiền với bảy mẫu xe nền xếp cạnh hatchback](v3-street.webp)

Bệ cố định trong showroom bo cạnh, dùng màu xanh trầm và ánh đèn ấm. Tiệm Chú Bảy giữ ba xe đạp mẫu trong mesh cửa hàng, tăng đường kính ống và lốp, bớt nan, bổ sung đèn và bệ viền đồng. Ảnh tiệm chụp GLB riêng. Vị trí tương tác và giá bán không thay đổi.

### OutfitAvatar

Browser mở `/lab/city?o=nam` và `?o=nu`. Mỗi ảnh đặt nam bên trái, nữ bên phải. Kiểm tra tay nắm, yên và điểm tì chân khi dừng bằng góc chéo. Một số ngón tay, chân phía khuất và các pha đạp xe khi chạy chưa kiểm chứng. Gương xe phượt che một phần mặt ở góc này.

[Xe đạp](v3-ride1.webp) · [Cub điện](v3-ride2.webp) · [Cub cổ](v3-ride3.webp) · [Xe phượt](v3-ride4.webp) · [Xe máy điện](v3-ride5.webp)

### Ngân sách GLB

Đếm index trong tất cả mesh sau nén, gồm cả scene phụ. KB tính theo 1.000 byte. Kiểm tra bounding box scene chính của 25 mẫu, sai lệch lớn nhất 2,635% ở Cub cổ. Các node bánh, tay lái, bàn đạp và bản lề được đối chiếu theo tên và tọa độ thế giới. Tâm và bán kính theo chiều cao của các node bánh khớp ở độ chính xác 0,001 mm. Ô tô NPC xác định bốn trục từ hình học lúc gộp. Hai dáng trong street-riders lần lượt có 1.413 và 1.427 tam giác.

| GLB | Tam giác trước → sau | KB trước → sau |
| --- | ---: | ---: |
| adventure | 11185 → 6680 | 177.2 → 37.0 |
| bicycle | 1230 → 3688 | 21.0 → 29.3 |
| car_hatchback | 8299 → 9766 | 81.3 → 72.0 |
| classic | 3826 → 7650 | 110.0 → 56.6 |
| coupe | 3155 → 8359 | 103.6 → 63.3 |
| ebike | 14089 → 5584 | 88.3 → 34.4 |
| fullsize-suv | 10265 → 13401 | 534.9 → 99.1 |
| jeep | 10800 → 13759 | 93.7 → 89.0 |
| moto_classic | 14167 → 5560 | 705.2 → 34.2 |
| muscle | 11528 → 11528 | 217.7 → 217.7 |
| npc/bicycle | 1230 → 966 | 35.6 → 23.1 |
| npc/ebike | 2139 → 1016 | 46.3 → 18.4 |
| npc/npc_lp10 | 2648 → 1459 | 39.5 → 19.5 |
| npc/npc_lp2 | 2696 → 1459 | 100.7 → 79.6 |
| npc/npc_lp3 | 2959 → 1456 | 47.2 → 21.1 |
| npc/npc_lp4 | 2961 → 1446 | 52.1 → 22.9 |
| npc/npc_lp7 | 2600 → 1460 | 39.1 → 19.2 |
| npc/npc_lp8 | 2961 → 1460 | 44.1 → 20.8 |
| npc/npc_lp9 | 2959 → 1456 | 44.0 → 20.4 |
| scooter_ev | 13137 → 5656 | 560.0 → 35.7 |
| sedan_ev | 2926 → 7070 | 106.3 → 58.0 |
| sport | 11908 → 13256 | 93.0 → 86.3 |
| supercar | 9123 → 11174 | 71.6 → 75.1 |
| supercar_ev | 10541 → 10541 | 214.9 → 214.9 |
| suv | 3369 → 7865 | 107.1 → 70.1 |
| street-riders | 6774 → 2840 | 101.6 → 48.8 |
| npc_tiem_xe_dap | 18521 → 18653 | 1353.0 → 1348.0 |

### WebGPU ở Tràng Tiền

Chrome 1280 × 720, Next dev cổng 3220, mức Thấp, DPR cố định 0,87152. [Cảnh đo](v3-bench.webp) đặt 18 instance trên lưới thử, gồm cả vị trí khuất sau cây. Dừng cập nhật R3F, thay geometry sau khi gộp trong cùng scene, giữ camera, shader, texture phiên mới và màu instance. Ảnh dùng để so chi phí hình học, không phản ánh vị trí giao thông tự nhiên. Mỗi mẫu vẫn một draw, kể cả người lái. Không đo thời gian tải hoặc compile.

Làm nóng 15 khung mỗi bên, đảo AB/BA, bỏ 4 khung mỗi lần đổi, đo 20 khung tới `GPUQueue.onSubmittedWorkDone()`. Ba nhóm 16 cặp liên tiếp trong `repeat.log` có trung vị trước → sau lần lượt 1,438 → 1,433, 1,453 → 1,473 và 1,495 → 1,497 ms/khung. Gộp 48 cặp được **1,450 → 1,463 ms/khung**, trung vị chênh lệch +0,020 ms, 22/48 cặp nhanh hơn. Đạt mốc 1,70 trong chuỗi này. Lượt riêng `release.log` cùng DPR ra 4,845 → 5,110 ms. Tải hệ thống không được khóa nên chưa thể bảo đảm mốc này ổn định hay kết luận nhanh hơn. Chưa đo được lợi ích của LOD xa 400 tam giác, chưa thêm bản xa.

### Nguồn và kiểm tra

- Bản sao trước khi sửa tại `D:/Project/game/Assest/xe-dong-bo-20261223/v3/goc/`. Thư mục cha chứa nguồn Blender, script tạo mesh và đo, log cùng ảnh gốc. Codegraph báo worktree chưa có index nên tra caller bằng rg.
- Build 3D Game Rooms (Polyfork) dùng để xem danh mục kit cho bố cục. Giữ kiến trúc sẵn có, không nhập asset ngoài. Blender Agent Skills hard-surface dùng khi chọn bán kính bo và kiểm tra ba góc. Texture baking dùng cho atlas tiệm Chú Bảy. Asset QA kiểm tra mesh, giá trị hữu hạn và tam giác của 14 mẫu trước nén bằng Blender 5.3 headless `-t 2`, không nối phiên 9876. Browser dùng Chrome qua Playwright local để chụp GLB, thử nhân vật, showroom và đo WebGPU.
- `pnpm install --frozen-lockfile`, `pnpm --filter @avoria/database prisma:generate`, `pnpm --filter './packages/**' --workspace-concurrency=2 run build`, `pnpm --filter @avoria/game-client build` và `pnpm --filter @avoria/game-client --filter @avoria/web --filter @avoria/admin --workspace-concurrency=1 run typecheck` thành công.
- Từ gốc, `pnpm exec vitest run --maxWorkers=2 packages/game-client/test/ambient-vehicles.spec.ts packages/game-client/test/car-details.spec.ts packages/game-client/test/driver packages/game-client/test/vehicle packages/game-client/test/remote-vehicle-transition.spec.ts packages/game-client/test/showroom-ready.spec.ts packages/game-config/test/vehicle packages/game-client/test/hanoi-geometry-build.spec.ts` qua 108/108 test trong 14 file. `git diff --check` sạch. Lệnh lint game-client chỉ chạy `process.exit(0)`.
- Chưa build production, thử mobile hay giao dịch thật. Chưa kiểm tra trực quan đầy đủ clip lên xuống, cabin, sơn, mâm nâng cấp, biển số, khói và đèn đêm sau khi dịch các điểm gắn. Không đổi gameplay, không cần đồng bộ Wiki trang 27.

**Có gì mới đề xuất** — Xe đạp, xe máy và ô tô có diện mạo mới với đèn bo tròn, mâm đồng bộ và màu sơn dịu hơn. Ghé tiệm Chú Bảy và showroom Anh Khoa để ngắm xe!

## Vòng 2 · Đồng bộ hình khối xe phố

Mốc so sánh là `f9fcb15c` sau khi merge main cục bộ. Commit `73bcec0b` sửa sáu xe chơi được, `97193715` thay bảy xe nền.

[Cả 25 xe cùng khung hình](v2-lineup.webp) · [Ba góc của sáu xe đã sửa](v2-player.webp) · [Bảy xe nền cạnh hatchback trắng](v2-street.webp)

![Đội xe trên phố Tràng Tiền](v2-street.webp)

**Tự đánh giá.** Ở khoảng cách chơi, xe nền và xe người chơi có cùng dáng mái, kính và hốc bánh. Nhìn gần vẫn phân biệt được qua mâm bốn chấu dùng chung, lưới tản nhiệt đơn giản, ít đường ghép cửa và kính kín. Coupe còn nhiều chi tiết vẽ trên texture hơn sedan. Tài xế Crab dạng khối vẫn khác avatar.

| GLB nền | Nguồn thân | Tam giác trước → sau | Rộng × cao × dài sau (m) | Byte trước → sau |
|---|---|---:|---|---:|
| npc_lp2 | Coupe | 1.924 → 2.696 | 2,067 × 1,329 × 4,619 | 64.660 → 100.668 |
| npc_lp3 | Hatchback | 2.264 → 2.959 | 1,966 × 1,436 × 4,790 | 62.880 → 47.244 |
| npc_lp4 | Jeep | 2.461 → 2.961 | 2,435 × 2,005 × 5,052 | 64.724 → 52.116 |
| npc_lp7 | Sedan điện | 2.188 → 2.600 | 2,223 × 1,352 × 4,885 | 60.116 → 39.068 |
| npc_lp8 | Strale | 2.254 → 2.961 | 2,502 × 1,399 × 5,236 | 63.292 → 44.064 |
| npc_lp9 | SUV cỡ lớn | 2.304 → 2.959 | 2,351 × 1,812 × 5,137 | 65.964 → 43.960 |
| npc_lp10 | Sedan cảnh sát hai màu, đèn nóc | 2.365 → 2.648 | 2,218 × 1,662 × 5,582 | 66.064 → 39.544 |

Blender 5.3 headless dùng nguồn vòng 1, bỏ nội thất, giảm lưới bằng Decimate, giữ biên normal và dựng bánh theo tâm, bán kính, bề rộng bánh gốc. Mỗi xe có một atlas 200 × 144, riêng coupe 400 × 288 để giữ biên kính. Màu gạch, rêu, ngà, xanh trầm, đen và xám nằm trong atlas. `ambient-vehicles.ts` nhân màu sơn với sắc độ từng instance để màu phố không phủ mất màu gốc. Giữ đường dẫn, tên node, trục +Z, cơ chế quay bánh và một instanced draw mỗi mẫu. Chênh lệch tuyệt đối lớn nhất so với GLB nền cũ là 0,36% chiều rộng, 0,16% chiều dài và 4,02% chiều cao. Bảy GLB giảm từ 447.700 xuống 366.664 byte.

| Xe chơi được | Thay đổi | Tam giác trước → sau |
|---|---|---:|
| car_hatchback | Nâng chân kính, kéo dài mui, dựng cột giữa, đuôi đứng hơn | 8.083 → 8.299 |
| jeep | Bo góc thân và mép mui | 10.800 → 10.800 |
| suv | Bo góc thân và mép mui | 3.369 → 3.369 |
| sport | Cánh gió dày 94 mm, hai trụ và hai đầu bo | 11.368 → 11.908 |
| supercar | Cùng tiết diện, điều chỉnh bề rộng và vị trí trụ | 8.583 → 9.123 |
| supercar_ev | Falco giữ trục cửa, dùng cùng kiểu cánh gió | 10.001 → 10.541 |

Script kiểm tra số scene, tên node và extras của material trên 13 GLB. Sáu xe chơi được giữ nguyên translation, rotation và scale của node có tên. Đã bỏ bước quantize vị trí Falco vì nó thay đổi transform cửa. Tổng GLB từ 10.725.060 xuống 10.612.500 byte (−1,05%). Bản sao vòng 1, 13 file Blender và script ở `D:/Project/game/Assest/xe-dong-bo-20261223/v2/`. Không dùng Meshy hay phiên Blender cổng 9876.

### QA vòng 2

Chrome headless qua Playwright trên cổng 3220. Ảnh cả dàn dùng camera trực giao và HDR showroom. Ảnh phố dùng WebGPU ở `/lab/city?rainbow`, 15 giờ trong game. Dàn bảy instance theo hàng với xe người chơi, dịch đội hình dọc đường và cập nhật quãng đường bánh để đối chiếu tỷ lệ. Cảnh này không kiểm tra AI giao thông.

- [Garage 360°](v2-garage.webp) dùng component VehicleScene của garage trong route lab tạm đã gỡ. 18 lần ArrowRight xoay tổng cộng khoảng 451° theo tọa độ camera. Ảnh lưu bốn góc. Chưa thử mua nâng cấp.
- [Drift](v2-drift.webp) ở `/lab/vehicles?strada=1&drive=1&id=sport`. Chuyển góc V, tăng tốc W, vào cua D và giữ Space. HUD hiện Drift ở 51 km/h và có vệt lốp.
- [Ghế khách và Crab](v2-seats.webp) dùng sự kiện npcRide, npcRideDriver và remotes giả lập qua GameBridge. Ảnh trên có người chơi ngồi sau tài xế Crab, ảnh dưới có khách ngồi sau Cub giao hàng. Chưa kiểm tra đặt chuyến qua server, ghế phụ trong cabin kín hay hoạt ảnh lên xuống của khách.

**Hiệu năng.** Next dev, Chrome WebGPU 1280 × 720, mức Thấp, DPR 0,872. Cố định camera ở Tràng Tiền với 18 instance nền (hai chiếc mỗi GLB) và một hatchback người chơi. Dừng cập nhật R3F, gọi callback render priority 1, chờ GPUQueue.onSubmittedWorkDone. Làm nóng hai lượt 15 khung, đo 32 lượt × 20 khung, bỏ bốn khung đầu mỗi lượt. Trung vị tăng từ **1,700 lên 1,953 ms/khung**, trung bình từ 1,785 lên 2,054 và p95 của các lượt từ 2,580 lên 3,110. Hai lần tải trang độc lập, không khóa xung hay cô lập tải máy. Đây là thời gian render tĩnh, chưa thể quy toàn bộ mức tăng cho GLB hoặc suy ra FPS khi lái. Log v2-old và v2-final đi kèm script v2bench ngoài repo.

Từ gốc repo, install frozen, Prisma generate và build packages qua như vòng 1. Typecheck game-client và web qua. `pnpm exec prettier --check packages/game-client/src/hanoi/ambient-vehicles.ts` và `git diff --check` qua. Vitest qua 95/95, có cảnh báo deprecation Three.js CJS. Chưa đo mobile hoặc build production.

```sh
pnpm exec vitest run --maxWorkers=2 packages/game-client/test/ambient-vehicles.spec.ts packages/game-client/test/ambient-traffic.spec.ts packages/game-client/test/vehicle-paint.spec.ts packages/game-client/test/driver-door.spec.ts packages/game-client/test/car-details.spec.ts packages/game-client/test/vehicle-motion.spec.ts packages/game-client/test/remote-vehicle-transition.spec.ts packages/game-config/test/vehicles.spec.ts
```

**Có gì mới đề xuất** — Xe trên phố nay cùng kiểu dáng với xe bạn lái. Hatchback có mui dài hơn, xe gầm cao bo góc mềm hơn và xe thể thao có cánh gió chắc chắn hơn.

## Vòng 1 · Đồng bộ vật liệu

Commit triển khai `57d8c0c8`. Phạm vi gồm 16 xe chơi được và 9 GLB nền. Crab dùng chung `npc/ebike.glb` theo `NpcRideDrivers.tsx`. Giữ Falco ở `supercar_ev`, Strale ở `muscle`. Các mẫu thử trong `lab/imported`, bản lưu thiết kế cũ, mâm và cabin rời không phải xe mới trong danh mục.

## Chuẩn và hai vòng chỉnh

Chọn Strale vì có mảng sơn gọn và phân lớp kính rõ, Cub cổ vì yên và khung tròn, màu dịu. Giữ tỉ lệ mét, tiếp đất, bán kính bo sẵn có, vị trí bánh, ghế, biển số và bóng gầm của game. Không tăng subdivision. Hệ số roughness/metalness mục tiêu cho sơn 0,39/0,18, kính xanh khói 0,25/0,14, chrome 0,30/0,68, nhựa 0,55/0,09, lốp 0,81/0, mâm 0,34/0,58, đèn 0,26/0,06. Giữ nguồn sáng đèn, màu đỉnh và alpha mask sơn. Atlas chung nhiều vật liệu dùng thông số trung gian. Xe đã sơn tiếp tục dùng `paintMaterial` và bảng màu hiện hành.

- Vòng 1 bỏ tự phát sáng ở vỏ, lốp và kính, nhất là sedan điện (0,5) và coupe (0,1). SUV cỡ lớn trước quá lì. Kính NPC trước gần như kim loại 0,95. Dùng màu đỉnh cho kính khi gộp NPC để không tăng draw call. Hai Cub vượt 30 nghìn tam giác được giảm lưới bằng Meshoptimizer có trọng số UV và normal.
- Vòng 2 thay xanh neon và vàng chói trên xe phượt bằng xanh trầm, đồng và kem qua Blender. Xe đạp bỏ unlit để nhận ánh sáng phố. Tăng độ sáng nền kính sport và supercar vì còn nhân màu đỉnh.
- So sáu mẫu Strale, Falco, Jeep, Cub, xe phượt, NPC LP4 cho thấy kính và độ bóng gần nhau hơn. LP4 vẫn góc cạnh, xe đạp ít chi tiết và coupe còn nhiều nét vẽ trên atlas. Chưa đạt đồng nhất tuyệt đối về hình khối. Chưa dựng lại thân xe hoặc cabin.

## Kiểm kê

Kích thước rộng × cao × dài theo Box3 chính xác của scene ngoài. Thay đổi tối đa 1,58 mm ở Cub cổ, các số đo làm tròn dùng chung. Cột mật độ là tam giác sau chia chiều dài. VL/ảnh là số material và ảnh nhúng. Dấu * chỉ hệ số nhân map, xe đạp cũ unlit không dùng hệ số. Không có mũi tên nghĩa là giữ nguyên.

| GLB | m | Tam giác | Byte | VL/ảnh | Nhám/kim loại thân | Tam giác/m | Kiểu |
|---|---|---:|---:|---:|---|---:|---|
| adventure | 0.98 × 1.48 × 2.20 | 11185 | 172236 → 177232 | 1/1 | 0.82/0.00 → 0.57/0.06 | 5084 | B |
| bicycle | 0.47 × 0.84 × 1.44 | 1230 | 21104 → 21044 | 1/1 | 0.90/0.00 → 0.57/0.06 | 854 | B |
| car_hatchback | 1.99 × 1.62 × 4.01 | 8083 | 92548 → 92088 | 14/2 | 0.36/0.18 → 0.39/0.18 | 2016 | A |
| classic | 1.45 × 1.29 × 3.88 | 3826 | 110696 → 110020 | 7/1 | 0.36/0.18 → 0.39/0.18 | 987 | A |
| coupe | 1.91 × 1.27 × 4.60 | 3155 | 104260 → 103584 | 7/1 | 0.36/0.18 → 0.39/0.18 | 686 | A |
| ebike | 0.65 × 1.25 × 1.75 | 30545 → 14089 | 310712 → 88280 | 1/1 | 0.80/0.00 → 0.57/0.06 | 8051 | B |
| fullsize-suv | 2.07 × 1.73 × 4.61 | 10265 | 534864 → 534876 | 8/4 | 0.72/0.16 → 0.39/0.18 | 2226 | T |
| jeep | 2.19 × 1.95 × 4.27 | 10800 | 115824 → 115476 | 14/2 | 0.36/0.18 → 0.39/0.18 | 2531 | A |
| moto_classic | 0.82 × 1.23 × 1.90 | 30147 → 14167 | 835844 → 705224 | 1/3 | 1.00/1.00* → 0.86/0.65* | 7444 | B |
| muscle | 2.14 × 1.27 × 4.46 | 11528 | 217676 → 217692 | 8/0 | 0.36/0.18 → 0.39/0.18 | 2585 | V |
| npc/bicycle | 0.47 × 0.84 × 1.44 | 1230 | 35704 → 35644 | 1/1 | 0.90/0.00 → 0.57/0.06 | 854 | B |
| npc/ebike | 0.65 × 1.01 × 1.75 | 2139 | 46276 | 1/1 | 0.80/0.00 → 0.57/0.06 | 1222 | B |
| npc/npc_lp10 | 2.22 × 1.63 × 5.57 | 2365 | 66168 → 66064 | 3/1 | 0.64/1.00 → 0.45/0.14 | 424 | N |
| npc/npc_lp2 | 2.07 × 1.33 × 4.62 | 1924 | 64764 → 64660 | 3/1 | 0.64/1.00 → 0.45/0.14 | 417 | N |
| npc/npc_lp3 | 1.97 × 1.38 × 4.79 | 2264 | 62888 → 62880 | 2/1 | 0.64/1.00 → 0.45/0.14 | 473 | N3 |
| npc/npc_lp4 | 2.43 × 1.93 × 5.05 | 2461 | 64828 → 64724 | 3/1 | 0.64/1.00 → 0.45/0.14 | 487 | N |
| npc/npc_lp7 | 2.22 × 1.30 × 4.88 | 2188 | 60220 → 60116 | 3/1 | 0.64/1.00 → 0.45/0.14 | 449 | N |
| npc/npc_lp8 | 2.50 × 1.34 × 5.24 | 2254 | 63396 → 63292 | 3/1 | 0.64/1.00 → 0.45/0.14 | 431 | N |
| npc/npc_lp9 | 2.35 × 1.74 × 5.14 | 2304 | 66068 → 65964 | 3/1 | 0.64/1.00 → 0.45/0.14 | 448 | N |
| scooter_ev | 0.71 × 1.23 × 1.97 | 13137 | 559996 → 559956 | 8/3 | 1.00/1.00* → 0.86/0.65* | 6675 | S |
| sedan_ev | 2.20 × 1.43 × 5.00 | 2926 | 106776 → 106340 | 7/1 | 0.36/0.18 → 0.39/0.18 | 585 | A |
| sport | 1.99 × 1.17 × 4.40 | 11368 | 107848 → 107772 | 7/1 | 0.36/0.18 → 0.39/0.18 | 2582 | A |
| supercar | 2.00 × 1.10 × 4.50 | 8583 | 79416 → 79340 | 7/1 | 0.36/0.18 → 0.39/0.18 | 1907 | A |
| supercar_ev | 2.24 × 1.27 × 4.68 | 10001 | 189416 → 189436 | 7/0 | 0.36/0.18 → 0.39/0.18 | 2137 | V |
| suv | 2.07 × 1.96 × 4.69 | 3369 | 109524 → 108940 | 7/1 | 0.36/0.18 → 0.39/0.18 | 719 | A |

- A có cửa hình khối, cabin rời, kính tối, đèn và lốp tách material, chi tiết nhỏ trên texture hoặc màu vật liệu. T có kính trong pha khói. V dùng màu đỉnh thay atlas. Các loại này đều có nội thất ở góc lái. Khe nhỏ không được phân loại tới từng pixel.
- B gộp khung, đèn và lốp trong một atlas, S có lốp và mâm riêng. Cả hai không có cửa hay cabin.
- N dùng atlas cho bánh và thân, kính và đèn tách riêng, không có cửa động hay cabin lái. N3 không có material kính riêng. Xe nền giữ bản nhẹ và instancing.
- Tổng GLB cả cây thư mục giảm từ 11.077.192 xuống 10.725.060 byte (−3,18%). Ngân sách tam giác tính cho xe ngoài. Cabin rời Corsa 39.700, Falco 42.654, Strale 42.152 và Classic 14.072 không đổi. Nếu cộng cả cabin thì nhiều xe vượt 25k.

## Ảnh kiểm tra

Chrome headless qua Playwright, Three.js WebGL cùng HDR showroom 0,68, hemisphere 1,2 và directional 2,5. Camera trực giao rộng 6 m cho mọi xe. Mỗi hàng gồm 3/4 trước, hông và 3/4 sau. Đây là GLB trực tiếp, chưa áp màu ngẫu nhiên và người lái của batch NPC.

| Nhóm | Trước | Sau |
|---|---|---|
| Xe phượt đến Cub điện | [Ảnh](before-0.webp) | [Ảnh](after-0.webp) |
| SUV lớn đến Crab | [Ảnh](before-1.webp) | [Ảnh](after-1.webp) |
| LP10 đến LP8 | [Ảnh](before-2.webp) | [Ảnh](after-2.webp) |
| LP9 đến Falco | [Ảnh](before-3.webp) | [Ảnh](after-3.webp) |
| SUV vuông | [Ảnh](before-4.webp) | [Ảnh](after-4.webp) |

- [16 xe ở phố](ride.webp) theo thứ tự nút ở /lab/city. Người ngồi hiện rõ trên năm xe hai bánh. [11 góc ghế lái](cabin.webp) theo thứ tự danh sách xe đường thử, ô cuối là Strale ban đêm. Không xác nhận được tư thế toàn thân sau kính tối hay chỗ ngồi khách.
- [Sơn và đèn](paint.webp) ở `/lab/vehicles?strada=1&drive=1&id=muscle&paint=1`. Thử lần lượt 1, 4, 5 và 0 kèm `night=1`, bấm V rồi giữ W, đạt 33–34 km/h. Đèn hậu và quầng sáng phía trước hiện trong cảnh tối. Chưa thử giao dịch mua sơn, garage 360°, drift, phanh nâng cấp, lửa pô hay gọi Crab qua mạng.

## Công cụ và đối chiếu

Blender Agent Skills (blender-core), Blender 5.3 headless riêng, hai luồng, dùng để chỉnh atlas xe phượt và nhập lại 25 GLB đã giải nén thành nguồn .blend có đóng gói. Không nối phiên 9876. Bản gốc ở `D:/Project/game/Assest/xe-goc-20261223/`. Nguồn và hàm chuẩn hóa offline `finish.py` ở `D:/Project/game/Assest/xe-dong-bo-20261223/`. Xuất hệ số trực tiếp vào GLB để dùng chung trong garage và phố. Browser chạy trên cổng 3220. Codegraph báo worktree chưa có index, đã kiểm tra caller bằng rg.

`pnpm install --frozen-lockfile`, `pnpm --filter @avoria/database prisma:generate` rồi `pnpm --filter './packages/**' --workspace-concurrency=2 run build` thành công. Build lại game-client sau khi đổi cách gộp kính để Next đọc đúng dist. `pnpm --filter @avoria/game-client --filter @avoria/web --workspace-concurrency=1 run typecheck` thành công. Từ gốc, `pnpm exec vitest run --maxWorkers=2 packages/game-client/test/ambient-vehicles.spec.ts packages/game-client/test/vehicle-paint.spec.ts packages/game-client/test/driver-door.spec.ts packages/game-client/test/car-details.spec.ts packages/game-client/test/vehicle-motion.spec.ts packages/game-config/test/vehicles.spec.ts` qua 62/62. Script kiểm kê đối chiếu tên node, kích thước, số material và trần tam giác. Chưa build production, chưa đo mobile. Không đổi gameplay hoặc dữ liệu lưu.

## Đo WebGPU

Chrome 1280 × 720, Next dev, mức Thấp, DPR 0,872. Ở cổng vào, 3 lượt × 120 khoảng rAF sau 6 khung bỏ đầu. Trung bình từng lượt trước 17,51 / 17,43 / 17,50 ms, sau 17,48 / 17,50 / 17,40 ms. P95 trước 19,3 / 18,8 / 20,3 ms, sau 20,0 / 21,0 / 20,6 ms. Đây là cảnh động, không khóa GPU.

[Tràng Tiền, trước ở trên và sau ở dưới](dense.webp). Dừng callback cập nhật R3F, đặt 18 instance thành hàng thử ở phố (2 cho mỗi GLB nền, kể cả xe nằm sau xe khác). Cố định camera, DPR, màu thân và đèn. So sánh thuộc tính bề mặt cũ với mới trong cùng shader bằng cách khôi phục UV kính và nhám gốc ở lượt A. Đây là phép đo riêng vật liệu, không đo lại chi phí biên dịch shader hay tải GLB. Dùng callback render priority 1, làm nóng mỗi bên 15 khung, 16 cặp AB/BA, bỏ 4 khung sau mỗi lần đổi, đo 20 khung đến khi GPUQueue.onSubmittedWorkDone hoàn thành. Trung vị 1,990 → 2,083 ms/khung. Trung vị chênh lệch theo cặp +0,043 ms, 9/16 cặp chậm hơn. Không kết luận nhanh hơn. Script pair.js, pair.py và log xe-pair4.log đi cùng thư mục nguồn ngoài repo.

**Có gì mới đề xuất** — Xe của bạn và xe trên phố có lớp sơn, kính và mâm đồng điệu hơn. Xe phượt khoác bộ màu kem, xanh trầm và đồng.
