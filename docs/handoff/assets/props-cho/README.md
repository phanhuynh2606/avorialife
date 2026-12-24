# Chợ Trời theo hàng đang rao

`watchMarket` đọc danh sách bán và quầy Bác Ba khi vào chợ, khi đóng bảng mua bán và sau mỗi 30 giây. Dùng đúng các dòng API trả về, tối đa 50 dòng và không gồm hàng của chính người xem. Mỗi người bán giữ một sạp trong tám sạp theo thứ tự kết quả. Biển và phím E lấy dòng đầu tiên. Bốn mã khác nhau đầu tiên được lên kệ, cộng số lượng cùng mã kể cả ở các dòng sau. Bác Ba bày theo hạn mức còn mua được của người xem trong ngày.

| Số lượng còn bán | Cụm hiện trên khay | Mức Thấp |
| --- | ---: | ---: |
| 0 | 0 | 0 |
| 1–4 | 1 | 1 |
| 5–19 | 3 | 2 |
| Từ 20 | 5 | 3 |

Đây là mật độ minh họa. Giá và số lượng giao dịch vẫn theo API. Không dùng `fixture.stock` để suy ra hàng. Khi danh sách trống, sạp chỉ còn thùng, giỏ úp, vải phủ và cây trang trí.

## Mẫu và biểu tượng

- Có mẫu cho 19 mã thu hoạch trong `CROPS_CONFIG` và khế (`crop_starfruit`).
- Truy vấn danh mục local theo `isTradeable` và giá bán dương cho hai mã FOOD (`dish_grilled_corn`, `dish_banh_mi_nuong`) và bốn mã MATERIAL (`prod_egg`, `prod_duck_egg`, `fish_chep`, `fish_ro_dong`). Cả sáu đã có mẫu. Danh mục local có thể khác bản phát hành.
- Mã khác dùng khay và 1–3 thẻ gỗ có ảnh riêng của món trong `ItemIcon`. Nếu không có ảnh hoặc ảnh lỗi, thẻ in tên món. Không dùng ảnh chung của nhóm làm hàng thay thế.
- `MarketDisplay` chỉ tải GLB được sử dụng. Mỗi mẫu có một mesh màu đỉnh, nhân với ma trận giải lượng tử khi đặt vào InstancedMesh. Khung và mái không chứa nông sản. Chậu cây, đèn mây và cửa chớp thuộc phần kiến trúc.

## Dựng lại và đo

Chép `stalls.py` ra thư mục tạm, chạy Blender 5.3 bằng `blender -b -t 2 -P stalls.py`. Trục Z hướng lên, mặt sạp hướng về -Y. Với mỗi GLB xuất ra, dùng gltfpack 1.3.0 và chạy `gltfpack -i ten.glb -o <repo>/apps/web/public/models/props/cho/ten.glb -c -vp 14`. Giữ bản gốc và .blend ngoài Git.

Trước lần này, riêng bốn sạp mẫu cố định ở 665f4c47 dùng 72.432 tam giác, 4 lượt vẽ và 383.596 byte. Sau thay đổi, 32 GLB của toàn chợ có tổng dung lượng 634.612 byte. Đếm chỉ số tam giác trong GLB nén, không tính nhân vật hay đồ có sẵn trong phòng.

- Nhà chợ 26.750 tam giác, mỗi khung 4.804, mỗi bộ giỏ úp 768. Chợ trống chưa tính Bác Ba dùng 71.326 tam giác và 4 lượt vẽ.
- Cận trên với tám sạp, mỗi sạp bốn mã nặng nhất ở độ đầy tối đa, cộng năm khay Bác Ba theo hạn mức mặc định là 146.372 tam giác, mức Thấp 118.726. Mỗi mẫu là một lượt vẽ. Với 37 mã khác nhau trên 37 khay, tối đa 42 lượt cho khung, nhà chợ, khay, hàng và thẻ. Kiểm tra toàn bộ GLB có đúng một mesh, một primitive, COLOR_0 và EXT_meshopt_compression.
- Ảnh duyệt dùng game local, dữ liệu phản hồi danh sách bán giả lập cho 8, 2 và 0 người bán, quầy NPC lấy từ API local. Khung máy 1366 × 768, 1440 × 900, 390 × 844 và 844 × 390. Không đổi vị trí tương tác hoặc vùng chặn của sạp.

## Nội thất các tiệm

Từ thư mục gốc chạy `blender -b -t 2 -P docs/handoff/assets/props-cho/salon.py -- <thư mục tạm>`. Các script dùng `furnishings.py` và `../props-nghe/workshop.py`. Nén như trên vào `apps/web/public/models/props/tiem/`. Mẫu dùng chung gồm cửa sổ nhìn ra vườn, đèn mây, tường và sàn, ghế chờ. Chạy salon.py để xuất lại bộ dùng chung.

Đo trong Edge với cảnh NpcShopRoom, góc từ cửa cố định 1440 × 900. Số tam giác và lượt vẽ là của khung hình, dung lượng là tổng tệp GLB trang trí của phòng, đã tính mỗi mẫu lặp một lần. Xem thêm hai khung 390 × 844 và 844 × 390.

| Phòng và nguồn | Tam giác trước → sau | Lượt vẽ trước → sau | Byte GLB | Mức Thấp bỏ |
| --- | ---: | ---: | ---: | --- |
| Tiệm tóc, `salon.py` | 7.173 → 127.675 | 19 → 21 | 744.064 | Bộ dụng cụ bàn gương |
| Thú y, `vet.py` | 37.282 → 147.696 | 29 → 32 | 767.464 | Bóng, xương, bát nước |
| Tiệm May, `tailor.py` | 11.907 → 110.393 | 26 → 27 | 689.624 | Lớp vải cuộn phụ và hoa thêu |
