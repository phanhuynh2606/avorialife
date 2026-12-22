# Kiểm tra production ngày 21/12/2026

Hai phiên Chrome riêng qua Playwright trên xomvuon.online, PC 1366 × 800 và khung nhìn 375 × 812. Bắt đầu sau khi trang chủ có ghi chú ngày 21/12 về tắt nhạc và hiệu ứng. Đăng ký hai tài khoản mới có tiền tố `qa_`, tạo nhân vật mặc định và bỏ qua hướng dẫn. Mỗi tài khoản có 200 Xu, cấp 1. Chỉ thao tác qua giao diện game, không tạo tải, không thuê quán, không can thiệp cơ sở dữ liệu.

## Kết quả ca

| Nghề | Ca thử và thẻ | Ca có lương | Kết quả sau 240 giây |
| --- | --- | --- | --- |
| A · Pha chế | [Rót theo vạch](pha-che-thu-pc.png) · [Thẻ](the-pha-che-pc.png) | [Bắt đầu](pha-che-pc.png) · [5 ly](du-5-ly-pc.png) | [200 → 460 Xu, +70 XP, 5 điểm](ket-ca-pha-che-pc.png) |
| B · Bán hàng | [Xếp kệ](ban-hang-thu-375.png) · [Thẻ](the-ban-hang-375.png) | [Bắt đầu](ban-hang-375.png) · [5 giỏ](du-5-gio-375.png) | [200 → 460 Xu, +70 XP, 5 điểm](ket-ca-ban-hang-375.png) |
| B · Nhà hàng solo | [Phục vụ](nha-hang-thu-375.png) · [Thẻ](the-nha-hang-375.png) | [Bắt đầu](nha-hang-375.png) · [5 bàn](du-5-ban-375.png) | [268 → 528 Xu, +120 XP, 5 điểm](ket-ca-nha-hang-375.png) |

Mỗi ca thử mở thẻ, không cộng Xu, XP hoặc điểm. Mỗi ca có lương trả 5 × 52 = 260 Xu. Tài khoản B nhận thêm 50 XP khi đạt 10 phiếu dịch vụ trong ngày, lên cấp 2. Bán hàng có 4 lần sửa khi khách đổi ý, 0 lỗi quét hoặc trả tiền, 0 lần thiếu hàng. Điểm nghề còn nguyên khi mở lại [Việc làm trên PC](diem-nghe-pc.png) và [375 px](diem-nghe-375.png).

**Bỏ qua ca đôi trên production theo xác nhận điều phối.** [Bạn bè yêu cầu cấp 4](ban-be-cap-1-pc.png). Xem [thử nghiệm hai người trên dev](../../gameplay/nghe-06/README.md).

## Giao diện

| Kiểm tra | PC | 375 px |
| --- | --- | --- |
| Điện thoại → Việc làm trước khi ứng tuyển | [PC](viec-lam-pc.png) | [375](viec-lam-375.png) |
| Ra phố → Trung tâm Giới thiệu Việc làm → chọn nghề | [PC](trung-tam-pc.png) | [375](trung-tam-375.png) |
| Đăng ký kinh doanh → 4/4 lô trống, cần thẻ bậc 4, 800 Xu | [PC](quan-rieng-pc.png) | [375](quan-rieng-375.png) |
| Phố Quang Trung gần Trạm Sạc Phố Nam, đèn treo và vạch dừng | [PC](nga-tu-pc.png) | [375](nga-tu-375.png) |
| Cài đặt → Âm thanh → Bật nhạc nền, Bật hiệu ứng | [PC](am-thanh-pc.png) | [375](am-thanh-375.png) |

**Lỗi hiển thị trước bản sửa.** Ở 375 px, vào phố khi chưa bật nghe, mở [ca Bán hàng](ban-hang-thu-375.png) hoặc [bảng nghề](quan-an-vat-375.png). Nút Bật nghe · Phố nằm trên bảng, sát hoặc che phần điều khiển bên phải. VoiceDock được gắn trực tiếp vào body, còn bảng nằm trong main có lớp hiển thị riêng. Bản sửa ẩn riêng nút nghe phố chưa bật khi có hộp thoại trong main. Kiểm tra CSS cục bộ ở hai kích thước, bao gồm khi đóng hộp thoại và khi đang nghe. Chưa triển khai bản sửa.

## Crab khi realtime khởi động lại

Sau chuyến miễn phí tới Trung tâm, báo giá còn 2 lượt. Khoảng 15h13 giờ Việt Nam, cả hai đang đi chuyến thứ hai tới quán trà và tiệm Cô Mai thì realtime khởi động lại trong đợt triển khai. Game báo “Chuyến Crab đã kết thúc khi mất kết nối.” rồi [kết nối lại trên PC](mat-ket-noi-pc.png) và [375 px](mat-ket-noi-375.png). Cả hai tự nối lại, không cần tải lại trang. Số dư vẫn là 200 Xu mỗi người. Lượt bị ngắt vẫn được tính, báo giá tiếp theo chỉ còn 1 lượt. Thông báo không nói rõ điều này. Dùng nốt lượt miễn phí để tiếp tục hành trình.

Sau khi nhận lương, B dùng [192 Xu đi Quán Ăn Vặt](crab-bao-gia-375.png), còn 268 Xu trước ca Nhà hàng. A dùng [182 Xu đi Trạm Sạc Phố Nam](crab-bao-gia-pc.png), còn 278 Xu. Hai chuyến trả phí đều hoàn thành. Chưa kiểm tra hoàn tiền khi một chuyến trả phí bị ngắt.
