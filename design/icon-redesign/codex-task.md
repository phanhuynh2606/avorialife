Nhiệm vụ: bổ sung icon còn thiếu cho Mini-map (repo avorialife). Đọc AGENTS.md trước. Không commit, chỉ sửa file liên quan.

Nguồn ảnh: design/icon-redesign/sheet2_minimap.png (lưới 5 cột x 4 hàng, icon tròn, nền trắng, chữ chú thích dưới mỗi ô).
Ô cần cắt (hàng,cột tính từ 1) -> file đích (WebP 128x128, nền trong suốt, bỏ phần chữ chú thích, giữ trọn vòng tròn):
- (1,1) Nhà Thờ Lớn  -> apps/web/public/icons/map/nha_tho_lon.webp
- (1,2) Múa Rối      -> apps/web/public/icons/map/mua_roi.webp
- (1,3) Bưu Điện     -> apps/web/public/icons/map/buu_dien.webp
- (1,5) Phố cổ Hàng Hành -> apps/web/public/icons/map/hang_hanh.webp
- (3,1) Bạn ở đây    -> apps/web/public/icons/map/player.webp
- (3,2) Điểm đến     -> apps/web/public/icons/map/destination.webp
- (3,3) Bạn bè       -> apps/web/public/icons/map/friend.webp
- (3,4) Nhiệm vụ     -> apps/web/public/icons/map/quest.webp
Dùng Python + Pillow (ngoài nền tròn thì transparent; mask hình tròn là đủ). Kiểm tra bằng mắt từng file sau khi cắt.

Sửa code:
1. apps/web/src/components/city-map-view.ts `mapIcon`: hang_hanh trỏ về hang_hanh (bỏ mượn cong_xom_vuon).
2. apps/web/src/components/CityMap2D.tsx:
   - Landmark (LANDMARK_LABELS: nha_tho_lon, mua_roi, buu_dien) vẽ thêm IconPin dùng /icons/map/<id>.webp cạnh tên.
   - Marker vị trí người chơi, điểm đến (target), bạn bè (nếu có vẽ), và ghim nhiệm vụ (đang vẽ ký tự ★ ✔ ❗) chuyển sang <image> dùng các icon mới; giữ hướng xoay của mũi tên người chơi nếu hiện có.
   Tái dùng IconPin có sẵn, không thêm helper thừa.
3. Chạy typecheck/lint cho apps/web (pnpm --filter web typecheck hoặc script tương ứng) và báo kết quả.
Báo cáo ngắn gọn bằng tiếng Việt: file đã tạo/sửa, kết quả kiểm tra.
