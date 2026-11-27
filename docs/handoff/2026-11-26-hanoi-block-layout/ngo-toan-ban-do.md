# Rà ngõ toàn bản đồ Hoàn Kiếm

Đối chiếu toàn bộ phần trong đường bao `/lab/hanoi`, gồm các khu đã làm, với dữ liệu OpenStreetMap hiện có, 592 đoạn `path/service/minor` từ tile OpenFreeMap lưu cục bộ và các phiên bản trước khi nắn, cắt hoặc bỏ ngõ (`3cab6f9`, `55d82ac`, `a4792b7`, `1ed2a21`). Các đoạn dưới đây đi theo tim OSM, với đầu nối được chỉnh vào tim đường lab. Bề rộng lát 2 m là quy ước của lab. Các số đo bỏ phần đường bên ngoài đường bao.

| Đoạn mới | Nguồn | Điểm nối trong lab | Dài |
| --- | --- | --- | ---: |
| #-23024, lối nội khu phía đông hồ | [OSM 1558737327](https://www.openstreetmap.org/way/1558737327), khôi phục tuyến #743 | Phố Đinh Tiên Hoàng #671, giao lối #271 và giữ đầu cụt theo OSM | 72,9 m |
| #-23025, Ngõ Huyện | [OSM 1525451876](https://www.openstreetmap.org/way/1525451876) | Đường bao và Phố Lý Quốc Sư #565 | 31,1 m |
| #-23026, Ngõ Huyện | [OSM 399607413](https://www.openstreetmap.org/way/399607413) | Đường bao và Phố Ấu Triệu #567 | 39,2 m |
| #-23027, Ngõ Nguyễn Hữu Huân | [OSM 599128288](https://www.openstreetmap.org/way/599128288) | Đường bao, Phố Nguyễn Hữu Huân #579 và nhánh #-27115 đã làm | 27,8 m |
| #-23028, nhánh Hàng Dầu | [OSM 1135420640](https://www.openstreetmap.org/way/1135420640) | Phố Hàng Dầu #461 và nhánh #-23029 | 23,2 m |
| #-23029, nhánh Hàng Dầu | [OSM 1135420641](https://www.openstreetmap.org/way/1135420641) và [đoạn vỉa hè OSM 1558764162](https://www.openstreetmap.org/way/1558764162) | Lối #470, nhánh #-23028 và ngách #-27045 | 52,2 m |
| #-23030, Phố Gia Ngư | [OSM 28193031](https://www.openstreetmap.org/way/28193031) | Phố Hàng Đào #647 và đường bao phía bắc | 36,2 m |

Đã đi đủ 7 đoạn bằng phím W trên bản lab sau khi các lớp đồ họa tải, từ điểm nối đầu tới điểm cuối. Kiểm tra ảnh dọc tim và các miệng ngõ. [Ảnh đầu và cuối từng đoạn](./images/ngo-wasd-7-tuyen.jpg) · [Log tọa độ](./ngo-wasd-log.json)

Lượt đi Hàng Dầu phát hiện bậc Tượng đài Cảm Tử Quân lấn vào nút nối. Đã nắn hai nhánh #−23028/#−23029 để hành lang lát rộng 2 m đi qua giữa bậc và hai bồn hoa. Mép hành lang cách bậc ít nhất 0,13 m và cách bồn hoa ít nhất 0,23 m. Tượng đài và bồn hoa nguồn giữ nguyên. [Ảnh trước và sau](./images/hang-dau-bac-tuong-dai.jpg)

## Các ID cũ cần đối chiếu

So bản `3cab6f9` với lab đầu lượt này cho thấy 20 ID ngõ/ngách cũ vắng mặt. Phần lớn các ID cũ được đặt trong quy trình nhập và phân loại, nên tên cũ chỉ là chỉ mục đối chiếu.

| ID cũ | Kết quả |
| --- | --- |
| #743 | Khôi phục bằng #-23024. |
| #720–#724, #726, #751, #752 | Các tim cũ đều nằm trong dải 2,5 m quanh những đường đang có trong lab. Giữ một lớp đường tại mỗi vị trí. |
| #742, #744, #749, #771, #778, #790 | Hành lang theo tim cũ giao vật cản hoặc vùng giữ nguyên. Riêng #744 trùng [OSM 599510061](https://www.openstreetmap.org/way/599510061), cần xác minh điểm cuối và lô fill #3268 trước khi mở. |
| #758, #759 | Phần chính trùng đường nội bộ gắn `access=private` ở [OSM 1087731720](https://www.openstreetmap.org/way/1087731720) và [OSM 1087731719](https://www.openstreetmap.org/way/1087731719). |
| #745, #786 | Tim cũ chủ yếu chạy song song với phố hoặc lối đi hiện có. Dữ liệu OSM mới chỉ trùng vài mét ở đầu nối, cần xác minh phần tuyến còn lại. |
| #784 | Phần lớn trùng đường đang có. Các đoạn sai khác rời nhau dài dưới 5 m mỗi đoạn. |

Ngõ Hàng Chỉ có tim OSM rõ nhưng hành lang giao #75, #111 và #114. Ngõ Nhà Chung giao #190/#193 và lô fill #2810. Giữ hai tuyến trong danh sách rà chi tiết. Việc nối đường bao dùng ranh giới của lab, nên đoạn ngoài ranh hoặc đi tiếp ngoài đời sẽ dừng ở mép bản đồ.

## HK-022 · Báo Khánh

- **#232, Đình Nam Hương.** PO đã duyệt ngoại lệ cho cổng khách phía tây trong `/lab/hanoi`. Hướng đình đông nam, cổng tam quan phía hồ và footprint va chạm của #232 được giữ nguyên. Lối khách từ 75 Hàng Trống nối tim lối #411 đến cổng nhỏ và chiếu nghỉ bên ngoài. Bậc và cửa phía tây mô phỏng lối lên đình, còn vùng chơi dừng ở chiếu nghỉ. Đã đi thử liên tục qua 6 điểm từ phía phố Hàng Trống tới chiếu nghỉ. [Ảnh cổng và chiếu nghỉ](./images/hk-022-nam-huong-cua-tay.jpg) · [Cửa chính trên OSM](https://www.openstreetmap.org/node/11832076989) · [Hồ sơ tu bổ đình](https://www.disantrunghung.com/tin/dinh-nam-huong-hoan-kiem-ha-noi/326/vi)
- **#231, khối Báo Nhân Dân.** Mặt bằng nhà [OSM #701882969](https://www.openstreetmap.org/way/701882969) trùng #231 và nằm trọn trong [khuôn viên cơ quan](https://www.openstreetmap.org/way/1582903167). Báo Nhân Dân xác nhận cổng và Trạm Đọc đón khách ở 71 Hàng Trống. Hồ sơ ghi #231 là khối nội bộ, nên giữ tuyến phố và lối đến cổng công cộng của khuôn viên. [Cổng 71 Hàng Trống](https://nhandan.vn/thoi-quen-dung-doc-bao-nhan-dan-va-nhung-khong-gian-mo-post947589.html) · [Trạm Đọc](https://nhandan.vn/bao-nhan-dan-ra-mat-dien-mao-moi-cua-tram-doc-tai-71-hang-trong-post1004949.html)

## HK-026 / HK-027 · Nhà Chung

Đã rà chung 25 nhà chưa có lối trong hai ô. Bản lab bổ sung bảy lối tới cửa và một đoạn nối vào mạng ngõ. Tất cả mặt bằng nhà được giữ nguyên. [Ảnh đi thử cả cụm](./images/nha-chung-di-thu.jpg) · [Log tọa độ](./nha-chung-wasd-log.json)

| Đoạn | Kết quả |
| --- | --- |
| #−27118 đến #−27123 | Các lối từ đường bao lab tới #40, #42, #44, #45, #525 và #526. Đây là lối vào trong lab ở rìa bản đồ. |
| #−27124 | Nối ngách #−27006 tới lối cửa #134. |
| #−23031 | Khôi phục 5,78 m đầu [ngõ OSM 1523244025](https://www.openstreetmap.org/way/1523244025), từ #588 tới lối #−21022 đang phục vụ cửa #2810. |

Thử cắt hành lang 2 m theo tim OSM qua #2810 làm mặt bằng lô fill giảm từ khoảng 15,2 m² còn 5,8 m². Giữ #2810 và nối vào cửa đang có. Phần kéo dài còn vướng #190/#193. Bỏ phương án nối sâu tới #148/#149/#150 và #283 khi phát hiện tim đường chạm mặt bằng nhà trên Overture. HK-026 còn 14 nhà cần rà. HK-027 còn #193, #238, #241 và #283.

## HK-032 / HK-035 · Quang Trung – Hai Bà Trưng

Đã rà 35 nhà còn thiếu lối và đối chiếu hành lang rộng 2 m, thềm cửa, mặt bằng nhà Overture và lớp bảo vệ lab. Trong phạm vi bản đồ nguồn, các phương án giữ lại có hành lang và thềm ngoài mặt bằng nhà Overture. Mặt bằng toàn bộ nhà, hồ, cây xanh nguồn và lô dịch vụ của lab được giữ nguyên.

| Ô | Xử lý trong lab | Còn lại |
| --- | --- | --- |
| HK-032 | Ba nhánh #−27125 đến #−27127 tới #205, #269, #300. Đoạn #−23032 dài 8,63 m nối phố Hai Bà Trưng #667 với lối #395, dựa trên phần đầu [OSM 599635074](https://www.openstreetmap.org/way/599635074). Dịch đoạn nối khoảng 2,2 m sang phía đông để mép lát rộng 2 m nằm ngoài bệ showroom. | 18 nhà còn thiếu lối được xác minh. Phần sâu của OSM 599635074 chạm vùng bảo vệ. |
| HK-035 | Sáu lối từ đường bao tới #49, #50, #56, #60, #65, #67. Đây là các lối sát rìa lab. | 8 nhà còn thiếu lối được xác minh. [OSM 599622822](https://www.openstreetmap.org/way/599622822) chủ yếu nằm ngoài phạm vi lab và có thẻ `service=drive-through`. |

[Ảnh đi thử](./images/quang-trung-hai-ba-trung-di-thu.jpg) · [Log tọa độ](./quang-trung-wasd-log.json)

## HK-037 / HK-038 · Tràng Tiền – Ngô Quyền

Đã rà 21 nhà còn thiếu lối. Lab bổ sung 12 nhánh rộng 2 m tới 15 cửa. Hai nhánh dùng chung cho các cửa liền kề. Ba nhánh #−27143 đến #−27145 rẽ trực tiếp từ Ngõ 39 tới #463, #464 và #465. Lượt đi thử phát hiện lớp cỏ phủ lên ba thềm cửa này. Đã cắt lớp vườn do lab sinh theo cả phần lát ngõ và thềm cửa, tổng cộng khoảng 54,35 m² trong cụm. Toàn bộ mặt bằng nhà, cây xanh nguồn và lô dịch vụ được giữ nguyên.

| Ô | Xử lý trong lab | Còn lại |
| --- | --- | --- |
| HK-037 | #−27134 nối lối hiện hữu #363 tới #394. #−27135 đến #−27142 nối các cửa còn lại với đường bao lab, trong đó #−27137 theo 8,41 m tim [OSM 1227171730](https://www.openstreetmap.org/way/1227171730) tới lối cửa #404. #−27143 đến #−27145 nối vào Ngõ 39. Các lối còn lại được thiết kế theo mặt bằng lab. | #393, #395, #397, #398 và #401 còn vướng mặt bằng nhà tham chiếu hoặc ranh bảo vệ. Giữ #457 và #535. |
| HK-038 | Rà miệng Ngõ 39 tại Tràng Tiền. | Chưa xác minh được hành lang đủ rộng tới #532. Giữ #532 và khối bảo vệ #541. |

Đi thử bằng phím W từ phố Tràng Tiền qua Ngõ 39 #−23023 dài 77,8 m tới đường bao lab, rồi kiểm tra riêng từng nhánh và thềm của 15 cửa. [Ảnh đi thử](./images/trang-tien-ngo-quyen-di-thu.jpg) · [Log tọa độ](./trang-tien-wasd-log.json)

## HK-036 / HK-039 · Bà Triệu – Hai Bà Trưng – Quang Trung

Đã rà 10 nhà và mở bảy ngách rộng 2 m. Các nhà OSM và khối bảo vệ giữ nguyên footprint. Ba lô fill được thu trong ranh cũ và giữ lối cửa. Diện tích #1220 từ 139,18 xuống 120,00 m², #1226 từ 128,05 xuống 112,75 m² và #2519 từ 71,17 xuống 43,53 m². Cắt khoảng 52,23 m² lớp vườn lab trong phạm vi hai ô để lát ngách và thềm.

| Ô | Lối mở trong lab | Còn lại |
| --- | --- | --- |
| HK-036 | #299 nối Ngách 4 / Ngõ 23 Bà Triệu qua #−27147. #303 nối Ngõ 23 qua #−27148. #305 nối nhánh #−23010 qua #−27149. #360 nối nhánh #−27092 qua #−27150. #369 nối đường bao lab qua #−27151. | #289, #351 và #359 còn vướng nhà hoặc mặt bằng Overture. Giữ nguyên #290, #312 và #367. |
| HK-039 | #273 và #552 nối đường bao lab qua #−27146 và #−27152. Hai đường dịch vụ OSM gần #273 chạm footprint #208. | Đã nối cả hai nhà trong danh sách rà. Giữ nguyên #153, #208 và #209. |

Các nhánh mới được thiết kế theo mặt bằng lab. Hai đường dịch vụ cạnh #208 được ghi để đối chiếu. [OSM 1396498172](https://www.openstreetmap.org/way/1396498172) · [OSM 1396498173](https://www.openstreetmap.org/way/1396498173)

Ảnh tầm mắt cho thấy cửa của ba lô fill lệch cạnh sau khi thu gọn và biển Ngách 4 vướng đoạn rẽ vào #299. Đã dùng chính mặt bằng sau khi cắt để chọn cửa và đưa biển ở hai đầu Ngách 4 sang mép lối trong lab.

[Ảnh đi thử](./images/ba-trieu-quang-trung-di-thu.jpg) · [Log tọa độ](./ba-trieu-wasd-log.json)
