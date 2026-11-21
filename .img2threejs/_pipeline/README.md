# img2threejs cho công trình Avoria — script ở .img2threejs/_pipeline, mỗi công trình 1 thư mục cùng cấp (tiem-goi-dau, nha-tam, thu-y…)

Quy trình dựng công trình theo skill img2threejs (ảnh 4 góc GPT Image → spec → 8 lượt dựng có kiểm, xem `.img2threejs/state.json`).

- `../<công-trình>/parts.py`: thành phần gọn (khối, kích thước, vị trí tuyệt đối, vật liệu) — chỗ sửa chính.
- `mkspec.py <dir>`: dựng ObjectSculptSpec đầy đủ từ `parts.py` + `skel.json`, giữ lịch sử đánh giá.
- `run.sh <dir> <pass> <ten>`: dựng spec, gắn số đo vật liệu, sinh factory vào `apps/web/src/app/lab/i2t/<ten>.ts`, chụp 4 góc ở `/lab/i2t`.
- `review.sh`: chẩn đoán Tier 1, kiểm nhiều góc, bảng so sánh, ghi đánh giá, đồng bộ lượt.
- `export_parts.py <spec> <out.ts> <TÊN>`: xuất spec thành bảng khối cho game-client (gộp tô màu đỉnh, xem `packages/game-client/src/hanoi/i2t-parts.ts`).
- `matte.py`: tách nền xám + bóng của ảnh mẫu thành nền trắng để bộ kiểm tách bóng dáng đúng.

Cần dev server web chạy ở :3000 và skill img2threejs ở `~/.claude/skills/img2threejs`.
