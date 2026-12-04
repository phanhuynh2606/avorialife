# Phát hành config đầu game

Migration `20261205150000_early_game_unlocks` publish version mới cho `cooking`, `shipper` và `quest` trong cùng transaction. Schema dữ liệu người chơi giữ nguyên. Câu cá, việc làm thêm và các mốc cấp là config theo source. Nguyên liệu, tiến độ lò và đơn đã nhận giữ dữ liệu đã chốt. S04 nối mục câu cá ở cuối để giữ thứ tự các mục tiêu đang theo dõi.

- Trước phát hành, giữ lại payload và version Published của ba domain để có dữ liệu khôi phục. Kiểm tra xe `bicycle` trong config xe đã publish có cấp mở 5 và giá 0 Xu như mặc định.
- Phối hợp migration với chuyển phiên bản API, realtime và web trong cùng đợt. Schema Shipper cũ có thể từ chối hai trường mới. Sau khi chuyển API, làm mới cache Redis cho `config:published:cooking`, `config:published:shipper` và `config:published:quest` để tránh dùng bản cũ trong TTL 5 phút.
- Kiểm tra số lò ở nhà cấp 1–3, câu cá ở hai bờ tại cấp 4, đăng ký hạng Đạp với xe miễn phí, và S01/S04 qua API đang phục vụ người chơi. Nếu cấu hình sai, publish bản sửa với version mới. Nếu phải quay về API cũ, trả cả ba payload đã sao lưu theo schema cũ bằng version mới và làm mới cache một lần nữa.
