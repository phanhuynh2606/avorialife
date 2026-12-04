# FIX-5 — Kết quả sửa lỗi audit tháng 12/2026

## Kết quả

| Hạng mục | Thay đổi | File |
| --- | --- | --- |
| Showroom Anh Khoa | Footprint bục chữ nhật xoay theo xe, bục xoay dùng hình tròn. Bảng giá, chậu cây, quầy và góc chờ có collider theo vị trí hiển thị. Đã kiểm ba dải đi rộng 1,2 m sau khi tính bán kính nhân vật 0,30 m. | `packages/game-config/src/interiors.ts`, `packages/game-config/test/hanoi-world.spec.ts`, `packages/game-client/src/interior/showroom.tsx` |
| Chăn nuôi | Khoá nút mua con giống, nâng bậc, dựng chuồng và làm ao dưới cấp mở khoá. Nút hiển thị “Cần Cấp X” theo cấu hình. | `apps/web/src/components/BarnPanel.tsx` |
| Hôn nhân | Hoàn phí trong transaction, trả cờ `proposalExpired` và lưu kết quả idempotency để client báo đúng khi thử lại. Lỗi tải túi xuất hiện riêng ở phần gửi vào rương. | `apps/api/src/modules/marriage/marriage.service.ts`, `apps/api/test/marriage.db.spec.ts`, `packages/contracts/src/marriage.ts`, `apps/web/src/components/MarriagePanel.tsx` |
| Thú cưng | Phát sự kiện sau khi vuốt ve thành công. Chốt Thể lực theo tốc độ cũ trước khi điểm thân mở buff, kể cả khi vượt mốc nhờ đồ ăn. Giữ tên nháp nếu API đổi tên lỗi. | `apps/api/src/modules/pets/pets.service.ts`, `apps/api/test/pets.db.spec.ts`, `apps/web/src/components/VetPanel.tsx`, `apps/web/src/hooks/use-panel-action.ts` |
| HTX, hộp thư, thông báo | Tìm lại HTX với cùng từ khoá và tự mở nút khi hết hạn chờ. Hộp thư cập nhật từ biên nhận POST, gọi `onChanged()` trước GET và báo riêng lỗi tải lại. Feed cá nhân hiện lỗi và nút thử lại, giữ bản đã tải nếu có. | `apps/web/src/components/GuildPanel.tsx`, `apps/web/src/components/MailPanel.tsx`, `apps/web/src/components/notifications/NotificationFeedPanel.tsx`, `apps/web/src/hooks/use-badges.ts` |
| Độ thân NPC | Bỏ chờ 600 ms và tải lại khi nhận sự kiện hoàn tất nói chuyện ở đúng POI. | `apps/web/src/components/NpcAffinity.tsx` |

Ảnh top-down lấy mẫu từ `interiorWalkable` theo lưới 5 cm. Viền đen biểu diễn footprint nhìn từ trên, viền xanh đánh dấu ba dải đã kiểm. [Trước khi sửa](showroom/before.png) · [Sau khi sửa](showroom/after.png).

Đã đồng bộ vị trí bảng giá, thông báo khi lời cầu hôn hết hạn và thời điểm bắt đầu buff Thể lực ở [Notion 27 — Cẩm Nang Thế Giới & Cơ Chế Gameplay](https://app.notion.com/p/415c49753825815fba9cd72f8c7b6845).

## Claude nối tiếp phần NPC

Ở `apps/web/src/app/play/page.tsx:309–310`, ngay sau POST `v1/city/npc/talk` thành công, phát sự kiện cho POI vừa nói chuyện rồi mới refresh badge. Import `NPC_TALK_COMPLETED` từ `../../components/NpcAffinity` tại đầu file và thay callback `.then(() => refreshBadges())` tại dòng 310 bằng đoạn dưới. Khi page chưa phát sự kiện, `NpcAffinity` chỉ đọc điểm lúc mở panel.

```ts
.then(() => {
  window.dispatchEvent(new CustomEvent(NPC_TALK_COMPLETED, { detail: event.code }));
  return refreshBadges();
})
```

## Kiểm chứng

- Chạy `pnpm exec vitest run --maxWorkers=1` từ gốc với `RUN_DB_TESTS=1` và `RUN_OPS_DB_TESTS=1` trên PostgreSQL/Redis tạm ở localhost. Cả 80 test trong 11 file liên quan đều đạt, gồm showroom, livestock, hôn nhân, thú cưng, HTX, thông báo và mail. Đã sửa fixture vé đổi tên để Prisma dùng relation `player.connect`, vì fixture cũ trộn `playerId` với nested create.
- `typecheck` đạt ở web, API, realtime, contracts, game-config, game-client và domain. Build web, API và bốn package đạt. Lệnh `lint` của các workspace này là script rỗng. `git diff --check` trên các file sửa đạt.
- Đã kiểm ảnh lưới va chạm. Chưa chạy thao tác đi bộ bằng client 3D, kiểm giao diện ở viewport 375 px hoặc kiểm ở Production. Khi mở buff, phần thời gian hồi chưa đủ một điểm Thể lực bắt đầu lại từ mốc mở buff.
