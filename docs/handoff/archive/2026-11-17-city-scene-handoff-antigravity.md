# Giao việc cho Antigravity: Ra phố + Luồng sáng cổng (Task 53 + 23)

> Kế hoạch gốc: [2026-11-17-city-scene-and-gate-portal.md](../../superpowers/plans/2026-11-17-city-scene-and-gate-portal.md), đã được Claude review và PO chốt.
> Working tree đang có **code nháp chưa commit**: làm tiếp trên đó, không viết lại từ đầu.
> Trước khi code, cập nhật file kế hoạch gốc theo các quyết định bên dưới.

---

## 1. Quyết định đã chốt

1. **Va chạm chỉ có một nguồn:** `OBSTACLES` trong `packages/game-config/src/world.ts`, client và server dùng chung. Không dùng Tiled. Xóa ghi chú "thay bằng Tiled".
2. **Một `<Canvas>` duy nhất.** Đổi cảnh vườn/phố bên trong qua prop `place`, `LoadingScreen` phủ lên trong lúc đổi. Không tạo Canvas thứ hai, vì sẽ mất WebGPU context và phải compile lại shader.
3. Bà Tư, Chú Sáu, Anh Tín đứng cả ở ngõ vườn lẫn ngoài phố cùng lúc là **chấp nhận được**.
4. **Chống kéo ngược khi mạng giật:**
   - Lỗi: server so quãng đi với thời gian kể từ gói hợp lệ gần nhất (`apps/realtime/src/server.ts`, handler `PLAYER_MOVE`). Khi các gói đến dồn sau một quãng trễ, client đi đúng `walkSpeed` sẽ bị từ chối liên tục.
   - Cách sửa: client đi bằng `walkSpeed × 0,9`, và chỉ dịch về vị trí server khi lệch quá 1,5 m. Bản nháp đã làm trong `player.tsx`.
5. **Người chơi khác và NPC ngoài phố:** dùng `Character` dựng bằng code, vì `useGLTF` dùng chung một scene Mixamo nên không vẽ được nhiều avatar Mixamo cùng lúc. Vẽ theo 3 tầng LOD:
   - gần (≤ 25 m): `Character` đầy đủ, có động tác đi và bảng tên. Số người tối đa theo mức đồ họa: Thấp 12 / Trung 24 / Cao 40;
   - 25–60 m: hình người đơn giản bằng `InstancedMesh`, tô màu áo theo người, chỉ 1 lần vẽ;
   - xa hơn 60 m: ẩn (sương mù đã che).
   - Đây là giới hạn **vẽ** trên mỗi máy, không phải sức chứa của zone.
6. **AOI phía server:** `zone:snapshot` và `player:spawn` chỉ gửi người trong 9 ô AOI (32 m) quanh mình. Đổi ô thì gửi spawn cho người ở ô mới và despawn cho người ở ô cũ. Chưa làm kênh, nhưng không hard-code giả định "mỗi zone chỉ có 1 phòng" (sau này có thể dùng `zoneId` dạng `z1_xom_cho#2`).
7. **Vỉa hè suy ra từ `ROADS`** (lòng đường nới ra mỗi bên 3 m). Không tạo `SIDEWALKS` riêng. Làn xe đạp chưa làm vì chưa có thiết kế.
8. **Luồng sáng:**
   - chỉ kích hoạt lại sau khi người chơi đã ra xa hơn 3,5 m (không dùng cooldown theo thời gian), bán kính kích hoạt khoảng 1,3 m;
   - ở vườn đặt tại `(14, 21.5)`, ngoài phố đặt trong lòng Cổng Xóm Vườn `(200, 152)`.

---

## 2. Trạng thái code nháp

| File | Trạng thái |
|---|---|
| `packages/game-config/src/world.ts` | Xong: `BUILDINGS` (17 POI + nhà dân theo lô), `ROADS`, `PIER`, `OBSTACLES` mới. |
| `packages/game-config/test/world.spec.ts` | Xong: test đi tới được mọi POI (loang lưới 1 m), test độ dày vật cản, test nhà không đè nhau. 8 test qua. |
| `packages/game-client/src/bridge.ts` | Xong: lệnh/sự kiện phố (`citySync`, `remotes`, `remoteMoved`, `remoteDespawn`, `enterCity`, `returnFarm`, `cityMove`, `openCityPoi`); phát lại `setFarm`/`highlight` cho cảnh dựng lại. |
| `packages/game-client/src/player.tsx` | Xong phần chính: `mode="city"`, va chạm theo `isWalkable`, gửi `cityMove` mỗi 150 ms (kèm `heading`), nhận `citySync`, A* khi bấm đất. Chưa chạy thử. |
| `packages/game-client/src/GameCanvas.tsx` | Đã thêm `place`/`citySpawn`, `Sun` bám người chơi ngoài phố, luồng sáng ở vườn. |
| `packages/game-client/src/{city,cityBuildings,gatePortal,RemotePlayers}.tsx` | Đã viết, **chưa typecheck, chưa xem bằng mắt**. |
| `packages/game-client/src/npcs.tsx` | Chỉ export thêm `namePlate`. |
| `apps/web/*` | **Chưa làm.** |

---

## 3. Việc phải làm

### A. Sửa cho bản nháp chạy được
1. `pnpm --filter @avoria/game-config build`, sau đó sửa hết lỗi `tsc --noEmit` của `packages/game-client`. Lỗi đã biết: chưa thấy export mới, và lỗi `number | undefined` trong `cityBuildings.tsx`.
2. Xem 4 file mới trong game. Sửa những chỗ dựng sai hình: mái, biển hiệu, lều chợ, thuyền.

### B. Va chạm cho đạo cụ nhỏ (lều chợ, ghế đá, gốc cây, cột đèn, sân khấu)
1. Trong `world.ts`, thêm `isPathWalkable(from, to)`: lấy mẫu mỗi 0,25 m và gọi `isWalkable` cho từng điểm.
2. Trong `server.ts`, ở `PLAYER_MOVE`, đổi `isWalkable(target)` thành `isPathWalkable(d.pos, target)`.
3. Đưa tọa độ đạo cụ vào `world.ts` để `OBSTACLES` và `cityBuildings.tsx` cùng đọc một nguồn.
4. Bỏ ràng buộc "dày ≥ 2,5 m", thay bằng test của `isPathWalkable` (không đi xuyên được tường mỏng).
5. Test đi tới được mọi POI phải vẫn qua: lối đi trong chợ, quanh ghế và qua cây không được bị chặn kín.
6. Thêm test realtime cho trường hợp gói di chuyển đi xuyên vật cản bị trả `movement:correction`.

### C. Người chơi khác: LOD + AOI (quyết định 5, 6)
1. `RemotePlayers.tsx`: chia 3 tầng như quyết định 5, số người ở tầng gần lấy theo mức đồ họa. Tầng vừa dùng một `InstancedMesh`.
2. `server.ts`: lọc snapshot/spawn theo 9 ô AOI, gửi spawn/despawn khi đổi ô. Thêm test realtime.

### D. Phía web (`apps/web`)
1. Thêm `socket.io-client@4.8.1` vào `apps/web/package.json` (cùng bản với server).
2. Trong `lib/api.ts`, export getter access token.
3. Tạo `lib/realtime.ts`:
   - kết nối `NEXT_PUBLIC_REALTIME_URL`, `auth` viết dạng hàm để mỗi lần reconnect lấy token mới;
   - `zone:join` gửi kèm `protocolVersion`;
   - reconnect xong thì join lại zone;
   - lỗi token thì gọi `refreshSession()` rồi kết nối lại;
   - nhận `SESSION_REPLACED` thì đưa người chơi về vườn kèm thông báo.
4. `LoadingScreen`: thêm prop `label`, gồm "Đang ra phố…" và "Đang về vườn…".
5. `app/play/page.tsx` quản lý trạng thái `farm | toCity | city`:
   - nhận sự kiện `enterCity` thì hiện loading và gửi `zone:join`;
   - có `zone:snapshot` thì truyền `place="city"` và `citySpawn` cho `GameCanvas`;
   - `player:spawn` / `player:moved` / `player:despawn` chuyển xuống cảnh qua bridge (`remotes`, `remoteMoved`, `remoteDespawn`);
   - `movement:correction` chuyển thành `citySync`;
   - sự kiện `cityMove` thì gửi `player:move`, kèm `sequence` tăng dần;
   - `returnFarm` thì gửi `zone:leave` và về vườn;
   - join lỗi hoặc mất mạng thì `LoadingScreen` hiện lỗi kèm nút Thử lại / Về vườn.
6. Sự kiện `openCityPoi`:
   - `tiem_hat_giong` mở bảng NPC "sau", `tram_thu_mua` mở "tin", `tra_da_ba_tu` mở thoại Bà Tư (giống `openNpc "tu"`);
   - POI khác hiện toast "<tên> — sắp mở (cần Lv X)" lấy từ `POIS`;
   - ở phố, ẩn `BatchBar` và các thao tác chỉ dành cho vườn.
7. `components/CityPoiNav.tsx`:
   - danh sách 17 POI chia theo zone, mỗi dòng có khoảng cách (m);
   - **mũi tên chỉ hướng** tính theo `heading` của camera trong sự kiện `cityMove`;
   - chọn một POI thì hiện mũi tên đó ở góc màn hình;
   - component tự subscribe bridge, không dùng state của `PlayPage`.

### E. Hoàn thành
1. `pnpm run typecheck`, `pnpm run test` (bao gồm `game-config` và `realtime`), `pnpm run build`.
2. Chạy thử cả WebGPU và `forceWebGL`. Ghi FPS mức Trung trên GPU tích hợp, ở hai vị trí: Cổng và Quảng trường.
3. Kiểm tra bằng tay:
   - đi vào luồng sáng ở vườn thì ra phố đúng chỗ, không bị đẩy ngược về;
   - đi vào luồng sáng ở cổng phố thì về vườn, vườn còn nguyên dữ liệu;
   - đi qua ranh `x = 300` thì đổi zone liền mạch;
   - mở 2 tab với 2 tài khoản, thấy nhau di chuyển mượt;
   - sau 18:00 đèn đường và biển hiệu sáng.
4. Cập nhật trang Notion **27 — Cẩm Nang Thế Giới & Cơ Chế Gameplay**: cách ra phố/về vườn, phím E ở POI, NPC ngoài phố, tìm đường.
5. Chỉ `git add` những file của task này, không dùng `git add -A`. Commit và push khi PO duyệt.
6. Gửi diff cho Claude review.
