# Review Task 54 — Handoff cho Antigravity

> Ngày: 2026-11-17. Mục tiêu: sửa các điểm thiếu trong plan trước khi triển khai chat/emote/moderation.
> Plan gốc: [2026-11-17-task-54-chat-emote-moderation.md](../../superpowers/plans/2026-11-17-task-54-chat-emote-moderation.md).
> Đây là yêu cầu bổ sung từ review kỹ thuật, không phải bằng chứng implementation đã hoàn thành hay PO đã duyệt mọi đề xuất dưới đây.

## 1. Hiện trạng và phạm vi

Plan đã bao quát config, contracts, domain, persistence, realtime, API, worker, Admin và HUD/3D. Chưa triển khai Task 54 trong lượt review này. Cần làm rõ concurrency, cache và failure handling để các lớp thực thi cùng một quy tắc.

Nguồn cần đọc lại trước khi thực hiện:

- `AGENTS.md`; scoped instructions tại `apps/web/AGENTS.md`, `apps/admin/AGENTS.md`.
- [Task 54 và Acceptance Criteria](https://app.notion.com/p/416c49753825818ebd34eef18079d591).
- [28.1: PD-17, PD-19, PD-42](https://app.notion.com/p/415c49753825819d9d7fe07558615340).
- [28.5: config, M17, M22, API, realtime và test](https://app.notion.com/p/415c497538258161941fcab296d2815b).
- [Decision Log: ADR-026, ADR-042, ADR-043, ADR-044](https://app.notion.com/p/414c49753825819eb965d7f3989fec9c).

Giữ nguyên các quyết định ghi trong bản plan được review:

- Từ cấm được che thành `***`, vẫn gửi; không đổi sang lỗi `BANNED_WORD`.
- Lưu/phát text đã sanitize và mask, giữ ký tự `<`, `>`, `&`; React text node và Canvas `fillText` chịu trách nhiệm render an toàn. Không dùng `dangerouslySetInnerHTML`.
- Bug AOI ranh `x = 300` nằm ngoài Task 54. Không đổi `cellRoom` trong task này.
- Không tự bật quest `d_emote`, thêm reward, mở PM hay thay đổi status các task khác.
- Không commit, push, deploy hoặc chạy thao tác DB phá hủy khi chưa được người dùng cho phép.

## 2. Vấn đề và cách xử lý bắt buộc trong plan

### R1 — P1: Serialize auto-mute và resolve report

**Vị trí:** plan §2.D.1–D.2; `apps/api/src/modules/chat/` (mới), `apps/api/src/modules/admin/admin.service.ts`, `packages/database`.

**Vì sao:** transaction thông thường không tự serialize các request cùng target. Ba report đồng thời có thể không nhìn thấy nhau, bỏ lỡ threshold; hai Admin có thể resolve cùng report và tạo hai hình phạt. Điều kiện `hoặc chatMutedUntil < now + 10m` có thể gia hạn mute sau mỗi report tiếp theo.

- [ ] Chốt trong plan cơ chế khóa theo target: đề xuất khóa row `Player` bằng `SELECT ... FOR UPDATE` trong transaction, trước khi tạo/đếm report. Các đường ghi mute và resolve liên quan dùng cùng thứ tự khóa để tránh deadlock.
- [ ] Trong vùng khóa: kiểm duplicate, tạo report, đếm distinct reporter trong cửa sổ server-time, quyết định auto-mute, ghi action và cập nhật Player atomically.
- [ ] Không rút ngắn mute dài hơn của Admin; kiểm tra và cập nhật thời hạn trong cùng vùng khóa.
- [ ] Bỏ điều kiện `hoặc` mơ hồ. Ghi rõ khi nào một đợt auto-mute được kích hoạt lại, report nào được tính và state nào hợp lệ.
- [ ] Đề xuất để PO xác nhận: tối đa một `AUTO_MUTE` mỗi target trong 10 phút, report tiếp theo không gia hạn liên tục. Không tự coi đề xuất này là quy tắc Accepted; làm rõ cả tác động của Admin UNMUTE trong cửa sổ đó.
- [ ] Resolve bằng transition có điều kiện từ state chưa kết thúc; request thua cuộc trả conflict và không tạo thêm action/audit xử phạt thành công.

**Test:** PostgreSQL thật: ba reporter gửi đồng thời vẫn đạt threshold; duplicate đồng thời chỉ tạo một report; hai resolve đồng thời chỉ một request thực thi; auto-mute chạy cùng Admin mute 24 giờ không làm ngắn án; report tiếp theo không kéo dài án trái chính sách đã xác nhận.

### R2 — P1: Moderation phải có hiệu lực trên realtime và mọi đường Admin

**Vị trí:** plan §2.C, §2.D.2; `apps/realtime/src/server.ts`, `apps/realtime/src/index.ts`, `apps/api/src/modules/admin/admin.service.ts`.

**Vì sao:** gateway hiện verify JWT tại handshake; ghi key `banned:*` chưa đủ để socket đang nối dừng gửi chat/emote. Thêm cache mute nhưng chỉ cập nhật endpoint resolve sẽ làm `moderate()` hiện có giữ cache cũ.

- [ ] Dùng chung application/persistence operation cho resolve report và moderation trực tiếp; không nhân đôi business rules mute/ban.
- [ ] Mọi đường `MUTE`/`UNMUTE`/auto-mute đều cập nhật hoặc invalidate cache mute. Cache chứa thời hạn tuyệt đối lấy từ DB, không mặc định ghi 10 phút đè lên mute 24 giờ.
- [ ] `BAN` chặn kết nối mới và command từ socket đang hoạt động; định nghĩa rõ đường disconnect/invalidation tới process realtime. `UNBAN` xóa trạng thái chặn theo cùng cơ chế.
- [ ] Giữ hành vi revoke refresh token của BAN hiện có khi bổ sung resolve report.
- [ ] DB là nguồn chuẩn. Không ghi Redis bên trong transaction rồi coi hai hệ thống atomic. Nêu cơ chế retry/reconciliation sau commit hoặc bỏ cache ở đường cần kiểm tra DB để bảo đảm invariant.
- [ ] Quy định khi DB/Redis lỗi: không được mặc định cho gửi chat vì không đọc được moderation state; trả lỗi có kiểm soát, không broadcast và không có unhandled rejection.
- [ ] Dependency chat/moderation bắt buộc tại production composition root; test inject fake rõ ràng. Không để `chat?` khiến handler bỏ qua mute hoặc persistence.

**Test:** đang kết nối rồi bị BAN không gửi tiếp được; reconnect với token cũ bị chặn; MUTE/UNMUTE từ cả hai endpoint có hiệu lực; auto-mute không làm cache ngắn hơn án DB; Redis lỗi sau DB commit không mở quyền gửi hoặc báo thành công giả.

### R3 — P2: Sliding window và atomic rate limit

**Vị trí:** plan §2.C.1; adapter Redis trong `apps/realtime`.

**Vì sao:** fixed-window INCR cho phép gửi dồn quanh ranh reset, không tương đương 10 tin trong bất kỳ 30 giây. Các bước đọc/ghi tách rời có thể bị request đồng thời vượt quota.

- [ ] Chọn Redis sorted set sliding window, dùng Lua script hoặc operation atomic tương đương để prune, kiểm cooldown/quota và ghi nhận lượt gửi.
- [ ] Khóa theo authenticated `playerId`, dùng server-time; reconnect không reset quota. In-memory fake chỉ dành cho test có kiểm soát.
- [ ] Định nghĩa chính xác biên 2.000 ms, 30.000 ms và rejected attempt có tiêu quota hay không. Thêm giới hạn ingress trước DB nếu cần, tách rõ với quota tin được chấp nhận.
- [ ] Emote có cooldown riêng theo Player; lỗi Redis không được tự chuyển sang limiter rỗng tại production.

**Test:** hai request đồng thời; 2 tin dưới 2 giây; tin thứ 11 trong sliding window; ranh hết hạn; reconnect; cooldown emote. Dùng Redis thật cho tính atomic, không chỉ fake clock trong unit test.

### R4 — P2: Đưa chat vào Published config

**Vị trí:** plan §2.B.1; `packages/game-config/src/config.ts`, defaults/seed/export tương ứng, `apps/api/src/modules/game-config/game-config.service.ts`, composition root realtime.

**Vì sao:** ADR-026 quy định config gameplay lưu DB có version; khai báo constants mới chưa tạo đường Admin validate/publish và server đọc bản Published.

- [ ] Thêm schema chat vào `CONFIG_SCHEMAS` và default seed theo pattern hiện có; cập nhật consumers của `GameplayConfig` và test fixtures.
- [ ] Nêu rõ cách API/realtime/worker đọc config và invalidate khi publish. Không import NestJS service vào domain hoặc sao chép toàn bộ service sang realtime.
- [ ] Phân biệt tham số chỉnh được với giới hạn protocol cố định. Contract 200 ký tự và UI `maxLength` phải thống nhất; không cho publish một giá trị mà transport không hỗ trợ.
- [ ] Config cũ thiếu domain mới có forward-compatible seed/default theo cơ chế repo; không reset DB hoặc ghi đè bản Published đã được Admin chỉnh.

**Test:** schema từ chối giá trị không hợp lệ; seed lần hai không ghi đè cấu hình vận hành; publish thay đổi được consumers nhận; payload cũ vẫn xử lý theo chính sách tương thích đã ghi.

### R5 — P2: Retention không bị foreign key chặn

**Vị trí:** plan §2.A, §2.D.4; `packages/database/prisma/schema.prisma`, migration mới, `apps/worker/src/index.ts` và worker cleanup mới nếu cần.

**Vì sao:** xóa `ChatReport` sau 180 ngày có thể bị `ModerationAction.reportId` chặn nếu không chọn delete policy. Job có batch nhưng không có index thời gian phù hợp vẫn tốn quét bảng.

- [ ] Khai báo `ModerationAction.reportId` nullable với `onDelete: SetNull` để giữ action khi report hết hạn; kiểm tra các FK mới còn lại và ghi rõ chính sách.
- [ ] Thêm index `ChatReport.createdAt`; truy context chat theo đúng zone/channel, thứ tự ổn định khi timestamp bằng nhau.
- [ ] Sau 30 ngày, `ChatReport.chatLogId` được SetNull: Admin hiển thị evidence đã hết hạn, không lỗi. Không tự sao chép message/context vào report để kéo dài retention chat tới 180 ngày.
- [ ] Job có batch size và giới hạn công việc mỗi lần chạy, lịch timezone rõ ràng, retry/backoff, log số lượng xóa và terminal failure. Đăng ký scheduler không tạo job trùng khi restart.
- [ ] Migration có impact analysis và forward-recovery/rollback note; không dùng reset hoặc sửa migration đã áp dụng.

**Test:** log được report vẫn xóa được sau 30 ngày; report có moderation action vẫn xóa được sau 180 ngày và action còn nguyên; job chạy lại không hỏng; failure giữa batch có thể tiếp tục.

### R6 — P2: Chốt validation, thứ tự sanitize và cache từ cấm

**Vị trí:** plan §2.B.2–B.3, §2.C.2, §2.D.2; `packages/domain/src/chat.ts` (mới), `packages/contracts/src/index.ts`, banned-word adapter.

**Vì sao:** kiểm link trước khi bỏ control characters có thể cho chuỗi tách bởi control character vượt filter rồi ghép thành URL khi sanitize. `minutes` optional cho MUTE cho phép request thiếu thời hạn. DB rỗng là trạng thái hợp lệ sau khi Admin xóa hết từ cấm, không phải tín hiệu dùng lại defaults.

- [ ] Giới hạn kích thước input ban đầu; sanitize/trim trước content filtering, sau đó kiểm lại non-empty và length trên text cuối. Kiểm link trên text sẽ được lưu/phát, rồi mask và kiểm output hợp lệ.
- [ ] Test chuỗi chỉ có control characters và URL có control character xen giữa; không lưu/broadcast nội dung rỗng hoặc link được tạo ra bởi sanitize.
- [ ] MUTE bắt buộc `minutes` hợp lệ bằng discriminated union hoặc refinement; không dùng non-null assertion để thay validation.
- [ ] DB trả `[]` thì dùng `[]`. Defaults chỉ seed lần đầu; seed chạy lại không tự hồi sinh từ Admin đã xóa. Nêu riêng cách xử lý cache miss và DB lỗi.
- [ ] Nếu dùng memory cache, xóa Redis key không tự xóa memory ở gateway. Chọn một tầng cache hoặc cơ chế invalidation có giới hạn độ trễ rõ ràng.
- [ ] API reports/banned words có response schemas, pagination có giới hạn và RBAC mapping theo role; test token Player không truy cập được Admin API.

**Test:** MUTE thiếu minutes bị từ chối trước mutation; DB từ cấm rỗng vẫn được tôn trọng; thêm/xóa từ cấm cập nhật gateway; control characters không vượt link filter; tiếng Việt bình thường không bị mask nhầm.

### R7 — P2: Ack và failure handling xuyên suốt client/server

**Vị trí:** plan §2.C.2, §2.E.1; `packages/contracts/src/index.ts`, `apps/realtime/src/server.ts`, `apps/web/src/lib/realtime.ts`.

**Vì sao:** chỉ mô tả success ack chưa bảo đảm UI thoát pending khi validation, mute, limiter hoặc persistence thất bại. PD-19 quy định timeout 5 giây, không tự retry chat.

- [ ] Định nghĩa ack union success/error trong contracts; nếu callback được truyền, trả đúng một lần cho mọi kết quả. Giữ `command:error` tương thích nhưng tránh hiển thị lỗi hai lần trên UI.
- [ ] Client timeout sau 5 giây, hiển thị trạng thái chưa xác định; không tự resend vì tin có thể đã lưu/broadcast trước khi ack bị mất.
- [ ] Chỉ broadcast sau khi lưu log thành công. Khi handler có await, ghi nhận scope gửi và kiểm lại socket còn ở scope hợp lệ trước broadcast; không phát tin sang zone mới do người chơi đổi zone giữa request.
- [ ] Lỗi DB hoặc adapter phải được catch và chuyển thành lỗi contract, không treo ack.

**Test:** success ack; mọi nhánh reject; saveLog thất bại không broadcast; mất ack không tạo retry; rời zone/disconnect trong lúc lưu không làm phát tin sang scope khác.

## 3. Kiểm chứng HUD/3D cần bổ sung

**Vị trí:** `apps/web/src/components/Hud.tsx`, `apps/web/src/app/play/page.tsx`, `packages/game-client/src/bridge.ts`, `player.tsx`, `RemotePlayers.tsx`.

Lý do: domain test không chứng minh được input isolation, an toàn render hoặc vòng đời tài nguyên GPU.

- [ ] Focus input chat không kích hoạt movement/hotkey; Enter khi IME đang composing không gửi sớm.
- [ ] Render `<script>`, `<img onerror=...>` và `&` như text ở HUD/Admin/Canvas, không thực thi, không double-encode.
- [ ] Tin nhắn wrap vừa bubble; chat/emote mới thay thế đúng; local và remote player đều nhận hiệu ứng theo scope hiện có.
- [ ] Hủy timer, dispose texture/material thuộc bubble khi thay thế, despawn, rời phố hoặc unmount; không dispose resource dùng chung của avatar.
- [ ] Không mang history/bubble cũ sang zone khác ngoài chủ đích đã ghi trong plan; giới hạn khoảng 50 tin và listener không bị nhân đôi khi reconnect.
- [ ] Evidence browser test với hai người chơi: chat, emote, report, mute, unmute; desktop và viewport mobile.

## 4. Thứ tự thực hiện và bàn giao

1. Đọc lại sources, `git status`, plan và code hiện tại vì repo có thể đã thay đổi sau review.
2. Sửa plan gốc theo R1–R7, bổ sung file map, dependency order và test cases. Chốt với PO những policy còn mở trước phần code phụ thuộc; tiếp tục được các phần độc lập đã rõ.
3. Triển khai theo thứ tự: config/contracts/domain → migration/persistence → application/moderation → realtime → worker → Admin/HUD/3D.
4. Viết regression tests cho invariant trước implementation tương ứng; dùng PostgreSQL/Redis test riêng cho concurrency, không trỏ vào dữ liệu Production hoặc reset DB người dùng.
5. Chạy gates phù hợp và ghi kết quả thực tế. Không ghi “pass” nếu chưa chạy hoặc test DB bị skip.

```powershell
pnpm run lint
pnpm run format:check
pnpm run typecheck
pnpm run test
pnpm run build
```

Nếu baseline fail vì file ngoài task, ghi chính xác command, lỗi và phạm vi; không format/sửa hàng loạt để che lỗi. Ngoài gates trên, ghi command riêng, môi trường và kết quả PostgreSQL/Redis integration tests cùng browser tests.

- [ ] Plan cập nhật có mục đối chiếu từng R1–R7: đã xử lý ở đâu, test nào chứng minh.
- [ ] Bàn giao danh sách file thay đổi, migration/config/manual steps, kết quả command và criteria còn thiếu.
- [ ] Đồng bộ [Notion 27 — Cẩm Nang Gameplay](https://app.notion.com/p/415c49753825815fba9cd72f8c7b6845) sau khi triển khai cơ chế chat/moderation, trước khi báo Done.
- [ ] Báo known limitation AOI ranh zone; không tuyên bố đã sửa trong Task 54.
- [ ] Gửi diff để review; không tự chuyển task status hoặc commit/push/deploy.

## 5. Kết quả mong đợi

Antigravity trước hết tạo một plan đủ rõ để triển khai mà không tự chọn policy sản phẩm. Implementation sau đó phải chứng minh được chat giữ đúng scope, moderation có hiệu lực, report/rate limit an toàn khi concurrent, cleanup chạy được và UI render đúng các quyết định PO đã chốt.
