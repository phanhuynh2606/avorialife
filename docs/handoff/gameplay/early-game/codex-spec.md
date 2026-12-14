# Đầu game cấp 1–10: hạ mốc mở khoá + bếp củi (phần nặng, Codex)

PO duyệt 05/12/2026: cấp 1–9 hiện chỉ có trồng rồi chờ, người mới bỏ game. Claude làm song song phần nhẹ và **review toàn bộ code của bạn** trước khi commit.
Đọc AGENTS.md, docs/engineering/STRUCTURE.md, skill `.agents/skills/avoria-database-migration`, `avoria-domain-module`. Không commit/push.
**`.env` DATABASE_URL là PRODUCTION: không chạy migrate/test db với nó.** Production đọc số gameplay từ `config_versions` (không merge default) → mọi đổi số phải kèm migration publish config như `20261205140000_livestock_lifecycle` (ARCHIVED → INSERT version+1, giữ chỉnh sửa Admin ngoài trường đổi).

## Claude đang làm (KHÔNG sửa các chỗ này)
- `packages/game-config/src/cooking.ts` phần **9 món nhà cấp 1** (Claude thêm/chỉnh món + test "món không mở sớm hơn nguyên liệu").
- `apps/web/src/components/KitchenPanel.tsx`, icon món, chuỗi nhiệm vụ "Về quê" (`quest.ts` story + lời thoại), thẻ "Mục tiêu tiếp theo" (apps/web), whats-new, Notion, mô hình bếp củi 3D cạnh nhà cấp 1.
Cần đổi chung file nào trong danh sách trên → nhắn Claude qua orchestration trước.

## 1. Bếp mở ở cấp 2, nhà cấp 1 có 1 lò
- Hiện bếp mở theo nhà cấp 3 (2 lò). Đổi: bếp mở khi **player level ≥ 2** (đặt mốc trong game-config, vd `COOKING_CONFIG.unlockLevel = 2`), số lò theo bậc nhà: nhà cấp 1–2 → 1 lò, nhà cấp 3 → 2 lò (config `stovesByHouseTier`).
- API kitchen (GET trả `unlocked`, `stoves`; COOK chặn lò thứ 2 khi nhà < 3; báo lỗi tiếng Việt rõ). Bảng mốc `LEVEL_MILESTONES`: thêm `kitchen_1_stove` ở Lv2, Lv15 đổi `kitchen_2_stoves` → giữ nghĩa "lò thứ 2".
- Migration publish config `cooking` mới (unlockLevel, stovesByHouseTier, **và payload recipes Claude chốt** — lấy nguyên từ cooking.ts lúc viết migration; Claude sẽ báo khi xong phần món).

## 2. Câu cá cần tre ở cấp 4
- `FISHING_CONFIG.unlockLevel` 17 → **4** cho câu thường (mồi rẻ, chỉ cá thường `COMMON_FISH_CODES`). Cá hiếm/đặc biệt chỉ ra từ **Lv17** (thêm `rareUnlockLevel: 17`), server quyết khi quay kết quả. Ao nuôi cá vẫn Lv17 (livestock, không đổi).
- `LEVEL_MILESTONES`: thêm `fishing_basic` Lv4; Lv17 giữ `fish_pond` + đổi `fishing` → `fishing_rare`.
- Kiểm tra mọi chỗ gate theo `FISHING_CONFIG.unlockLevel` (POI minLevel, CityPoiNav, FishingPanel, quest, retention…).

## 3. Shipper hạng Đạp ở cấp 5
- `SHIPPER` unlockLevel 18 → **5** cho hạng BIKE (đơn gần, cước thấp: giới hạn quãng đường/cước trong config). Hạng MOTO/CAR giữ mốc cũ (≥18 hoặc theo bằng lái hiện có).
- Yêu cầu "sở hữu ít nhất một xe": xe đạp mở Lv5 — đảm bảo người chơi Lv5 có xe đạp (đang được tặng/mua thế nào? nếu phải mua thì giá phải vừa túi Lv5; báo lại).
- `LEVEL_MILESTONES`: `shipper_bike` Lv5.

## 4. Việc làm thêm ở cấp 3
- `jobs.ts` unlockLevel 10 → **3**, nhưng chỉ 1–2 việc dễ mở ở Lv3 (thêm `unlockLevel` từng việc nếu chưa có), các việc còn lại Lv10 như cũ. Lương việc Lv3 thấp tương xứng.
- POI ngoài phố đang `minLevel: 10` (8 điểm trong world.ts): rà lại, điểm nào phục vụ việc làm thêm/Shipper/câu cá sớm thì hạ cho khớp.

## 5. Test + mô phỏng
- Unit/service test cho từng gate mới (bếp 1 lò, cá hiếm Lv17, shipper BIKE Lv5, job Lv3), migration SQL đọc lại được.
- `tools/economy-sim`: mô phỏng Lv1–10 với các nguồn mới (trồng + nấu + câu + Shipper đạp + việc làm thêm), báo thời gian lên từng cấp và Xu/giờ mỗi nguồn; cảnh báo nếu nguồn nào lấn át trồng trọt hoặc làm lên cấp quá nhanh. Ghi `docs/handoff/gameplay/early-game/sim.md`. Không tự đổi số ngoài phạm vi trên — chỉ đề xuất.
- `pnpm -s typecheck` sạch; vitest chạy từ gốc repo.

## Báo xong
worker_done: file sửa, tên migration, các gate đã đổi, chỗ còn chờ Claude (payload recipes), kết quả test, tóm tắt mô phỏng.
