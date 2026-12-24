# Bàn giao theo tính năng

[Phiên hiện tại](../../REPORT.md) · [Mục lục docs](../README.md) · [Đối chiếu 109 task ngày 14/12](qa/2026-12-14-notion-audit.md)

## Chọn nơi lưu

**Có thể tạo nhóm mới.** Bảng dưới đây liệt kê các nhóm đang có. Nếu bạn đang viết hướng dẫn, thiết kế hoặc nhật ký ngày, xem [nơi lưu theo loại tài liệu](../README.md#chọn-nơi-lưu-theo-mục-đích) trước.

| Nhóm        | Nội dung                                                 |
| ----------- | -------------------------------------------------------- |
| `admin/` | [Khảo sát UX Admin 21/12/2026](admin/ux-audit-2026-12-21/README.md) |
| `assets/` | [Chị Ngân](assets/chi-ngan/README.md) · [Người đi bộ Hà Nội](assets/nguoi-di-bo/README.md) · [Chợ Trời và nội thất các tiệm](assets/props-cho/README.md) · [Quầy Pha chế và Rót trà đá](assets/props-nghe/README.md) |
| `city/`     | Phố, địa điểm, cửa hàng, NPC và chỉ đường                |
| `client/`   | Hoạt ảnh, âm thanh, đồ họa, giao diện chung và hiệu năng |
| `gameplay/` | Nghề nghiệp, nông trại, thú cưng và mô phỏng kinh tế     |
| `garden/` | [Trang trí vườn, danh mục và kiểm tra 30 món](garden/trang-tri-2026-12-23/README.md) |
| `mobile/`   | HUD, cảm ứng và điện thoại trong game                    |
| `admin/`    | Biểu mẫu và thao tác quản trị nội bộ |
| `qa/`       | Kiểm thử liên tính năng, Admin, phiên đăng nhập và audit |
| `vehicles/` | Xe người chơi, lên xuống xe và sát hạch                  |
| `archive/`  | Biên bản cũ cần giữ để đối chiếu                         |

### Khi có tính năng mới

1. **Đã có nhóm phù hợp** — Tạo thư mục con theo tính năng. Ví dụ, hồ sơ thử câu cá nằm ở `gameplay/fishing/README.md`.
2. **Chưa có nhóm phù hợp** — Tạo nhóm theo mảng công việc cùng tài liệu đầu tiên. Ví dụ, kiểm thử đồng bộ vùng có thể dùng `realtime/zone-sync/README.md`, còn kiểm tra phân quyền quản trị có thể dùng `admin/rbac/README.md`. Thêm nhóm vào bảng trên, liên kết hồ sơ bên dưới và cập nhật [bản đồ repo](../engineering/STRUCTURE.md).
3. **Liên quan nhiều nhóm** — Đặt bản gốc ở nhóm chịu trách nhiệm chính và liên kết từ các nhóm liên quan. Dùng `qa/` cho đợt kiểm thử xuyên nhiều tính năng.

Ở cấp đầu của `docs/handoff/`, giữ mục lục và các thư mục nhóm. Lưu ảnh, log đã loại dữ liệu nhạy cảm và tệp đo cạnh tài liệu của tính năng. Các đường dẫn ví dụ chỉ tạo khi cần dùng.

## Giao diện và mobile

- [Biểu mẫu cấu hình Admin](admin/config-forms/README.md) · [Ví và lịch sử giao dịch](admin/wallet/README.md)

- [Production 21/12 · Ba ca nghề, Crab, đèn giao thông và âm thanh](qa/prod-2026-12-21/README.md)
- [QA-001 · Vòng chơi và tải local 100–1.000 CCU](qa/load-2026-12-21/README.md)
- [Highvale T9 · Đo production và kiểm tra xe trên local](qa/highvale-t9-2026-12-21/README.md)
- [Dựng sẵn phố trên Intel Gen-9 ngày 21/12](qa/igpu-preload-2026-12-21/README.md)

- [Phác thảo HUD](mobile/mob-01/README.md) · [Cảm ứng](mobile/mob-02/README.md) · [Nút hành động](mobile/mob-03/README.md)
- [HUD bốn góc](mobile/mob-04/README.md) · [Ứng dụng](mobile/mob-05/README.md) · [Hiệu năng](mobile/mob-06/README.md)
- [Tinh thông món ăn và mô phỏng Xu/giờ](gameplay/dish-mastery/README.md)
- [Nhắc chuyển bộ gõ khi di chuyển bằng WASD](client/movement-ime/README.md)
- [Điện thoại](mobile/phone-qa-1209/README.md) · [Hình nền mở khoá, app Góp ý và nút mic](mobile/phone-upg-10b-2026-12-21/README.md) · [Dropdown](client/select-ui/README.md) · [Chữ trong Crab](gameplay/crab-text/)

## Gameplay

- [Dọn rác và Phát báo](gameplay/outdoor-jobs/README.md)
- [Đầu game](gameplay/early-game/rollout.md) · [Chơi thử tân thủ](gameplay/early-game/choi-thu-2026-12-23.md) · [Cấp 3–12](gameplay/mid-game/README.md) · [Cấp 15–40](gameplay/late-game/README.md) · [Vật nuôi](gameplay/livestock-lifecycle-sim.md) · [Thú cưng](gameplay/pet-qa-1209/README.md) · [Đo 48 ô](../engineering/farm-07-benchmark.md)
- [Shipper](gameplay/shipper-po-1209/README.md) · [Checklist](gameplay/shipper-qa-checklist.md) · [Mô phỏng kinh tế](gameplay/shipper-economy-sim.md) · [Điểm trả khách](gameplay/crab-drop/README.md) · [Mũ](gameplay/shipper-helmet-v2/README.md)
- [Trộm có chiều sâu](gameplay/theft-depth-2026-12-21/README.md) · Nhật ký vườn có nút Tha thứ/Trả đũa, bậc Tai tiếng trên thẻ bạn và thẻ Giúp nhanh ở 1366×768 và 375×667.
- [BXH tuần cá nhân](gameplay/weekly-boards-2026-12-21/README.md) · Tab Nông dân chăm chỉ và Cao thủ Cung Giải Trí trong app Crab, huy hiệu "Top N" trên bảng tên 3D ở 1366×768 và 375×667.
- [Kiểm tra giao diện, nông trại và phố ngày 16/12](qa/review-2026-12-16/README.md) · [Nghiệm thu tám task](qa/review-2026-12-16/README.md#nghiệm-thu-tám-task-trên-main) · [Giao thông theo giờ](qa/review-2026-12-16/README.md#giao-thông-theo-giờ-việt-nam) · [Áo mưa Meshy](qa/review-2026-12-16/README.md#áo-mưa-meshy) · [Nền quán Bà Tư](qa/review-2026-12-16/README.md#nền-quán-bà-tư-và-cung-giải-trí)
- [Chân nhà trên 21 phố và các công trình quanh hồ](qa/review-2026-12-16/README.md#chân-nhà-trên-21-phố-và-các-công-trình-quanh-hồ)
- [Kiểm tra 9 mục hình ảnh và giao diện ngày 15/12](qa/ui-2026-12-15/README.md) và [cửa sổ trên điện thoại](qa/ui-2026-12-15/README.md#kiểm-tra-giao-diện-cảm-ứng)
- [Nhịp chân thú cưng](qa/ui-2026-12-15/README.md#nhịp-chân-thú-cưng) và [bếp củi nhà cấp 1](qa/ui-2026-12-15/README.md#bếp-củi-nhà-cấp-1) ngày 15/12.
- [Rà soát các mảng tháng 12](qa/audit-2026-12/) · [Admin](qa/admin-qa-1209/README.md) · [Khôi phục phiên](qa/session-resume-1209/README.md)

## Thành phố, phương tiện và hình ảnh

- [Đèn giao thông Hà Nội và lỗi Shipper](city/traffic-signals/README.md)

- [Ngân sách công trình Hà Nội](client/landmark-budget-2026-12-20/README.md)
- [Tải vườn và phố ngày 20/12](client/loading-stall-2026-12-20/README.md)
- [Ô phố](city/2026-11-26-hanoi-block-layout/README.md) · [Camera](city/cam-tree/README.md) · [Chỉ đường](city/lane-arrows/README.md) · [Xe NPC](city/npc-cars/README.md) · [Chuyển cảnh](client/scene-stall/README.md) · [Câu cá 3D](client/fishing-3d-2026-12-20/README.md)
- [Sân sát hạch A1 và B trước và sau khi đổi tuyến](vehicles/exam-yard/README.md)
- [STR-07 · Đo hiệu năng xe ở đường thử, phòng trưng bày và phố](vehicles/strada-qa/README.md)
- [Ô phố](city/2026-11-26-hanoi-block-layout/README.md) · [Camera](city/cam-tree/README.md) · [Chỉ đường](city/lane-arrows/README.md) · [Xe NPC](city/npc-cars/README.md) · [Chuyển cảnh](client/scene-stall/README.md) · [Đo lần đi đầu](client/first-move-stutter-2026-12-20/README.md) · [Câu cá 3D](client/fishing-3d-2026-12-20/README.md)
- [Vehicle Lab · PLAN, SPEC và số đo 24 GLB](vehicles/strada-lab.md) · [Vật liệu 11 ô tô](../reports/2026-12-18.md#str-13m) · [Vệt bánh, khói và bụi](../reports/2026-12-18.md#str-17)
- [Strada · ghế lái, vô-lăng và 5 giai đoạn](vehicles/strada-reference.md)
- [Lên xuống ô tô và xe máy](client/car-anim-2026-12-20/README.md) · [Xe điện](vehicles/ev-vehicles-review/REPORT.md) · [Nâng cấp xe](vehicles/vehicles-upgrade-review/REPORT.md) · [Ghế và chuyển động](vehicles/car-transitions-review/vehicle-seats.md) · [Sát hạch](vehicles/driving-ground-glare/README.md) · [Kiểm tra cửa lái](vehicles/car-transitions-review/door-matrix.md)
- [Chú Bảy](city/chu-bay-shop-review/) · [Showroom](city/showroom-anh-khoa-visual-review/README.md) · [Tiệm may](city/tailor-shop/README.md) · [Cung Giải Trí](city/cung-giai-tri-visual-review/README.md)
- [Bản đồ Local Guide](city/city-guide-map-2026-12-21/README.md) · Thẻ địa điểm (giờ mở, dịch vụ, mẹo, văn hoá) và ghim tối đa 3 chặng nối tiếp.
- [Đền Ngọc Sơn](city/ngoc-son-temple-2026-12-21/README.md) · Dải 4 nút ở sân đền (đọc bia, vái lễ, thỉnh chuông, xin lời chúc), bảng bia và bảng lời chúc ở 1366×768 và 375×667.
- [Menu Trà Đá Bà Tư](city/tea-menu-2026-12-21/README.md) · Bảng quán, menu 3 món (món thiếu Xu bị mờ), thông báo lời Bà Tư và phần thưởng sau khi gọi ở 1366×768 và 375×667.
- [Hoạt ảnh nhân vật](client/character-animation-review.md) · [Dáng đi](client/gait-softness/README.md) · [Áo mưa, đèn và biển](client/raincoat-headlight-signs/) · [Âm thanh](client/audio/README.md) · [So sánh Highvale & TSL vs GLSL](client/highvale-comparison/README.md) · [Ánh sáng, áo shipper và xe đỗ](client/highvale-comparison/fix-s4-m7-l4/summary.json)
- [Highvale T3 và T5](client/highvale-t3-t5-2026-12-20/README.md) · Bóng đổ, màu, tán lá và cửa sổ.
- [Highvale T4 · Mặt đường mưa](client/highvale-t4-2026-12-20/README.md) · Ảnh và số đo P95, draw call.
- [Highvale T7 · Thân xe khi tăng tốc, phanh và vào cua](client/highvale-t7-2026-12-21/README.md) · So sánh WebGPU và WebGL2.
- [Highvale T7 phần 2](client/highvale-t7-2026-12-21/README.md) · Lửa pô xanh-cam, đốm sáng dưới pô và kẹp phanh nóng.
- [Bó vỉa Hà Nội và sân B](client/highvale-curbs-2026-12-21/README.md) · Ảnh trước và sau ở mức Thấp cùng sơ đồ sân.
- [Highvale T8 · Hạt mưa trên GPU](client/highvale-t8-2026-12-21/README.md) · Ảnh ngày đêm, thời gian CPU và FPS.

[Báo cáo tháng 11](archive/) giữ lại lịch sử review, kế hoạch liên quan và các lần bàn giao trước.

[NGHE-06 · Ca đôi tại Quán Dì Út](gameplay/nghe-06/README.md)

[NGHE-09 · Chủ quán và nhân viên](gameplay/nghe-09.md)
