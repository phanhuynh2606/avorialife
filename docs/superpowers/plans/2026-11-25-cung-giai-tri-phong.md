# Cung Giải Trí chia phòng — mỗi bàn 3D là một bàn chơi thật

Ngày: 25/11/2026. Trạng thái: đã code B1–B6 (25/11) + kiểm tra lab 3D WebGPU (30/11: 3 tầng `floor=1..3`, ngồi bàn thật `sit=0/15` sau khi sửa camera bám `sitting`/`citySync` ở `player.tsx`; chưa thử live API/realtime ở `/play` và chưa cập nhật Notion 27). Đổi sau: "phòng" thành **3 tầng** cố định (40 người/tầng, đổi tầng ở cầu thang), nhà ngoài phố 3 tầng quay ra phố Lê Thạch; bàn đầy thì vào xem. Lệch kế hoạch: mã bạn bè vào bàn phòng khác không tự chuyển phòng; danh sách phòng đi kèm `MINIGAME_LOBBY` (không có event riêng); dáng ngồi lấy từ `players` của sảnh (trễ ≤5 giây với người khác) thay vì presence. Nền: commit `82f8791` (Cung Giải Trí) + thay đổi chưa commit (nội thất Polyfork, `maxTablesPerGame`).

## Mục tiêu

- Cung Giải Trí có nhiều **phòng** giống hệt nhau (Phòng 1, 2, 3…). Mỗi phòng tối đa ~40 người → máy người chơi vẽ tối đa ~40 nhân vật dù server đông.
- **Mỗi bàn 3D trong phòng là một bàn minigame thật**: người chơi ngồi đúng ghế, người khác đi ngang thấy họ chơi.
- Phòng tự mở khi các phòng cũ gần đầy, tự đóng khi trống.
- Không đổi luật chơi, kinh tế Xu, rào chắn bàn cược.

## Quyết định cần chốt trước khi code (đề xuất in đậm)

1. Trò đông có nhiều bàn mỗi phòng? → **Có: Tiến Lên, Tá Lả, Sâm, Bầu Cua 2 bàn/phòng**; còn lại 1. Bố cục 12 bàn hiện tại thành ~16 bàn (thêm ở Sòng Bài + Góc Vui; phòng 40×30 đủ chỗ).
2. Sảnh lưới 2D → **Giữ, rút gọn thành "danh sách phòng + Vào nhanh"**. Thẻ bàn vẫn mở được để xem/vào bàn bằng mã bạn bè (bàn ở phòng khác thì đưa người sang phòng đó).
3. Sức chứa phòng → **40 người** (`hallRoomCapacity`, chỉnh trong config).
4. Bàn đá Công Viên giữ nguyên kiểu cũ (bàn ảo theo venue), không chia phòng.

## Kiến trúc

```
Phố ──E ở cửa──► realtime chọn phòng ──► zone "in:khu_tro_choi#2"
                                         │
                hub minigame: bàn gắn (venue, room, slot)  ◄── slot = chỉ số bàn trong HALL_TABLES
                                         │
           client: GameHallRoom(room) vẽ 16 bàn, mỗi bàn lấy trạng thái bàn thật của (room, slot)
```

- **Mã zone phòng**: `in:<code>#<n>`. Sửa `interiorZone(code, n)` / `interiorOfZone` trong `packages/game-config/src/interiors.ts` để tách `#n` (n mặc định 1, phòng showroom không đổi).
- **Bàn gắn chỗ**: `Table` trong hub thêm `seat?: { room: number; slot: number }` (tên gợi ý `spot`). Mỗi (venue, room, slot) có tối đa 1 bàn chưa kết thúc.

## Các bước

### B1. Config + contracts (game-config, contracts)
- `interiors.ts`: `GameTable` thêm `id` ổn định (vd `"tienlen-a"`), thêm bàn thứ 2 cho 4 trò đông; solids tự tính như cũ.
- `interiorZone(code, room = 1)` → `in:code#room` (room 1 vẫn `in:code` để không vỡ dữ liệu cũ) và `interiorOfZone` trả `{ code, room }`.
- `MINIGAME_CONFIG.runtime.hallRoomCapacity: 40` (zod `.default(40)`).
- contracts minigame: `CreateIntent`/`JoinIntent` thêm biến thể `{ spot: { room, slot } }` = "ngồi vào bàn 3D này" (tạo nếu trống, vào nếu đang chờ, xem nếu đang chơi). `TableSummary` thêm `spot?`.
- Event mới `MINIGAME_ROOMS` (ack: danh sách phòng `{ room, people, tables: TableSummary[] }`).

### B2. Realtime: chọn phòng khi vào cửa (`apps/realtime/src/interior/gateway.ts`)
- `INTERIOR_ENTER` nhận thêm `room?` (vào phòng bạn/được chọn). Không có thì chọn: phòng đông nhất còn dưới sức chứa; hết thì mở phòng mới = số nhỏ nhất chưa dùng.
- Đếm người theo zone: dùng sẵn số socket trong zone (server.ts đã giữ map zone → sockets; cần hàm `zoneSize(zoneId)` trong deps).
- Phòng đầy mà người chỉ định phòng → báo `ROOM_FULL`, client đề nghị phòng khác.
- Test: `apps/realtime/test/gateway.spec.ts` thêm ca chọn phòng / mở phòng mới / phòng đầy.

### B3. Hub minigame: bàn theo chỗ (`apps/realtime/src/minigame/hub.ts`)
- `join` với `spot`: tìm bàn chưa kết thúc tại (venue, room, slot); không có → tạo bàn với game của slot, luật preset mặc định, loại bàn người đầu tiên chọn (popup nhỏ: Chơi vui / Thưởng Xu / Cược x).
- Kiểm người gọi đang ở đúng zone phòng đó (socket.data.interior.code + room) thay cho `isNearPoi` khi venue là game_hall.
- Bàn kết thúc + hết `endedTableTtlMs` → giải phóng slot (đã có dọn bàn, chỉ cần index theo spot).
- Bỏ `maxTablesPerVenue/maxTablesPerGame` cho bàn có spot (giới hạn tự nhiên = số slot × số phòng); giữ cho Bàn đá Công Viên.
- `lobby`/`rooms`: gom bàn theo room.
- Test `minigame-hub.spec.ts`: ngồi spot trống tạo bàn; spot đang chờ thì vào; spot đang chơi thì xem; 2 người tranh spot cùng lúc chỉ 1 bàn; ngoài phòng bị từ chối.

### B4. Client 3D: ngồi thật (`packages/game-client`)
- `GameHallRoom` nhận `room`, bridge command `hallTables` đổi thành trạng thái **từng bàn theo slot** (không gộp theo game nữa): biển trên bàn hiện "Cược 🪙100 · 3/4 ghế · Đang chờ".
- Bấm E ở bàn → emit `openCityPoi { code, spot }` → web gọi join spot.
- **Ngồi ghế**: khi người có ghế ở bàn, nhân vật chuyển tới vị trí ghế (tính từ `Chair` a/r trong game-hall.tsx) và dùng action `"sit"` sẵn có (player.tsx đang dùng cho lúc cưỡi xe). Khoá di chuyển khi ngồi; rời bàn thì đứng dậy cạnh ghế.
- **Người khác thấy ngồi**: presence gửi thêm `seat?: { slot, index }`; `RemotePlayers` đặt nhân vật vào ghế + pose sit. Kiểm contract presence ở `packages/contracts` và broadcast ở `apps/realtime/src/server.ts`.
- Lượt đi: đèn thả trên bàn sáng vàng khi bàn đang chơi; (tuỳ chọn) chấm sáng trên đầu người tới lượt.

### B5. Web (`apps/web`)
- `use-city.ts`: đọc `{ code, room }` từ zone, hiện "Cung Giải Trí · Phòng 2" trên HUD; nút **Đổi phòng** mở danh sách phòng (`MINIGAME_ROOMS`).
- `play/page.tsx`: polling 5 s đổi sang lấy bàn của phòng hiện tại.
- `LobbyBoard.tsx`: đầu sảnh thành danh sách phòng (số người, số bàn trống); **Vào nhanh** = chọn phòng có bàn chờ đúng trò rồi đi tới; mã bạn bè → nếu bàn ở phòng khác thì chuyển phòng rồi ngồi.
- `MinigamePanel`: khi đang ngồi bàn 3D, bảng chơi mở như cũ (2D), đóng bảng = vẫn ngồi; nút "Rời bàn" mới đứng dậy.

### B6. Dọn + tài liệu
- Bỏ `statsByGame`, biển gộp theo trò.
- Cập nhật Notion 27 mục "Cung Giải Trí & Bàn đá Công Viên": phòng, sức chứa, ngồi bàn thật, bàn đôi cho trò đông.
- Chụp kiểm tra qua `/lab/city?room=khu_tro_choi` (thêm `&n=2` để vào phòng 2).

## Thứ tự & ước lượng

| Bước | Phụ thuộc | Ước lượng |
|---|---|---|
| B1 config/contracts | — | 1–2 giờ |
| B2 chọn phòng realtime | B1 | 2 giờ |
| B3 hub theo spot | B1 | 3–4 giờ |
| B4 client ngồi thật | B1, B3 | 4–6 giờ (phần đồng bộ ngồi khó nhất) |
| B5 web | B2, B3 | 2–3 giờ |
| B6 dọn + Notion | tất cả | 1 giờ |

Có thể làm B2 và B3 song song sau B1.

## Rủi ro

- **Hai người bấm cùng một ghế**: hub chạy tuần tự trên một process nên `join` không đua; nếu sau này nhiều process realtime thì cần khoá theo spot (Redis) — ghi `shortcut:` ở chỗ đó.
- **Rớt mạng khi đang ngồi**: dùng lại `seatHoldMs`; nhân vật vẫn ngồi tới khi hết giữ ghế.
- **Người trong phòng bị chuyển phòng khi phòng đóng**: phòng chỉ đóng khi 0 người nên không xảy ra; phòng 1 không bao giờ đóng.
- **Dữ liệu zone cũ `in:khu_tro_choi`**: giữ nghĩa = phòng 1.
- Thay đổi chưa commit hiện tại (Polyfork, maxTablesPerGame) nên commit trước khi bắt đầu.
