# Vehicle Lab · PLAN và SPEC · 17/12/2026

[Task chính](https://app.notion.com/p/42ec4975382581ef82a1f26e02241c3d) · [STR-07](https://app.notion.com/p/439c49753825813e9778e7e845ce56d0) · [STR-13](https://app.notion.com/p/439c4975382581ebae51e98fa81b2ddf) · [Reference](strada-reference.md)

## STR-13 · Đồng bộ xe người chơi và Garage 3D

Ngày 17/12/2026, chủ dự án duyệt kế hoạch theo hướng hiện thực cách điệu. Các mốc P0–P6 dưới đây thuộc STR-13. Giữ nguyên trạng thái task và các điều kiện duyệt từng mẫu trước khi phát hành. Xe NPC để sau, không chặn nghiệm thu xe người chơi.

Danh mục so sánh có **22 mẫu** gồm 11 ô tô và 5 xe hai bánh hiện có, cùng 6 ô tô ứng viên. Falco R là một xe. Thân nhẹ dùng ngoài đường, thân chi tiết dùng khi xem gần, cabin chỉ dùng cho góc ghế lái. Mỗi xe có một dòng trong bảng so sánh và một lựa chọn trong Garage. Giữ số đo riêng cho từng tệp ở bảng kỹ thuật bên dưới.

| Mốc | Công việc                                                                                   | Điều kiện kiểm tra                                                                                            |
| --- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| P0  | Chốt hướng hiện thực cách điệu, lấy Falco R, Livia và Rocca làm tham chiếu                  | Ảnh cùng góc và ánh sáng, tách lỗi hình khối khỏi lỗi chất liệu                                               |
| P1  | Xác định quy tắc cho sơn, kính khói, cao su, mâm, chrome, nhựa, đèn trước và sau, da và vải | Sơn đổi màu độc lập. Kính còn chiều sâu, lốp nhám, mâm rõ và đèn dễ đọc cả sáng lẫn tối                       |
| P2  | So trước và sau trên Falco R, Hatchback, Sedan EV và SUV                                    | Kiểm tra cùng camera trong Lab, Garage và phố. So độ bóng, độ sáng, tỷ lệ, chi phí vẽ và thời gian khung hình |
| P3  | Nâng cấp ô tô hiện hữu, ưu tiên Sport đỏ và Supercar cam                                    | Giữ mã xe, quyền sở hữu và vị trí bánh, ghế, cửa. Kiểm tra các xe dùng chung ảnh bề mặt cho nhiều bộ phận     |
| P4  | Đánh giá bổ sung Falco R, Corsa 6S, Strale 82, Livia Turismo, Rocca Q4 và Borgo Furgone     | Duyệt từng mẫu theo vai trò, quyền phân phối và hiệu năng. Xe cũ và mới cùng xem được 360°                    |
| P5  | Đồng bộ xe đạp và xe máy                                                                    | Kiểm tra riêng tư thế ngồi, tay nắm, bàn đạp hoặc gác chân, bánh và đèn theo mẫu                              |
| P6  | Hoàn thiện cabin, camera, tay lái, drift và tối ưu                                          | Đổi góc, vào và ra xe, đánh hết lái hai bên và phục hồi bám đường. Đo trên máy tính và điện thoại thật        |

### P6 · Góc ghế lái ô tô, 17/12/2026

Nhấn V để đổi góc. Trong cabin, giữ Q/E để nhìn trái/phải. Giữ B từ 220 ms để nhìn sau đuôi xe, nhấn nhanh B để xuống xe. Ba nút cảm ứng chỉ hiện ở góc ghế lái. Khi xuống xe, camera trở lại sau nhân vật kể cả khi đứng yên.

- `MODELS` trong `packages/game-client/src/vehicles.tsx` lưu điểm mắt, tâm, bán kính và độ nghiêng vô-lăng theo GLB (+Z về trước). Blender 5.3 đo vành chuẩn 0,137–0,162 m. Falco dùng trục `column` của cabin riêng quay 180° quanh Y. Classic dùng vành gốc. `DriverArms` dùng chung IK với Lab và chỉ giữ tam giác cánh tay của preset local, xoay theo góc lái đến ±0,82 rad.
- `DriverWindows` đổi geometry trên clone khi vào góc trong vì nhiều mẫu gộp kính và thân chung material. Khi dựng lại GLB cần so lại vùng kính, UV, chân kính và khoảng hở cổ tay. Kiểm tra cả góc ngoài vì dùng chung cache GLB.
- Chrome local 3127, WebGL2 trên cảnh đường thử tạm với VehicleMesh và LocalDriver, 800 × 450, tốc độ lùi 4 m/s. [Falco](vehicles-upgrade-review/after/p6-driver-supercar-ev.png) · [Sport](vehicles-upgrade-review/after/p6-driver-sport.png) · [Sedan EV](vehicles-upgrade-review/after/p6-driver-sedan-ev.png) · [Fullsize SUV](vehicles-upgrade-review/after/p6-driver-fullsize-suv.png) · [11 xe](vehicles-upgrade-review/after/p6-driver-grid.png) · [HUD 375 px](vehicles-upgrade-review/after/p6-driver-mobile.png).
- Chrome với PlayerController trên Canvas tạm, đổi xe và đổi V nhiều lần, Q/E, giữ B, đánh hết lái hai bên, lùi, xuống và lên lại. Xe thứ hai không truyền driverViewRef không có tay hay đồng hồ cabin riêng. Còn viền kính và trụ chưa liền ở một số mẫu, nhất là Muscle và Coupe. Vành gộp trong thân xe không có node xoay độc lập. Chưa nghiệm thu phố thật, multiplayer hai phiên, điện thoại thật, hiệu năng hay drift.

### P5 · Xe hai bánh, 17/12/2026

[Trước sửa](vehicles-upgrade-review/before/p5-male.jpg) · [Sau sửa nam](vehicles-upgrade-review/after/p5-male.jpg) · [Sau sửa nữ](vehicles-upgrade-review/after/p5-female.jpg). Hàng theo bảng dưới. Cột lần lượt là bên trái khi đi thẳng, sau chéo khi rẽ hết trái và trên cao khi rẽ hết phải.

Blender 5.3 headless đo GLB sau khi hạ đáy bánh về 0. Đơn vị mét, +X bên trái, +Z phía trước. Tọa độ là tâm vùng nắm bên trái, chân phải lấy đối xứng đối với gác chân cố định. Raycast ở cao độ đèn cho khoảng cách từ mặt đèn tới quầng sáng 16–18 mm khi đi thẳng.

| Xe | Lỗi và cách sửa | Tay trái (X, Y, Z) | Chân, đèn và biển |
| --- | --- | --- | --- |
| bicycle | Tay xa hụt khi rẽ, mũi giày chúi theo cẳng chân. Giữ hướng giày khi IK chạy. | 0,185 / 0,831 / 0,115 | Hai bàn đạp theo crank. Đèn trước theo cổ lái, đèn sau cố định. Không biển. |
| ebike | Người ngồi trước mép yên cao 0,856. Dời về yên và bổ sung thanh gác ngang qua vỏ trục. | 0,277 / 0,974 / 0,215 | Mặt gác cao 0,316. Đèn trước theo cổ lái, đèn sau và biển cố định. |
| motorbike | Tay cao hơn ghi đông, chân xuyên thân. Sửa bán kính lăn trung bình và vùng va chạm từ 1,498 lên 1,903 m. | 0,344 / 0,956 / 0,170 | Gác cao 0,274. Đèn trước theo cổ lái, đèn sau và biển cố định. |
| scooter_ev | Dùng nhầm tay và cổ lái xe máy thường. Pivot riêng Y 0,935 / Z 0,340. Sửa biên ngang và đầu xe. | 0,280 / 0,989 / 0,255 | Sàn cao 0,290. Hai đèn gắn thân, biển sau. |
| adventure | Tay rời ghi đông liền thân khi rẽ. Giữ tay ở ghi đông, chỉ bánh trước quay hướng theo +Z dù node tên wheel_r. | 0,390 / 1,088 / 0,204 | Gác cao 0,305. Hai đèn gắn thân, biển sau. |

Chrome WebGL2 local cổng 3127, 640 × 520. Lab gốc không có avatar nên dùng cảnh tạm với VehicleMesh, PresetAvatar, clip driving và RiderRig, đã gỡ sau đo. Hai preset male_01 và female_01, 60 điểm tay ở ba góc lái. Điểm cách cổ tay 80% đoạn đến gốc ngón giữa lệch mục tiêu tối đa khoảng 5 mm. Đây là phép đo IK, chưa kiểm chứng từng ngón ôm tay lái. Khi chạy 2 m/s, cả năm cặp bánh cùng quay chiều +X. Với female_01, 35 mẫu cho thấy tâm bàn đạp trái cao 0,088–0,362 m, sai số cổ chân so với đích IK hai bên tối đa 10 mm.

Giữ mẫu motorbike hiện tại. Chủ dự án đề xuất đổi mẫu, chờ tài sản thay thế và duyệt. Chưa kiểm tra trong phố, trên thiết bị thật hoặc Production. Chưa đổi trạng thái STR-13.

### Quy tắc nghiệm thu hình ảnh và hiệu năng

- Mỗi dòng xe giữ màu riêng. Phân hạng xe qua kiểu dáng, trang bị và chi tiết. Dùng chung cách sơn, kính và kim loại phản ứng với ánh sáng. So ảnh dưới ánh sáng phòng trưng bày và trong phố vì game đang hiệu chỉnh riêng một số mẫu.
- Dùng vùng vật liệu có sẵn khi có thể. Với xe có sơn, kính và lốp chung một ảnh, xác định vùng trước khi chỉnh. Tránh tăng số lần vẽ chỉ để tách màu.
- Đo cùng thiết bị, tuyến đường, số xe và cấu hình đồ họa trước và sau. Ghi byte tải, tam giác, số lần vẽ, bộ nhớ và p95 thời gian khung hình. Kiểm tra lượt tải đầu và nhiều lần đổi xe. Ngoài đường không tải thân chi tiết hoặc cabin của xe khác.
- Giữ bản nhẹ nếu bản chi tiết chưa đáp ứng ngân sách. Ghi rõ số đo còn thiếu, quyền sử dụng và kết quả kiểm tra từng mẫu trước khi đưa vào game chính.

### P1–P2 · Xem thử sơn và kính

[Mở bốn mẫu](http://127.0.0.1:3127/lab/vehicles?strada=1&finish=1). Chọn xe trong **Thử vật liệu** rồi bật hoặc tắt **Sơn và kính mới**. Góc nhìn giữ nguyên. Bỏ `finish=1` để bắt đầu với bản gốc. Chế độ này chỉ áp dụng cho phòng xem Lab. Cảnh lái thử vẫn dùng bản gốc.

| Mẫu         | Phương án thử                                           | Điểm cần xem gần                      |
| ----------- | ------------------------------------------------------- | ------------------------------------- |
| Falco R nhẹ | Hạ độ sáng cam và mâm, tách độ nhám kính theo mã bề mặt | Đổi sơn và bật tắt đèn                |
| Hatchback   | Xanh bạc hà, nóc kem, kính khói theo tên vật liệu       | Viền kính và vết nối cửa              |
| Sedan EV    | Đỏ trầm, giữ vùng sáng và tối theo ảnh gốc              | Đèn hậu và vùng chuyển màu kính       |
| SUV         | Xanh thép, giảm vùng kính trắng                         | Biên kính bên, cột cửa, đèn và chrome |

Đây là màu thử. Giữ GLB, số tam giác và ảnh nguồn. Sedan EV và SUV dùng mặt nạ theo tọa độ ảnh và màu điểm ảnh. Khi thay atlas hoặc UV cần kiểm tra lại. Trước khi áp dụng vào game cần xem thêm trong phố và Garage, đo trên máy thật, kiểm tra mức dùng bộ nhớ và tách mặt nạ chính xác ở các mép bị lem. Chạy `scripts/check-falco-drive.mjs` theo hướng dẫn bên dưới để kiểm tra bật và khôi phục từng mẫu ở 375 px.

#### Hai cửa trước và vật liệu · 17/12/2026

Với các mẫu hai cửa trong phòng xem, chọn mẫu rồi dùng **Mở cửa lái** và **Mở cửa phụ**. Hai nút hoạt động độc lập và chỉ hiện khi có bản lề tương ứng. Xe quay đầu theo +Z, cửa lái quay −1 rad và cửa phụ +1 rad quanh trục Y. Chọn xe khác sẽ đóng cả hai. Lab ẩn cột tỷ lệ trong chế độ thử vì cột chắn cửa phụ.

- Hatchback dùng các vùng vật liệu sẵn có. Sedan EV gốc và SUV giữ nguyên hai node cửa, mặt trong và bản lề gốc. Dùng đường bao kính và gioăng theo UV ảnh 1024 px của từng xe, vẽ vào một mặt nạ 512 × 512 dùng chung giữa cửa và thân. Chi phí RGBA8 khoảng 1,33 MiB kể cả mipmap cho xe đang xem. Vùng sơn vẫn phụ thuộc màu và UV của ảnh gốc.
- Falco R nhẹ dùng Blender để cắt hai cánh, thêm lớp lót và nắp mép cắt. Thân và hai cửa có cùng mã vùng sơn và kính. Bản chi tiết vẫn liền thân. Tệp nhẹ từ 130.584 lên 176.872 byte, từ 9.393 lên 10.603 tam giác. Chưa duyệt cho phố đông.
- Kiểm tra từng cửa, cả hai mở, đóng lại, đổi sơn và nhìn từ hai phía. Bản lề được kiểm tra ở hai trạng thái đầu cuối, chưa kiểm tra va chạm trong suốt hành trình. Cửa sau độc lập chỉ có trên Sedan EV thử nghiệm. Chưa đổi hoạt ảnh lên xuống xe.

#### Nội thất khi mở cửa trên các bản hai cửa

Trong Lab, `open-cabin.ts` chỉ dựng lưới khi ít nhất một cửa mở. Khi đổi trạng thái cửa, lưới cũ được giải phóng. Đóng tất cả cửa hoặc rời xe trả lại phần hiển thị ban đầu. Falco R nhẹ đã bỏ các khối nội thất cố định, giảm 5.256 byte và 204 tam giác so với lần cắt cửa đầu. Tạo lại tệp theo hướng dẫn bên dưới khi chuyển máy.

Ghế, táp-lô, sàn, ốp cửa, gioăng và trụ dùng chung một lưới màu đỉnh. Hatchback giữ vô-lăng sẵn có. Sedan EV và SUV ẩn khối driver_cabin cũ khi dùng lớp mới. Cabin ghế lái chi tiết thuộc chế độ lái thử riêng. Số tam giác trên bảng thông tin Lab chỉ tính GLB.

Viền cố định đi theo tọa độ cạnh cắt thực tế ở tư thế đóng. Mép kính quay theo cánh. Chỉ tạo viền cho bên đang mở. Khi đổi GLB, kiểm tra lại đường cắt trong `open-cabin.ts` với các script tách cửa. Số đo dưới đây là tam giác của lưới bổ sung trong WebGL2, tính cả ghế và ốp cửa.

| Mẫu       | Mở cửa lái | Mở cả hai |
| --------- | ---------- | --------- |
| Falco R   | 1.270      | 1.632     |
| Hatchback | 932        | 1.178     |
| Sedan EV  | 1.032      | 1.168     |
| SUV       | 998        | 1.090     |

Khi xoay trong Chrome WebGL2 ở 980 × 510, số lệnh vẽ cả cảnh khi đóng và mở hai cửa lần lượt là 9 → 10 cho Falco, 25 → 26 cho Hatchback và 12 → 12 cho Sedan EV và SUV. Hai xe cuối thay lưới cabin cũ. Không tính thời gian dựng lưới ban đầu trong phép đo này.

Màu tối và sáng được đặt sẵn cho phòng xem. Biên trụ kính được căn theo kích thước từng mẫu và hai tư thế đóng, mở. Cần kiểm tra lại ánh sáng ngoài phố và biến đổi theo bản lề nếu thêm chuyển động cửa liên tục.

#### Sedan EV bốn cửa trong Lab

[Mở mẫu](http://127.0.0.1:3127/lab/vehicles?strada=1&id=sedan_ev&finish=1) và thử các nút độc lập ở 30°, 60°, 68°. Chế độ chụp thẻ xe và bản trong game vẫn dùng xe hai cửa gốc.

Từ gốc repo, dùng Blender 5.3 với lệnh `blender -b --factory-startup --python-exit-code 1 -P scripts/split-sedan-doors.py`. Script đọc bản liền thân ở commit `a4503832`, dùng đường ráp đánh dấu thủ công trên atlas 1024 px, chia tam giác theo biên UV và nội suy về mặt xe. Khi thay atlas cần vẽ lại biên. Gương đi theo cửa trước. Kính tam giác sau, bậc cửa và trụ giữa đứng yên. Mặt trong có mép vát, tay kéo và bệ tì tay. Ghế, sàn và trụ giữa chỉ dựng khi mở cửa.

| Mẫu         |    Byte | Tam giác GLB | Lệnh vẽ đóng → mở |
| ----------- | ------: | -----------: | ----------------: |
| Hai cửa gốc |  92.672 |        2.032 |           12 → 12 |
| Bốn cửa Lab | 119.848 |        4.482 |           16 → 17 |

Chrome WebGL2 headless, toàn cảnh Lab. Mẫu mới đo ở 1150 × 590, camera 5.6,1.5,0.1 và hai góc chéo. Số cũ từ lượt đo 980 × 510 ở trên. Lưới nội thất phát sinh khi mở cửa nằm ngoài số tam giác GLB. Chưa đo tốc độ trên điện thoại. Giữ mẫu này trong Lab.

Bản lề mỗi cửa đặt ở mép trước, sát mặt ngoài vỏ, tính từ hình học khi xuất. Bản lề cũ nằm sau mép trước 1,3–4,6 cm nên phần cánh phía trước quay vào thân. Kiểm tra va chạm bằng `blender -b --factory-startup --python-exit-code 1 -P scripts/check-sedan-doors.py`, quét 0°–68° bước 2° cho từng cửa và các tổ hợp trước/sau cùng bên.

| Lần đo           | Cửa trước xuyên thân | Cửa sau xuyên thân    | Cửa sau chạm cửa trước đóng |
| ---------------- | -------------------- | --------------------- | --------------------------- |
| Bản lề cũ        | 4,10 mm, 6°–68°      | 0,55 mm, 4°–8°        | 8°–68°                      |
| Bản lề mép trước | Không                | 3,96 mm, 2°–8° và 68° | Không                       |
| Cửa dày, gioăng  | Không                | Không                 | Không                       |

Lượt 19:50 làm mượt đường ráp trước khi cắt, khung kính dày 33 mm, mép gập sơn 20 mm, gioăng quanh cửa và lỗ khoét, nẹp bậc sáng và ốp trong cửa xám ấm. Quét lại cả bốn cửa xuyên thân 0 mm, kể cả vòm bánh, không chạm nhau. Khe bậc cửa khi đóng 1,9 mm cửa trước và 1,8 mm cửa sau. Lưới nội thất chuyển sang vật liệu có ánh sáng (MeshStandardMaterial, màu vật liệu 0x8a8a8a thay bóng nóc), thêm gờ ôm hai ghế trước và trụ B màu ốp, vẫn một lệnh vẽ. Còn chân kính cửa sau hơi góc cạnh khi xem sát và viền mép sau cửa sau hơi ngả cam.

#### Kiểm kê cửa và chỗ ngồi

Cả 11 ô tô hiện có đều có hai node cửa trước. Trong Lab có thể thử từng bên độc lập. Game dùng một góc có dấu cho lượt lên xuống, chọn bên theo lối tiếp cận. Nút mở cửa phụ không cấp chỗ cho hành khách. Xe bốn chỗ có thể có hai hoặc bốn cửa bên. Nếu triển khai hành khách, cần gán cửa theo cấu trúc xe và vị trí ghế. Chưa duyệt thay đổi quyền chở người hay logic ghế sau.

Kiểm tra thêm tám mẫu ở góc chéo sau khi mở cửa lái. Fullsize SUV lộ bánh và nền, Coupe và Sport có mép dưới cửa nhô ra, Muscle và Supercar lộ khe sàn, Jeep và Supercar EV thiếu ốp trong. Classic có cấu trúc mui mở riêng. Chưa áp dụng lớp thử cho nhóm này.

#### Số đo trước lớp nội thất khi mở cửa

Đo lại với Chrome headless WebGL2, 980 × 510, một xe và lưới, 106–154 khung được vẽ mỗi lượt xoay. Bật vật liệu thử giữ nguyên số lệnh vẽ. Falco R thêm hai lệnh vẽ cho hai cánh cửa. Ẩn cột tỷ lệ giảm một lệnh vẽ chung của cảnh.

| Mẫu sau khi chỉnh cửa | Lệnh vẽ gốc → thử | p95 gốc → thử (ms) |
| --------------------- | ----------------- | ------------------ |
| Falco R               | 9 → 9             | 8,6 → 8,5          |
| Hatchback             | 25 → 25           | 8,6 → 8,5          |
| Sedan EV              | 12 → 12           | 8,6 → 8,6          |
| SUV                   | 12 → 12           | 9,0 → 8,7          |

#### Kiểm tra nhanh khi xoay xe trước khi tách cửa · 17/12/2026

Chrome headless, WebGL2, cửa sổ 980 × 510, một xe cùng lưới và cột tỷ lệ. Đếm lệnh vẽ của cả cảnh trong khung có vẽ khi kéo chuột qua lại. Khoảng cách giữa các lần requestAnimationFrame chỉ là số đo trình duyệt. Mỗi lượt có 126–230 khung sau khi bỏ hai khung đầu. Chưa tách GPU time, chưa đo cảnh đông xe.

| Mẫu       | Lệnh vẽ gốc → thử | p95 gốc → thử (ms) |
| --------- | ----------------- | ------------------ |
| Falco R   | 8 → 8             | 8,7 → 8,5          |
| Hatchback | 26 → 26           | 8,5 → 8,8          |
| Sedan EV  | 13 → 13           | 8,5 → 8,7          |
| SUV       | 13 → 13           | 8,5 → 8,6          |

Lượt đầu có viền sáng quanh kính SUV, sau đó đã thay vùng chữ nhật bằng đường bao kính và gioăng. Cần kiểm tra mặt nạ đèn hậu Sedan EV khi xem gần. Chưa dùng kết quả thử ngắn này để chốt ngân sách.

### P3 · Sport đỏ và Supercar cam · 17/12/2026

Giữ hai mẫu gốc theo quyết định của chủ dự án. [Trước](vehicles-upgrade-review/before/p3-sport.jpg) · [Sau](vehicles-upgrade-review/after/p3-sport.jpg). Hàng trên là Sport, hàng dưới là Supercar. Lab tại 3127, cùng ánh sáng và camera lần lượt `4.2,1.8,4.2`, `0,1.3,5`, `5,1.2,0`, `-4.2,1.8,-4.2` và `5,1.2,0` mở cửa lái 1 radian (≈57°).

| Xe | Byte GLB | Tam giác | Lần vẽ | Rộng × cao × dài (m) | Xuyên cửa lái / phụ (mm) |
| --- | ---: | ---: | ---: | --- | --- |
| Sport | 80.728 → 158.724 | 7.936 → 10.000 | 15 → 11 | 1,99 × 1,17 × 4,40 | 3,04 / 2,47 → 3,02 / 2,47 |
| Supercar | 43.940 → 119.696 | 2.827 → 8.381 | 12 → 11 | 2,00 × 1,10 × 4,50 | 0,00 / 0,00 → 0,00 / 0,00 |

Mốc trước là GLB đã sửa bản lề ở `40c8404e`. Đếm primitive theo từng node, gồm bốn bánh, chưa tính bóng và biển số động. Quét `scripts/check-car-doors.py` từ 0 đến 60° cách 2°. Sport còn xuyên nhẹ ở 4°. Giữ nguyên transform mọi node, điểm đứng và ghế.

Dựng bằng Blender 5.3 với `-b --factory-startup --python-exit-code 1 -P scripts/refine-sport-cars.py -- INPUT OUTPUT`, INPUT chứa hai GLB sau hai lượt tách cửa ở revision trên. Script đọc màu atlas theo UV, tách sơn khỏi kính và viền, dùng vertex color và một ảnh 32 × 1 cho độ nhám và kim loại. Không đổi ảnh của mẫu khác. Dựng lại cho cùng SHA-256. Chưa đo p95, bộ nhớ khi đổi xe, Garage, phố và điện thoại thật. Chưa duyệt phát hành.

### P4 · Đánh giá năm mẫu Strada còn lại · 17/12/2026

**Quyết định 17/12/2026.** Trong năm mẫu dưới đây, chỉ Strale 82 đã thay mô hình `muscle`. Giữ nguyên mã, giá, chỉ số và quyền sở hữu. Corsa 6S, Livia Turismo, Rocca Q4 và Borgo Furgone tiếp tục ở Lab. Bảng ghi số đo nguồn và đề xuất ban đầu.

Dựng từ `lab/imported/strale.glb` bằng `node scripts/build-falco-game.mjs ../Strada strale` với biến `BLENDER` trỏ tới Blender 5.3. GLB game 212.676 byte, 12.566 tam giác tính cả bánh. Hai cửa đạt 0,00 mm xuyên thân trong phép quét 0–60° bước 2°. Bán kính lăn dùng trung bình bánh trước 0,317 m và sau 0,329 m. [Xem Muscle trong Lab](http://127.0.0.1:3127/lab/vehicles?strada=1&id=muscle).

Falco R đã thay Ô tô điện cao cấp (`supercar_ev`). Năm mẫu dưới đây đo trong Lab cùng camera `cam=4.2,1.8,4.2`, tam giác tính cả bánh. Cả năm cùng giấy phép MIT của Strada 49c6e86, sơn và kính dùng vertex color, không ảnh bề mặt, 2 lần vẽ, chưa tách cửa.

| Mẫu | Kiểu | Byte | Tam giác | Kích thước (m) | So với xe đang dùng | Đề xuất |
| --- | --- | ---: | ---: | --- | --- | --- |
| Corsa 6S | Coupe thể thao | 118.740 | 8.694 | 2,19 × 1,31 × 4,52 | Sport đỏ 82.500 byte, 8.052 tam giác, mâm đen liền khối | Giữ Sport gốc theo quyết định P3. Corsa chỉ để tham khảo |
| Strale 82 | Thể thao cổ điển | 138.944 | 10.290 | 2,13 × 1,26 × 4,46 | Muscle xuyên thân 17,9 mm khi mở cửa | Đã thay mô hình `muscle` |
| Livia Turismo | Wagon | 233.532 | 14.832 | 2,23 × 1,54 × 4,50 | Chưa có wagon | Xe mới hạng trung hoặc taxi NPC. Gỡ biển số dán sẵn |
| Rocca Q4 | SUV | 247.248 | 15.248 | 2,32 × 1,71 × 4,66 | Fullsize SUV 555.244 byte, xuyên 4,25 mm | Thay mô hình `fullsize_suv`, nhẹ hơn hơn nửa. Gỡ biển số dán sẵn |
| Borgo Furgone | Xe tải van | 213.232 | 14.748 | 2,12 × 1,76 × 4,41 | Chưa có van | Xe NPC giao hàng, để sau theo STR-13. Gỡ biển số dán sẵn |

Supercar cam giữ mẫu gốc đã nâng cấp ở P3. Số đo Sport trong bảng P4 thuộc lượt đánh giá trước đó. Cả năm mẫu vượt mốc 3.000 tam giác của trang 29 như Falco, cần đo thêm hiệu năng trong phố đông. Ảnh: `C:/Users/HuynhPhan/AppData/Local/Temp/claude/s/811994135943/scratchpad/p4/`.

## Lái thử Falco R

[Mở sân thử cục bộ](http://127.0.0.1:3127/lab/vehicles?strada=1&drive=1) hoặc chọn **Lái thử Falco R** trong danh sách xe thử. Dùng W/S tăng ga và phanh rồi lùi, A/D rẽ, Space kéo phanh tay, C đổi ghế lái và bám sau, Q/E nhìn ngang ở ghế lái, giữ B nhìn sau và R về vạch xuất phát. Để thử drift, tăng lên khoảng 35 km/h rồi giữ hướng cua và nhấn Space. Trên cảm ứng, giữ Ga, Trái hoặc Phải và Drift cùng lúc. Nhả phanh tay để xe lấy lại độ bám. Nhấn C để xem vệt lốp sau. Nhấn Thoát để về phòng xe.

Sân thử chỉ chạy cục bộ. Xe dùng tốc độ Supercar trong cấu hình và cùng hàm `driveInput` với game. Camera ghế lái hiển thị cabin, vô-lăng, đồng hồ km/h và tay của avatar male_01 theo tư thế cuối của car_enter_supercar. Vị trí và hướng của hai bàn tay bám theo vành vô-lăng từng khung hình. Tay xoay quanh điểm chạm trên vành. Drift kiểu arcade mô phỏng góc trượt giữa thân xe và hướng di chuyển. Tham khảo cách Strada tăng giảm lực phanh tay và khóa bánh sau trong `chassis.js` và `rolling.js`. Lab chưa tính lực lốp theo từng cầu. Góc ngoài dùng thân xe nhẹ. Khi chuyển góc, hai mẫu dùng chung vị trí và vận tốc. Đường tròn để luyện lái, cho phép chạy trên cỏ, giới hạn ở mép sân. Chưa mô phỏng va chạm đường phố, nhìn qua gương hay kết nối server.

### Kiểm tra trước khi đổi mẫu

- Giữ ga và cua hai phía, kiểm tra cổ tay và vô-lăng cùng hướng. Thử cả khi lùi, đổi góc, mất focus và trở lại. Góc quay trong lúc chạy giới hạn ±0,82 rad để giữ tay trên vành. Chưa có động tác buông tay bắt lại khi xoay nhiều vòng.
- Đối chiếu tốc độ HUD và đồng hồ. Cần ảnh hai góc, đo trên điện thoại thật và kiểm tra p95, bộ nhớ khi đổi góc trước khi dùng trong game chính.
- Khởi động dev tại cổng 3127. Với Chrome và thư mục npm riêng có Playwright, chạy `node scripts/check-falco-drive.mjs <playwright-prefix>`. Kiểm tra tải xe, tăng tốc, drift và phục hồi độ bám, đổi góc, đặt lại, vào lại và lùi bằng nút ở 375 px khi WebGPU bị tắt.

## PLAN

1. Kiểm kê xe hiện hành, giữ mã và quyền sở hữu. Đo mô hình trước khi quyết định thay đổi.
2. Xuất sáu ngoại thất nhẹ, Falco R chi tiết và khoang lái riêng từ gói runtime Strada 49c6e86. Dùng chung hình học bánh, đổi hướng đầu xe từ −Z sang +Z. Giữ bản gốc ngoài repo.
3. So sánh cùng camera và đèn trong lab. Kiểm tra đổi mẫu nhanh, tải cabin theo yêu cầu, xoay vô-lăng, đổi góc và trả camera. Không thay VehiclePanel đang chạy.
4. Sau thử nghiệm, tối ưu theo số đo. Trước phát hành cần duyệt mẫu và ngân sách, xác nhận quyền phân phối, đo phố đông và máy thật. Bước tích hợp riêng cần kiểm tra avatar, cửa, biển số, ghế và va chạm. Giá, chỉ số, quyền sở hữu và quy tắc lái nằm ngoài thử nghiệm.

## SPEC

- Bật thử nghiệm cục bộ bằng `/lab/vehicles?strada=1`. Không tải xe Strada mặc định ở trang khác. Mỗi lần chọn ở phòng xe chỉ tải một GLB. Khi bắt đầu lái mới nạp cả thân nhẹ, cabin, avatar và clip. Bỏ kết quả cũ khi đổi nhanh, giải phóng tài nguyên khi rời mẫu. Hiển thị lỗi nếu thiếu tài nguyên.
- Tách danh mục đang dùng và xe ứng viên. Xoay, thu phóng, so kích thước theo mét, byte tệp và tam giác tính cả bốn bánh. Số byte GLB khác bộ nhớ GPU và chi phí mạng thực.
- Camera ghế lái Falco bám điểm mắt gốc Strada. Thử xoay vô-lăng quanh trục cột lái trong khoảng ±4,43 rad của mẫu gốc. Thanh trượt này thuộc chế độ xem tĩnh. Chế độ lái thử dùng góc tay lái giới hạn bên trên.
- Kiểm tra màn hình rộng và 375 px, thao tác bàn phím, không tràn ngang. Giữ URL chụp mẫu cũ với id, shot và cam. Ghi số đo theo thiết bị, GPU, preset và đường chạy trước khi duyệt. Xem [trang 29](https://app.notion.com/p/416c4975382581ceb5b2d6d37f3a31e0) về mốc 3.000 tam giác cho xe. Mốc 9.500 trong [đợt nâng cấp ba mẫu](vehicles-upgrade-review/REPORT.md) chỉ là số tham khảo của đợt đó.
- Theo ADR-046 dùng WebGPURenderer với fallback WebGL2. Tám GLB thử và MIT notice nằm trong Git tại `apps/web/public/models/vehicles/lab/imported/`, chỉ tải khi mở Lab. Chưa duyệt đưa vào gameplay.

## Tái tạo tại máy phát triển

Avoria chỉ dùng tám GLB và giấy phép MIT trong `apps/web/public/models/vehicles/lab/imported/`. Lab đọc trực tiếp các tệp này. Từ 17/12/2026 thư mục này nằm trong Git, chuyển máy chỉ cần `git pull`. Dự án tham khảo, mã nguồn, thư viện và các scene Blender chưa dùng nằm ngoài Avoria.

Để mở lab với tài nguyên sẵn có, chạy từ gốc Avoria.

```powershell
pnpm --filter @avoria/web exec next dev -p 3127 -H 127.0.0.1
```

### Nhập lại từ bản tham khảo khi cần

Chỉ chạy bước này khi cần tạo lại bộ mẫu gốc. Lệnh xuất ghi đè tám GLB và giấy phép nên giữ riêng những mẫu đã sửa trước khi nhập lại. Công cụ chạy mã JavaScript từ bản [Strada 49c6e86](https://github.com/Leonxlnx/Strada/tree/49c6e860c5370dbeac152e8b1a59f57cb88c219a) tin cậy ở ngoài Avoria. Ví dụ hai dự án nằm cạnh nhau, chạy từ gốc Avoria.

```powershell
npm.cmd install --prefix ../Strada --ignore-scripts --omit=dev --no-save --no-audit --no-fund @gltf-transform/core@4.5.1 @gltf-transform/extensions@4.5.1 meshoptimizer@1.1.1
$env:BLENDER = "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe"
node scripts/build-strada-lab.mjs ../Strada
```

Nếu Blender đã có trong PATH thì bỏ dòng đặt biến BLENDER. Trình xuất gọi `scripts/split-falco-doors.py` ở chế độ nền với dữ liệu tạm. Có thể xuất thử vào thư mục riêng bằng `node scripts/build-strada-lab.mjs ../Strada ../Strada <thư-mục-đích>`. Ngoại thất Strada cho đổi màu sơn và mô phỏng bật tắt đèn bằng màu bề mặt. Tải ánh sáng qua `@avoria/game-client/environment` để tránh khởi tạo xe và trang bị ngoài lab.

Mở [Falco nhẹ](http://127.0.0.1:3127/lab/vehicles?strada=1) hoặc [ghế lái](http://127.0.0.1:3127/lab/vehicles?strada=1&id=falco-cabin). Thư mục imported đã commit. Sau khi dựng lại, so SHA-256 với bản trong Git trước khi commit.

## Kiểm kê GLB

Đọc accessor chỉ mục theo từng node có mesh. Đếm cả các lần dùng chung bánh. Cột cửa chỉ đếm node tên chứa door. Màu thử dùng vertex color thay shader gốc. Bản chi tiết chưa ghép cùm phanh rời, kính quang học, đồng hồ động và tay.

| Nhóm       | Tệp               |    Byte | Tam giác | Vật liệu | Node cửa |
| ---------- | ----------------- | ------: | -------: | -------: | -------: |
| Avoria     | adventure.glb     |  172236 |    11185 |        1 |        0 |
| Avoria     | bicycle.glb       |   21104 |     1230 |        1 |        0 |
| Avoria     | car_hatchback.glb |  103524 |     7253 |       11 |        2 |
| Avoria     | classic.glb       |   91580 |     3022 |        2 |        2 |
| Avoria     | coupe.glb         |   97648 |     2129 |        2 |        2 |
| Avoria     | ebike.glb         |  310712 |    30545 |        1 |        0 |
| Avoria     | fullsize-suv.glb  |  530128 |     9353 |        5 |        2 |
| Avoria     | jeep.glb          |  143044 |    10126 |       12 |        2 |
| Avoria     | moto_classic.glb  |  835844 |    30147 |        1 |        0 |
| Avoria     | muscle.glb        |  140432 |     9580 |       10 |        2 |
| Avoria     | scooter_ev.glb    |  559996 |    13137 |        8 |        0 |
| Avoria     | sedan_ev.glb      |   92672 |     2032 |        2 |        2 |
| Avoria     | sport.glb         |   76960 |     7630 |        5 |        2 |
| Avoria     | supercar.glb      |   40076 |     2520 |        2 |        2 |
| Avoria     | supercar_ev.glb   | 1249340 |    27462 |        3 |        2 |
| Avoria     | suv.glb           |  104960 |     1921 |        2 |        2 |
| Lab Strada | borgo.glb         |  213232 |    14748 |        1 |        0 |
| Lab Strada | corsa.glb         |  118740 |     8694 |        1 |        0 |
| Lab Strada | falco-cabin.glb   | 1467724 |    92742 |        1 |        0 |
| Lab Strada | falco-detail.glb  | 1828164 |   161862 |        1 |        0 |
| Lab Strada | falco.glb         |  176872 |    10603 |        1 |        2 |
| Lab Strada | livia.glb         |  233532 |    14832 |        1 |        0 |
| Lab Strada | rocca.glb         |  247248 |    15248 |        1 |        0 |
| Lab Strada | strale.glb        |  138944 |    10290 |        1 |        0 |

## Đo thử ngày 17/12/2026

Chrome headless 1280 × 720, adapter Intel Gen 9, Next dev, một xe trên sân trống. Sau khởi động, đặt lại xe và giữ W trong 3,5 giây mỗi góc đến 70 km/h. Đo khoảng cách giữa các lần requestAnimationFrame. Ghế lái trung bình 58,4 FPS với p95 33,4 ms. Bám sau 112,4 FPS với p95 16,6 ms. Mẫu ngắn, chưa đo GPU time hoặc VRAM. Lượt 5 giây đầu chạm mép sân nên chỉ dùng lượt 3,5 giây để so khi đang chạy.
