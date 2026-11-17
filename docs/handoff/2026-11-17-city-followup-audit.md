# Audit bổ sung phố — lỗi còn lại

Ngày 2026-11-17. Phạm vi: realtime join/leave/movement/checkpoint, kết nối chat DB và regression tests liên quan phố. Các mục A1–A5 dưới đây ghi nhận lỗi tại thời điểm audit. Sau yêu cầu “Sửa đi” của PO, đã sửa và kiểm chứng cả 5 finding; xem kết quả cuối tài liệu.

## P1 — A1: DB hiện thiếu toàn bộ bảng chat/moderation

**Bằng chứng trực tiếp:** truy vấn read-only `pg_tables` trong schema public, lọc chat_logs, chat_banned_words, chat_reports, moderation_actions, trả về `[]`.

**Vị trí:** `apps/realtime/src/chat-store.ts:79`, migration `packages/database/prisma/migrations/20261117120000_chat_moderation/migration.sql`.

Chat phải đọc từ cấm và ghi log trước khi broadcast; DB thiếu bảng khiến gửi chat thất bại. Report và moderation tương ứng cũng không dùng được. Có file migration trong repo không chứng minh DB đã áp dụng.

**Cách xử lý:** kiểm tra migration status, xem trước SQL trên đúng môi trường/DB và triển khai qua quy trình được phép; không fallback bỏ lưu log/bỏ moderation để cho chat đi qua. Audit này không tự thay đổi DB.

## P1 — A2: Flood gói di chuyển vượt được tốc độ server

**Vị trí:** `apps/realtime/src/server.ts:399–401`.

Mỗi gói được cấp tối thiểu 0,05 giây trong elapsed, trong khi không có budget/rate limit movement tương ứng. Gửi nhiều bước nhỏ liên tiếp sẽ được cấp thời gian nhiều lần dù thực tế chưa trôi qua.

**Probe tái hiện:** ngay sau join, gửi 12 gói liên tiếp, mỗi gói tiến 0,15 m trên ngõ đi được. Server nhận đủ 1,8 m trong dưới 300 ms, không gửi correction. Tốc độ này vượt cả runSpeed=3,2 m/s cộng dung sai 10%.

**Cách xử lý:** dùng budget quãng đường theo thời gian server thực hoặc token bucket có burst hữu hạn; không cấp thêm 50 ms cho mỗi message. Kiểm thêm gói đồng thời qua các nhánh await. Thêm regression tests burst, jitter hợp lệ, gói trùng và tốc độ xe đạp.

## P2 — A3: Checkpoint ở dải chuyển zone bị loại nhầm, quay về cổng

**Vị trí:** `apps/realtime/src/server.ts:100` (`crossedInto`), `server.ts:350–353` (khôi phục checkpoint).

Hysteresis cho phép đứng ở x=301 nhưng vẫn thuộc z1_xom_cho (chưa vượt 2 m). Checkpoint lưu zoneId hiện tại, nhưng join lại đòi `zoneAt(saved) === saved.zoneId`; zoneAt(301) trả z2 nên bản ghi hợp lệ theo hysteresis bị loại.

**Probe tái hiện:** checkpoint `{zoneId: z1_xom_cho, x:301, y:104}`; join trả Cổng Xóm Vườn thay vì tọa độ đã lưu. Đây vẫn là lỗi vị trí sau bản sửa serialize/checkpoint shutdown trước đó.

**Cách xử lý:** thống nhất semantics checkpoint với hysteresis. Có thể giữ tọa độ hợp lệ và chọn zone khôi phục bằng zoneAt, hoặc kiểm checkpoint bằng cùng quy tắc ranh có margin. Không bỏ kiểm walkability/bounds. Test cả hai hướng qua ranh.

## P2 — A4: Yêu cầu join hoàn tất dù người chơi đã rời trong lúc đang chờ

**Vị trí:** `apps/realtime/src/server.ts:323–361`, handler ZONE_LEAVE ở dòng 365.

ZONE_JOIN có nhiều await; ZONE_LEAVE không vô hiệu hóa lần join đang chạy. Kiểm socket.connected không đủ vì cùng socket vẫn có thể còn nối sau leave.

**Probe tái hiện:** giữ load checkpoint chờ bằng deferred promise; phát ZONE_LEAVE, rồi cho load hoàn tất. Server vẫn phát ZONE_SNAPSHOT. Client đang về vườn có thể bị kéo trở lại phố hoặc server còn ghi nhận presence phố trái ý định.

**Cách xử lý:** lifecycle generation/cancellation token cho mỗi socket; kiểm sau các await và trước khi mutate pos/join room/broadcast. Leave/disconnect tăng generation để hủy tác vụ cũ.

## P2 — A5: Join đồng thời tạo snapshot/spawn trùng

**Vị trí:** `apps/realtime/src/server.ts:330`.

Guard chỉ xét zoneId trước các await; hai request join đều thấy chưa có zone rồi cùng chạy.

**Probe tái hiện:** gửi hai ZONE_JOIN liên tiếp trên cùng socket; nhận hai ZONE_SNAPSHOT. Điều này có thể reset chat/emote hai lần và phát spawn trùng tới người đứng gần.

**Cách xử lý:** guard trạng thái joining hoặc serialize lifecycle commands; chia sẻ cơ chế với A4. Không chỉ debounce nút ở frontend vì client khác vẫn gửi được.

## Xác minh đã chạy

- `pnpm exec vitest run apps/realtime/test/gateway.spec.ts packages/game-client/test packages/game-config/test/world.spec.ts apps/web/test/realtime-chat.spec.ts`: **7 file, 42 test pass**.
- Tạo file probe tạm từ harness gateway, chạy riêng 4 case: join sau leave, join đôi, flood movement, checkpoint ranh zone. Cả 4 xác nhận hành vi sai đang tồn tại; test pass ở đây nghĩa assertion tái hiện lỗi đúng, không phải lỗi đã sửa. Đã xóa file probe khỏi test suite để không giữ test coi hành vi sai là chuẩn.
- Truy vấn DB read-only xác nhận thiếu 4 bảng chat; không ghi/xóa dữ liệu và không apply migration.

Ưu tiên sửa A1/A2 trước, sau đó A3 và lifecycle A4/A5. Ngoài ra 7 emote chưa có animation cơ thể vẫn là hạng mục thiếu đã ghi ở handoff trước; F5 vào farm là hành vi hiện tại, không tính thành bug checkpoint mới trong audit này.

## Kết quả sửa theo yêu cầu PO

### A1 — Đã áp dụng migration chat trên development

- Đã xác định `.env` có NODE_ENV=development, database avoria_db; trước khi chạy chỉ có `20261117120000_chat_moderation` chưa áp dụng, không có migration thất bại chưa resolve.
- Đã review toàn bộ SQL: additive 4 bảng, 2 enum, index/FK và 14 từ cấm khởi tạo. Không có thay đổi/xóa dữ liệu gameplay hiện hữu.
- Máy không có Docker cho DB disposable. Thay vào đó chạy thử chính SQL trên DB development trong transaction với lock timeout 3 giây, statement timeout 15 giây, kiểm đủ 4 bảng rồi ROLLBACK: thành công, trước khi áp dụng chính thức.
- Chạy Prisma `migrate deploy` vào đúng schema đã kiểm tra: chỉ migration trên được áp dụng. Không dùng migrate dev/reset/db push hoặc resolve đánh dấu giả.
- Xác minh đủ chat_logs, chat_reports, moderation_actions, chat_banned_words; 14 từ cấm; `_prisma_migrations.finished_at` có giá trị. Không chỉnh file migration sau khi áp dụng. Nếu có vấn đề vận hành, dùng forward fix theo recovery note của migration, không DROP bảng đã có dữ liệu.

### A2 — Đã chặn flood di chuyển

- Loại bỏ sàn elapsed 50 ms mỗi gói. Validation dùng thời gian server thực từ lần di chuyển đã chấp nhận, vẫn giữ trần elapsed 1,5 giây và dung sai domain hiện hữu.
- Tính thời gian/quãng đường dựa trên trạng thái mới nhất sau các lookup async; không cấp quyền xe đạp chỉ vì gửi gói vượt tốc độ. Yêu cầu riding vẫn phải qua kiểm tra quyền server.
- Gói cùng thời điểm chỉ có thể cập nhật trạng thái đứng yên, không được tạo quãng đường miễn phí. Không đổi walkSpeed/runSpeed/bicycleSpeed đã được duyệt.

### A3 — Đã khôi phục tọa độ ở ranh zone

- Checkpoint có tọa độ walkable/bounds hợp lệ được giữ; zone khôi phục lấy từ zoneAt của tọa độ. Không loại chỉ vì zoneId cũ nằm trong hysteresis margin.
- Test cả checkpoint z1/x301 và z2/x299, giữ đúng tọa độ và vào zone hình học tương ứng.

### A4/A5 — Đã bảo vệ lifecycle join/leave

- Socket có lifecycle generation và joining flag. Chỉ một join được chạy; leave/disconnect vô hiệu hóa tác vụ cũ.
- Kiểm generation sau moderation, pending checkpoint, load checkpoint, quyền xe đạp và fetchSockets trước khi commit vị trí/join rooms/phát snapshot. Tác vụ cũ không ghi đè lần join mới.
- Kiểm generation trong các nhánh movement/AOI có await để không phát lại presence sau leave.

### Kiểm chứng cuối

- `pnpm exec vitest run apps/realtime/test/gateway.spec.ts packages/game-client/test packages/game-config/test/world.spec.ts apps/web/test/realtime-chat.spec.ts`: **7 file / 48 test pass**. Các case A2–A5 đã trở thành regression tests, gồm cancel tại lookup xe đạp và join mới trước khi join cũ hoàn tất.
- `RUN_DB_TESTS=1` với DB development chạy `apps/api/test/chat.db.spec.ts`: **2 test PostgreSQL thật pass**, kiểm report đồng thời, duplicate, auto-mute, resolve đồng thời và retention FK.
- Smoke riêng bằng HTTP/Socket.IO server trên port ngẫu nhiên + ChatStore dùng Prisma thật: zone join, gửi chat có từ cấm, ack thành công, DB lưu text đã mask đúng. Không phát tin thử vào khu phố đang chạy của người chơi.
- Đã dọn tài khoản test concurrency và smoke; query xác nhận không còn fixture tương ứng.
- Realtime build/typecheck, API typecheck, Prettier check và git diff whitespace check: pass.
- Không thay trạng thái task trên Notion. Không thay gameplay balance hoặc quy tắc di chuyển đã ghi ở Wiki; chưa triển khai thêm 7 animation emote thiếu.
