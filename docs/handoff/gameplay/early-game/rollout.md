# Phát hành config đầu game

Migration `20261205150000_early_game_unlocks` publish version mới cho `cooking`, `shipper` và `quest` trong cùng transaction. Schema dữ liệu người chơi giữ nguyên. Câu cá, việc làm thêm và các mốc cấp là config theo source. Nguyên liệu, tiến độ lò và đơn đã nhận giữ dữ liệu đã chốt. S04 nối mục câu cá ở cuối để giữ thứ tự các mục tiêu đang theo dõi.

- Trước phát hành, giữ lại payload và version Published của ba domain để có dữ liệu khôi phục. Kiểm tra xe `bicycle` trong config xe đã publish có cấp mở 5 và giá 0 Xu như mặc định.
- Phối hợp migration với chuyển phiên bản API, realtime và web trong cùng đợt. Schema Shipper cũ có thể từ chối hai trường mới. Sau khi chuyển API, làm mới cache Redis cho `config:published:cooking`, `config:published:shipper` và `config:published:quest` để tránh dùng bản cũ trong TTL 5 phút.
- Kiểm tra số lò ở nhà cấp 1–3, câu cá ở hai bờ tại cấp 4, đăng ký hạng Đạp với xe miễn phí, và S01/S04 qua API đang phục vụ người chơi. Nếu cấu hình sai, publish bản sửa với version mới. Nếu phải quay về API cũ, trả cả ba payload đã sao lưu theo schema cũ bằng version mới và làm mới cache một lần nữa.

## Đề xuất đo thu nhập đầu game sau phát hành

[Bảng nhiệm vụ đầu game](https://app.notion.com/p/42cc4975382581999ee2ddecc795e6e9) yêu cầu đo Xu/giờ và tỷ lệ kéo cá thành công. Chưa có kết quả Production. Mốc 253 và 166 Xu/giờ trong task là ước tính cũ. [Mô phỏng trong repo](sim.md) ghi 271 và 165 Xu/giờ cho hồ sơ Normal. Giữ riêng hai mốc vì chưa xác định chúng dùng cùng phiên bản config.

### Dữ liệu cần bổ sung

- `FishingService.cast` lưu lượt thả vào Redis có TTL. `hook` và `reel` trả cả thất bại nhưng `packages/contracts/src/analytics.ts` chưa có sự kiện tương ứng. Bộ sưu tập cá và số gói mồi đã mua không cho biết bao nhiêu lượt đã thả.
- `apps/api/src/common/player-state.ts` tính `level_up.playtime` từ ngày tạo nhân vật, gồm cả thời gian offline. Cần tổng thời gian chơi thực, gộp phiên chồng lấn của cùng người chơi và loại khoảng mất kết nối.
- `HARVEST_SELL` tham chiếu ID ô đồ. Để phân bổ thu nhập khi ô đã hết hàng, cần giữ mã món tại thời điểm bán. Dùng khoản ghi sổ thực tế và tránh cộng hai lần tiền bán, phí hoặc hoàn vốn.

### Cách đo cần duyệt trước khi triển khai

1. Giới hạn cùng khoảng quan sát, bản config và nhóm cấp 1–10. Tách tài khoản QA. Từ server ghi nhận lượt thả đã trừ mồi, giật cần thành công và kết quả theo từng lượt. Khử trùng theo lượt và giai đoạn. Không ghi token hay thông tin liên hệ.
2. Báo riêng số cá bắt được trên số lượt thả và trên số lượt đã móc câu. Tách kéo sớm, muộn, đứt dây, cá thoát, rác, bỏ lượt và lượt chưa đủ thời gian kết thúc. Mẫu số bằng 0 ghi thiếu dữ liệu.
3. Áp dụng cùng mẫu số tổng giờ chơi như [economy-sim](../../../../tools/economy-sim/src/early-game.ts). Câu cá tính tiền bán cá trừ tiền mua mồi. Trồng trọt tính bán nông sản, đơn nông trại và hoàn vốn nông sản từ Shipper trừ tiền hạt. Phân bổ tiền Chợ Trời sau phí về đúng nhóm hàng.
4. Kiểm thử local với giao dịch lặp, mất kết nối giữa lượt, hai tab, giáp mốc cấp và bán hết ô đồ. Đối soát tổng Xu với ledger. Chỉ sau khi có dữ liệu và kết nối Production bảo mật mới truy vấn tổng hợp chỉ đọc. Không điều chỉnh kinh tế từ số mô phỏng.
