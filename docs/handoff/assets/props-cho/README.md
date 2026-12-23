# Sạp rau quả và gốm Chợ Trời

Bản mẫu chờ duyệt theo tranh `apps/web/public/images/flea-market-loading-bg.webp`. Mỗi loại có hai vị trí đối diện trong `INTERIORS`. `NpcShopRoom` xoay mẫu theo phía lối đi và nhân với ma trận giải lượng tử của GLB. Không sửa vùng va chạm hay điểm treo hàng.

## Dựng lại

Chép `stalls.py` ra thư mục tạm, chạy Blender 5.3 ở đó bằng `blender -b -t 2 -P stalls.py`. Mẫu có trục Z hướng lên, mặt trước hướng về -Y. Mỗi GLB xuất ra có một mesh và một vật liệu màu đỉnh. Với từng tên trong bảng, chạy `gltfpack -i ten.glb -o <repo>/apps/web/public/models/props/cho/ten.glb -c -vp 14` bằng gltfpack 1.3.0. Giữ bản gốc và .blend ngoài Git.

| Tên | Tam giác mỗi mẫu | Byte tải |
| --- | ---: | ---: |
| produce | 15.730 | 183.884 |
| produce_extra | 1.206 | 23.140 |
| pottery | 14.416 | 138.532 |
| pottery_extra | 4.864 | 38.040 |

Cả bốn sạp dùng 72.432 tam giác, 4 lượt vẽ và 383.596 byte. Mức Thấp bỏ lớp quả trên cùng và bát nhỏ phía trước, còn 60.292 tam giác, 2 lượt vẽ và 322.416 byte. Sạp cũ dùng hình cơ bản trong lô chung, không tải GLB.

Đo riêng cảnh phòng ở 1366 × 768 bằng bộ đếm WebGPU, gồm cả đồ cũ còn lại. Góc rau quả tăng từ 8.789 lên 65.757 tam giác, 12 lên 14 lượt vẽ. Góc gốm tăng từ 8.815 lên 75.511 tam giác, 15 lên 18 lượt vẽ. Số lô nhìn thấy phụ thuộc góc máy.
