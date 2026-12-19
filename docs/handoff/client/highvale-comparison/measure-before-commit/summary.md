# Đo trước commit ngày 20/12/2026

Bản local trên main, HEAD 1cd8dd2e + thay đổi chưa commit. **S4 và M7 tái hiện được**. Giữ push để xác minh ảnh WebGL2 trống sau đổi chất lượng, chưa đủ bằng chứng chặn commit local. Chưa đủ bằng chứng đóng H3 hoặc kết luận về leak. Không so tốc độ với HEAD. Báo cáo [18/12](../../../../reports/2026-12-18.md) đo tuyến xe, cấu hình và tải khác, nhắc xomvuon.online/play ở hai mục. Không truy cập Production.

## Điều kiện và lệnh

PID 20944 có đường dẫn Next.js đúng repo. Sau lần thăm dò đầu, 3000 từ chối kết nối và PID không còn, chưa rõ nguyên nhân hoặc độ mới của bundle trên 3000. Không dừng hay khởi động lại PID đó. Đo ở 127.0.0.1:3198. Trong *-extra.json, markers từ response script xác nhận dist mới có asphaltColor, P.mul(0.05), new WeakRef(m), retainPaint và models.gl === gl. Mảng markers rỗng của *-dry.json do bộ lọc URL tìm game-client thay vì game_client.

Lệnh từ root trên PowerShell, script tạm đã dọn sau đo.

~~~powershell
Start-Process node -WorkingDirectory "$PWD/apps/web" -ArgumentList 'node_modules/next/dist/bin/next dev -p 3198 -H 127.0.0.1' -WindowStyle Hidden -RedirectStandardOutput "$env:TEMP/hv3198.log" -RedirectStandardError "$env:TEMP/hv3198err.log" -PassThru
python -X utf8 -u "$env:TEMP/hvrun20.py"
python -X utf8 -u "$env:TEMP/hvextra20.py" gl
python -X utf8 -u "$env:TEMP/hvextra20.py"
python -X utf8 -u "$env:TEMP/hvgc20.py"
~~~

Playwright Python, Chrome 160.0.8195.45 headless --enable-precise-memory-info, viewport 1280×720, DPR trình duyệt 1, JPEG 80. WebGPU mặc định và WebGL2 bằng cách đặt navigator.gpu undefined trước trang, xác nhận bằng backend của renderer. Giờ Việt Nam 12:00 cố định qua clock.set_fixed_time trừ cặp chạng vạng. R3F lấy từ event observe của Three DevTools, đọc gl.info và CDP Runtime.getHeapUsage. City Trung, DPR HUD 1,093, canvas 1398×786, camera [713.75,2.845,821.366]. Xe 1280×720. Không khóa seed NPC. Ảnh bổ sung ẩn một phần HUD. Có chồng thời gian giữa một số phép thử phụ. Mỗi cấu hình city chỉ đo một lượt, không suy GPU time từ rAF.

## Kết quả

/lab/city?at=508.75,290 và /lab/city?rain=1&at=508.75,290. Chờ 9 giây sau khi có draw rồi lấy 250 khoảng rAF trong 4 giây, P95 nearest rank. Draw và tài nguyên là một snapshot. E/W gồm cả thao tác bật mưa sau khi đo khô.

| Backend / cảnh | rAF TB / P95 ms | Draw | Tam giác | Geometry / texture | Heap MiB | E/W |
|---|---:|---:|---:|---:|---:|---:|
| WebGPU khô | 16.040 / 18 | 451 | 1075931 | 623 / 104 | 111.69 | 6/2 |
| WebGPU mưa | 16.044 / 18 | 434 | 876472 | 627 / 104 | 106.34 | 5/2 |
| WebGL2 khô | 16.040 / 18 | 451 | 1078048 | 622 / 104 | 118.94 | 6/2 |
| WebGL2 mưa | 16.040 / 18 | 435 | 877817 | 626 / 104 | 121.80 | 5/2 |

/lab/vehicles?strada=1&drive=1&id=car. Đợi 5 giây, ba vòng jeep → muscle → car, bấm V mỗi lần đổi xe. Ảnh đầu cabin, cuối lượt đo ở ngoài. Lượt độc lập *-retained.json bấm V hai lần mỗi xe để quay lại cabin, ép HeapProfiler.collectGarbage trước từng mẫu. Mỗi record chứa MiB rồi backend, geometry, texture, camera, mã xe. Mỗi trang xe có 0 error và 3 warning.

| Backend | Heap MiB đầu → vòng 1 → 2 → 3 | Geometry / texture đầu → cả 3 vòng | Heap MiB sau GC cùng cabin | Geometry / texture lượt GC |
|---|---|---|---|---|
| WebGPU | 41.45 → 51.24 → 61.92 → 71.77 | 58/17 → 121/21 | 30.65 → 34.06 → 34.56 → 34.75 | 58/17 → 121/21 |
| WebGL2 | 47.91 → 67.50 → 58.24 → 69.53 | 58/17 → 121/21 | 31.63 → 35.29 → 35.78 → 36.02 | 62/17 → 125/21 |

FalcoDrive giữ xe đã xem. Tài nguyên ổn định từ vòng đầu, heap sau GC vẫn tăng nhẹ. Draw bằng 0 ở vài snapshot xe do lấy mẫu ngoài lúc vẽ, không dùng để so. /lab/vehicles?strada=1&id=falco thử riêng hai vòng #ff3344 → #2277ff → #ffaa22 bằng input color. Geometry/texture giữ 6/5, heap WebGPU 30.32 → 34.36 và WebGL2 30.22 → 34.63 MiB. Phòng xe tô vertex color nên thử thêm VehicleMesh trong city.

## Đối chiếu

Ảnh và JSON cùng thư mục, tiền tố gpu- cho WebGPU và gl- cho WebGL2.

| Mục | Kết quả | Bằng chứng và giới hạn |
|---|---|---|
| S1 | PASS | rain.jpg và rain-later.jpg có vòng nước. Ghép theo x,z ở frame 1 và 8 trong ringTrace, 70/70 WebGPU và 80/80 WebGL2 giảm cường độ. Không lỗi instanceColor. |
| S2 | PASS | dry.jpg, rain.jpg ở patchedAsphalt, other.jpg và other-rain.jpg tại giao lộ asphalt qua citySync (701.1667,956.1067 world). Hai texture 256 px ID 140/141, chung colorNode, roughness 0.92 → 0.38, màu ffffff → d6e0e7. Có mảng vá lớn, không thấy lỗ hoặc mặt đen bất thường ở góc đã chụp. Material vẫn FrontSide. |
| S4 | FAIL | [18:28](gpu-1828.jpg) → [18:29](gpu-1829.jpg) khi gọi callback giờ của game sau đổi clock. Đèn từ 0.369016 #ffb77f (684.22,1.5,826) sang 0.85 #9fb4e0 (743.76,9,806). Đổi hướng, màu và độ sáng đột ngột trên cả hai backend. |
| M7 | FAIL | bridge shipperDuty tier 0, Xe phượt. Camera chẩn đoán đặt ngang bằng scene.onBeforeRender. [WebGPU](gpu-bib-side.jpg) và [WebGL2](gl-bib-side.jpg) thấy bib cam dựng thẳng dưới ngực, lấn xuống bình xăng khi người lái cúi. |
| M10 | PASS khi mount | bridge setCamera walkView close, sau đó returnFarm thay Player. Khoảng cách 5.5 → ~3 → 3 m ở cả hai backend. Lab không truyền initialWalkView từ localStorage, chưa kiểm tra reload tài khoản. |
| L2 | PASS giữ group, FAIL ảnh WebGL2 | [Trước](gl-farm.jpg) hiện farm, [sau](gl-farm-after.jpg) toàn màu xanh nhạt khoảng 3,3 giây sau đổi về Trung. Không có frame sau để kết luận tạm thời hay kéo dài. [WebGPU](gpu-farm-after.jpg) bình thường. Trong extra.json, bảy ID group gốc giống nhau từ farm Trung → Thấp → Trung, camera vẫn 3 m. Không đo số lần React render. |
| H2 | PASS trong phạm vi thử | drive.jpg, drive-muscle.jpg, retained-outside.jpg. bridge remotes tạo xe QA trong city, hai vòng car/car/jeep/muscle/car với paint 1–5. [Đỏ](gl-car1.jpg) → [cam](gl-car2.jpg). Không lỗi dispose. Không ép race compile. |
| H3 | NOT-TESTABLE đầy đủ | Có tải traffic và rời city sang farm ở cả hai backend, không cảnh báo NPC fallback hay dispose. HanoiAmbient dùng VEHICLE_URLS cố định. Chưa ép đổi urls/gl trên cùng hook lúc compile. |

## Console

JSON lưu nguyên văn thông báo duy nhất và số lần. Các trang extra có 10 error và 2 warning mỗi backend. Không có pageerror, WebGPU validation, disposed resource, Shared depth texture, instanceColor hay RenderObject.

- Nhóm đã có trong báo cáo 18/12 gồm hydration SVG lệch chữ số thập phân và cập nhật AssetProgress trong render. City khô và mưa đều gặp StreetTreePart, HanoiPropsLayer, GlbVehicle, LandmarkModel. Bật mưa từ khô thêm Raincoat. Lượt extra còn có Raincoat, BarkMesh, NpcModel, CardsMesh, Fireflies. Mỗi mục một lần trên trang tương ứng. Chưa xác nhận từng component với HEAD sạch.
- Warning chung là THREE.Clock deprecated. WebGPU báo powerPreference bị bỏ qua trên Windows, WebGL2 báo fallback vì tắt WebGPU. Trang xe thêm PCFSoftShadowMap chuyển sang PCFShadowMap. Không đủ đối chứng quy warning nào cho diff mới.

