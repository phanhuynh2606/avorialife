# Phát hành config đầu game

Migration `20261205150000_early_game_unlocks` publish version mới cho `cooking`, `shipper` và `quest` trong cùng transaction. Schema dữ liệu người chơi giữ nguyên. Câu cá, việc làm thêm và các mốc cấp là config theo source. Nguyên liệu, tiến độ lò và đơn đã nhận giữ dữ liệu đã chốt. S04 nối mục câu cá ở cuối để giữ thứ tự các mục tiêu đang theo dõi.

- Trước phát hành, giữ lại payload và version Published của ba domain để có dữ liệu khôi phục. Kiểm tra xe `bicycle` trong config xe đã publish có cấp mở 5 và giá 0 Xu như mặc định.
- Phối hợp migration với chuyển phiên bản API, realtime và web trong cùng đợt. Schema Shipper cũ có thể từ chối hai trường mới. Sau khi chuyển API, làm mới cache Redis cho `config:published:cooking`, `config:published:shipper` và `config:published:quest` để tránh dùng bản cũ trong TTL 5 phút.
- Kiểm tra số lò ở nhà cấp 1–3, câu cá ở hai bờ tại cấp 4, đăng ký hạng Đạp với xe miễn phí, và S01/S04 qua API đang phục vụ người chơi. Nếu cấu hình sai, publish bản sửa với version mới. Nếu phải quay về API cũ, trả cả ba payload đã sao lưu theo schema cũ bằng version mới và làm mới cache một lần nữa.

## Đo thu nhập đầu game sau phát hành

[Bảng nhiệm vụ đầu game](https://app.notion.com/p/42cc4975382581999ee2ddecc795e6e9) yêu cầu đo Xu/giờ và tỷ lệ kéo cá thành công. Chưa có kết quả Production. Mốc 253 và 166 Xu/giờ trong task là ước tính cũ. [Mô phỏng trong repo](sim.md) ghi 271 và 165 Xu/giờ cho hồ sơ Normal. Giữ riêng hai mốc vì chưa xác định chúng dùng cùng phiên bản config.

### Triển khai bộ đo

Chạy migration `20261221235500_activity_analytics` trước khi cập nhật Prisma client và các ứng dụng. Migration chỉ thêm cột nullable `ledger_transactions.item_code` và ba bảng mới, cần khóa ngắn khi thêm cột. Không suy ngược mã hàng từ ô đồ đã bán hết. Nếu lỗi, quay về bản ứng dụng trước, giữ nguyên bảng và cột, sửa bằng migration mới.

Đánh dấu ID người chơi QA trong `analytics_exclusions` trước khi đọc kết quả. Dùng Admin Analytics với quyền `analytics.read`. Báo cáo đọc 7 ngày trượt, chia kỳ ở thời điểm publish config liên quan, theo nhóm mở phiên cấp 1–10 đến sự kiện lên cấp 11. Khi đổi config trong source cần chờ đủ 7 ngày cùng bản trước khi so sánh. Chưa có kết quả Production.

- Web dùng nhịp hồ sơ đã xác thực mỗi phút khi hiện tab. Server gộp các khoảng trùng, bỏ khoảng cách trên 75 giây. Khi lên cấp, tính đến thời điểm lên cấp nếu nhịp gần nhất còn hiệu lực. `level_up.playtime` tính bằng giây từ lúc bắt đầu thu thập. Trung vị bỏ mẫu cũ và mẫu thiếu nhịp. Mất kết nối hoặc đóng tab đột ngột có thể làm thiếu đoạn cuối phiên. Giữ khoảng chơi theo người chơi để tính tổng tích lũy.
- Ghi một lần mỗi bước thả, giật và kéo theo mã lượt. Không lấy mẫu vì mỗi bước chỉ có một kết quả. Không ghi thao tác kéo chi tiết, token hay thông tin liên hệ. Worker dọn sự kiện câu quá 13 tháng. Tỷ lệ bắt cá chia riêng theo lượt thả và lượt móc thành công, loại lượt đang chờ, báo thiếu dữ liệu nếu mẫu số bằng 0. Giá cá trong sự kiện chỉ để tham khảo.
- Chia Xu ròng theo ledger cho tổng giờ online cả nhóm, kể cả lúc làm hoạt động khác. Câu cá trừ mồi, trồng trọt cộng đơn và phần hoàn vốn nông sản từ Shipper rồi trừ hạt. Chợ Trời phân bổ doanh thu và phí theo mã hàng chốt lúc bán. Shipper trừ hoàn vốn, cộng thưởng, tip, bồi thường và trừ phí. Ba nghề tách theo ca làm.

Kiểm tra bằng `ACTIVITY_TEST_DATABASE_URL` và `pnpm exec vitest run apps/api/test/activity-analytics.db.spec.ts` trên PostgreSQL thử nghiệm. Test dùng bảng tạm và rollback. Chỉ đối soát Production bằng truy vấn tổng hợp chỉ đọc sau phát hành. Không điều chỉnh kinh tế từ số mô phỏng.
