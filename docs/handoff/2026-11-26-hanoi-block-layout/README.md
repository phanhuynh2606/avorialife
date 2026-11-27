# Hồ sơ bàn giao quy hoạch ô phố Hoàn Kiếm (A0–A5 + Dọn prop miệng ngõ)

- **Ngày:** 2026-11-26
- **Kế hoạch gốc:** [`docs/superpowers/plans/2026-11-26-hanoi-block-layout.md`](../../superpowers/plans/2026-11-26-hanoi-block-layout.md)
- **Phương án đã được PO phê duyệt & triển khai:**
  - **Ô mẫu 1 — Tràng Thi (`HK-031`):** **T1** — Bỏ duy nhất lô `#1302`, nắn thẳng `-20005`, thêm nhánh nội sân `-20006`, dịch 4 căn `-22300..-22303` thành dãy chữ L quay cửa vào sân chung (`212,3 m²` gồm thềm cửa).
  - **Ô mẫu 2 — Khu phía Bắc (`HK-003`):** **B2** — Ngõ thông Phố Hàng Gai ↔ Phố Hàng Đào, giữ nguyên **`0,00 m`** tim đường đổi (`-23015` và `-27026`), mở sân đệm góc khuỷu (`129,0 m²` gồm thềm cửa) nối 5 căn (`#213, -24039, -24038, -24037, -24036`).
  - **Lớp bảo vệ:** Giữ nguyên 100% khối mái vàng `#214` (685 m²), `#212` (735 m²) và toàn bộ khối `big` chưa xác minh công năng.
  - **Bổ sung vỉa hè:** Lọc prop/biển khỏi miệng ngõ `ngo`/`ngach` và dịch cột đèn/cột điện/bàn ghế lên gọn trên vỉa hè cạnh miệng ngõ.

## Đối chiếu OpenStreetMap và Overture

[Rà ngõ toàn bản đồ](./ngo-toan-ban-do.md) ghi các đường khôi phục từ lịch sử và các đoạn OSM được bổ sung ở cả các khu đã làm.

Đợt đối chiếu dữ liệu ngày 2026-11-27 có [bản đồ chồng lớp 41 ô](./osm-overture-doi-chieu.html) và [bảng kết quả theo ô](./osm-overture-41-o.csv). Nguồn là mặt bằng nhà Overture Buildings bản 2026-11-18.0 và đường OpenStreetMap, quy đổi sang tọa độ lab bằng cùng phép chiếu với `hanoiToGeo`. Kết quả khoanh những đoạn tim chưa khớp để rà tại chỗ. Ba nhà #315, #316, #323 của HK-005 chưa có tuyến ngõ tham chiếu gần có thể dùng để xác nhận cửa.

**HK-037 / HK-038, Ngõ 39 Phố Tràng Tiền.** Thêm đoạn lát #−23023 dài 77,8 m, rộng 2 m theo [OSM way 1533766155](https://www.openstreetmap.org/way/1533766155). Tuyến nối phố Tràng Tiền #665, giao lối #503 và kết thúc ở đường bao lab #−20001. Chỉ cắt dải lát khỏi vườn sinh tự động. Kiểm tra `walk.clear` qua từng đoạn và so sánh toàn bộ mặt bằng nhà trước/sau. Ba mép mái tham chiếu chạm nhẹ dải 2 m, tim đường OSM nằm ngoài các mặt bằng mái đó. Hiện chưa xác nhận bề rộng thực địa.

## Hệ tọa độ của `proposal.geojson`

`proposal.geojson` dùng **tọa độ phẳng local theo mét `[X, Z]`**, khớp trực tiếp `apps/web/public/maps/hanoi-preview.json` (`+X` hướng Đông, `+Z` hướng Nam, chiều cao 3D lưu ở thuộc tính `heightM`). Đây là artifact trao đổi nội bộ, không phải WGS84 và không thêm schema sản phẩm.

## Danh mục tệp

### 1. Mặt bằng duyệt (A2) & Sau triển khai tắt mái (A4)
- [decision.md](./decision.md) — Tóm tắt hiện trạng, đánh đổi và quyết định duyệt
- [proposal.geojson](./proposal.geojson) — Hình học đề xuất đầy đủ (42 features)
- [trang-thi-plan.svg](./trang-thi-plan.svg) — Mặt bằng A2 Sân Tràng Thi (Hiện trạng vs Đề xuất, ẩn mái, lớp tim đường)
- [north-plan.svg](./north-plan.svg) — Mặt bằng A2 Khu phía Bắc (Hiện trạng vs B1/B2, ẩn mái, lớp tim đường)
- [a4-trang-thi-no-roof.svg](./a4-trang-thi-no-roof.svg) — Mặt bằng tắt mái sau triển khai Tràng Thi (Baseline vs Candidate)
- [a4-north-no-roof.svg](./a4-north-no-roof.svg) — Mặt bằng tắt mái sau triển khai Khu phía Bắc (Baseline vs Candidate)

### 2. Rà toàn bản đồ 20 khu 1A–5D (A5)
- [blocks.csv](./blocks.csv) — Bảng 41 ô phố thật (`7` đã sửa và kiểm chứng hình học, `8` giữ tốt, `6` mặt nước/công viên, `1` khối bảo vệ, `19` còn điểm cần xác minh, gồm các ô đã mở một phần lối).
- [full-map-diff.svg](./full-map-diff.svg) — Bản đồ rà soát và diff toàn khu ở mốc hai ô mẫu.
- [hk-025-le-lai-plan.svg](./hk-025-le-lai-plan.svg) — Mặt bằng tắt mái trước và sau tại Ngõ 17 Lê Lai. Thu gọn lô fill #2391 từ 47,83 xuống 22,11 m² trong footprint cũ. Ngách `-27110` dài 4,34 m, rộng 2 m, nối ngõ #757 tới nhà #493 qua thềm 1,29 m². Footprint và chiều cao của #493 giữ nguyên, cạnh cửa được chọn về phía ngách.
- [landscape-paths.md](./landscape-paths.md) — Đối chiếu theo ID 16 tuyến `path` ngoài mạng tim phố ở ngưỡng 0,07 m, kèm tọa độ, khoảng hở và kết quả kiểm tra đi dọc.

Cụm Cầu Gỗ–Đinh Liệt gồm HK-004 đến HK-007 có **7 ngách rộng 2 m phục vụ 10 nhà phía sau**. Ngõ thông `-21003` dài 70,10 m, rộng 3 m, vẫn nối Hàng Đào với Đinh Liệt. Ngách `-27111` tách từ ngõ thông tới nhà #279. Nhánh `-27112` từ Nguyễn Hữu Huân tới #409. Ba lô fill #1948, #2000 và #2001 được thu gọn trong ranh cũ và vẫn có lối vào. [Mặt bằng cụm](./cum-cau-go-dinh-liet.svg) · [HK-004](./images/hk-004-cau-go.jpg) · [HK-005](./images/hk-005-dinh-liet.jpg) · [HK-006 và HK-007](./images/hk-006-007-nguyen-huu-huan.jpg)

Ở HK-005, #314, #319, #320 và #322 dùng chung ngách `-27117` dài 41,39 m, bẻ nhẹ giữa các lô để tới #314. #371 nối trực tiếp với Ngõ 27 Cầu Gỗ. #274, #313 và #467 có thể dùng ba nhánh ngắn về đường ven khu qua đất trống. HK-005 còn #315, #316 và #323 thiếu bề rộng 2 m ở các hướng cửa khảo sát và cần xác minh ranh.

Ở lần mở cửa #493, đối chiếu trước và sau cho thấy 816 tuyến cũ, các nhà khác, lớp xanh, mặt nước, lô dịch vụ và lớp lát cũ trùng khớp. Nhánh mới và hai đoạn tới cửa #493 và #2391 đều đạt `walk.clear`. Hành lang 2 m có khoảng hở ít nhất 0,62 m tới footprint, lớp xanh, mặt nước và lô rào trong bản đồ đã ghép. Kiểm tra toàn cảnh bằng bản xuất `planHanoiPreview` và Shapely 2.2.0.

Trong ảnh 3D HK-025, ngách mới là đoạn lát ngắn rẽ từ ngõ chính vào cửa nhà nâu #493, ngay bên phải căn mái đỏ #2391. Ảnh HK-024 chụp ô phố liền kề trên Lý Thái Tổ. [Ngách mới ở Lê Lai](./images/hk-025-le-lai-oblique.jpg) · [Ô HK-024](./images/hk-024-kept-good.jpg)

Mặt tiền Cung Giải Trí trong lab quay ra Lý Thái Tổ #612. Bỏ lô fill #2155 và thu lô #2296 về trong ranh cũ để mở tầm nhìn hết bề ngang 22 m từ phố. Sân lát nối vỉa hè với cửa và cả bảy đoạn kiểm tra từ mặt tiền tới tim phố đều thông. [Ảnh chính diện từ phố](./images/cung-giai-tri-mat-tien.jpg)

Ở Ngõ 17 Lê Lai, ngách thông `-23021` dài 113 m, rộng 2 m, nối ngõ #757 với đường đi bộ #269 phía bắc. Nhánh `-23022` dài 17,82 m, rộng 2 m, tới sân sau #493 khoảng 23,57 m². Đầu phía đông kết thúc ở sân vì khe đi tiếp giữa các footprint bảo vệ quá hẹp. Ngõ #757 giữ bề rộng 3 m và lối ngắn `-27110` vẫn tới cửa trước #493. Kiểm tra `walk.clear` trên tim và kiểm tra polygon đủ bề rộng cho cả bốn tuyến đều đạt. [Mặt bằng mạng ngõ](./hk-025-le-lai-network.svg) · [Ảnh mạng ngõ trong lab](./images/hk-025-le-lai-network.jpg)

Ảnh 3D ban ngày của HK-025 lấy từ `[409,36,42]` nhìn `[397,1,19]`. Tám ô `kept_good` có ảnh nhìn từ trên cao hướng vào tâm `boundsXZ`. Camera theo cùng công thức `[x+0,24h, h, z+0,48h]`, với `h = 25 + 1,22 × cạnh hộp bao dài nhất`. Các tệp ảnh đo được 1313 × 875 px. [HK-025](./images/hk-025-le-lai-oblique.jpg) · [HK-002](./images/hk-002-kept-good.jpg) · [HK-009](./images/hk-009-kept-good.jpg) · [HK-012](./images/hk-012-kept-good.jpg) · [HK-013](./images/hk-013-kept-good.jpg) · [HK-017](./images/hk-017-kept-good.jpg) · [HK-021](./images/hk-021-kept-good.jpg) · [HK-024](./images/hk-024-kept-good.jpg) · [HK-033](./images/hk-033-kept-good.jpg)

Ở lần mở cửa #493, generator chạy hai lần cho cùng SHA-256 `B48E4C73612962FB9F528BBD456C8F9E5D4316B92D2D73D37DA61CE183B0F6E4`. Lệnh `pnpm exec vitest run hanoi --testTimeout 15000` đạt 127/127, unittest import OSM đạt 5/5, build game-client cùng các gói phụ thuộc, typecheck và build web đều thành công. Lệnh lint web chạy thành công với script hiện tại chỉ trả mã 0.

### 3. Bằng chứng 3D, tầm mắt miệng ngõ & log đi thử WASD
- **Video hai ô mẫu:** [Tràng Thi T1, 20,9 giây](./a4-wasd-trang-thi.webm) đi từ phố qua Ngõ 7 và sân chữ L tới cửa nhà #-22303. [Khu phía Bắc B2, 22,3 giây](./a4-wasd-khu-phia-bac.webm) đi từ Hàng Gai qua sân khuỷu và cửa #213, rồi ra Hàng Đào. [Log video](./a4-wasd-video-log.json) ghi 8 điểm mỗi tuyến với sai số tối đa 0,097 m. Chrome chạy bước mô phỏng cố định, ghi 1050 × 700 ở 10 fps. Nhân vật di chuyển bằng phím W trong suốt mỗi lượt, với camera được căn hướng theo đoạn.
- **Tràng Thi:** [Góc nghiêng](./images/a4-trangthi-oblique.jpg) · [Thẳng đứng](./images/a4-trangthi-top.jpg) · [Tầm mắt miệng Ngõ 7](./images/after-props-trangthi-mouth.jpg) · [Cổ chai vào sân](./images/a4-trangthi-throat-eye.jpg) · [Trong sân nhìn dãy chữ L](./images/a4-trangthi-court-eye.jpg)
- **Khu phía Bắc:** [Góc nghiêng](./images/a4-north-oblique.jpg) · [Thẳng đứng](./images/a4-north-top.jpg) · [Tầm mắt miệng Hàng Gai](./images/after-props-hanggai-mouth.jpg) · [Sân khuỷu & cửa #213](./images/a4-north-elbow-eye.jpg) · [Tầm mắt miệng Hàng Đào](./images/after-props-hangdao-mouth.jpg)
- **Log & Số liệu:** [self-check.json](./self-check.json) · [a4-camera-manifest.json](./a4-camera-manifest.json) · [a4-perf-stats.json](./a4-perf-stats.json) · [a4-wasd-log.json](./a4-wasd-log.json)

## R5 · Ngân sách tam giác

Đo lại trên bản lab sau các đợt chỉnh ngõ, đợi cảnh tải đủ rồi dùng cùng camera A4 và viewport 1050 × 700 cho cặp trước/sau. Mặt tiền nhà thường dùng shader cho cửa và cửa sổ. Góc tổng quan giảm chi tiết nhỏ ở mẫu nhà lặp và đồ vỉa hè. Góc đi bộ chia bó vỉa thành ô để cắt phần ngoài khung hình. Mặt bằng và tuyến đi bộ giữ nguyên.

| Góc máy | Chỉ số R5 | Trước | Sau | Ngưỡng |
| --- | --- | ---: | ---: | ---: |
| Toàn cảnh | Tam giác trong scene | 2.172.236 | 1.100.110 | 1.200.000 |
| Miệng Ngõ 7 Tràng Thi | Tam giác mỗi khung | 667.535 | 535.879 | 600.000 |

Ở góc toàn cảnh, draw calls giảm 739 xuống 697. Tại miệng Ngõ 7, draw calls tăng 213 lên 214 khi chia bó vỉa, trung vị thời gian gọi render và chờ hàng đợi WebGPU từ 24,2 xuống 14,1 ms. Hai góc nhìn nghiêng có ít tam giác hơn và thời gian đo lần lượt cao hơn 4,9 ms ở Tràng Thi và 0,9 ms ở khu phía Bắc. Đây là các phép đo camera cố định trên một máy. [Số đo năm góc](./r5-perf-stats.json) · [Ảnh so sánh](./images/r5-truoc-sau.jpg)

Đã thử đường dự phòng WebGL2 ở góc toàn cảnh và miệng Ngõ 7 Tràng Thi, renderer tải và vẽ được cả hai cảnh. Lượt đi bằng phím W trong WebGPU dùng điểm xuất phát có sẵn của Ngõ 7, qua lối vào sân chữ L đến cửa cuối.
