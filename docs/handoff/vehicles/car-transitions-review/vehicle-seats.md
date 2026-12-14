# Khảo sát chỗ ngồi trên 16 GLB xe Avoria Life

Tọa độ `(X, Y, Z)` tính bằng mét trong hệ local của GLB. `+X` là bên trái người lái, `+Y` hướng lên, `+Z` hướng về đầu xe. `Y` đo ở mặt ghế hoặc yên. Các số có `≈` là mốc đo trên mesh, phù hợp để bắt đầu đặt avatar rồi kiểm tra lại trong cảnh.

Cột **Chỗ thấy được** đếm cả người lái. `0 xác nhận` cho biết GLB không có mặt ghế đủ rõ để đếm hoặc đặt avatar. Các xe đó vẫn có điểm neo người lái trong runtime hiện tại. Yên liền có hai vị trí quan sát được chỉ cho biết hình học có thể đỡ hai người. Việc giới hạn số khách còn cần quyết định gameplay và kiểm tra kích thước avatar khi chở người.

Đối chiếu mã và loại xe từ danh mục, sau đó kiểm tra danh sách node, hình chiếu bên, hình chiếu dưới mui và các tia dọc qua khoang trong Blender MCP cục bộ. [Danh mục xe](../../../../packages/game-config/src/world.ts), [Ánh xạ mã sang GLB](../../../../packages/game-client/src/vehicles.tsx), [Footprint xe](../../../../packages/game-config/src/hanoi-vehicle-collision.ts)

| Mã và GLB | Loại | Chỗ thấy được | Tọa độ local từng chỗ | Cửa tách node | Ghế hoặc yên sau trong mesh |
|---|---|---:|---|---|---|
| `bicycle` · `bicycle.glb` | Xe đạp | 1 | Lái ≈ `(0, 0,80, −0,21)` | — | Giá chở đồ ở sau yên, không có đệm ngồi. |
| `ebike` · `ebike.glb` | Xe đạp điện | 1 | Lái ≈ `(0, 0,86, −0,29)` | — | Giá sau lộ thanh đỡ, không có đệm ngồi. |
| `motorbike` · `moto_classic.glb` | Xe máy | 2 trên yên liền | Lái ≈ `(0, 0,82, −0,21)`, khách ≈ `(0, 0,84, −0,51)` | — | Phần sau của yên dài; giá kim loại tiếp tục phía sau. |
| `adventure` · `adventure.glb` | Xe máy | 2 trên yên bậc | Lái ≈ `(0, 0,82, −0,30)`, khách ≈ `(0, 0,94, −0,65)` | — | Có bậc yên phía sau, cao hơn vị trí lái. |
| `scooter_ev` · `scooter_ev.glb` | Xe máy điện | 2 trên yên liền | Lái ≈ `(0, 0,83, −0,30)`, khách ≈ `(0, 0,88, −0,61)` | — | Yên liền có vùng ngồi nâng ở phía sau. |
| `car` · `car_hatchback.glb` | Ô tô | 1 | Lái ≈ `(+0,33, 0,424, −0,31)` | Ghế lái qua `door_driver` | Chỉ có ghế lái đã dựng, chưa có ghế phụ hoặc hàng sau. |
| `classic` · `classic.glb` | Ô tô mui trần | 2 trên ghế băng trước | Lái ≈ `(+0,28, 0,61, −0,52)`, khách ≈ `(−0,28, 0,61, −0,52)` | Không có | Băng trước chạy ngang khoang. Phần đuôi kín, không thấy băng sau. Hai vị trí trên băng là ước lượng hình học. |
| `jeep` · `jeep.glb` | Ô tô | 0 xác nhận | — | Không có | Có đường gân cửa, khoang đóng bằng mặt thân ở cao độ thắt lưng xe. Không thấy hàng ghế sau. |
| `muscle` · `muscle.glb` | Ô tô | 0 xác nhận | — | Không có | Vỏ mui, kính và mặt thân ngang. Không có mặt ghế sau để đo. |
| `fullsize_suv` · `fullsize-suv.glb` | Ô tô | 0 xác nhận | — | Không có | Có vỏ kính riêng theo material. Các lát dọc qua khoang cho thấy mặt ngang liền thân, chưa xác nhận được hàng ghế sau hay hàng thứ ba. |
| `sedan_ev` · `sedan_ev.glb` | Ô tô | 0 xác nhận | — | Không có | Vỏ khoang và sàn liền; tia qua khoang không gặp mặt ghế sau. |
| `suv` · `suv.glb` | Ô tô | 0 xác nhận | — | Không có | Vỏ mui và sàn liền; không thấy cấu trúc ghế sau. |
| `sport` · `sport.glb` | Ô tô | 0 xác nhận | — | Không có | Có bề mặt trong vùng khoang, nhưng các lát cắt không cho thấy một mặt ghế riêng đủ rõ để đặt avatar. Chưa xác nhận hàng sau. |
| `supercar` · `supercar.glb` | Ô tô | 0 xác nhận | — | Không có | Vỏ khoang và đáy. Không thấy ghế sau. |
| `supercar_ev` · `supercar_ev.glb` | Ô tô | 0 xác nhận | — | Không có | Vỏ xe có độ dày và sàn; không thấy mặt ghế sau trong vùng khoang. |
| `coupe` · `coupe.glb` | Ô tô | 0 xác nhận | — | Không có | Tia xuyên qua vùng khoang gặp vỏ và đáy. Không thấy mặt ghế sau. |
