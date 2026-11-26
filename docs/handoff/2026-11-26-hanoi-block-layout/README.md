# Hồ sơ bàn giao quy hoạch ô phố Hoàn Kiếm (A0–A5 + Dọn prop miệng ngõ)

- **Ngày:** 2026-11-26
- **Kế hoạch gốc:** [`docs/superpowers/plans/2026-11-26-hanoi-block-layout.md`](../../superpowers/plans/2026-11-26-hanoi-block-layout.md)
- **Phương án đã được PO phê duyệt & triển khai:**
  - **Ô mẫu 1 — Tràng Thi (`HK-031`):** **T1** — Bỏ duy nhất lô `#1302`, nắn thẳng `-20005`, thêm nhánh nội sân `-20006`, dịch 4 căn `-22300..-22303` thành dãy chữ L quay cửa vào sân chung (`212,3 m²` gồm thềm cửa).
  - **Ô mẫu 2 — Khu phía Bắc (`HK-003`):** **B2** — Ngõ thông Phố Hàng Gai ↔ Phố Hàng Đào, giữ nguyên **`0,00 m`** tim đường đổi (`-23015` và `-27026`), mở sân đệm góc khuỷu (`129,0 m²` gồm thềm cửa) nối 5 căn (`#213, -24039, -24038, -24037, -24036`).
  - **Lớp bảo vệ:** Giữ nguyên 100% khối mái vàng `#214` (685 m²), `#212` (735 m²) và toàn bộ khối `big` chưa xác minh công năng.
  - **Bổ sung vỉa hè:** Lọc prop/biển khỏi miệng ngõ `ngo`/`ngach` và dịch cột đèn/cột điện/bàn ghế lên gọn trên vỉa hè cạnh miệng ngõ.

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
- [blocks.csv](./blocks.csv) — Bảng 41 ô phố thật (`2` đã sửa & kiểm chứng, `8` giữ tốt, `6` mặt nước/công viên, `1` khối bảo vệ, `24` giữ nguyên chờ xác minh ranh)
- [full-map-diff.svg](./full-map-diff.svg) — Bản đồ rà soát & diff toàn khu

### 3. Bằng chứng 3D, tầm mắt miệng ngõ & log đi thử WASD
- **Tràng Thi:** [Góc nghiêng](./images/a4-trangthi-oblique.jpg) · [Thẳng đứng](./images/a4-trangthi-top.jpg) · [Tầm mắt miệng Ngõ 7](./images/after-props-trangthi-mouth.jpg) · [Cổ chai vào sân](./images/a4-trangthi-throat-eye.jpg) · [Trong sân nhìn dãy chữ L](./images/a4-trangthi-court-eye.jpg)
- **Khu phía Bắc:** [Góc nghiêng](./images/a4-north-oblique.jpg) · [Thẳng đứng](./images/a4-north-top.jpg) · [Tầm mắt miệng Hàng Gai](./images/after-props-hanggai-mouth.jpg) · [Sân khuỷu & cửa #213](./images/a4-north-elbow-eye.jpg) · [Tầm mắt miệng Hàng Đào](./images/after-props-hangdao-mouth.jpg)
- **Log & Số liệu:** [self-check.json](./self-check.json) · [a4-camera-manifest.json](./a4-camera-manifest.json) · [a4-perf-stats.json](./a4-perf-stats.json) · [a4-wasd-log.json](./a4-wasd-log.json)
