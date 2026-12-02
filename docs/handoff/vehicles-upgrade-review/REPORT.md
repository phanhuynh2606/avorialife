# Nâng cấp ba ô tô Avoria Life

Đã dựng lại thân vỏ và bánh xe từ số đo GLB gốc bằng Blender 5.3.0. Hatchback dùng sơn xanh ngọc trầm, Jeep xanh olive và Muscle đỏ burgundy với hai sọc kem mảnh. Sơn clearcoat, kính tối, cao su lì và mâm hợp kim có vật liệu PBR riêng. Mỗi xe có biển số 30A hư cấu dùng chung một texture 256 × 64 cho đầu và đuôi.

## Số đo

| Xe | Tam giác trước → sau | Dung lượng trước → sau | Rộng × cao × dài trước → sau (m) | Bán kính bánh (m) |
| --- | ---: | ---: | --- | ---: |
| Hatchback | 2.183 → 7.428 | 47.560 → 89.664 byte | 1,999 × 1,622 × 4,017 → 1,995 × 1,622 × 4,015 | 0,31 |
| Jeep | 2.966 → 9.416 | 54.424 → 111.824 byte | 2,186 × 1,948 × 4,264 → 2,186 × 1,948 × 4,266 | 0,46 |
| Muscle | 2.541 → 7.360 | 50.808 → 88.208 byte | 2,008 × 1,360 × 4,869 → 2,008 × 1,360 × 4,867 | 0,33 |

Mỗi GLB có đúng năm node cấp scene gồm `Body` và bốn `wheel_*`. Trục bánh giữ tọa độ X/Z gốc, tâm Y bằng bán kính và đầu xe hướng glTF +Z. Hộp bao dịch tối đa 2 mm theo từng cạnh. Script giải mã lại Draco trong Blender để kiểm bán kính và đáy bánh với sai số dưới 1 mm, rồi render góc ngang sau khi quay mỗi bánh 45° quanh X. Mesh con của từng vật liệu mang tiền tố `SM_`, nên vòng duyệt của game bắt đúng bốn pivot để áp dụng thứ tự quay `YXZ`.

## Ảnh đối chiếu

Mỗi cặp dùng cùng camera trực giao và ánh sáng studio. Các GLB gốc trong `before/` khớp từng byte với bản trong Git.

| Xe | 3/4 trước | 3/4 sau | Ngang, bánh quay 45° |
| --- | --- | --- | --- |
| Hatchback | [Before](before/car_hatchback-front.png) · [After](after/car_hatchback-front.png) | [Before](before/car_hatchback-rear.png) · [After](after/car_hatchback-rear.png) | [Before](before/car_hatchback-side-45.png) · [After](after/car_hatchback-side-45.png) |
| Jeep | [Before](before/jeep-front.png) · [After](after/jeep-front.png) | [Before](before/jeep-rear.png) · [After](after/jeep-rear.png) | [Before](before/jeep-side-45.png) · [After](after/jeep-side-45.png) |
| Muscle | [Before](before/muscle-front.png) · [After](after/muscle-front.png) | [Before](before/muscle-rear.png) · [After](after/muscle-rear.png) | [Before](before/muscle-side-45.png) · [After](after/muscle-side-45.png) |

- **Hatchback** có đèn sương mù, nẹp hốc bánh mảnh, cánh gió nóc, anten vây cá và gạt kính hậu.
- **Jeep** có bảy khe lưới dọc, cản thép và đèn trợ sáng, ốp vè rộng, bậc bước, giá nóc và lốp dự phòng.
- **Muscle** có hốc hút gió trên capo, lưới nan ngang, ducktail thấp, hai ống xả chrome và mâm năm chấu kép.

## Bộ skill giúp gì

| Skill | Kết quả thực tế |
| --- | --- |
| `vehicle-artist` | Khóa vệt bánh và chiều dài cơ sở trước. Dùng hình khối cabin, đường vai, hốc bánh và mặt ca-lăng để ba xe dễ phân biệt từ xa. |
| `materials` | Roughness riêng cho kính, sơn, cao su và mâm cho phản xạ có chiều sâu dưới cùng một đèn. Vành đèn và lớp khuếch tán có hình học riêng để phản xạ còn đọc được khi giảm emissive trong showroom. |
| `blender-modeler` | Dựng tiết diện thân theo trạm, tạo hốc bánh ngay trên thân, dùng cạnh sắc theo góc và weighted normals cho các tấm lớn. Kiểm cạnh manifold, điểm trùng và đỉnh rời trước khi xuất. |
| `asset-optimization` | Cắt tam giác ở bậc bước và nan Jeep, giữ thêm hình học ở bánh và vè xe. Draco và texture biển số nhỏ giữ cả ba GLB dưới 112 kB. Đổi lại, số primitive tăng từ 7 lên 24–26 mỗi xe. Jeep còn dư 84 tam giác so với trần 9.500. |
| `cozy-wholesome-mood` | Sơn xanh/olive/burgundy dịu, đèn trắng ấm và hình dáng bo nhẹ giữ phong cách Hà Nội của game. Góc ngang vẫn cho thấy rõ các mảng kính và vòm bánh stylized. |

## Tái chạy

```powershell
& 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe' -b --factory-startup --python-exit-code 1 --python scripts/upgrade-toy-cars.py
```

Script dùng các bản sao gốc làm đầu vào. Nó kiểm tra toàn bộ GLB và render xong trước khi thay các file runtime. Có thể thêm `-- --before-only` để chỉ lưu bản gốc và render Before. Lệnh trên chạy thành công. Chạy lại hàm dựng cho từng xe tạo ra ba GLB khớp từng byte với bản bàn giao. Python cũng kiểm tra đủ 18 PNG đúng kích thước 900 × 575.

Trên dev server có sẵn, `/lab/city` hiển thị WebGPU. Chọn lần lượt cả ba xe trả HTTP 200 với đúng dung lượng GLB mới và console không ghi lỗi trong lượt kiểm tra. Huy hiệu Next.js báo một issue đã có từ trước khi chọn xe. Lượt kiểm tra trình duyệt chỉ bao gồm cảnh phố.

Thiết kế phương tiện tham chiếu trang 30b trên Notion. Đây là thay đổi asset nên không cần đồng bộ cơ chế gameplay vào trang 27. [Notion 30b](https://app.notion.com/p/41dc4975382581e688f5e474506bd073)
