# City Trung · kiểm tra cô lập e183ff80

**Phạm vi precompile làm tăng tài nguyên.** Cùng mã sau merge, khi chọn lại mesh theo quy tắc cũ và bỏ hàng đợi xa trong bộ nhớ trình duyệt, geometry/texture giảm từ 1.233/137 xuống 622/101. Cả hai đã vẽ 421 geometry khác nhau. Chưa có bằng chứng cho thấy P95 27/35 ms là mức chậm ổn định. WebGL2 mưa vẫn có một lượt khựng nặng.

## 12 lượt độc lập

[Thống kê gốc](runs.json). Next dev 127.0.0.1:3198, /lab/city?at=508.75,290, thêm rain=1 cho mưa. Playwright Chrome 160.0.8195.45 headless, 1280×720 DPR trình duyệt 1, 12h VN cố định, navigator.gpu undefined cho GL. Chạy tuần tự, mở browser mới mỗi lượt. Sau warmed và có draw, chờ 9 giây rồi lấy 250 khoảng rAF, P95 nearest rank. Camera [713.75, 2.845, 821.366]. Heap CDP chưa ép GC. Draw và tam giác là snapshot, median từng cột độc lập. NPC không khóa seed.

| Cảnh | Lượt | TB / P95 ms | DPR | Draw | Tam giác | Geo / tex | MiB |
|---|---|---|---|---|---|---|---|
| GPU khô | 1 | 16.104 / 21 | 1.093 | 451 | 1065926 | 1241 / 137 | 104.02 |
| GPU khô | 2 | 16.100 / 18 | 1.093 | 432 | 863478 | 1240 / 137 | 139.14 |
| GPU khô | 3 | 16.156 / 19 | 1.093 | 431 | 856105 | 1239 / 137 | 133.16 |
| GPU khô | **Median** | 16.104 / 19 | 1.093 | 432 | 863478 | 1240 / 137 | 133.16 |
| GPU mưa | 1 | 16.200 / 18 | 1.093 | 454 | 1075431 | 1242 / 137 | 104.75 |
| GPU mưa | 2 | 16.232 / 26 | 1.093 | 454 | 1077052 | 1237 / 137 | 109.95 |
| GPU mưa | 3 | 16.196 / 19 | 1.093 | 436 | 868255 | 1242 / 137 | 136.93 |
| GPU mưa | **Median** | 16.200 / 19 | 1.093 | 454 | 1075431 | 1242 / 137 | 109.95 |
| GL khô | 1 | 16.108 / 19 | 1.093 | 430 | 863765 | 1178 / 137 | 124.90 |
| GL khô | 2 | 16.656 / 21 | 1.093 | 432 | 860214 | 1192 / 137 | 128.24 |
| GL khô | 3 | 16.104 / 20 | 1.093 | 452 | 1068391 | 1235 / 137 | 140.08 |
| GL khô | **Median** | 16.108 / 20 | 1.093 | 432 | 863765 | 1192 / 137 | 128.24 |
| GL mưa | 1 | 16.200 / 18 | 1.093 | 455 | 1074881 | 1230 / 137 | 131.61 |
| GL mưa | 2 | 16.088 / 18 | 1.093 | 455 | 1077223 | 1235 / 137 | 144.82 |
| GL mưa | 3 | 33.568 / 113 | 1.093 | 436 | 868565 | 1192 / 137 | 132.65 |
| GL mưa | **Median** | 16.200 / 18 | 1.093 | 455 | 1074881 | 1230 / 137 | 132.65 |

- GPU khô 27 ms trước đó không lặp lại. GL mưa lần 3 có 13 khoảng >100 ms, đỉnh 1.356 ms, warmup 26,17 giây so với 18,78 và 20,71. Cả 250 mẫu giữ DPR 1,093. Nhóm >990k tam giác và nhóm còn lại đều 125 mẫu, P95 113 và 75 ms. Đây là phân nhóm theo frame quan sát, chưa tách được thời gian GPU của từng pass.
- Probe GL mưa riêng trước/sau cho cùng 2.898 draw camera trực giao và 110.376 draw camera chính, PCF type 1, 1024 px, refresh cách frame (GameCanvas.tsx 166–188). P95 đều 19 ms. Three r186 có info.frame tăng 251 → 325 trong cửa sổ đo, info.render.frame không có giá trị. Bộ đếm gồm công việc ngoài khung hiển thị, không phải FPS. Không thấy thêm pass mưa hoặc đổi PCF. Chưa quy được lần khựng cho shader, GC hay tải máy.

## Chênh lệch tài nguyên WebGPU khô

[Probe riêng](allocation.json) theo dõi ID tại Geometries.initGeometry, dispose, Info.createTexture/destroyTexture và backend.draw. Đối chiếu theo scene, hanoiLayer, material và kích thước texture, mỗi ID tính một lần. Bản b0e5f152 dùng git archive riêng cho web và game-client, tsc --noCheck, dùng chung dependencies và game-config hiện tại (diff config chỉ có thi lái xe và tutorial), thay GLB trung tâm sát hạch bằng bản cũ. Xác nhận chunk cũ có cityRadius. Không đổi checkout.

| Geometry | b0e5f152 | e183ff80 | Δ |
|---|---:|---:|---:|
| Cờ | 4 | 155 | +151 |
| Biển ngõ | 0 | 148 | +148 |
| Contact | 18 | 116 | +98 |
| Nhà | 59 | 115 | +56 |
| Bó vỉa | 63 | 111 | +48 |
| Cửa sổ | 34 | 74 | +40 |
| Details và shops | 4 | 25 | +21 |
| Bó vỉa và bồn dải phân cách | 4 | 11 | +7 |
| Đình Trấn Ba, sạp hoa quả, Tháp Rùa, xe mía | 0 | 4 | +4 |
| Bụi cây instanced | 0 | 1 | +1 |
| Mesh không có nhãn nhóm | 266 | 319 | +53 |
| Frontages và signs | 29 | 12 | −17 |
| Các nhóm còn lại, gồm props 25 và skyline 3 | 142 | 142 | 0 |
| **Tổng** | **623** | **1.233** | **+610** |

Ảnh đo ban đầu là +609. Không có danh sách ID của ảnh đó để gán chính xác một geometry lệch. Sau 5 giây cùng camera, queue tăng 237 → 332, riêng windows thêm 95, tổng lên 1.328 nhưng vẫn chỉ 421 geometry từng vẽ. Lượt đầu có 451 geometry thuộc mesh ẩn và 239 ngoài frustum xa hơn 260 m theo object đại diện. Không cộng queue lần nữa vì trùng các nhóm trên.

| Texture theo tên hoặc kích thước | Δ |
|---|---:|
| Biển 2048×320 (HanoiDetails.Sign) | +13 |
| GatePortal 512×112, 64×128, 64×64 | +8, +3, +3 |
| Đình Trấn Ba, sạp hoa quả, xe mía | +3, +2, +2 |
| stonePavers, biển 4096×640, tubePlasterAtlas 256×128 | +1, +1, +1 |
| Bắc Bộ Phủ và Rạp Công Nhân | −2, −2 |
| **Tổng 104 → 137** | **+33** |

## Nguyên nhân và hướng xử lý

- git diff b0e5f152..e183ff80 --stat có 118 file. 47c43540 thay điều kiện visible và bán kính 260 m bằng phạm vi toàn city cho cả mesh ẩn. b4787c58 đưa một phần mesh ngoài khung vào cityWarmupQueue (use-precompiled.ts 214–270, 320–361, SceneWarmup.tsx 159–186). Bản đối chứng gpu-radius chỉ đổi điều kiện chọn và bỏ queue, có DPR giảm trong lượt riêng nên không dùng so tốc độ. Tắt riêng precompile shadow cho 1.238/137, vẫn cao. 47fade70 đổi warmup bóng instanced GL, 68fc7c62 tăng song song GPU lên 16, ea494da6 đổi lịch landmark. Không có bằng chứng chúng làm tăng số pass hiển thị.
- d43ff8c0 và ce5e6f7c thêm rồi giãn bụi cây, c11468df thêm một atlas. 4e1df255 tính ghế trong worker, props vẫn 25 geometry. Không thấy trùng thuộc tính position theo identity. Có 2 geometry ngoài scene ở cả hai bản. Sau returnFarm còn 254/78, trong đó 117 geometry ngoài scene, có thể có cache. Một lần chuyển chưa chứng minh hoặc loại trừ leak. Chênh 4 texture landmark tùy thời điểm tải.
- Ưu tiên thử giới hạn precompile theo khoảng cách cho cờ, biển ngõ, contact và cửa sổ. Đo thêm khi lái xe, quay đầu để tránh chuyển chi phí sang frame đầu nhìn thấy mesh. Ghi trace GL mưa khi tái hiện đợt khựng trước khi chỉnh shadow hay DPR.
