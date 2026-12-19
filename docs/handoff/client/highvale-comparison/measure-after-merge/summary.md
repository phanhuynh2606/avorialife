# Đo sau merge e183ff80 · 20/12/2026

So với [lượt trước](../measure-before-commit/summary.md) ở 1cd8dd2e kèm diff sau đó commit thành b0e5f152. cffeac3a là tổ tiên chung, không có phép đo riêng. Next dev local 127.0.0.1:3198, Playwright Python Chrome 160.0.8195.45 headless, 1280×720 DPR 1, 12h VN cố định, WebGL2 tắt navigator.gpu. City Trung tại 508.75,290, thêm rain=1 cho mưa. Sau warmup và 9 giây có draw, lấy 250 khoảng rAF, P95 nearest rank. Camera [713.75,2.845,821.366], DPR renderer 1.093. Mỗi ô ghi trước → sau.

| Cảnh | TB/P95 ms | Draw | Tam giác | Geo/tex | Heap MiB | E/W |
|---|---|---|---|---|---|---|
| [GPU khô](gpu-dry.json) | 16.040/18 → 16.220/27 | 451 → 451 | 1075931 → 1067669 | 623/104 → 1232/137 | 111.69 → 120.05 | 6/2 → 6/2 |
| [GPU mưa](gpu-rain.json) | 16.044/18 → 16.040/18 | 434 → 455 | 876472 → 1074321 | 627/104 → 1245/137 | 106.34 → 137.38 | 5/2 → 6/2 |
| [GL khô](gl-dry.json) | 16.040/18 → 16.144/20 | 451 → 432 | 1078048 → 859496 | 622/104 → 1238/137 | 118.94 → 146.72 | 6/2 → 6/2 |
| [GL mưa](gl-rain.json) | 16.040/18 → 19.416/35 | 435 → 435 | 877817 → 868934 | 626/104 → 1230/137 | 121.80 → 132.14 | 5/2 → 6/2 |

**Cần theo dõi WebGL2 mưa và tài nguyên city.** Geometry gần gấp đôi, thêm 33 texture. Có thay đổi precompile ngoài tầm nhìn ở SceneWarmup và use-precompiled, chưa cô lập nguyên nhân. Mỗi cảnh đo một lượt, NPC không khóa seed, draw và heap là snapshot. Probe chỉ gắn trong bộ nhớ trình duyệt. Lượt phụ *-control.json dùng Three DevTools, đợi 9 giây sau draw >100 thay vì hết warmup, không gộp vào bảng. GL mưa lượt phụ 26.624/59 ms, DPR giảm 0.983.

## Kiểm tra merge

- [Khô](gpu-dry.jpg), [mưa](gl-rain.jpg) và *-other.jpg tại 701.1667,956.1067 có mảng mặt đường. Asphalt và patchedAsphalt cùng colorNode, 256 px, roughness 0.92 → 0.38, màu ffffff → d6e0e7.
- Camera chẩn đoán thấy [vân tường](gpu-detail-wall2.jpg) và [bụi cây tách lẻ](gl-detail-median.jpg), plan 110 bụi. Có 504 đỉnh mặt tiền từ ba tầng mang cờ ban công, ảnh chưa tách rõ bóng dưới ban công.
- City → farm → city có 147 → 0 → 147 ghế. Cả hai backend khớp 12/12 batch có vị trí, 25 mesh, 215 instance dự kiến. [Chi tiết](gpu-detail.json) có 29 nhà ống, 22 nhà kit và 164 props. Không xác nhận được ki-ốt qua PropBatch vì plan.salon rỗng. Lô 726 đã thuộc NPC_HOUSE_LOT_IDS từ trước, isNhaOngLot loại ra, HanoiLandmarks.tsx dòng 430 dựng NPC_EXTERIORS.
- [Xe phượt](gpu-dry-bike.jpg) dùng eyeHeight 1.6, h1 1.65 ở góc thứ nhất. Sau di chuyển trong vườn, Trung → Thấp → Trung giữ x/z 19.5545/21 GPU và 19.577/21 GL. +6s cả hai vẽ 212 draws. GL còn loading ở lượt đầu, [lượt lặp](gl-detail.json) hết loading ở +6s và +10s với 231 draws.
- Cabin /lab/vehicles?strada=1&drive=1&id=car, 3 vòng jeep → muscle → car, V hai lần mỗi xe, ép GC cùng camera. [GPU](gpu-car.json) trước 30.65 → 34.06 → 34.56 → 34.75 MiB, sau 28.53 → 31.24 → 31.69 → 31.96, geo/tex 62/17 → 125/21 giữ từ vòng 1. [GL](gl-car.json) trước 31.63 → 35.29 → 35.78 → 36.02, sau 29.53 → 32.61 → 33.50 → 33.72, 58/17 → 121/21 → 121/22 → 121/22. Chưa kết luận leak.
- E/W khô tính cả bật mưa. Còn hydration SVG, AssetProgress trong render (PropBatch thay HanoiPropsLayer, mưa có Raincoat), THREE.Clock, powerPreference hoặc fallback, PCFSoftShadowMap trên trang xe (0/3). Không thấy pageerror, GPU validation, disposed resource, RenderObject, instanceColor, Shared depth texture hay solidMat.
