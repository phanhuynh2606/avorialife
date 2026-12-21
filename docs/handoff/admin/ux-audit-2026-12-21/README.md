# Khảo sát UX Admin · 21/12/2026

**Đề xuất chờ duyệt.** Ưu tiên ngăn gửi nhầm, chỉ rõ bước tiếp theo khi tạo sự kiện và bỏ thông tin trạng thái không có bằng chứng. Giữ nguyên phân quyền, xác thực, nhật ký và kiểm tra phía máy chủ.

## Tạo sự kiện thế nào?

1. Trong [Thông báo, thư & sự kiện](ops.png), mở [Lịch sự kiện](event.png). Chọn [mẫu](template.png), điền ba mốc giờ Việt Nam. Có thể dùng thời lượng mẫu sau khi chọn giờ bắt đầu.
2. Chọn thành phần, kiểm tra [bản xem trước](dates.png), nhập lý do và bấm **Tạo bản nháp**. Bản nháp chưa chạy.
3. Sau khi lưu, [form trở về Tạo lịch nháp](draft.png). Tìm đúng dòng vừa tạo ở danh sách phía trên, bấm **Mở lịch**, nhập lý do, bấm **Lên lịch theo bản đã lưu**, kiểm tra [hộp xác nhận](schedule.png). Khảo sát dừng trước nút xác nhận cuối.

Đây là điểm dễ tạo trùng. Thông báo “Đã lưu thay đổi” không cho biết phải mở lại lịch. Mục [Sự kiện trong cấu hình](cfg-events.png) còn là một cửa vào khác để sửa thông số mẫu.

## Nguyên nhân và thứ tự đề xuất

Ước lượng theo ngày công một người, gồm kiểm thử giao diện trên API hiện có. Các nhóm có thể dùng chung thành phần.

| Ưu tiên | Nguyên nhân và bằng chứng | Cách sửa chung và tiêu chí kiểm tra | Công |
| --- | --- | --- | --- |
| P0 | Phạm vi tác động ẩn trong mặc định. [Thư](mail.png) để trống ba bộ lọc là toàn bộ người chơi. OpsDeliveryPanels gửi thẳng sau kiểm tra biểu mẫu. [Giftcode](gift-form.png) mặc định 500 Xu, 1.000 lượt, bỏ trống ngày có thể hiệu lực ngay và vô hạn. [Tạo thành công](gift-result.png) sau một lần bấm. | Buộc chọn toàn bộ hoặc có điều kiện với thư. Cho xem lại đối tượng, thời gian, quà mỗi người, giới hạn và lý do. Nút cuối ghi rõ hành động. Quay lại giữ dữ liệu. Không suy đoán số người nhận. Dùng mẫu [xem lại ví](try-economy.png). | 1–2 ngày |
| P0 | Giao diện tự khẳng định trạng thái. [Tổng quan](try-dashboard.png) và [Giám sát](refresh.png) ghi API production ngay cả ở localhost. [Ví](try-economy.png) luôn hiện “Ledger Hash Valid · Zero Drift” bằng chuỗi cố định trong economy/page.tsx. | Bỏ cam kết không có số đo. Hiển thị môi trường khi có nguồn tin cậy, thời điểm cập nhật và trạng thái chưa xác minh. Kiểm tra local và lúc tải lỗi. | 0,5 ngày |
| P1 | Lưu xong mất ngữ cảnh. Lịch sự kiện quay về tạo mới. [Shop xe](cars.png) dẫn tới cả phân hệ [16 mẫu](try-items.png). [Tra cứu](try-game-config.png) cũng chuyển theo phân hệ. Từ cấm có cả ở Vận hành và [Kiểm duyệt](try-moderation.png). | Giữ lịch vừa lưu, hiện “Đã lưu nháp · Chưa chạy” và một nút tiếp tục lên lịch. Phân biệt sửa mẫu với mở đợt. Giữ đối tượng khi chuyển trang, cuộn tới xe đã chọn. Dùng một nơi sửa từ cấm và liên kết từ nơi kia. | 2–3 ngày |
| P1 | [31 thẻ chọn](config.png) nằm trước form. Nhiều nhóm chuyên biệt đã có hướng dẫn nhưng [Shipper](cfg-shipper.png) có 323 ô số hiển thị trong DOM, [Nhiệm vụ](cfg-quest.png) 102, [Việc làm](cfg-jobs.png) 67. Mô tả thẻ bị cắt. [Đính kèm thư](attach.png) đòi mã vật phẩm dù Giftcode cho tìm tên. | Thu gọn bộ chọn khi mở form, chia mục theo công việc, cho tìm trường, chỉ ra lỗi ngay tại ô và dẫn tới lỗi đầu. Giữ thanh kiểm tra, xem khác biệt và phát hành trong tầm nhìn. Dùng lại tìm vật phẩm theo tên. Thử trước trên ba form dài nhất. | 3–5 ngày |
| P2 | Nhãn theo mã nội bộ. [Người chơi](players-qa.png) có ADR, Ví có Task 42, ADMIN_ADJUST và Ruby/Lượng (gems) ở hai bộ chọn. [Cấu hình](cfg-energy.png) có Zod Schema, Validate, Publish. [Phân quyền](audit-detail.png), [Phân tích](period.png), [Thế giới](world.png) dùng RBAC, FTUE, presence. Cột thời gian ví bị khuất mép phải ở 1440 px. | Dùng tên nghiệp vụ và đơn vị theo dữ liệu, thống nhất tên tiền sau đối chiếu hợp đồng. Mã để trong chi tiết có sao chép. Thu gọn ID để đủ chỗ cho ngày giờ. Giữ giải thích mẫu số và UTC+7. | 1–2 ngày |
| P2 | [Hỗ trợ](try-support.png), [Góp ý](try-feedback.png) và [Báo cáo](moderation.png) chỉ trả danh sách trống khi lọc trên DB mới. Khó phân biệt hết việc với lọc quá hẹp. | Hiện bộ lọc đang dùng, nút bỏ lọc khi có điều kiện và phân biệt chưa có dữ liệu với lỗi tải. Thử thêm bằng phiếu có dữ liệu và tài khoản bị giới hạn quyền. | 0,5–1 ngày |

## Phạm vi đã thử

Chrome qua Playwright 1440 × 900, nhánh adminux tại 1a969621. Admin local và API dev biên dịch từ cùng nhánh. TOTP tắt riêng tiến trình thử. Các bài thử dùng PostgreSQL và Redis cục bộ riêng, Prisma db push trên DB mới và tài khoản QA tạo bằng script dự án. Khi chuẩn bị, API đã khởi động với tệp môi trường chung sau đó được xác định trỏ production. Hai lệnh tạo tài khoản với tệp này bị chặn trước thực thi. API đã dừng trước khi chạy QA. Chưa xác minh tác động của tác vụ nền khi khởi động. Ảnh có che một số bảng và định danh. Dữ liệu mô phỏng không đại diện cho tải thực.

- Đã chọn mẫu Khai Trương Phố Hoa Sữa, tạo nháp 22–25/12, hạn thưởng 26/12 và mở xác nhận. Đã soạn thư và thử ô đính kèm, tạo mã QAUX2026 ở local. Không gửi thư hay kích hoạt lịch.
- Đã lọc phiếu, góp ý, mở từ cấm và hàng chờ, tìm người chơi QA, nhập cộng 100 Xu và xem 200 → 300 Xu. Không ghi giao dịch. Chưa xử lý hồ sơ có dữ liệu.
- Đã tra xe, đi từ Shop sang sửa giá Xu, nhập thử rồi rời trang. Đã thử ô số đầu tiên ở từng phân hệ, không phát hành. Số trong bảng dưới là số ô số Playwright thấy khi mở mặc định, gồm cả phần phải cuộn, không tính mục đang đóng.
- Đã đổi Tổng quan sang 7 ngày, Phân tích sang 30 ngày, làm mới Giám sát, đọc số online hai khu vực và chọn dòng nhật ký. Chưa kiểm tra phân quyền với vai trò khác, tải lỗi, dữ liệu đông hoặc màn hình nhỏ.

## Ảnh từng phân hệ

| Phân hệ | Ô số | Trường thử |
| --- | ---: | --- |
| [Cây trồng](cfg-crops.png) | 5 | Giá hạt mua (Xu) |
| [Chăn nuôi](cfg-livestock.png) | 10 | Cấp mở khóa |
| [Cây ăn quả](cfg-trees.png) | 5 | Lứa cây héo |
| [Chăm sóc & Phân bón](cfg-care.png) | 22 | Tỷ lệ EXP luân canh |
| [Bếp nấu](cfg-cooking.png) | 14 | Cấp mở khóa |
| [Ăn uống](cfg-food.png) | 9 | Giới hạn điểm no/năng lượng ngày |
| [Thể lực & Nhu cầu](cfg-energy.png) | 30 | điểm |
| [Cửa hàng & Bữa ăn](cfg-shop.png) | 5 | Số bữa tối đa / ngày |
| [Chợ Trời](cfg-market.png) | 15 | Cấp mở khóa |
| [Bảng đơn hàng](cfg-orders.png) | 15 | Cấp mở khóa |
| [Túi đồ](cfg-inventory.png) | 14 | Sức chứa mỗi ô đồ (MAX_STACK) |
| [Nâng cấp nhà](cfg-home.png) | 8 | Ô số đầu tiên |
| [Xe cộ](cfg-vehicles.png) | 16 | Giá (Xu) |
| [Nâng cấp xe](cfg-vehicleUpgrades.png) | 15 | Ô số đầu tiên |
| [Mời bạn](cfg-referral.png) | 5 | Số lượt nhận tối đa mỗi ngày |
| [Nhân vật & Tiệm May](cfg-characters.png) | 14 | Ô số đầu tiên |
| [Thú cưng](cfg-pets.png) | 40 | Số thú cưng tối đa / người |
| [Kết hôn & Farm chung](cfg-marriage.png) | 18 | Cấp mở khóa |
| [Hợp Tác Xã](cfg-guild.png) | 42 | Phí thuê mỗi tuần (Xu) |
| [Bạn bè & Tương tác](cfg-social.png) | 10 | Cấp mở khóa |
| [Vặt trộm & Chó canh](cfg-steal.png) | 29 | Cấp mở khóa |
| [Thời tiết & Mùa vụ](cfg-weather.png) | 8 | Số ngày mỗi mùa |
| [Nghề Shipper](cfg-shipper.png) | 323 | Phí mở cửa (Xu) |
| [Câu cá](cfg-fishing.png) | 3 | Ô số đầu tiên |
| [Việc làm thêm](cfg-jobs.png) | 67 | Thời hạn mời ca Nhà hàng (giây) |
| [Nhiệm vụ](cfg-quest.png) | 102 | Số nhiệm vụ giao mỗi ngày |
| [Điểm danh & Hồi hương](cfg-retention.png) | 46 | Mục tiêu |
| [Khu Trò Chơi](cfg-minigame.png) | 64 | Số câu mỗi ván |
| [Sự kiện](cfg-events.png) | 24 | Số ngày gợi ý |
| [Hộp thư](cfg-mail.png) | 2 | Số ngày giữ thư hệ thống |
| [Chat & Kiểm duyệt](cfg-chat.png) | 9 | Khoảng cách tối thiểu giữa 2 tin (ms) |

## Sau khi sửa P0 · Mở đợt sự kiện

Luồng ở đầu tài liệu là hiện trạng trước sửa. Từ [Mở đợt sự kiện](after-events.png), chọn mẫu, thời gian và lý do. [Trước](draft.png) phải mở lại lịch. [Sau](after-draft.png) giữ nháp và lý do, đánh dấu dòng vừa lưu. Bấm **Lên lịch ngay** để [xem lại rồi xác nhận](after-schedule.png). Đã thử hủy và đi qua lại với Sửa mẫu sự kiện. [Chặn trùng](after-duplicate.png) dựa trên các lịch tải được, kể cả thời gian nhận thưởng. Đây là kiểm tra giao diện, không bảo đảm loại trừ thao tác đồng thời từ nhiều phiên.

## Sau khi sửa P0 · Thư và Giftcode

- [Thư trước](mail.png) → [chọn người nhận và tìm vật phẩm theo tên](after-attach.png) → xem lại [có điều kiện](after-filter.png) hoặc [toàn bộ](after-mail.png). Đã kiểm tra không chọn, lọc rỗng, quay lại giữ điều kiện, loại bộ lọc ẩn khỏi bản xem lại toàn bộ và xếp hàng thư có điều kiện trên DB riêng. Không chạy worker phát thư.
- [Giftcode trước](gift-form.png) → [nhập quà và hạn](after-gift-form.png) → [xem lại](after-gift.png). Đã kiểm tra bỏ trống ngày, chọn không hạn, quay lại rồi tạo mã có hạn. Mục đích là nhãn nghiệp vụ. API giới hạn một lần mỗi người có mã, không lọc người nhận theo nhóm. Cả hai form gửi đúng mã vật phẩm thử nghiệm khi nhập tên.

## Sau khi sửa P0 · Nguồn trạng thái

Đã đối chiếu [Tổng quan trước](try-dashboard.png) và [sau](after-dashboard.png), [Giám sát trước](refresh.png) và [sau](after-monitoring.png), [Ví trước](try-economy.png) và [sau](after-economy.png). Đã bỏ các khẳng định cố định về môi trường và kiểm tra sổ cái.
