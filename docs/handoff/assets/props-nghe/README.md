# Đồ dùng các quầy nghề

## Pha chế và Rót trà đá

Hai ca dùng chung `apps/web/public/models/props/pha_che/tea.glb` (1.541.284 byte, 115.938 tam giác trước khi nhân bản cốc). `DrinkBar.tsx` lấy từng mesh theo tên để nghiêng ấm, thay mực nước, di chuyển đá và hiện nguyên liệu. Giữ tên node khi nén. Cốc trên kệ dùng một InstancedMesh. Mức Thấp bày 8 thay cho 26 cốc, bỏ cây, đèn, hũ trà và bóng của đồ trang trí phụ. Mức này vẫn tải cùng tệp.

## Dựng lại

Chạy ở gốc kho trên Windows với Blender 5.3, và gltfpack 1.3.0. Đặt `$out` là đường dẫn tuyệt đối tới thư mục tạm có sẵn ngoài kho. Script ghi đè `tea.blend` và `tea.glb` trong thư mục đó.

```powershell
& "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b -t 2 --python-exit-code 1 -P docs/handoff/assets/props-nghe/tea.py -- $out
gltfpack -i "$out/tea.glb" -o apps/web/public/models/props/pha_che/tea.glb -kn -noq -cc
```

## Số đo ngày 24/12/2026

Đọc `renderer.info.render` trong Edge ở 1366×768, gồm khách đầu tiên. Dựng trực tiếp BaristaShift và TeaShift với trạng thái cố định, không kết nối máy chủ. Pha chế có đá, cốt ở mức 44%, chưa cho sữa và trân châu. Trà đá chưa rót. Trước đây quầy không tải GLB riêng.

| Ca         | Tam giác trước → sau | Lượt vẽ trước → sau | Thấp (tam giác, lượt vẽ) |
| ---------- | -------------------: | ------------------: | -----------------------: |
| Pha chế    |     21.250 → 135.196 |             69 → 37 |               95.480, 34 |
| Rót trà đá |     18.816 → 117.684 |             49 → 19 |               77.968, 16 |

Kiểm tra cả hai ca ở 1440×900, 390×844 và 844×390. Kiểm tra khi giữ phím cách để rót và khi đặt ly có đá trên quầy. Đèn nền trong WorkStage cố định, không chạy chu kỳ ngày đêm.

`workshop.py` chứa hàm dựng hình, cửa sổ và bóng tiếp xúc bằng màu đỉnh. Các script cùng thư mục dùng lệnh trên với tên tệp tương ứng. Giữ `-kn` để tải đúng từng món.

## Tiệm cắt tóc

`salon.py` tạo `apps/web/public/models/props/cat_toc/salon.glb` (776.316 byte). Dựng gương viền đèn, ghế tay vịn, khăn choàng, kéo động, lược và tông đơ. Mức Thấp bỏ khăn xếp, cây và chai phụ. Ở 1366×768, 18.908 → 69.484 tam giác, 54 → 12 lượt vẽ.

## Nhà hàng và quầy ăn

`food.py` tạo `apps/web/public/models/props/nha_hang/food.glb` (1.415.664 byte). Dựng bò xào, thịt kho, canh cà chua và gà luộc theo đơn khách, thêm hành đúng yêu cầu. Quầy ăn ghép sáu nguyên liệu theo công thức. Mức Thấp bỏ cây và hũ phụ. Ở 1366×768, phục vụ 31.063 → 96.263 tam giác và 65 → 40 lượt vẽ, bếp 7.195 → 61.633 và 66 → 21, quầy ăn 21.760 → 103.146 và 71 → 28.

## Quầy bán hàng

`shop.py` tạo `apps/web/public/models/props/ban_hang/shop.glb` (557.844 byte). Dùng biểu tượng trong dữ liệu ca để chọn sữa, bánh và nước ép dưa hấu. Kệ ẩn hàng hết, thùng theo số còn lại. Mức Thấp giảm số mẫu trên kệ. Thêm túi giấy, máy quét, giỏ và máy tính tiền có ngăn kéo. Ở 1366×768 với ba mặt hàng, 24.632 → 107.832 tam giác, 132 → 21 lượt vẽ.

## Tiệm sửa xe đạp

`bike.py` tạo `apps/web/public/models/props/sua_xe/bike.glb` (717.444 byte). Thêm kẹp xe, lốp có gai, vành nan hoa, bơm có đồng hồ, dầu xích và cờ lê. Giữ hiệu ứng lốp xẹp, xích gỉ, tay phanh lỏng. Mức Thấp bỏ đồ treo và thùng phụ. Ở 1366×768, 23.716 → 79.256 tam giác, 50 → 29 lượt vẽ.

## Quầy một cửa phường

`ward.py` tạo `apps/web/public/models/props/phuong/ward.glb` (635.536 byte). Theo ca Duyệt hồ sơ phường trong cấu hình, dựng tủ hồ sơ, khay giấy, bút, hai dấu và lịch. Dời lịch vào khung dọc. Mức Thấp bỏ khay và cây hai bên. Ở 1366×768, 16.698 → 63.664 tam giác và 53 → 12 lượt vẽ.
