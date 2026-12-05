# Kết quả soát P2 và đầu game

| Điểm | Kết quả | Kiểm chứng |
| --- | --- | --- |
| A1 — Shipper | Đã sửa sẵn. `ShipperPanel` truyền `board.farePct` cho cả thẻ đang giao và thẻ bảng đơn. Giá thường và giá nhanh đều giữ nguyên giá vốn, giảm phần cước theo tỷ lệ rồi làm tròn như API. HUD Shipper dùng biên nhận hoặc không hiển thị số Xu niêm yết. | `shipper.spec.ts` kiểm tra mốc đơn 16 và 31. Đã rà các chỗ đọc `rewardXu`, `fastRewardXu` ở web và game client. |
| A2 — HTX | Đã sửa sẵn. `GuildPanel` gọi lại GET khi tìm cùng từ khóa, chuyển sang giao diện thành viên nếu đơn đã được duyệt và so sánh `leaveAvailableAt` với đồng hồ cập nhật mỗi giây để mở lại nút. | `guild.test.ts` kiểm tra các quy tắc HTX. Các tình huống duyệt khi đang mở bảng và đổi trạng thái nút đã được đối chiếu code, chưa chạy với hai phiên người chơi trong trình duyệt. |
| A3 — Hôn nhân | Đã sửa sẵn. `MarriagePanel` cập nhật trạng thái hôn nhân trước GET túi. Lỗi và nút thử lại nằm ở phần gửi đồ vào Rương Tân Hôn. | `marriage.spec.ts` kiểm tra các quy tắc hôn nhân. Đã kiểm luồng lỗi qua code, chưa mô phỏng GET túi lỗi trong trình duyệt. |
| A4 — Thư | Đã sửa sẵn phần thẻ cập nhật từ POST. Bổ sung cập nhật chấm đỏ từ cùng danh sách thư đã áp biên nhận, trước các GET đồng bộ. GET bắt đầu trước biên nhận không được ghi đè số mới. | `mail-panel.spec.ts` kiểm tra thư đã nhận đủ, thư còn đính kèm và số thư còn chưa nhận từ biên nhận. Thứ tự cập nhật HUD đã được rà trong `MailPanel`, `/play` và `useBadges`, chưa tiêm lỗi mạng vào trình duyệt. |
| A5 — Thông báo | Đã sửa sẵn. `useBadges` chuyển GET lỗi thành trạng thái lỗi hoặc giữ feed cũ có cờ `stale`. Bảng chuông hiện nút Thử lại. | `notification-feed.spec.ts` kiểm tra giao diện khi GET feed cá nhân lỗi. Chưa bấm nút trong trình duyệt. |
| A6 — Thú cưng | Đã sửa sẵn. `usePanelAction` trả `false` khi server từ chối. `VetPanel` chỉ xóa nháp đã gửi khi đổi tên thành công và giữ nội dung người chơi nhập tiếp trong lúc chờ. | `pets.spec.ts` kiểm tra các quy tắc thú cưng. Nhánh giữ tên đã được rà trong form và hook, chưa tiêm phản hồi POST từ chối trong trình duyệt. |
| A7 — NPC | Đã sửa sẵn. `/play` phát `NPC_TALK_COMPLETED` sau khi POST thành công. `NpcAffinity` GET lại theo đúng POI và hủy request cũ. | Đã kiểm chuỗi POST → sự kiện → GET. Chưa chạy mô phỏng POST chậm trong trình duyệt. |
| B1 — Gợi ý đầu game | `StoryPin` nhận mốc Bếp, Bảng đơn hàng và Shipper từ snapshot Published mà `/play` đã tải qua `v1/config`. Việc làm thêm và Câu cá dùng config trong source mà server sử dụng vì hai mục này chưa là domain Published. Khi snapshot chưa có, thẻ vẫn hiển thị cấp mở truyện. | `story-steps.spec.ts` render thẻ với hai mốc Bếp và kiểm tra gợi ý Bảng đơn, Shipper với mốc khác mặc định. |

## Icon chờ xử lý

- Sinh Tố Dâu và Nước Ép Dưa Hấu có ánh xanh ở viền miệng ly.
- Lá chuối của Kẹo Lạc bị cắt phẳng ở mép trái.

Hai mục asset được ghi nhận để PO chuyển cho lượt chỉnh ảnh. Gói này sửa cách hiển thị và đồng bộ giao diện, nên không cần migration hoặc cập nhật cơ chế trong Notion 27.

## Lệnh kiểm tra

- `npx vitest run apps/web/test packages/game-config/test packages/domain/test/guild.test.ts packages/domain/test/marriage.spec.ts packages/domain/test/pets.spec.ts` chạy qua 319 test trong 49 file.
- `pnpm --filter @avoria/web typecheck` và `pnpm --filter @avoria/game-config typecheck` đều đạt.
- `pnpm --filter '@avoria/web^...' -r build`, `pnpm --filter @avoria/game-config build` và `pnpm --filter @avoria/web build` đều đạt. Web build có cảnh báo `metadataBase` và `localStorage` của Node.
- Các ca chạy bằng hai phiên người chơi hoặc cần mô phỏng lỗi và độ trễ HTTP trong trình duyệt được kiểm qua code vì môi trường này thiếu PostgreSQL/Docker cho backend local và repo chưa có bộ E2E cho các panel trên. Các test giao diện mới chạy trong Node.
