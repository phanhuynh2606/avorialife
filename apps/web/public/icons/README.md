# Icon vật phẩm

Đặt ảnh icon riêng cho từng vật phẩm ở đây, tên file = mã vật phẩm: `seed_carrot.webp`, `crop_carrot.webp`…
(nền trong suốt, vuông 128 × 128). Thêm mã vào `IMAGE_ICONS` trong `apps/web/src/components/ItemIcon.tsx`
thì giao diện dùng ảnh thay cho icon vẽ bằng CSS/emoji. Chưa có ảnh thì tự lùi về bản vẽ sẵn.

- Hạt giống (`seed_*`): gói hạt giấy, in hình cây, góc có chữ "Hạt".
- Nông sản (`crop_*`): chính quả/củ, không có túi.


## Icon giao diện dạng SVG

Không để ở thư mục này: mỗi icon là một hằng trong `apps/web/src/components/svgIcons.tsx` (vd. `PlusIcon`), nét `currentColor`.
