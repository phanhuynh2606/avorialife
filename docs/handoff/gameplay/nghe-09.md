# NGHE-09 · Chủ quán và nhân viên

[Quyết định PO](https://app.notion.com/p/43dc497538258111986bc4c24503fb0b) và phê duyệt bản đầu ngày 21/12/2026. Phạm vi gồm Pha chế, Bán hàng và Nhà hàng. Không thay ki-ốt HTX.

## Nghiệm thu

1. Tại Trung tâm Giới thiệu Việc làm, người có thẻ đúng nghề từ bậc 4 đăng ký kinh doanh. Mỗi tuần game, lần mở sổ đầu chốt số lô bằng phần nguyên số người hoạt động trong 7 ngày gần nhất chia 20, giới hạn 4–36. Mặt bằng ở Hàng Trống, Hàng Gai và Hàng Đào. Một chủ một lô, mỗi lô một chủ. Thuê đến đầu thứ Hai giờ Việt Nam, giá 800 Xu gồm duy trì, không mua đứt.
2. Khi kín chỗ, ghi thứ tự chờ tuần kế. Chủ đăng ký gia hạn, ưu tiên trước hàng chờ nếu tích đủ 2 giờ ca có giao dịch. Phân theo thời điểm yêu cầu trong từng nhóm, chỉ trừ tiền khi cấp được lô. Người thiếu tiền hoặc không còn đủ điều kiện không giữ chỗ. Không tự thu tiếp nếu chưa đăng ký.
3. Chủ chọn giờ hoạt động theo giờ Việt Nam, nhập số phần nguyên liệu, mở tuyển hoặc tự đứng. Khách theo phiếu nghề trong giờ mở cửa, một người mỗi ca. Đi tới đúng biển lô để nhận ca. Kiểm tra thẻ, điểm, thời gian nghỉ, ca khác, tồn và tiền trước khi giữ chỗ. Không mở ca vượt tuần. Dùng lại thực đơn và thao tác nghề. Không tự bán khi vắng người, không chỉnh giá, không đấu giá.
4. Ký quỹ từ ví chủ trước ca cho lương tối đa và nguyên liệu, trả phần chưa dùng khi kết ca. Một phiếu thành công dùng một phần. Không trả công khi bỏ ca. Chủ tự làm nhận cả lương và lãi. Chỉ người đứng quầy nhận XP và điểm. Mất kết nối vẫn quyết toán khi truy cập lại. Khóa giao dịch và khóa duy nhất ngăn nhận ca trùng, trả trùng hoặc trừ âm.
5. W là công từ bảng bậc hiện hành sau giảm theo ngày của người làm. Khách NPC trả 150% W, nguyên liệu 25% W, thuế 10% doanh thu, lương 100% W. Lãi chủ tối đa 10% W, giảm tiếp nếu tổng phiếu trong ngày của lô đã qua mốc cao hơn người làm. Giảm doanh thu tương ứng, không giảm lương do đổi quán. Không trần ngày. Làm tròn theo Xu, giữ phần lẻ khi cộng dồn. Không phát thêm lương ngoài quyết toán. Mọi mức đọc từ cấu hình Admin, chốt luật ca tại lúc bắt đầu.
6. Kiểm tra hai tài khoản, cạnh tranh nhận ca, sai địa điểm, replay, thiếu Xu, hết tuần và bảng lương thay đổi. Đối chiếu ví và ledger với doanh thu trừ chi phí, mô phỏng cùng bảng nghề và Shipper. Kiểm tra chuột và chạm 375 px.

## Kết quả thử ngày 21/12/2026

- [Sổ chủ quán trên PC](nghe-09/quan-pc.png) · [Nhận ca ở 375 px](nghe-09/nhan-ca-375.png) · [Kết ca ở 375 px](nghe-09/ket-ca-375.png).
- Playwright Chrome với Sheet, BusinessPanel và Barista, hai tài khoản tách biệt, sự kiện qua Socket.IO cục bộ, PostgreSQL dev. Đặt vị trí ở Trung tâm và tại lô, dùng tuần thử riêng, chờ sơ chế và nấu thật rồi tua thời gian còn lại đến kết ca. Môi trường kiểm thành phần tắt âm thanh, không dựng phố 3D. 375 px dùng cảm ứng giả lập.
- Chủ thuê lô 1, mở tuyển, nhập 25 phần. Người có thẻ Nhà hàng nhận ca và ra đúng một món không hành tại bàn B. Lương 52 Xu, 14 XP và 1 điểm. Quán còn 24 phần. Doanh thu 78 Xu trừ 13 Xu nguyên liệu, 7 Xu thuế và 52 Xu lương còn 6 Xu. Trừ 800 Xu thuê, ví chủ từ 100.000 còn 99.206 Xu. Ký quỹ đã trả hết. Chênh do làm tròn giữ lại cho ca sau.
- Kiểm tra DB thêm ca tự đứng, chặn nhận trùng, sai chủ, ngoài giờ, thiếu tiền và quyết toán lặp. Kiểm tra tuyến đi bộ từ Trung tâm đến 36 điểm và va chạm với vật trang trí. Chưa kiểm trực tiếp trên máy điện thoại hoặc máy chủ triển khai.

## Vận hành

Migration chỉ thêm bảng và quan hệ, không chuyển tiền cũ. Khi lùi phiên bản, dừng nhận ca mới và quyết toán các ca mở trước, giữ bảng cùng lịch sử, sửa tiếp bằng migration mới. Không chạy lại migration cũ.
