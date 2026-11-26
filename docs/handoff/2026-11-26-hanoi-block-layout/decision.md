# Hồ sơ duyệt mặt bằng A2 — Hai ô mẫu Hoàn Kiếm (Sân Tràng Thi & Khu phía Bắc)

> **Trạng thái:** Đã được PO phê duyệt (**Tràng Thi `T1` + Khu phía Bắc `B2`**, giữ nguyên khối `big`) và triển khai/kiểm chứng hoàn tất A3–A5 + dọn prop miệng ngõ lên vỉa hè.  
> **Thư mục lưu trữ trong repo:** [`docs/handoff/2026-11-26-hanoi-block-layout/`](./README.md)  
> **Đối chứng baseline (A0):** `baseline.json` (lưu local tại `tmp/`) — 815 tuyến đường, `blocked: []` (khớp đúng mốc handoff).

## Liên kết nhanh tệp duyệt

- **Bản vẽ Ô mẫu 1 — Sân Tràng Thi (SVG, ẩn mái, cùng tỷ lệ):** [`trang-thi-plan.svg`](./trang-thi-plan.svg)
- **Bản vẽ Ô mẫu 2 — Khu phía Bắc (SVG, ẩn mái, cùng tỷ lệ):** [`north-plan.svg`](./north-plan.svg)
- **Hình học đề xuất (GeoJSON tọa độ local mét `[X, Z]`):** [`proposal.geojson`](./proposal.geojson) (xem quy ước tọa độ tại [`README.md`](./README.md))
- **Kết quả tự kiểm hình học A2.6:** [`self-check.json`](./self-check.json)

---

## 1. Ô mẫu 1 — Sân Tràng Thi (quanh `X −165, Z 232`)

### Hiện trạng & Vấn đề gốc (A1)
- **Ranh ô phố thật:** Bắc giáp **Phố Tràng Thi** (`680`), Đông giáp **Phố Quang Trung** (`601`, ngăn bởi khối `#152`), Tây giáp **Đường ven khu** (`-20001`), Nam giáp khối lớn `#47`, `#48`, `#103`.
- **Mạng ngõ hiện hữu:** Ngõ 7 Tràng Thi (`766`), Ngách 1 / Ngõ 7 (`-20004`), Ngõ Tây (`-21009`) và Ngõ xuyên sân Tràng Thi (`-20005`, dài `55,34 m`, nối từ `(-145.39, 227.88)` trên Ngõ 7 sang `(-191.02, 226.98)` trên `-21009`).
- **Vì sao hiện trạng khó đọc khi ẩn mái:**
  1. Tuyến `-20005` gập khúc chữ V gắt xuống `(-176.7, 240.3)`, xẻ đôi vùng đất giữa khối thành nhiều mảng cỏ tam giác vụn (`-22106, -22111, -22116, -22110`).
  2. Căn `#1302` (`61,7 m²`, cao `12,99 m` / 4 tầng — lớn và cao nhất cụm nội khu) đứng chắn ngay cổ chai mở vào sân.
  3. Bốn căn `-22300, -22301, -22302, -22303` (~36 m² mỗi căn) xoay 45° đứng rải rác hai bên chữ V, không tạo thành nhóm nhà quay quanh một sân chung.

### Phương án đề xuất (Sân lệch bên 201,3 m² + Dãy nhà chữ L)
1. **Giữ nguyên 100% lớp bảo vệ & tuyến biên:** Miệng Ngõ 7 (`766`), Ngách `-20004`, Ngõ Tây `-21009`, Nhà Bà Tư (`(-159.03, 199.72)`), `nha_van_hoa` (`(-138.10, 198.50)`), dãy mặt phố Tràng Thi (`914–924`), dãy nhà dọc Ngõ 7 (`-229000..-227901`, `1310`, `1288`, `1314`, `1315`) và các khối lớn `#47, #48, #103, #152`.
2. **Nắn thẳng tuyến xuyên sân `-20005` (`55,34 m → 39,55 m`, rộng `3 m`):** Chạy thẳng dọc mép Bắc sân (song song lưng `1314–1315`) từ `(-146.91, 232.81)` trên Ngõ 7 sang `(-184.81, 221.50)` trên `-21009` — vẫn nối thông hoàn toàn sang đầu kia của ngõ xuyên sân, khoảng hở hành lang `r = 1,75 m` sạch 100%.
3. **Khoanh sân chung Tràng Thi lệch phía Nam (`201,3 m²`, kích thước `16,5 × 12,2 m`):** Gom toàn bộ khoảng đất trống về một sân lát liền mạch không bị đường xẻ đôi, kèm **nhánh đi bộ nội sân (`16,2 m` ở T1 / `22,7 m` ở T2, rộng `2 m`)** nằm trong mặt lát để mọi cửa chữ L cách tim lối đi đúng `2,95–2,97 m`.
4. **Dịch 4 lô fill thực thành dãy chữ L quay cửa trực tiếp vào sân:**
   - **Cạnh Đông (cửa quay Tây vào sân):** `#-22300` (`35,8 m²`, 2 tầng) và `#-22302` (`35,7 m²`, 2 tầng).
   - **Cạnh Nam (cửa quay Bắc vào sân):** `#-22303` (`35,8 m²`, 3 tầng) và `#-22301` (`35,8 m²`, 2 tầng).
   - **Chênh lệch tim đường đo bằng Shapely (dung sai 0,35 m):** Nắn/thêm thực `52,03 m`, bỏ thực `51,53 m`, giữ nguyên `212,71 m`.

### So sánh hai lựa chọn đối với lô `#1302` (Tràng Thi)

| Tiêu chí | **Phương án T1 (Đề xuất chính): Bỏ `#1302`** | **Phương án T2 (Biến thể): Dịch `#1302`** |
|---|---|---|
| Lô dịch | 4 căn (`-22300, -22301, -22302, -22303`) | 5 căn (`-22300..-22303` + `1302` về góc Tây-Nam chữ L) |
| Lô bỏ | **1 căn (`#1302`, 61,7 m², 4 tầng)** | **0 căn** |
| Diện tích sân lát hữu dụng | **201,3 m²** + góc vườn Tây-Nam mở thoáng ra ngõ Tây | **201,3 m²** (nhưng góc Tây-Nam bị kín bởi khối `#1302`) |
| Nhịp chiều cao cụm sân | Đồng bộ 2–3 tầng (`6,2–8,8 m`, đúng tinh thần R2) | Khối `#1302` (`12,99 m`, 4 tầng) trội cao hơn 4 căn còn lại |
| Độ dài nhánh nội sân | `16,2 m` | `22,7 m` (+6,5 m về Tây để nối cửa `#1302`) |

---

## 2. Ô mẫu 2 — Khu phía Bắc (quanh `X 2, Z −458`)

### Hiện trạng, Ranh ô thật & Xác minh khối mái vàng (A1)
- **Ranh ô phố thật (`6.805,3 m²`):** Nam giáp **Phố Hàng Gai** (`595`), Đông giáp **Phố Hàng Đào** (`645–647`), Tây giáp **Phố Lương Văn Can** (`624, 648`), Bắc giáp **Đường ven khu Hoàn Kiếm** (`-20001`).
- **Xác minh "khối mái vàng" từ ảnh camera `[50, 75, -400] → [2, 0, -458]` (`after-north.jpg`):**
  - Trong lòng ô thật gồm **2 footprint lớn `big=True` (tường vàng `style=0`, mái xám kèm tum vàng)** chưa xác minh công năng thực tế: **`#214` (`685,1 m²`)** ở phía Tây-Nam lòng ô và **`#212` (`734,9 m²`)** chạy ngang nửa Bắc lòng ô.
  - Theo đúng yêu cầu: **GIỮ NGUYÊN 100% footprint `#214` và `#212` trong lớp bảo vệ**, không cắt hoặc chia lô đè lên.
  - Hai khối lớn khác giao khung tìm kiếm (`#155`: 992 m² phía Tây Lương Văn Can; `#280`: 709 m² phía Đông Hàng Đào) và hai ngách baseline mới (`-27015`, `-27016`) đều nằm **ngoài ranh ô phố này** — giữ nguyên không đụng.
- **Đánh giá các cạnh mở miệng ngõ:**
  - **Cạnh Nam (Phố Hàng Gai):** Khe giữa `#2151` và `#1050` (`MOUTH_PROT`) tại vị trí lô `#1049` (`X = 0.90, Z = -453.56`) là **miệng ngõ hợp lệ duy nhất** đi thẳng theo chiều sâu lõi mà không cắt `#214` hay đụng `MOUTH_PROT` (`#1050–1052`).
  - **Cạnh Đông (Phố Hàng Đào):** Vị trí lô `#1115` (`X = 25.57, Z = -498.11`) mở được miệng thông sang Hàng Đào, cách lô dịch vụ `cho_troi` (`(31.5, -492), r = 4 m`) đúng **`8,51 m`** (an toàn, > `5,5 m`).
  - **Cạnh Tây (Phố Lương Văn Can) & Cạnh Bắc (Đường ven khu):** **LOẠI** — bị chặn kín hoàn toàn bởi `#214` (685 m²), `#212` (735 m²) và `#211` (151 m²).
- **Ngoại lệ ghi nhận:** Nhà OSM phía sau `#210` (`20,7 m²`, kẹt giữa `#211` và `#212` ở rìa Bắc) chưa có lối tiếp cận hợp lệ nếu không cắt `#212` → giữ nguyên chờ xác minh ranh `#212`.

### So sánh hai lựa chọn: Ngõ cụt (B1) vs Ngõ thông (B2)

| Tiêu chí | **Phương án B1: Ngõ cụt tới sân cuối** | **Phương án B2 (Đề xuất chính): Ngõ thông Hàng Gai ↔ Hàng Đào** |
|---|---|---|
| Miệng ngõ trên phố | **1 miệng** trên Phố Hàng Gai (`#1049`) | **2 miệng**: Phố Hàng Gai (`#1049`) + Phố Hàng Đào (`#1115`) |
| Tác động mặt phố | **Khôi phục nhà mặt phố `#1115` (`75,9 m²`)** → Phố Hàng Đào liền mạch | Giữ bỏ 2 lô mặt phố (`#1049` và `#1115`) |
| Đường (Shapely diff vs baseline) | Giữ `43,24 m` (`-23015` trục + `-27026`), **bỏ `27,33 m`** nhánh Đông, thêm `0 m` | **Giữ nguyên 100% tim** (`70,58 m`: `-23015` + `-27026`), thêm `0 m`, bỏ `0 m` |
| Sân chung trong ngõ | **Sân cuối `108,3 m²`** trước cửa `#213` và `-24038` | **Sân đệm góc khuỷu `114,8 m²`** nối `#213`, `-24038`, `-24037` |
| Nhà phục vụ trong ngõ | **3 căn:** `#213`, `#-24038`, `#-24039` | **5 căn:** `#213`, `#-24039`, `#-24038`, `#-24037`, `#-24036` |
| Nhà bị bỏ / thay đổi | Bỏ `#-24036` và `#-24037` (vì chồng `23,3 m²` mỗi căn lên `#1115` khi khôi phục) | 0 căn nội bộ bị bỏ |
| An toàn lớp bảo vệ | Không chạm `#214`, `#212`, `MOUTH_PROT`, `cho_troi` | Không chạm `#214`, `#212`, `MOUTH_PROT`; cách `cho_troi` `8,51 m` |
| Trải nghiệm đi bộ | Ngõ cụt phố cổ yên tĩnh kết thúc ở sân cuối | Đi xuyên trực tiếp từ Phố Hàng Gai sang Phố Hàng Đào |

---

## 3. Ranh & Tài liệu cần xác nhận

1. **Công năng khối `#214` (685 m²) và `#212` (735 m²)** trong ô phía Bắc (và `#47`, `#152` ở Tràng Thi): hiện chỉ có cờ `big=True` theo ngưỡng diện tích OSM (`≥ 450 m²`). Toàn bộ giữ nguyên ở lớp bảo vệ cho tới khi PO xác nhận công năng hoặc cho phép chia lô.
2. **Tài liệu Notion đã kiểm tra (A0):** Đã kết nối Notion MCP; tìm thấy trang `29 — Quy trình làm đồ họa 3D` (`unverified`) và `Hoàn Kiếm 3D — Nâng cấp công trình biểu tượng` (`unverified`), chưa có trang spec đã duyệt riêng về quy hoạch ngõ nội khối ngoài `docs/superpowers/specs/2026-11-26-hanoi-ngo-quy-hoach-design.md` và `docs/superpowers/plans/2026-11-26-hanoi-block-layout.md`. Không chặn quyết định mặt bằng A2 vì toàn bộ vùng bảo vệ đã được giữ nguyên.

---

## 4. Quyết định cần chủ dự án duyệt để chạy tiếp A3–A5

1. **Ô Tràng Thi:** Chọn **T1 (Bỏ `#1302`, dịch 4 căn `-22300..-22303` thành chữ L 2+2, sân 201,3 m² + góc vườn thoáng — đề xuất chính)** hay **T2 (Giữ & dịch `#1302` về góc Tây-Nam chữ L, 0 căn mất)**?
2. **Ô phía Bắc:** Chọn **B2 (Ngõ thông Hàng Gai ↔ Hàng Đào, giữ nguyên tim `-23015` + sân khuỷu `114,8 m²`, phục vụ 5 căn — đề xuất chính)** hay **B1 (Ngõ cụt từ Hàng Gai tới sân cuối `108,3 m²`, khôi phục mặt phố Hàng Đào `#1115`, bỏ `-24036/-24037`, phục vụ 3 căn)**?
3. **Xác nhận giữ nguyên ranh khối mái vàng `#214`, `#212`** (và các khối `big` chưa xác minh khác) khi mở rộng A5 sang toàn bản đồ.
