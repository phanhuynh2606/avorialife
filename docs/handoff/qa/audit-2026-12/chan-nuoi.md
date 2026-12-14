# Soát chăn nuôi

**Kết quả: 0 P0 · 1 P1 · 2 P2.** Bằng chứng dẫn theo commit trước sửa `11f096d`. Đối chiếu config repo, mô phỏng vòng đời và Notion 27.

## P1

### Thử lại khi mất phản hồi có thể mua thêm một con hoặc một bao cám

- **Bằng chứng** — `apps/web/src/components/BarnPanel.tsx:41–43,69–90`, `apps/web/src/lib/api.ts:42–55,135–150`, `apps/api/src/modules/livestock/livestock.service.ts:170–256,694–707`.
- **Tái hiện** — Mua giống khi chuồng còn nhiều ô, hoặc mua bao cám. Giao dịch đã commit nhưng phản hồi mạng bị mất, rồi thử lại thao tác.
- **Mong đợi** — Lần thử lại giữ key gốc và nhận kết quả đã ghi.
- **Thực tế** — Lỗi mạng là `ApiError` status 0. Panel xóa key với mọi `ApiError`, nên lần thử lại dùng key mới và có thể trừ Xu lần nữa.
- **Đã sửa** — Dùng helper retry chung. Giữ key khi mạng lỗi, phản hồi thành công bị đứt, server trả 5xx hoặc lần trước còn đang xử lý. Test không cần DB kiểm tra các lần thử lại phát cùng key.

## P2

### Chuồng hiển thị số liệu mặc định dù API dùng bản đã publish

- **Bằng chứng** — `apps/web/src/components/BarnPanel.tsx:47–55,96–143,184–185`, `apps/api/src/modules/livestock/livestock.service.ts:49–82,170–193,221–238,648–680`.
- **Tái hiện** — So màn hình chuồng với config sau khi Admin thay đổi một giá, cấp mở hoặc số lứa của vật nuôi.
- **Mong đợi** — Giá, cấp, cám và số lứa trên thẻ khớp bản server dùng để xử lý.
- **Thực tế** — Sức chứa và trạng thái con già đến từ server. Nhiều chi tiết thẻ giống, công thức cám, nâng chuồng và mẫu số đếm lứa vẫn lấy `LIVESTOCK_CONFIG` từ bundle. Người chơi có thể thấy giá cũ hoặc nút khóa theo cấp cũ.

### Các đoạn cũ của Cẩm Nang và mô phỏng còn mô tả ao cá trước chuyển đổi

- **Bằng chứng** — Notion 27, bảng Ao Cá Đồng và mục C.2. `docs/handoff/gameplay/livestock-lifecycle-sim.md`, mục «Đề xuất ao cá Lv17». `packages/game-config/src/livestock.ts:167–204`.
- **Tái hiện** — Đối chiếu dòng 60 phút, một cá, 50 XP và đoạn tích hai mẻ với phần «Ao cá nuôi theo mẻ» ngày 05/12 và config hiện hành.
- **Mong đợi** — Mẻ mới dùng 120 phút, hai phần Thính, 90 XP, bán nguyên 215 Xu hoặc nhận bốn Cá Tươi. Tồn tối đa một mẻ mỗi slot. Phân biệt cá cũ được chuyển tiếp theo version.
- **Thực tế** — Mục vòng đời mới khớp config, nhưng bảng và đoạn cũ còn lẫn luật trước chuyển đổi. Máng bậc 1 hiện là 16 phần theo sức chứa bốn slot, hai chu kỳ và hai phần/mẻ. Chưa sửa số hoặc dọn nội dung cũ trong Notion.

## Đã kiểm, ổn

- Xây/nâng/mua giống kiểm cấp, khóa chủ chuồng và chặn vượt bậc hoặc sức chứa. Gà và vịt dùng chung số ô.
- Mua cám trừ ví và thêm túi trong transaction. Đổ máng dùng cám túi trước rồi đến công thức nông sản nếu chọn, chặn vượt máng và kiểm lại Thể lực trong lần ghi.
- Quyết toán theo thời điểm. Gà, vịt, bò ngừng bắt đầu chu kỳ khi lần lượt đủ 6, 6, 8 lứa theo mặc định. Làm thịt nhận cả sản phẩm còn tồn và thịt, xóa đúng con già. Túi đầy làm rollback toàn bộ. Biên nhận làm thịt vẫn replay được khi Redis hết hạn.
- Ao cá giữ sản lượng/XP version cũ đối với mẻ tương thích. Mẻ mới bán nguyên hoặc nhận đủ sản phẩm một lần. Cả hai loại nhận giữ khóa người chơi và dùng chung cơ chế chốt chuồng.
- `BarnPanel` làm mới chuồng, túi, hồ sơ và chấm đỏ sau thao tác. Kiểm tra bằng đọc code và test logic, chưa chạy hai tab trên trình duyệt.
