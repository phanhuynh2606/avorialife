# Kế hoạch triển khai Task 54: Chat zone + bong bóng, emote, báo cáo, mute (CHAT-002, ADR-042)

> Trạng thái: **Đã cập nhật theo Review Handoff R1–R7 (`2026-11-17`).**
> Nguồn: `AGENTS.md`, Notion Task `54` (`CHAT-002`, `ADR-042`), `28.1` (`PD-17`, `PD-19`, `PD-42`), `28.5` (§1, §3 M17, §4, §5, §7, §9, §11 M22), `18` (`ADR-026`, `ADR-042`, `ADR-043`, `ADR-044`), [2026-11-17-task-54-review-handoff-antigravity.md](../../handoff/archive/2026-11-17-task-54-review-handoff-antigravity.md).
> Phạm vi: `packages/game-config`, `packages/contracts`, `packages/domain`, `packages/database`, `apps/api`, `apps/realtime`, `apps/worker`, `apps/admin`, `apps/web`, `packages/game-client`.

---

## 1. Quyết định đã chốt & Giới hạn phạm vi

- **Từ cấm:** che thành `***` rồi vẫn gửi (`maskBannedWords`), không trả lỗi `BANNED_WORD`.
- **Hiển thị ký tự (`encode output`):** server chuẩn hóa/bỏ control chars, giữ nguyên `<`, `>`, `&` trong text lưu/phát; bảo vệ XSS ở tầng render bằng React text node (`{m.message}`, cấm `dangerouslySetInnerHTML`) và Canvas `fillText` (không parse HTML). Có helper `escapeHtml` riêng cho sink HTML thô nếu cần.
- **Tách riêng ngoài Task 54:** Bug AOI ranh `x = 300` (`cellRoom` tại `apps/realtime/src/server.ts`) **không sửa** trong task này. Không tự bật quest `d_emote`, không thêm reward, không làm PM, không đổi status các task khác ngoài `53`/`55`/`22` đã xác nhận.
- **Chính sách Auto-mute (R1 — đã được PO xác nhận `2026-11-17`):**
  - Tối đa **1 lần `AUTO_MUTE`** cho mỗi target trong cửa sổ 10 phút; report thứ 4+ không tự gia hạn mute liên tục.
  - Cửa sổ đếm distinct reporter (`>= 3`) chỉ tính các report `PENDING` tạo **sau mốc muộn nhất** trong `{ now - 10 phút, lastAutoMuteAt, lastAdminUnmuteAt }`:
    - Admin `UNMUTE` không bị report cũ trước lúc `UNMUTE` tái mute ngay lập tức; phải có 3 report mới sau `UNMUTE`.
    - Nếu target đang có mute dài hơn của Admin (`chatMutedUntil > now + 10m`), `AUTO_MUTE` **không rút ngắn** án Admin.

---

## 2. Thứ tự phụ thuộc & File Map

1. **`packages/game-config`** _(Config PUBLISHED theo ADR-026)_:
   - `src/chat.ts`, `src/config.ts`, `src/index.ts`, `test/chat.spec.ts`
   - Thêm domain `"chat"` vào `CONFIG_SCHEMAS` & `DEFAULT_GAMEPLAY_CONFIG.chat`:
     - Tham số vận hành chỉnh được qua Admin: `minIntervalMs` (`2000`), `windowMs` (`30000`), `maxPerWindow` (`10`), `emoteCooldownMs` (`1500`), `autoMuteReportThreshold` (`3`), `autoMuteWindowMinutes` (`10`), `autoMuteDurationMinutes` (`10`), `logRetentionDays` (`30`), `reportRetentionDays` (`180`).
     - Tham số protocol cố định: `maxLength: z.literal(200)` (đồng bộ với `ChatSendIntentSchema` & UI `maxLength={200}`, chặn Admin publish giá trị vượt khung transport).
   - Export `EMOTES` (8 emote PD-17: `heart`, `wave`, `hug`, `blow_kiss`, `cheer`, `sit`, `laugh`, `sad`) và `DEFAULT_BANNED_WORDS` (chỉ dùng seed DB lần đầu).
2. **`packages/contracts`** _(Transport schemas & ack union)_:
   - `src/index.ts`:
     - Siết `ChatSendIntentSchema`: `message: z.string().min(1).max(250)` ở khung thô hoặc `trim().min(1).max(200)` — siết `max(200)` theo ADR-042.
     - `ChatSendAck`: `{ ok: true; id: string; message: string; timestamp: number } | { ok: false; code: string; error: string }`.
     - `RealtimeEvents.PLAYER_EMOTE = "player:emote"`, `EmoteCodeSchema`, `PlayerEmoteIntentSchema`, `ChatMessageEvent`, `PlayerEmoteEvent`.
     - `AdminModerateRequestSchema`: chuyển sang discriminated union (`MUTE` bắt buộc `minutes` int `1..43200`, `UNMUTE`/`BAN`/`UNBAN` không dùng non-null assertion).
     - Schemas & response DTO cho `CreateChatReportSchema`, `AdminResolveReportSchema` (discriminated union cho `MUTE` bắt buộc `minutes`), `AdminBannedWordSchema`, pagination (`limit <= 50`, `cursor` hoặc `page`).
3. **`packages/domain`** _(Pure validation & sanitization)_:
   - `src/chat.ts`, `src/index.ts`, `test/chat.spec.ts`:
     - Thứ tự bắt buộc: (1) kiểm kích thước input thô (`<= 512`), (2) `sanitizeChatText` (loại control chars `\u0000-\u001F\u007F`, chuẩn hóa khoảng trắng/trim), (3) kiểm non-empty & `length <= maxLength (200)`, (4) `containsLink` trên text đã sanitize (chặn URL ghép qua control char), (5) `maskBannedWords` (che từ cấm thành `***`, không mask nhầm từ tiếng Việt thông thường), (6) kiểm lại output hợp lệ.
     - `escapeHtml(text)` sẵn cho HTML sink ngoài React/Canvas.
4. **`packages/database`** _(M17 + M22 migration)_:
   - `prisma/schema.prisma`, `prisma/migrations/20261117120000_chat_moderation/migration.sql` (kèm impact analysis + rollback/forward-recovery note trong comment đầu file):
     - `ChatLog` (`chat_logs`): index `(createdAt)`, `(zoneId, createdAt)`, `(playerId, createdAt)`.
     - `ChatReport` (`chat_reports`): `chatLogId` nullable `onDelete: SetNull`, index `(state, createdAt)`, `(targetId, createdAt)`, `(createdAt)` (cho cleanup 180 ngày!), `@@unique([reporterId, chatLogId])`.
     - `ModerationAction` (`moderation_actions`): `reportId` nullable `onDelete: SetNull` (giữ lịch sử xử phạt khi xóa report sau 180 ngày), index `(playerId, createdAt)`.
     - `ChatBannedWord` (`chat_banned_words`): `word` PK lowercase, `addedBy` nullable FK `AdminUser` (`onDelete: SetNull`), `createdAt`.
     - `ChatBannedSeedState` hoặc flag seed một lần (`ConfigVersion` / kiểm tra `seed_flags`? Dùng bảng `system_seeds(key PK, seeded_at)` hoặc kiểm tra `chat_banned_words` chỉ seed trong migration/một flag `chat_banned_words_v1` trong DB để Admin xóa hết từ cấm thành `[]` thì restart/seed lại **không hồi sinh** danh sách mặc định!).
5. **`apps/api`** _(Moderation dùng chung + Chat Report + Admin API)_:
   - `src/modules/admin/moderation.service.ts` _(dùng chung cho `AdminService.moderate`, `AdminService.resolveReport`, và `ChatService.createReport`)_:
     - Luôn khóa row `Player` bằng `lockPlayer(tx, targetId)` (`SELECT id FROM players WHERE id = $1 FOR UPDATE`) trước mọi đọc/ghi report/mute/ban để serialize concurrency và giữ cùng thứ tự khóa tránh deadlock.
     - Transition `ChatReport` có điều kiện: `updateMany({ where: { id: reportId, state: { in: ["PENDING", "REVIEWING"] } }, data: ... })`; nếu `count === 0` → `409 Conflict`, không tạo `ModerationAction`/`AuditLog`.
     - Sau commit DB: ghi/xóa Redis (`banned:${accountId}`, `chat:mute:${playerId}` với TTL lấy từ thời hạn tuyệt đối còn lại, publish `moderation:events` `{ type: "BAN" | "UNBAN" | "MUTE" | "UNMUTE", accountId, playerId, until }`). Nếu Redis lỗi sau DB commit: ghi log cảnh báo và **không** trả lỗi làm retry đè, vì realtime đọc trực tiếp DB cho moderation state (fail-closed) nên invariant vẫn giữ nguyên!
   - `src/modules/chat/` (`chat.controller.ts`, `chat.service.ts`, `chat.module.ts`): `POST v1/chat/reports` + auto-mute logic trong vùng khóa `lockPlayer`.
   - `src/modules/admin/admin-rbac.ts`, `admin.controller.ts`, `admin.service.ts`:
     - Thêm quyền `"reports.read"`, `"reports.resolve"`, `"chat.banned_words"` (test Player JWT bị 401/403).
     - `GET /admin/v1/reports` (pagination `limit`/`offset`, filter `state`, ngữ cảnh chat `zoneId + channel` ổn định `(createdAt, id)` quanh `chatLogId`; nếu `chatLogId == null` trả marker `evidenceExpired: true`).
     - `POST /admin/v1/reports/:id/resolve`, `GET/POST/DELETE /admin/v1/chat/banned-words` (cache Redis `chat:banned_words` + publish `chat:banned_words_changed`).
   - `test/chat.spec.ts` + `test/concurrency.db.spec.ts` (PostgreSQL thật: 3 reporter đồng thời, duplicate đồng thời, 2 resolve đồng thời, Admin mute 24h vs auto-mute, UNMUTE rồi report mới).
6. **`apps/realtime`** _(Gateway + Atomic Rate Limiter + Moderation & Config)_:
   - `src/chat-rate-limiter.ts`: Redis Sorted Set + **Lua script atomic** dùng `redis.call('TIME')` (server-time), prune `<= now - windowMs`, kiểm cooldown `< minIntervalMs` (biên `2.000 ms`: `< 2000` reject, `>= 2000` pass) & `< maxPerWindow` (biên `30.000 ms`: entry `<= now - 30000` được prune). Rejected attempts không tiêu quota accepted; cộng thêm lightweight ingress cap bảo vệ DB. `emote` dùng `SET NX PX` atomic theo `playerId`. Lỗi Redis → fail-closed (`RATE_LIMIT_UNAVAILABLE`).
   - `src/chat-store.ts`: Adapter Prisma + Redis cho production (`index.ts` bắt buộc truyền, không optional!).
     - Đọc moderation state (`account.status`, `chatMutedUntil`) trực tiếp từ DB (nguồn chuẩn); nếu DB lỗi → fail-closed (`MODERATION_UNAVAILABLE`), không cho gửi.
     - Đọc config `"chat"` từ Redis `config:published:chat` → fallback DB `config_versions` (nếu thiếu DB & Redis → fail-closed hoặc default hợp lệ chỉ khi chưa seed; khi Redis lỗi → đọc DB).
     - Đọc `chat_banned_words` từ Redis `chat:banned_words` → miss đọc DB (kể cả `[]` được cache là `"[]"` không fallback default); lắng nghe Redis pub/sub `chat:banned_words_changed` hoặc TTL 15s (độ trễ tối đa có giới hạn rõ ràng, xóa ngay qua pub/sub khi Admin sửa).
   - `src/server.ts` & `src/index.ts`:
     - Handshake `io.use`: kiểm DB `account.status === 'ACTIVE'` (hoặc fail-closed nếu DB lỗi).
     - Subscribe Redis channel `moderation:events`: khi nhận `BAN` → gửi `command:error { code: "ACCOUNT_BANNED" }` và `disconnect(true)` socket đang online ngay lập tức.
     - `chat:send`: hỗ trợ ack callback `ChatSendAck` gọi **đúng 1 lần** trên mọi nhánh (thành công, reject, lỗi DB); lưu scope `{ zoneId }` trước khi `await saveLog`, kiểm tra lại `socket.connected && socket.data.zoneId === scopeZoneId` trước khi broadcast; nếu `saveLog` lỗi → không broadcast, trả ack lỗi.
     - `player:emote`: validate `EmoteCodeSchema`, kiểm ban/disconnect, cooldown `emoteCooldownMs`, broadcast `PLAYER_EMOTE` tới `nearbyRooms`.
   - `test/gateway.spec.ts` + `test/rate-limiter.redis.spec.ts` (test Lua atomic trên Redis thật: 2 request đồng thời, `< 2000ms`, tin thứ 11, biên 30s, reconnect giữ quota, emote cooldown).
7. **`apps/worker`** _(Retention cleanup)_:
   - `src/chat-retention.worker.ts`, `src/index.ts`, `test/chat-retention.spec.ts`:
     - Scheduler BullMQ dùng `upsertJobScheduler` (không tạo trùng khi restart) chạy hằng ngày `03:00` `Asia/Ho_Chi_Minh` (`tz: "Asia/Ho_Chi_Minh"`).
     - Batch size (`500` dòng/lô) + giới hạn tối đa (`20` lô/lần chạy) để tránh lock bảng dài; xóa `chat_logs` > `logRetentionDays` (30 ngày) và `chat_reports` > `reportRetentionDays` (180 ngày) với `ModerationAction.reportId` giữ nguyên (`SetNull`). Retry exponential backoff (3 lần), log số lượng xóa và lỗi terminal.
8. **`apps/admin`, `apps/web`, `packages/game-client`** _(UI & 3D)_:
   - `apps/admin/src/lib/admin-api.ts`, `apps/admin/src/app/moderation/page.tsx`: nối API thật `reports`, `reports/:id/resolve`, `chat/banned-words`; hiển thị `<script>`/`<img onerror=...>` dạng plain text, xử lý `evidenceExpired` khi log đã bị xóa sau 30 ngày.
   - `apps/web/src/lib/realtime.ts`: `sendChat` với ack + timeout 5s (hiển thị trạng thái chưa xác định, **không tự resend**), tránh duplicate toast khi vừa nhận ack lỗi vừa nhận `command:error`, `onChatMessage` / `onPlayerEmote`, xử lý `ACCOUNT_BANNED`, không nhân đôi listener khi reconnect.
   - `apps/web/src/components/Hud.tsx` & `apps/web/src/app/play/page.tsx`: mở khung chat khi `place === "city"` (giới hạn 50 tin, xóa history/bubble khi rời phố/đổi zone theo chủ đích scope), chặn IME `isComposing` khi nhấn Enter, isolate focus input để không kích hoạt WASD/`E`/`B` hotkey, nút báo cáo tin nhắn, thanh 8 emote.
   - `packages/game-client/src/bridge.ts`, `npcs.tsx` (helper `chatBubbleSprite`/`emoteSprite`), `player.tsx`, `RemotePlayers.tsx`: wrap chữ vừa bubble, thay thế timer cũ khi có chat/emote mới, hủy timer & `dispose()` texture/material thuộc bubble khi thay thế/despawn/rời phố/unmount (không dispose resource dùng chung của avatar).

---

## 3. Đối chiếu Review R1–R7

| Mục    | Nội dung xử lý                                                                                                                                                                | File chính                                                                                                           | Test chứng minh                                                                   |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| **R1** | `lockPlayer(tx, targetId)` (`SELECT ... FOR UPDATE`), transition có điều kiện trên `ChatReport`, không rút ngắn mute dài hơn, cửa sổ sau `lastAutoMuteAt`/`lastAdminUnmuteAt` | `apps/api/src/modules/admin/moderation.service.ts`, `apps/api/src/modules/chat/chat.service.ts`                      | `apps/api/test/concurrency.db.spec.ts` (PostgreSQL thật)                          |
| **R2** | Dùng chung `ModerationService`, realtime đọc moderation từ DB (fail-closed) + Redis pub/sub kick socket bị BAN ngay, `chat` bắt buộc ở `index.ts`                             | `apps/api/src/modules/admin/moderation.service.ts`, `apps/realtime/src/server.ts`, `apps/realtime/src/chat-store.ts` | `apps/realtime/test/gateway.spec.ts`, `apps/api/test/chat.spec.ts`                |
| **R3** | Redis ZSET sliding window + Lua atomic (`redis.call('TIME')`), emote `SET NX PX`, fail-closed khi Redis lỗi                                                                   | `apps/realtime/src/chat-rate-limiter.ts`                                                                             | `apps/realtime/test/rate-limiter.redis.spec.ts` (Redis thật)                      |
| **R4** | Thêm domain `chat` vào `CONFIG_SCHEMAS` + `DEFAULT_GAMEPLAY_CONFIG`, đọc từ Redis/DB published config, `maxLength: z.literal(200)`                                            | `packages/game-config/src/config.ts`, `packages/game-config/src/chat.ts`, `apps/realtime/src/chat-store.ts`          | `packages/game-config/test/chat.spec.ts`, `apps/api/test/game-config.spec.ts`     |
| **R5** | `onDelete: SetNull` trên `ModerationAction.reportId` & `ChatReport.chatLogId`, index `ChatReport.createdAt`, BullMQ `upsertJobScheduler` batch cleanup                        | `packages/database/prisma/schema.prisma`, `apps/worker/src/chat-retention.worker.ts`                                 | `apps/worker/test/chat-retention.spec.ts`, `apps/api/test/concurrency.db.spec.ts` |
| **R6** | Sanitize control char trước lọc link/mask, `MUTE` discriminated union bắt buộc `minutes`, DB `[]` không fallback default, RBAC + response DTO                                 | `packages/domain/src/chat.ts`, `packages/contracts/src/index.ts`, `apps/api/src/modules/admin/`                      | `packages/domain/test/chat.spec.ts`, `apps/api/test/chat.spec.ts`                 |
| **R7** | `ChatSendAck` union trả 1 lần, client timeout 5s không resend, kiểm lại scope `zoneId` trước broadcast, `saveLog` lỗi không broadcast                                         | `packages/contracts/src/index.ts`, `apps/realtime/src/server.ts`, `apps/web/src/lib/realtime.ts`                     | `apps/realtime/test/gateway.spec.ts`, `apps/web/test/realtime-chat.spec.ts`       |
