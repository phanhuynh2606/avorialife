# Cấu trúc dự án Avoria Life — đặt code ở đâu, dùng lại gì

Tài liệu cho người và AI agent (Claude, Codex, Antigravity…) trước khi viết code. Luật bắt buộc nằm ở [`AGENTS.md`](../../AGENTS.md) (mục 3, 5, 6a); file này là **bản đồ** để biết một thứ nằm ở đâu và có gì sẵn để dùng lại.

> Khi thay đổi cấu trúc, helper, luồng xử lý hoặc đường dẫn, cập nhật mục liên quan trong cùng commit. Đối chiếu các ví dụ với mã nguồn và manifest hiện tại. Báo cáo theo ngày mô tả thời điểm kiểm tra.

---

## 1. Toàn cảnh

[Khảo sát UX Admin](../handoff/admin/ux-audit-2026-12-21/README.md) gồm ảnh 15 trang và 31 phân hệ cấu hình.

Xem [kiểm tra production ngày 21/12](../handoff/qa/prod-2026-12-21/README.md) cho luồng nghề qua Web, realtime và ví.

```
Trình duyệt ── apps/web (Next.js) ──REST──▶ apps/api (NestJS) ──▶ PostgreSQL (Prisma)
                 │  └ packages/game-client (3D R3F)        │            ▲
                 └──────Socket.IO──────▶ apps/realtime ────┘            │
apps/admin (Next.js nội bộ) ──REST /admin/v1──▶ apps/api        apps/worker (BullMQ) ┘
                                   Redis: cache, presence, pub/sub, hàng đợi
```

Phụ thuộc nội bộ khai báo trong từng `package.json`. Chỉ dùng API công khai của package.

```text
apps/web                    → contracts, domain, game-client, game-config
apps/admin                  → contracts, game-config
apps/api                    → contracts, database, domain, game-config, shared
apps/realtime               → contracts, database, domain, game-config, shared
apps/worker                 → contracts, database, domain, game-config, shared
packages/game-client        → assets-manifest, contracts, game-config
packages/domain             → contracts, game-config, shared
packages/database           → contracts, game-config
```

- Web chỉ dùng helper domain thuần phù hợp với trình duyệt, ví dụ luật cờ và lịch mini-game. Web và Admin không truy cập database, repository hay mã máy chủ trong API.
- `domain` không biết NestJS/Prisma/Socket.IO/React.
- Server là nguồn sự thật: client chỉ gửi *ý định* (intent), server kiểm và tính kết quả.

## 2. Từng workspace

### `packages/game-config` — số liệu & nội dung game

- `room.ts` chứa danh mục nội thất, phòng mặc định và kiểm tra vị trí dùng chung với DecorService.

- `src/achievements.ts` định nghĩa mã, nhóm, danh hiệu và mốc mặc định của `retention.achievements`. Domain giới hạn tiến độ bằng `achievementProgress`. Retention API tổng hợp dữ liệu cũ và cấp thưởng một lần qua ledger. `GiftPanel` mở `Achievements` trong Quà.
- `src/lucky-spin.ts` định nghĩa tám ô, kiểm tỉ lệ và ánh xạ số ngẫu nhiên sang phần thưởng của `retention.luckySpin`. API Retention ghi biên nhận theo ngày game. `GiftPanel` mở `LuckySpin` từ Quà. `titleDefinitions` dùng chung cho danh sách chọn và bảng tên realtime.
Mọi con số gameplay (giá, thời gian, XP, tỉ lệ, cấp mở) và danh sách nội dung (cây, vật nuôi, POI, NPC, xe, minigame…).
- `pets.ts` khai báo loài, giá, chăm sóc và buff PET-001. Bậc chó canh đọc từ `steal.dog.tiers` như trước.
- `config.ts`: `CONFIG_SCHEMAS` (zod theo domain), `CONFIG_DOMAINS`, `parseConfigPayload`. Domain trong đây được Admin publish/version vào bảng `config_versions`.
- `patch-notes.ts`: diff config dùng chung cho preview, audit và nháp patch notes tiếng Việt. `guide-tables.ts`: cùng định nghĩa bảng cho `/huong-dan` và Markdown từ snapshot Published.
- `crops.ts`: cấu hình cây trồng dùng để seed bản mặc định, export qua `index.ts`.
- `vehicle-plates.ts` quy định sê-ri và phân loại biển số. `VehicleService.buy` cấp biển trong cùng transaction thanh toán xe mới (trừ xe đạp), `VehicleService.registerPlate` dành cho xe cũ chưa có biển, `vehicles/VehiclePlate.tsx` gắn biển lên GLB. Khi đổi nhóm số độc quyền, đồng bộ partial index `vehicle_plate_exclusive` bằng migration mới.
  - Server dùng index `(plate_prefix, plate_number)` để tìm sê-ri mới nhất trong nhóm, nên các tiền tố phải được cấp theo thứ tự tăng dần. Khi hai lượt chọn cùng một biển, unique index quyết định lượt thắng. Lượt còn lại thử lại trong transaction mới.
  - Test `apps/api/test/vehicle-plates.db.spec.ts` cần PostgreSQL Local riêng tên `plates_review` với bảng xe trống. Đặt `DATABASE_URL` trỏ tới DB này, chạy `pnpm --filter @avoria/database exec prisma migrate deploy` rồi đặt `RUN_DB_TESTS=1` và chạy `pnpm --filter @avoria/api exec vitest run test/vehicle-plates.db.spec.ts`. Fixture tạo gần 100.000 xe để thử ô cuối và chuyển sê-ri. Test đối chiếu số độc quyền dùng bảng tạm sao chép index từ schema thật.
  - Triển khai `20261213090000_vehicle_plates` trước API, realtime và web. Sao lưu trước khi chạy, chọn lúc ít ghi vì tạo hai unique index trên `player_vehicles` sẽ khóa ghi trong lúc quét bảng. Thời gian phụ thuộc số xe. Không seed hay backfill. Khi cần khôi phục, lùi ứng dụng và giữ nguyên ba cột nullable cùng các index để bảo toàn biển đã cấp.
- Các tệp cấu hình chính gồm `quest.ts`, `needs.ts`, `cooking.ts`, `livestock.ts`, `minigame.ts` (luật ba trò nhanh và thưởng check-in Hồ Gươm ở `quick`, ngân hàng câu hỏi `@avoria/game-config/arcade-quiz` chỉ nhập ở máy chủ), `world.ts` (zone, POI, NPC, xe `VEHICLES` — Admin sửa qua domain `vehicles`), `interiors.ts` (phòng trong nhà như showroom, Cung Giải Trí: kích thước, chỗ xe, bàn chơi, vật cản, `interiorWalkable`, sức chứa mỗi tầng `roomCapacity`, số tầng `floors`, cầu thang `stairs`; mã vùng `interiorZone(code, room)` / `interiorOfZone`), `hanoi-*.ts` (bản đồ Hà Nội, `inParkArea` kiểm tra vùng mini-game ngoài trời theo hai đa giác OSM)…
- `hanoi-landmark-layout.ts` chứa vị trí, collider các công trình biểu tượng và hình học sàn, bậc, lan can Nhà Bát Giác dùng chung cho bản đồ đi bộ và renderer.
- `distance-format.ts` cung cấp `formatDistance` cho bản đồ, Crab, bảng xe và Cẩm Nang. Hàm nhận mét và đổi sang kilômét khi số mét làm tròn đạt 1.000 m.
- `cityPoiShortcut` trong `hanoi-world.ts` quyết định POI nhận phím E và nhãn phím trên HUD.
- Hằng kiểu enum khai báo 1 lần: ví dụ `POI_SERVICE` + `PoiDef.services` trong `world.ts`.
- `city-guide.ts`: nhãn dịch vụ `POI_SERVICE_LABEL` và thẻ Local Guide `CITY_GUIDE` (mẹo, ghi chú văn hoá) của từng điểm trong `CITY_MAP_POIS`. `poiGuideCard(poi, hour)` ghép giờ mở từ lịch `NPCS` với dịch vụ từ `PoiDef.services`, không khai báo lại giờ hay dịch vụ.
- `ngoc-son-temple.ts` giữ nội dung tĩnh của Đền Ngọc Sơn (UPG-09): bia `NGOC_SON_PLAQUE`, 20 câu `TEMPLE_BLESSINGS`, `NGOC_SON_TEMPLE` (bán kính 12 m, hồi chuông 15 s, +10 Thể lực). `NGOC_SON_TEMPLE_AT` là tâm đền đổi sang tọa độ thế giới (`NGOC_SON` nằm trong hệ bản đồ); `nearNgocSonTemple(p)` dùng chung cho HUD và API.
- `index.ts` giữ `TEA_MENU` (3 món quán Trà Đá Bà Tư: giá Xu và Thể lực cộng ngay, UPG-08), `TEA_GREETINGS` (4 câu Bà Tư chào) và `REST_CONFIG` (khối nghỉ, trần phút/ngày, `companionEnergy` thưởng ngồi cùng bạn); mã món trong contracts (`TeaMenuCodeSchema`) phải khớp khoá của `TEA_MENU`, test `apps/api/test/city.spec.ts` đối chiếu.
- Trộm có chiều sâu (UPG-06) nằm trong domain `steal`: `forgiveXp`, `responseDays`, `retaliateFineMultiplier`, `quickHelpSeconds`, `notorietyPerSteal`/`notorietyPerHelp` và `notorietyTiers` (hằng `NOTORIETY_TIERS` trong `config.ts`). Các trường mới có zod default nên bản đã publish trước đó vẫn đọc được. `notorietyTier(score, tiers)` ở `care.ts` trả bậc có `fromScore` lớn nhất mà không vượt điểm; API dùng nó cho `v1/friends`, client không tự chia ngưỡng. Test `packages/game-config/test/steal-depth.spec.ts`.
- `hanoi-signals.ts` dùng chung vạch dừng và pha đèn giữa cảnh Hà Nội và chấm lỗi Shipper. [Ảnh PC và 375 px](../handoff/city/traffic-signals/README.md).
- `shipper.ts` khai báo tuyến giao theo POI Hà Nội, tốc độ tham chiếu theo loại xe, giới hạn và mức thưởng. Admin có thể validate/publish domain `shipper` qua API config ADR-026.
- `apps/api/src/modules/shipper/shipper-profile.ts` đối chiếu hạng nghề và bằng lái với xe đang chọn khi bật ca, xem bảng đơn, nhận đơn và thực hiện các chặng.
- Biên nhận Crab giữ tổng XP ở `xpGained`. Khi chạm trần cấp, API gửi thêm `xpConvertedToReputation` theo kết quả cấp thưởng. `ShipperEconomy.tsx` tách số đã quy đổi khi hiển thị. Biên nhận cũ thiếu trường này vẫn hiển thị tổng XP.
- `makeShipperCarOffer` trong domain dùng bảng đơn và tuyến ô tô để báo giá đơn riêng trong ca. `shipper-handoff.ts` lưu số lượt và thời điểm hoàn tất vào JSON có sẵn, API dùng mẫu realtime để kiểm tra xe dừng suốt lượt.
- `apps/web/src/components/play/CareerPhone.tsx` hiển thị thẻ và 10 ca gần nhất mỗi nghề. `careerRankIndex` trong `packages/game-config/src/jobs.ts` tính bậc dùng chung API và realtime.
- `apps/web/src/components/play/CareerCenter.tsx` hiển thị bảng nghề và chỉ đường. API `v1/quests/careers` đọc thông tin nghề, realtime xác nhận ứng tuyển tại Trung tâm.
- `apps/realtime/src/jobs/restaurant.ts` kiểm phiếu, thời điểm món chín và dọn bàn. `apps/web/src/components/DiningRoom.tsx` hiển thị bàn và khay.
- `apps/realtime/src/jobs/retail.ts` kiểm kệ, hóa đơn và thanh toán mô phỏng của Bán hàng. `apps/web/src/components/Checkout.tsx` hiển thị kệ và quầy.
- [Ca đôi Quán Dì Út](../handoff/gameplay/nghe-06/README.md) dùng lời mời trong `apps/realtime/src/jobs/gateway.ts`, kiểm tra bạn bè ở `store.ts` và `barista.ts`, đồng bộ bàn và phiên bản trong hai snapshot PostgreSQL cùng giao dịch. `restaurant.ts` phân vai theo trạng thái phiếu.
- `apps/realtime/src/jobs/barista.ts` xử lý phiếu, khôi phục ca và trả công chung Pha chế, Bán hàng và Nhà hàng. `apps/web/src/components/Barista.tsx` hiển thị quầy trong JobTracker.
- `jobs.ts` khai báo luật Published của việc làm thêm ngoài phố. `cleanupBagsForShift` dùng chung giữa realtime và Cẩm Nang để lấy số túi theo thứ tự ca.
- `fishing.ts` khai báo hạng cỡ cá Published, danh sách `FISHING_SPECIES`, hàm `isFishingCatch` để nhận diện cá bán cho NPC và hàm `simulateFishingFight` dùng chung để web vẽ thanh giằng co và API kiểm tra lượt kéo.
- `shipper-economy.ts` dùng lịch UTC+7, thời tiết và config Published để tính hệ số cước, phí giao và boa. API lưu hệ số trên đơn lúc nhận. Economy sim dùng lại các công thức này.
- API kiểm tra Thể lực thực tế khi nhận đơn. Khi giao thành công, Crab dùng `changeEnergy` trong `apps/api/src/common/player-state.ts` để trừ tới mức còn lại và áp dụng No bụng theo số Thể lực thực tiêu.
- `DRIVING_DRILLS` cung cấp tuyến mẫu cho `drill-route.ts`. `DrivingDrill.tsx` dùng GameCanvas, cầu nối riêng và chấm cục bộ trong sân 3D. Bài luyện không gửi thao tác thi.
- `driving-exam.ts` khai báo bộ đề và kiểm tra cấu hình. `driving-courses.ts` giữ tuyến thi A1/B và các phiên bản cũ. `driving-ground-layout.ts` giữ tọa độ sảnh, sân, cổng, dốc và vật cản dùng chung bởi renderer và realtime. Admin chỉnh qua mục `shipper.drivingExam` trong domain Shipper. Public config chỉ trả thông số hiển thị, đề và tọa độ thi dùng snapshot từ API của lượt.
- `driving-exam/questions.json` lưu riêng 100 câu thi từ [hoclaixe, bộ CSGT-600-2025](https://github.com/takidang/hoclaixe/tree/e6ee176cbe0d6765cde8695b5bb59fe89a277956/data/question-bank). 60 câu dùng được cho A1, cả 100 câu dùng được cho B. Giữ thứ tự lựa chọn vì có đáp án tham chiếu các ý phía trên. `correct` tính từ 0. Không export đáp án qua entry dùng chung với client. Ảnh WebP theo ID nằm trong `apps/web/public/driving-exam/{signs,situations}/`. API gọi `drawDrivingTheory` qua entry riêng `@avoria/game-config/driving-theory` để lấy đề theo hạng và lưu snapshot lúc đăng ký. Cần xác minh quyền sử dụng trước khi phát hành.
- `index.ts`: export công khai + `DEFAULT_GAMEPLAY_CONFIG`.
- `hanoi-vehicle-collision.ts` lưu footprint theo GLB và quét vị trí, góc xoay của xe. `hanoi-walk.ts` truy vấn vật cản, `hanoi-world.ts` cung cấp cùng một hàm kiểm tra cho client và realtime.
- `withFountainAccess` trong `hanoi-road-graph.ts` nối cung phía bắc của vòng xuyến vào đồ thị chỉ đường của `hanoi-world.ts`. Tuyến xe NPC vẫn dùng dữ liệu phố gốc.
- `planHanoiMapStreets` trong `hanoi-layout.ts` cấp cùng polygon dải phân cách cho renderer và bộ va chạm xe, kể cả các khoảng cắt tại giao lộ.
- `hanoi-map.ts` đọc trước các lô dịch vụ cho `hanoi-layout.ts` và `hanoi-poi-doors.ts`. Khi truy cập `buildings`, bản đồ mới đọc toàn bộ nhà và dùng `planBuildings` trong `hanoi-planning.ts` để quy hoạch. `scripts/hanoi-frontage.py` ghi từng lô theo ID trong `buildingRows`.
- `hanoi-frontage-height.ts` tính cao độ sân và bậc cửa theo hệ trục công trình. `hanoiFootHeight` dùng kết quả này cùng với mặt đường bên dưới.
- `createHanoiRoadCut` trong `hanoi-street-layout.ts` dùng đa giác lòng đường đã dựng để `road-cut.ts` cắt tam giác nhà, nền, cỏ và sân ngay trong worker hình học phố.
- `hanoi-house-footprints.ts` cấp ranh tầng trệt lùi vào cho cả mesh và va chạm cửa hàng. `hanoi-station-layout.ts` cấp lối xe vào, dốc nối mặt đường với sân và các khối đặc để dựng cảnh và kiểm tra va chạm tại cây xăng, trạm sạc.
- `weather.ts`: mốc UTC+7, trọng số khung thời tiết, chu kỳ mùa, hệ số nắng gắt và số liệu bốn giống mùa. `crops.ts` ghép chúng vào danh mục cây dùng chung và giữ thuộc tính `season`.
- `hanoi-npc-dialogue.ts` giữ lời thoại ngắn và giới hạn hiển thị khi NPC ngoài phố gặp mưa hoặc nghe còi.
- `loading-tips.ts` chọn nội dung màn tải từ nhiệm vụ đang làm, nơi đến, mốc mở khóa và chuyện phố Hoa Sữa.
- `marriage.ts`: cấu hình mở khóa, nhẫn, tiến độ thân thiết, phúc lợi và thưởng đôi. Domain `marriage` dùng quy trình validate, publish và rollback trong Admin Config.
- `guild.ts`: domain `guild` theo ADR-026 cho phí lập/góp HTX, cấp và phúc lợi, giống thần thoại, chia thưởng và phần thưởng BXH. Vụ HTX dùng version lúc gieo, thưởng BXH dùng version đầu kỳ.
- `referral.ts`: domain `referral` theo ADR-026 cho các mốc cấp, tiền thưởng từng mốc và trần lượt nhận chung mỗi ngày. Admin quản lý bản Published.
- `weekly-boards.ts` (UPG-04): hai BXH tuần cá nhân `WEEKLY_BOARDS` (`farmer`, `arcade`) với `WEEKLY_BOARD_STYLES` (tên bảng, nhãn huy hiệu, đơn vị điểm, màu viền), `WEEKLY_BOARD_PLACES` = 10, `WEEKLY_BOARD_MIN_SCORE` = 1, `WEEKLY_BADGE_BOARDS` (thêm `shipper`), `betterNameBadge` (một người một huy hiệu: hạng cao hơn trước, cùng hạng thì theo thứ tự Vua Shipper → Nông dân → Cung Giải Trí) và `nameBadgeStyle` (chữ "Vua Shipper #N" / "Top N …"). `getGameWeekWindow` ở `game-day.ts` là cửa sổ tuần dùng chung; `shipperWeekWindow` gọi lại hàm này. Không thêm ConfigDomain. Test `test/weekly-boards.spec.ts`.

### `packages/contracts` — hợp đồng client ↔ server
Zod schema + type cho payload REST/WebSocket, tên sự kiện `RealtimeEvents` (`zone:join`, `minigame:act`…). Không có logic server, không secret. `minigame.ts` riêng cho Khu Trò Chơi.
- `admin.ts`: schema Admin, gồm phản hồi publish config và xuất Markdown wiki. `ids.ts`: schema định danh dùng chung.
- `auth.ts` chứa hợp đồng đăng ký, đăng nhập, đặt lại mật khẩu và tiến độ/nhận thưởng mời bạn.
- Web dùng `RecoveryForm` cho `/forgot-password` và `/reset-password`. API gửi thư qua `auth/services/reset-mail.ts` và dùng chung `revokeSessions` với Admin.
- `analytics.ts` khai báo danh sách sự kiện, payload và contract KPI của Admin.
- `shipper.ts` khai báo bảng đơn, snapshot đơn đang chạy, lệnh và biên nhận của `/v1/shipper`.
- `weather.ts` định nghĩa phản hồi `GET /v1/world/weather` cho HUD và cảnh 3D.
- `index.ts` khai báo `TempleBlessingStatusSchema` (trạng thái lời chúc Đền Ngọc Sơn hôm nay) và `TempleBlessingClaimSchema` (biên nhận `POST /v1/city/temple/blessing/claim`).
- `marriage.ts` khai báo payload cầu hôn, Rương Tân Hôn, trạng thái trang Kết Hôn và sự kiện hôn nhân ngoài phố.
- `guild.ts` khai báo các lệnh HTX, kỳ BXH và payload cho `GuildPanel`.
- `KioskPanel.tsx` trong HTX gọi GET/POST `/v1/guild/kiosks` qua `apps/api/src/modules/guild/kiosks.ts`. `packages/domain/src/kiosk.ts` tính khách theo `guild.kiosk` đầu tuần. `WalkingGates.tsx` nhận tên từ `/names` qua bridge. Migration `20261221213000_kiosks` thêm `KioskLease`, `KioskLot`, `KioskEntry` (sổ quỹ ki-ốt). Triển khai trước API, không backfill. Khi lùi phiên bản giữ bảng và chốt hàng tồn bằng bản sửa tiến.
- `pets.ts` khai báo payload cho `v1/pets`. Realtime gửi `petSpecies` và `petName` trong state của chủ.
- `realtime-session.ts` khai báo sự kiện realtime, phiên bản giao thức và payload vào lại vùng.
- `weekly-leaderboard.ts` (UPG-04): `WeeklyBoardSchema` (`farmer` | `arcade`) cho `GET v1/leaderboards/:board`, `WeeklyLeaderboardSchema` (Top 10 + `me` là hạng/điểm của người hỏi hoặc `null`) và `WeeklyNameBadgeSchema` cho trường `weeklyBadge` realtime gửi kèm bảng tên. Mã bảng phải khớp `WEEKLY_BOARDS` của game-config.

### `packages/domain` — luật game thuần
Hàm thuần, xác định được (test bằng Vitest): `farming.ts`, `chat.ts`, `onboarding.ts`, `minigame/` (game theo bàn dùng plugin `games/<code>.ts`, Đuổi Chuột Đồng sinh lịch và replay thao tác trong `mole.ts`, thưởng theo bàn trong `economy.ts`). Module có >1 file thì thành thư mục.
- `shipper.ts` tính chiều dài tuyến đường, hạn giao, thưởng Xu, tiền boa, hết hạn và bậc VIP.
- `driving-exam.ts` chấm lý thuyết, thời gian chờ và chuỗi vị trí hợp lệ ở các cọc.
- `shipper.ts` tính chiều dài tuyến đường, hạn giao, cước, hết hạn và bậc VIP. `shipper-rating.ts` phát hiện lỗi từ mẫu lái, tính sao, chọn nhận xét và tính boa theo config.
- `weather.ts` tính mùa, khung thời tiết và dự báo từ timestamp. `farming/plot-weather.ts` áp dụng cùng phép tính tưới tay ở lần mưa đầu tiên chạm đất khô. `farming/batch.ts` dùng lại các use case trong `farming.ts`.
- `pets.ts` chứa luật no/đói, cooldown, giới hạn vuốt ve và hiệu chỉnh xác suất sâu/cỏ.
- `temple.ts` chọn câu `TEMPLE_BLESSINGS` cho từng người chơi theo ngày game (`templeBlessingFor`), nên không cần cột lưu câu đã nhận.

### `packages/database` — lưu trữ
- `job-today.ts` dùng chung hạn ca nghề giữa API Shipper và realtime, đọc số ca, Xu và Phiếu trong ngày game từ sổ thưởng cho cả REST và realtime.
`prisma/schema.prisma`, `prisma/migrations/` (chỉ thêm, không sửa migration đã chạy), `src/ledger.ts` (`applyLedger` — **mọi** thay đổi Xu/Kim cương đi qua đây trong transaction), `src/events.ts` (đọc config theo lịch và ghi tín hiệu quest từ API/realtime), `src/story-quest.ts` (tiến độ cốt truyện dùng chung), `src/repositories/`.
- `insertAnalyticsEvent` trong `src/index.ts` ghi analytics từ API và realtime qua Prisma client gốc. [Runbook M23](../runbooks/analytics-m23.md) mô tả partition và retention.
- `src/pets.ts` đọc bản publish của domain `pets` cho lazy recovery của API và bộ tải thú đi dạo của realtime.
- `src/shipper-parcel.ts` chốt thư quà Crab và xử lý đơn đến hạn từ worker BullMQ. Migration `20261208120000_s211_shipper_parcels` thêm bảng và lý do ledger, không backfill. Chạy migration trước khi bật API và worker mới. Nếu cần quay app cũ, giữ schema và để worker mới giao hết đơn đã thu Xu trước khi tắt chức năng.
- S2-05 triển khai hai migration theo thứ tự `20261205200000_shipper_order_states` → `20261205200100_shipper_shifts`, trước khi khởi động đồng bộ API và realtime mới. Migration đầu commit enum trước khi migration sau dùng các giá trị mới trong partial index. Không backfill: đơn cũ giữ nguyên trạng thái và có `shiftId`/`endReason` null. Bước hai khóa ghi bảng đơn trong khi thay index; sao lưu trước khi vận hành và chọn lúc ít đơn. Nếu bước hai lỗi, enum đã thêm có thể giữ nguyên và chạy lại bước hai sau khi xử lý lỗi.
- S2-08 chạy migration `20261206090000_shipper_rating` trước khi khởi động API và realtime mới, rồi cập nhật web. Hai cột nullable không cần backfill. Lệnh thêm cột khóa ghi ngắn, bước xác thực constraint đọc bảng đơn. Ưu tiên sửa tiến khi có lỗi triển khai vì bản cũ cần trường báo giá giao nhanh trong lời mời. Giữ cột và ledger reason để bảo toàn đánh giá và tiền boa đã ghi.
- `packages/database/src/shipper.ts` dùng hợp đồng Crab để đọc lỗi lái từ báo cáo ca. Biên nhận lưu số lỗi đã dùng khi chấm sao. Báo cáo cộng dồn khi lưu biên nhận, kể cả đơn giao sau lúc kết ca. Hai trường JSON đã có nên không cần migration hay backfill.
- Migration `20261206100000_shipper_order_cargo` thêm khóa đơn nullable vào stack trong túi, giữ nguyên stack đã có. Chạy migration rồi cập nhật API và realtime cùng đợt trước khi cấp hàng, vì bản cũ có thể dùng stack đang chở như đồ thường. Nếu phải lùi ứng dụng, để phiên bản mới xử lý hết đơn đang chở hoặc thu hồi các stack gắn đơn trước khi bật bản cũ.
- Khôi phục theo hướng tiến nếu đã ghi trạng thái S2-05: giữ schema, ca và ledger, tránh quay API về bản chỉ đọc `ACTIVE` khi còn đơn đang chạy với trạng thái mới. Có thể quay app cũ ngay nếu chưa có dữ liệu trạng thái mới.
- Migration `20261201100000_shipper_delivery` thêm bảng `shipper_profiles`, `shipper_orders`, unique index một đơn đang chạy và ledger reason `SHIPPER_REWARD`. Chạy migration trước khi bật API mới. Nếu cần lùi app, giữ bảng và ledger để bảo toàn biên nhận. Sửa schema bằng migration tiến nếu cần.
- Migration `20261206000000_driving_exam` thêm `driving_exam_attempts`, index giới hạn một lượt thi đang mở mỗi Player và ledger reason `DRIVING_EXAM_FEE`. Áp dụng migration trước khi bật API/realtime mới. Thay đổi dạng bổ sung, không cần backfill. Nếu lùi app, giữ bảng, lệ phí và bằng đã cấp để bảo toàn lịch sử, rồi áp dụng migration tiến nếu cần sửa schema.
- Migration `20261221013000_rainbow_claim` thêm `players.last_rainbow_start` nullable cho `POST /v1/city/rainbow/claim`. Áp dụng trước API và giữ cột khi quay lại API cũ để bảo toàn mốc nhận thưởng.
- Migration `20261221180000_crop_mastery` thêm `farm_plots.last_family` và `crop_mastery` theo người chơi và hạt giống. Áp dụng trước API, giữ dữ liệu nếu lùi ứng dụng. Luật thuộc `care`, họ cây thuộc `crops`.
- Migration `20261201120000_weather_seasons` thêm `farm_plots.weather_version` nullable và seed danh mục hạt/nông sản. Với DB đang chạy, migration sao chép cấu hình `crops` sang bản Published mới, giữ giá trị đã tùy chỉnh và giữ bản cũ cho cây đã gieo. Áp dụng migration trước API mới. Khi rollback API, giữ cột/dữ liệu và cấu hình lịch sử để triển khai lại bằng bản đã sửa. Khóa cache Redis `config:published:crops` của bản trước hết hạn sau tối đa 5 phút.
- Migration `20261201140000_marriage_coop_farm` thêm cột điểm trên `friendships`, hai lý do ledger và bảng hôn nhân. Apply migration trước khi khởi động API/realtime mới. Nếu cần rollback binary, giữ nguyên schema và các bản ghi để bản sửa tiếp theo có thể tiếp tục hoàn phí, phát thưởng và trả vật phẩm.
- Migration `20261201160000_guild_coop_farming` thêm bảng HTX và một cột cooldown nullable trên `players`. Không cần backfill. Triển khai migration trước API/realtime. Khi quay lại binary cũ, giữ nguyên các bảng và giá trị enum để bảo toàn sổ cái, thư thưởng và dữ liệu HTX, rồi sửa bằng migration tiến nếu cần.
- Migration `20261205140000_livestock_lifecycle` thêm số lứa đã hoàn thành và biên nhận làm thịt. Migration giữ version livestock của cá đang nuôi để nhận sản phẩm cũ và publish config mới cho lứa sau. Trình tự triển khai và phục hồi ghi trong [handoff vòng đời vật nuôi](../handoff/gameplay/livestock-lifecycle-sim.md).
- Migration `20261221050000_weekly_boards` (UPG-04) chỉ thêm hai bảng `weekly_scores` (điểm tuần của từng người cho mỗi bảng, khóa `player_id + board + week_start`, `reached_at` là lúc đạt số điểm hiện tại) và `weekly_rankings` (Top 10 đã chốt của tuần trước, khóa `board + week_start`), không backfill; lùi bản thì giữ hai bảng. `src/weekly-leaderboard.ts`: `addWeeklyScore` (upsert nguyên tử, gọi trong transaction thu hoạch hoặc tất toán ván), `listWeeklyLeaders` và `weeklyStandingOf` (cùng thứ tự điểm giảm dần → đạt trước → id tăng dần), `awardWeeklyBadges` (chốt một lần mỗi tuần như Vua Shipper), `readWeeklyBadges`. Test PostgreSQL `apps/api/test/weekly-leaderboard.db.spec.ts`, `apps/realtime/test/minigame-wallet.db.spec.ts` (`RUN_DB_TESTS`).

### `packages/shared` — lỗi dùng chung
`DomainError`, `ValidationError`, `UnauthorizedError`, `NotFoundError`.

### `packages/assets-manifest` — đường dẫn tài sản

- [Danh mục mô hình](../../packages/assets-manifest/src/index.ts) ánh xạ mã tài sản sang URL trong `apps/web/public/`. Tra cứu ở đây trước khi thêm đường dẫn vào client.

### `packages/game-client` — Three.js + React Three Fiber, WebGPU/TSL và WebGL2 dự phòng

- `src/hanoi/street-cache.ts` lưu một bản hình học phố mặc định trong IndexedDB của trình duyệt. Worker kiểm tra phiên bản, đường dẫn worker và dữ liệu bản đồ. Tăng phiên bản trong `cacheKey()` nếu đổi cách dựng hoặc định dạng mà URL worker không đổi. Đo qua `hanoi-geometry-worker` với `detail.cacheHit` và `detail.buildMs`.

- `hanoi/drift.ts` dùng chung bước phanh tay sau driveInput ở sân Falco và khi lái ô tô ngoài phố. Ngưỡng đặt trong RIDE_HANDLING.drift.
- `PhotoMode.tsx` chụp canvas sau render và ẩn nhãn trong cảnh. `player-camera.ts` giới hạn góc chụp, bán kính và trả camera. Nút HUD và thao tác tải PNG nằm ở `apps/web/src/components/play/PhotoMode.tsx`.
- `vehicles/CarDetails.tsx` gắn mâm, má phanh và ống xả vào ô tô. Nhóm `overrun` trong đó vẽ lửa pô xanh-cam và một quad sáng cộng màu dưới đường khi nhả ga (+1 draw call lúc đang bật); `vehicles/brake-heat.ts` là hàm thuần tính nhiệt kẹp phanh 0..1 để kẹp phanh sáng đỏ khi phanh gấp, cả hai chỉ từ mức đồ họa Trung. `scripts/build-rims.py` xuất `apps/web/public/models/vehicles/rims.glb` dùng chung.
- `vehicles/RearMirrors.tsx` dùng chung một render target cho ba gương ở ghế lái. Khi thay GLB, kiểm tra lại mặt kính trên cabin và `hood_view`.
- `vehicles/WindshieldRain.tsx` vẽ giọt và cần gạt trên CanvasTexture theo hệ trục cabin. Dùng `?rain=1` trong lab thành phố hoặc khi lái ở lab xe.
- `vehicles/TireTrails.tsx` dùng chung một InstancedMesh cho vệt bánh, khói, nước bắn và bụi của ô tô local và remote trong thành phố. Ngưỡng và dung lượng pool nằm trong `TIRE_EFFECTS` ở `game-config/src/world.ts`.
- `vehicles/DriverArms.tsx` dùng chung IK tay lái giữa xe local và Falco Lab qua `@avoria/game-client/driver-arms`. Lab dùng VehicleMesh và điểm mắt qua `@avoria/game-client/vehicles`. Tâm, bán kính, độ nghiêng vô-lăng và điểm mắt nằm trong `MODELS` của `vehicles.tsx`.
- `vehicles/DriverCabin.tsx` chỉ tải một khoang Corsa, Falco, Strale hoặc Classic khi vào góc lái. Dựng Classic bằng Blender 5.3 với `blender -b --factory-startup -P scripts/build-classic-cabin.py` từ gốc repo. Script giữ khung kính của `classic.glb` và nén bằng gltfpack qua npx. `vehicles/CorsaInterior.tsx` đặt khoang và đổi màu da, ốp, chỉ theo `MODELS[code].cabin`. Dựng lại bằng `node scripts/build-corsa-cabin.mjs ../Strada` với checkout Strada và công cụ của Lab. Giữ trục vô-lăng ở gốc để khớp tay khi thay đổi tỉ lệ taplô. `DriverCabin.tsx` ẩn thân ngoài ở góc lái và dùng `driver_cabin` trong lúc chờ. Node `paint` nhận màu viền kính. Muscle và Falco điện giữ `exterior` và `exterior_paint` của khoang.
- Sau khi tách cửa và chạy `refine-sport-cars.py`, chạy Blender 5.3 với `-b -P scripts/build-hood-view.py -- <thư mục GLB hoàn chỉnh chưa có hood_view> <thư mục đích>`. Bước này lấy nắp máy và gương riêng của 9 xe, thêm `hood_view` vào scene thứ hai, giữ nguyên dữ liệu scene ngoài. Dùng đầu vào từ `db760fa1` để dựng lại.

- `hanoi/street-flag-geometry.ts` tính vị trí và dựng lưới cờ dùng chung cho worker chi tiết phố và đường dự phòng. `street-flags.tsx` tạo atlas và hiển thị cờ.
- [Người đi bộ Hà Nội](../handoff/assets/nguoi-di-bo/README.md) dùng tám tệp trong `apps/web/public/models/npcs/walkers/` (bốn người, bản gần và bản xa) do Blender nướng từ tủ đồ nhân vật và clip đi bộ. `hanoi/ambient-vehicles.ts` đọc tư thế theo quãng đường từng người.
- `hanoi/ambient-vehicles.ts` gộp GLB xe nền, người lái và vùng đèn vào một instanced draw mỗi mẫu; `hooks/use-ambient-vehicle-models.ts` tải nền ngoài Suspense, giữ xe khối khi tải lỗi/chưa xong. `scripts/build-npc-vehicles.mjs` tạo bản meshopt dành riêng cho NPC (ô tô tâm đáy, ebike dưới 3.000 tam giác), đường dẫn nằm trong `AMBIENT_VEHICLE_MODELS` của assets manifest.
- Động tác làm theo tư thế nghỉ trong `models/characters/rest-skeleton.glb` (chỉ có xương, tách bằng `scripts/build-rest-skeleton.py`). `avatar/retarget.ts` khớp động tác sang thân nam/nữ.
- [avatar/asset-progress.ts](../../packages/game-client/src/avatar/asset-progress.ts) theo dõi tiến độ tải GLB và thử lại yêu cầu model, ảnh mask khi trình duyệt có mạng trở lại. Xem [QA khôi phục phiên](../handoff/qa/session-resume-1209/README.md).
- `avatar/sole-height.ts` dùng lại danh sách đỉnh giày theo geometry và tính cao độ từng tư thế từ ma trận xương. `gait-lanes.spec.ts` đối chiếu với Three.js trên bốn preset.
- `PetCompanion.tsx` dùng `PET_MODELS` trong assets manifest cho Mèo Mướp, Corgi và Thỏ Trắng. `scripts/optimize-pets.py` xuất các GLB tải trong game vào `apps/web/public/models/animals/` từ nguồn Meshy, với texture WebP 1024 px, mesh Draco và clip chuyển động riêng từng rig.
- `work/WorkStage.tsx` dùng `ModelPart` để lấy mesh theo tên trong GLB. Các script ở `docs/handoff/assets/props-nghe/` dùng chung `workshop.py`.
- `work/SalonMirror.tsx` lấy mô hình từ `apps/web/public/models/props/cat_toc/`. [Dựng lại và đo](../handoff/assets/props-nghe/README.md).
- `work/FoodCounter.tsx` lấy mô hình từ `apps/web/public/models/props/nha_hang/`. [Dựng lại và đo](../handoff/assets/props-nghe/README.md).
- `work/ShopCounter.tsx` lấy mô hình từ `apps/web/public/models/props/ban_hang/`. [Dựng lại và đo](../handoff/assets/props-nghe/README.md).
- `work/BikeStand.tsx` lấy mô hình từ `apps/web/public/models/props/sua_xe/`. [Dựng lại và đo](../handoff/assets/props-nghe/README.md).
- `work/WardDesk.tsx` lấy mô hình từ `apps/web/public/models/props/phuong/`. [Dựng lại và đo](../handoff/assets/props-nghe/README.md).
- `work/DrinkBar.tsx` dùng bộ quầy trà ở `apps/web/public/models/props/pha_che/`. [Nguồn Blender và số đo](../handoff/assets/props-nghe/README.md).
- `interior/ShopFurniture.tsx` đặt đồ trong tiệm theo tọa độ cấu hình, dùng chung `ModelBatch.tsx` với nhà chợ. Mẫu ở `apps/web/public/models/props/tiem/`, [nguồn và số đo](../handoff/assets/props-cho/README.md#nội-thất-các-tiệm).
- `interior/MarketDisplay.tsx` nhận hàng đang rao từ `watchMarket` qua `bridge.ts`, chọn mẫu bằng `market-stock.ts` và tải từ `apps/web/public/models/props/cho/`. [Nguồn Blender và ngân sách](../handoff/assets/props-cho/README.md).
- `GameCanvas.tsx`: điểm gắn cảnh; `bridge.ts` (`createGameBridge`): kênh lệnh/sự kiện giữa React UI và cảnh 3D (import riêng `@avoria/game-client/bridge` để three.js không vào bundle đầu); `gltf-ktx2.ts` (`initKtx2Loader`, `attachKtx2`): khởi tạo `KTX2Loader` với `/basis/` cho GLB nén Basis/KTX2.
- `interior/HomeInterior.tsx` điều khiển phòng riêng trong GameCanvas, `interior/home-room.ts` gộp hình học vỏ phòng và nội thất.
- Theo khu vực: `avatar/` (thân nam/nữ mặc đồ rời theo `outfit`), `interior/` (cảnh trong nhà vẽ theo `INTERIORS`, vd. `showroom.tsx`, `game-hall.tsx`; `hall-seats.ts` ai ngồi ghế nào để người chơi và `RemotePlayers` cùng vẽ dáng ngồi), `hanoi/` (bản đồ Hà Nội, `*.generated.ts` do img2threejs sinh — không sửa tay), các file khu vườn/phố (`farm.tsx`, `crops.tsx`, `cityBuildings.tsx`, `npcs.tsx`, `vehicles.tsx`…).
- [PetCompanion.tsx](../../packages/game-client/src/PetCompanion.tsx) dùng mẫu `DOG` từ `FARM_ANIMAL_MODELS` cho Shiba. Mèo, Corgi và thỏ dùng `PET_MODELS`. Các GLB nằm trong `apps/web/public/models/animals/`.
- [pet-stride.ts](../../packages/game-client/src/pet-stride.ts) căn thời điểm keyframe cho thú theo chủ. Khi đổi GLB, chạy [pet-stride.spec.ts](../../packages/game-client/test/pet-stride.spec.ts) để so nhịp với chuyển động đế chân. [Kết quả kiểm tra](../handoff/qa/ui-2026-12-15/README.md#nhịp-chân-thú-cưng).
- `LocalRide.tsx` đặt khách Crab lên yên sau, dùng chung với `RemotePlayers.tsx`. Realtime lấy trạng thái khách từ đơn, gửi cờ `shipperPassenger` theo vùng lân cận khi trạng thái đổi và kèm snapshot cho người mới vào vùng.
- `PetHold` gửi ý định vuốt ve từ cảnh 3D. `PetResponse` phát hoạt ảnh và âm thanh sau khi API xác nhận. `PetBowls` trong `kennel.tsx` dùng chung cho cũi chó canh và các thú ở vườn. Trạng thái phụ kiện đi theo snapshot thú, còn hiệu ứng giao lưu và làm trò dùng sự kiện `pet:reaction` trong vùng nhìn.
- `player.tsx` điều khiển người chơi. `player-camera.ts` lấy vị trí và hướng nhìn từ neo kính trước trên thân ô tô. Tọa độ neo từng mẫu nằm trong `vehicles.tsx`. `player-walk.ts` xử lý va chạm và tìm đường A*. `rider-rig.tsx` đặt tay lên tay lái.
- `scripts/build-fishing-models.py` tạo GLB trong `apps/web/public/models/fishing/` bằng cách phủ ảnh Sổ Cá `fish_*.webp` lên thân 3D; đổi ảnh thì chạy lại và đổi `?v=` ở `CaughtFish.tsx`. Ảnh Sổ Cá và kết quả câu dùng WebP nền trong suốt 320 × 180 (quality 82) từ ảnh gốc do GPT Image tạo, cùng tên với GLB. `hanoi/CaughtFish.tsx` dùng cache GLTF chung và nhân bản bộ xương, vật liệu theo lượt. Xem [ảnh đối chiếu hai chòi](../handoff/client/fishing-3d-2026-12-20/README.md).
- `FishingPanel.tsx` điều khiển HUD ở hai chòi câu, gửi `FishingView` qua bridge cho `hanoi/FishingRig.tsx` đặt camera, tay, cần, dây và phao. Lực quăng chỉ đổi tầm phao trong cảnh. API vẫn xác nhận lượt câu và kiểm tra các mốc giữ, nhả.
- Biểu tượng câu cá nằm ở `apps/web/public/icons/actions/fishing-*.webp`. Cụm lái cảm ứng dùng `apps/web/public/icons/vehicle/drive-*.webp` qua `mobile-drive.module.css`.
- `hanoi/camera-footprints.ts` lập chỉ mục va chạm cho camera ngoài phố từ footprint và chiều cao do worker dựng phố cung cấp. `hooks/use-camera-colliders.ts` dùng chỉ mục đó, hộp nhà ống instanced và mesh landmark gần camera.
- `world.tsx` đăng ký render target của scene pass với `hooks/use-precompiled.ts` để cảnh và mô hình tải dọc đường dùng cùng render context khi warm-up và khi vẽ.
- `scheduleBackgroundCompile` trong `hooks/use-precompiled.ts` hạ ưu tiên biên dịch các lớp chi tiết và công trình Hà Nội tải dọc đường khi trình duyệt hỗ trợ.
- `hanoi/sidewalk-plan.ts` chừa lối đi giữa sạp và bàn ghế theo kích thước dùng chung với `hanoi/HanoiPropsLayer.tsx`. `bench-transition.ts` xử lý lúc tới ghế, ngồi xuống và đứng dậy.
- [Ảnh đối chiếu sân thi](../handoff/vehicles/exam-yard/README.md). `interior/driving-course-lines.ts` dựng vạch giới hạn sân A1/B. `interior/DrivingGround.tsx` và `player.tsx` lấy vị trí quầy, bàn thi và ghế chờ từ `packages/game-config/src/driving-ground-layout.ts`. `interiors.ts` dùng cùng bố trí để kiểm tra va chạm trên client và realtime.
- `hanoi/vehicle-motion.ts` xử lý ga, lái, quét đoạn đường xe đi và trượt dọc vật cản. `hooks/use-city-player-sync.ts` gửi vị trí và hướng thân xe qua bridge, `hooks/use-player-movement-keys.ts` quản lý phím di chuyển. Tín hiệu bộ gõ đi qua `GameBridge` đến `PlayToast` trong Web. Xem [kiểm tra WASD](../handoff/client/movement-ime/README.md).
- `PlayerGround.tsx` dùng chung đích đi tới cho bấm chuột và giữ chạm. `hooks/use-mobile-player-input.ts` nhận lệnh cảm ứng từ bridge, còn `hooks/use-player-camera-controls.ts` và `hooks/use-player-walk-action.ts` quản lý camera và luồng đi tới để thao tác.
- [Nguồn và vị trí phát 71 MP3](../handoff/client/audio/README.md) dùng chung cho `audio/background.ts`, `audio/samples.ts` và bảng âm lượng Web.
- `hanoi/vehicle-impact-audio.ts` phát tiếng va vật cản của xe người chơi khi xe mất tốc rõ rệt. Mẫu `vehicle-impact.mp3` dài 0,16 giây, đã lọc bớt âm trầm và rút ngắn đuôi vang từ `impactMetal_heavy_001.ogg` trong bộ [Kenney Impact Sounds](https://kenney.nl/assets/impact-sounds) (CC0 1.0).
- `player.tsx` phát tiếng bước của nhân vật local theo pha tiếp đất từ `useClipPlayback`, tiếng đề khi lên xe xăng và tiếng phanh gấp từ `driveInput`. `game-config/src/audio.ts` chọn bề mặt và đặt ngưỡng phát. `use-background-audio.ts` đổi tọa độ world về bản đồ Hà Nội trước khi tính `lakeAudioMix`. `audio/background.ts` trộn tiếng xe với tiếng nước và chim qua bus SFX.
- Khi tái hiện xe tụt tốc ở `/play`, ghi DevTools Performance và tìm `avoria:vehicle:server` (lý do, sequence, độ lệch, tốc độ trước/sau) và `avoria:vehicle:client` (bó vỉa hoặc vật cản, vị trí va chạm, tốc độ trước/sau). Console có thể đọc bản ghi gần nhất mỗi nguồn bằng `performance.getEntriesByType("mark").filter(e => e.name.startsWith("avoria:vehicle:"))`.
- `vehicles.tsx` dùng GLB cho mọi mã xe. Xe tạm ẩn trong lúc tải model. `VehicleLights.tsx` dùng vị trí đèn đo trên từng GLB và vệt sáng cộng màu dài 13 m. Presence gửi hướng xe đã xác thực để client suy ra chuyển động lùi.
- `raincoat.tsx` gắn áo đi bộ hoặc áo đi xe cùng mũ trùm vào xương Mixamo của preset. Khi đội mũ bảo hiểm thì ẩn mũ trùm. Từ hai mẫu Meshy ở `design/raincoat/`, `scripts/build-raincoats.py` xuất `design/raincoats.blend` và `apps/web/public/models/outfits/raincoats.glb`. Script dựng và `scripts/review-raincoats.py` dùng chung `scripts/raincoat-rig.py` để đọc glTF, áp clip và giải IK tay lái.
- `apps/web/src/app/lab/wardrobe/WardrobeLab.tsx` cho thử tóc, màu nhuộm và trang phục với các clip của nhân vật ở `/lab/wardrobe`. Chạy `scripts/export-wardrobe.py` lần lượt với hai file nam, nữ trong `LatestFile` ngoài repo để xuất GLB vào `apps/web/public/models/characters/wardrobe/{nam,nu}/` và sinh `wardrobe-{nam,nu}.generated.ts`. Nhãn món ở `catalog.ts`, bộ màu ở `packages/game-config/src/wardrobe-palettes.json`, xem [hướng dẫn tủ đồ](../../.agents/skills/avoria-meshy-wardrobe/references/wardrobe-lab.md). Chế độ Material Preview dùng `forest.exr` đi kèm Blender 5.3 (Ninomaru Teien, Greg Zaal, Poly Haven, CC0). Các mẫu thử chỉ dùng trong Lab.
- Phòng thử đồ lấy `lightAt` từ `@avoria/game-client/environment` và nút chọn từ `apps/web/src/components/Segmented.tsx` để mở độc lập với bản đồ và âm thanh xe. `apps/web/test/wardrobe-lab.spec.ts` kiểm tra việc nạp trang khi thiếu game-config.
- `FalcoDrive.tsx` và `DriveTrack.tsx` trong `apps/web/src/app/lab/vehicles` dựng sân lái thử. `packages/game-client/src/hanoi/drive-controls.ts` lưu tùy chọn lái theo trình duyệt và đọc tay cầm cho cả sân thử lẫn phố. Entry `@avoria/game-client/drive-input` dùng chung ga, phanh và lái với phố Hà Nội. Kiểm tra bằng `scripts/check-falco-drive.mjs`. Hàm `checkDrivingHud(page)` trong `scripts/check-driving-hud.mjs` kiểm tra vị trí đồng hồ trên trang Playwright đang lái xe bằng nút cảm ứng mặc định ở `/play`.
- `scripts/split-sedan-doors.py` tạo `apps/web/public/models/vehicles/lab/sedan-four.glb` từ Sedan EV liền thân trong lịch sử Git. Chỉ dùng bản bốn cửa khi xem Sedan EV ở Lab Strada.
- `apps/web/src/lib/frame-photo.ts` tạo khung và dấu Avoria trên PNG tải từ góc xem xe và chế độ chụp ngoài phố.
- [Số đo và ảnh đối chiếu xe](../handoff/vehicles/strada-qa/README.md) theo mẫu và góc nhìn.
- [Vehicle Lab](../handoff/vehicles/strada-lab.md) dùng `scripts/build-strada-lab.mjs` nhập mẫu từ dự án tham khảo bên ngoài khi cần, xuất GLB và giấy phép vào `apps/web/public/models/vehicles/lab/imported/` cho `apps/web/src/app/lab/vehicles`. `scripts/split-falco-doors.py` chạy trong Blender khi xuất Falco nhẹ, tách cửa lái và cửa phụ. Tám GLB thử và LICENSE.txt (MIT) nằm trong Git; repo Strada vẫn ở ngoài Avoria. `preview-finishes.ts` trong Vehicle Lab dùng chung hàm sơn của game cho 11 ô tô và vẫn hỗ trợ Falco thử nghiệm và trả lại vật liệu gốc khi tắt. `scripts/build-car-materials.mjs` chạy sau khi dựng bánh, cửa và nắp ca-pô để phân loại vật liệu cho 11 GLB. `open-cabin.ts` dựng một lưới nội thất khi mở cửa, giải phóng khi đóng tất cả cửa hoặc đổi xe. Entry `@avoria/game-client/environment` cung cấp ánh sáng showroom mà không tải trước trang bị Shipper.
- [Strada và backlog phương tiện](../handoff/vehicles/strada-reference.md) gồm góc ghế lái, vô-lăng và chuyển động tay.
- `hooks/use-bicycle-transition.ts` chọn bên xuống xe, căn khoảng đứng ngoài xe đỗ và tính độ dịch clip xe hai bánh dùng chung cho `player.tsx` và `RemotePlayers.tsx`. Xem [bảng kiểm tra cửa và khoang lái](../handoff/vehicles/car-transitions-review/door-matrix.md).
- `scripts/split-car-driver-doors.py` tách cửa và đặt ghế, dùng chung thông số ghế thấp với `scripts/build-car-transitions.py`. `avatar/PresetAvatar.tsx` chọn clip theo xe trong `vehicle-transitions.glb` cho người lái và người xem. `rider-rig.tsx` điều khiển chân trụ theo tốc độ. Xem [ảnh kiểm tra](../handoff/client/car-anim-2026-12-20/README.md).
- `hooks/use-bicycle-transition.ts` điều khiển lên/xuống xe đạp với hai clip trong `apps/web/public/models/characters/bicycle-transitions.glb`. `hooks/use-foot-animation.ts` ghi hướng đi/chạy, giữ đà nhảy và quỹ đạo vượt rào gốc. `avatar/PresetAvatar.tsx` lấy đoạn cất/đáp từ `jumping`, căn đế giày, bàn tay và nhịp chạy từng preset; `avatar/gait-phase.ts` chọn cùng chân trụ khi đổi dáng. `scripts/build-anim-library.py` gọi `soften-gaits.mjs` cho walk, `bake-run.py` retarget run.fbx và `replace-run.mjs` ghép run/chuyển sang walk mà giữ byte các clip khác; xem [bằng chứng](../handoff/client/gait-softness/README.md). Clip `vault` gốc không đổi.
- `avatar/gait-posture.ts` cân hướng nhìn Neck/Head theo bind pose riêng: giữ góc nhìn ngang của idle/walk/run, bù dần khi chuyển dáng, chỉ nâng rig bị cúi thấp; giữ nguyên độ đổ thân/vai và clip cầm dụng cụ.
- `packages/game-config/src/player-vault.ts` tìm điểm đáp sau một vật cản thấp hơn nhân vật, chừa thêm 0,5 m sau điểm trống đầu tiên và kiểm tra cả khoảng trống thêm. Client và realtime dùng chung kiểm tra va chạm phố qua `hanoi-walk.ts`. `player-walk.ts` áp dụng cùng điều kiện cho rào trong và đồ trang trí đo được chiều cao ở vườn.
- `avatar/VaultHand.tsx` căn tay trái lên bề mặt chống tay tính từ viền vật cản, đồng bộ với nhịp chống của clip vượt rào.
- `npcs.tsx` tải GLB NPC và phát clip `walk` hoặc `Walking` đã có trong model. `npc-animation.ts` tạo tư thế và cử chỉ theo rig. Thử từng động tác tại `/lab/asset?m=npc` và thử Anh Tín đi từ ghế ra chào tại `/lab/asset?m=npcs&pilot=1`.
- `hooks/`: `use-dispose` (giải phóng geometry/material), `use-player-pos`, `use-clip-playback`, `use-camera-colliders` (đồng bộ vật cản camera), `use-nearby-instances` (giữ instance gần camera và chỉ cập nhật các ô thay đổi trong buffer).
- `farm/layout.ts` giữ mặt bằng vườn dùng chung. `farm/yard-geometry.ts` và `farm/surroundings-geometry.ts` dựng hình tĩnh để `light-geometry.worker.ts` chuyển buffer sang cảnh. Luồng này và ngõ Hàng Hành không nạp bản đồ Hà Nội: tệp nó dùng phải nhập từ đường dẫn con của `game-config` (`/farm-npcs`, `/hang-hanh`), không nhập từ gốc gói.
- `geometry-transfer.ts` đóng gói và phục hồi thuộc tính lưới, chỉ mục, nhóm vật liệu và cầu bao cho worker vườn/phố.
- `scene-geometry.worker.ts` tạo pixel mặt đường để dùng lại trong phiên và dựng hình phố. `hooks/use-hanoi-geometry.ts` gắn các phần lưới qua nhiều khung hình.
- `hooks/use-city-preload.ts` chuẩn bị phố khi vườn ổn định. `hanoi/geometry-resource.ts` giữ yêu cầu đang chạy cho lúc vào phố. [Đo trên Intel Gen-9](../handoff/qa/igpu-preload-2026-12-21/README.md). [Đối chiếu production và QA xe](../handoff/qa/highvale-t9-2026-12-21/README.md).
- `hanoi/hang-hanh/scene-data.ts` đóng gói hình và pixel Hàng Hành cho worker chung; `hooks/use-hang-hanh-data.ts` giữ một gói dữ liệu trong phiên nếu không vượt 24 MiB trên mọi thiết bị, bỏ promise đã hoàn tất để không giữ gián tiếp gói quá trần. Cảnh tự giải phóng tài nguyên GPU khi rời khu.
- `hooks/use-dispose-meshes.ts` giải phóng bản ghi renderer và buffer riêng của mesh/instance khi cây/đạo cụ dùng geometry chung rời cảnh.
- `dispose-model-objects.ts` giải phóng bản ghi renderer của model GLTF nhân bản, giữ geometry/material/texture dùng chung trong cache.
- `precompileSceneMeshes` trong `hooks/use-precompiled.ts` chuẩn bị trước mesh quanh camera thành phố, kể cả phía sau người chơi. Giới hạn theo tầm sương mù và bán kính tối đa trong `SceneWarmup.tsx`. Khi ra phố, WebGPU chia đối tượng thành tối đa 8 nhóm biên dịch song song. `SceneWarmup` dành 4 ms mỗi frame cho các lượt vẽ mới trong lúc làm nóng phố trên WebGPU. WebGL2 giữ một lượt biên dịch.
- `hooks/use-precompiled.ts` theo dõi shader đang biên dịch và chuẩn bị shader/buffer của từng mesh WebGL trong góc nhìn bằng một lượt compile của cảnh thật; ánh sáng ngoài trời giữ identity/shadow map qua các lần vào phòng.
- `prepare-environment.ts` chuẩn bị shader của bộ lọc phản chiếu HDR bằng các lượt compile không vẽ, sau đó chạy đúng bộ lọc PMREM và giữ một môi trường đã lọc cho mỗi renderer.
- `hooks/use-showroom-ready.ts` chờ từng xe báo nhóm hiển thị đã commit; showroom chỉ cho phép warm-up sau khi toàn bộ xe có mặt. Nhánh WebGL trong nhà chuẩn bị cả mesh ngoài frustum để camera chuyển góc không bỏ sót shader.
- `apps/web/public/textures/environments/` chứa HDR môi trường showroom (đúng byte của preset lobby), ghi nguồn/CC0 ở `CREDITS.md`; đường dẫn công khai nằm trong assets-manifest, không tải HDR từ GitHub khi người chơi vào phòng.
- [Ngân sách công trình Hà Nội](../handoff/client/landmark-budget-2026-12-20/README.md) ghi số tam giác, vật liệu và dung lượng theo cảnh GLB gần và xa.
- [Lần di chuyển đầu trên WebGPU](../handoff/client/first-move-stutter-2026-12-20/README.md) lưu thời gian khung hình và CPU profile trong 10 giây đầu ở vườn và phố.
- [Tải vườn và phố ngày 20/12](../handoff/client/loading-stall-2026-12-20/README.md) lưu số đo rAF và CPU profile theo từng cửa sổ tải.
- `docs/handoff/client/scene-stall/play-2026-12-14.csv` lưu từng lượt chuyển khu trên trang chơi local đã đăng nhập. `measure.mjs`, `benchmark-cdp.mjs` và `probe-runtime.mjs` cùng thư mục chỉ dùng cho chẩn đoán riêng trong lab.
- `packages/assets-manifest/src/index.ts` liệt kê `NPC_MODEL_CODES`; phòng chỉ tải mô hình NPC đã có trong bản phát hành.
- `interior/TailorDecor.tsx` dựng nội thất tiệm may: áo trưng bày từ tiết diện cong, khung vòm, đèn thả và đồ nghề; hình được gộp theo vật liệu và giải phóng khi rời phòng.
- `apps/web/test/city-lab-transitions.spec.tsx` kiểm tra sự kiện vào/ra cửa hàng trong trang lab không có hook benchmark; các sân sát hạch trở về sảnh trước khi ra phố.
- `apps/web/test/driving-theory.spec.tsx` kiểm tra mở đề và nộp bài A1/B khi tải lại lượt thi. `packages/game-client/src/hooks/use-driving-theory-seat.ts` nhận lệnh ngồi và rời ghế từ bảng đề thi trong sảnh.
- `CityRoot.tsx` giữ cảnh đường phố đã dựng trong Canvas khi vào phòng trên máy có ít nhất 8 GB RAM và con trỏ chính không thuộc loại `coarse`. Nhóm cảnh tách khỏi cây vẽ, dừng cập nhật từng khung. `GameCanvas.tsx` dựng lại khi đổi chất lượng, mất GPU, về vườn hoặc qua khu có sương riêng như sân sát hạch.
- `trees.tsx` hiển thị cây và các batch cây phố. `treeDetailMask` chia vùng chuyển tán với `hanoi/HanoiSkyline.tsx` theo cùng `treeGroups` từ worker. `HanoiDetails.tsx` thêm một batch lá rơi ở mức Trung và Cao. `tree-geometry.ts` dựng thân, tán và các mẫu cây ăn quả dùng chung.
- `interior/RoomWarmup.tsx` biên dịch sẵn shader phòng trong nhà lúc còn ngoài vườn; đổi đèn trong `HomeInterior` thì sửa cả ở đây. `farm/earth-yard.ts` vẽ sân đất nhà cấp 1. `kit-meshes.tsx` phủ vân lên hình của `makeKit` cho đồ sân, ba chuồng và cũi chó. `surface-textures.ts` vẽ vân gỗ, vữa, vách đất, đá, gạch dùng chung và ghi UV theo mét; `makeKit` nhận bảng vật liệu nào có vân. `yard-prop.tsx` là bộ khối và cách vẽ cho giếng, rương, bếp, bảng nhật ký trong sân.
- `FarmAnimal.tsx` tải GLB qua asset manifest, chơi clip theo từng rig và tạo chuyển động từ xương cho gà/vịt. `kennel.tsx` dựng cũi, khay thức ăn và hiển thị trạng thái chó từ server. `garage-shed.tsx` dựng Lán xe mái ngói đặt ngoài hàng rào trái gần ao, đi qua cửa hông (tự mở rộng khi có ô tô, đậu `VehicleMesh` đang chọn và mở `GaragePanel`).
- `farm/FarmLayer.tsx` nhận `setFarm` và vẽ ruộng, cây ăn quả và trang trí. `farm/FarmLabels.tsx` dùng chung tooltip cho vật thể tương tác và nhịp cập nhật nhãn đếm ngược nhà, bếp, cây.
- `decor.tsx` dựng đồ vườn theo mã trong `packages/game-config/src/decor.ts`. GLB và icon cùng tên mã ở `apps/web/public/models/decor/` và `apps/web/public/icons/decor/`. Xem `/lab/asset?m=decor`, thêm `&yard` để đặt 30 món vào vườn, `&night` để xem ban đêm. [Ảnh và số đo](../handoff/garden/trang-tri-2026-12-23/README.md).
- `livestockLayer.tsx` đặt đàn theo dữ liệu chuồng. Mỗi chuồng giữ animation cho tối đa ba con gần camera, các con còn lại gom theo loài bằng `InstancedMesh`. Kiểm tra đàn đủ 24 con tại `/lab/asset?m=herd`, thêm `&full=1` để so với cách vẽ riêng từng con.
- `pond.tsx` vẽ mặt ao và mở bảng nuôi cá qua bridge. `PondFishSchool.tsx` vẽ đàn trong một batch sprite 2.5D. Kiểm tra ao đầy tại `/lab/asset?m=pond&fish=8&v=top`.
- `RemotePlayers.tsx`: nameplate đọc `guildTag`/`guildBadge` từ presence server. `apps/realtime/src/server.ts` đọc khi vào phố và đồng bộ theo nhịp presence.
- `index.ts`: API công khai của package.
- `CityWorkMarkers.tsx` gom biển điểm nhận ca theo loại dấu. Biển tên NPC dùng dữ liệu Chuyện riêng để thêm dấu lên sprite hiện có.
- `Rainbow.tsx` vẽ một vòng cung TSL theo cửa sổ `rainbowWindowAt` từ server. Mở `/lab/city?rainbow=1&at=54,-33` để xem, thêm `&gl=1` để thử WebGL2.
- `WeatherRain.tsx` dùng một instanced mesh cho mưa ngoài trời, tắt ở preset Thấp. `daylight.ts` phối tông mùa/thời tiết với ánh sáng theo giờ Việt Nam cho `world.tsx` và các Lab. `crops.tsx` dựng hình riêng cho bốn giống mùa bằng geometry gộp theo vật liệu.

### `apps/api` — NestJS REST (`/v1/...`, admin `/admin/v1/...`)
- `src/modules/farming/repositories/farm-batch.ts` áp dụng use case cho lô ô đất đã khóa. `farm-batch-storage.ts` đọc dữ liệu lô và ghi kho theo nhóm, còn `plot-mutations.ts` dùng chung dữ liệu cập nhật ô giữa thao tác đơn và thao tác theo lô.
- `src/modules/world/world-weather.controller.ts` trả lịch dự báo công khai. Đọc ô đất tính mưa tại thời điểm truy vấn. Khi thu hoạch, chăm sóc hoặc bón phân, transaction đối chiếu timestamp gốc của phiên cây trước khi ghi kết quả.
- `src/modules/guild/`: quản lý thành viên, quỹ và nông trại. Dùng `packages/domain/src/guild.ts` cho mốc kỳ UTC+7 và chia Xu; khóa ô và gửi `sendMail` trong cùng transaction. `guild-benefits.ts` phục vụ thu hoạch cá nhân và phí người bán Chợ Trời. `GET /v1/guild/leaderboard` đọc BXH tuần/tháng, lệnh nhận thưởng khóa kỳ đã kết thúc.
- `src/modules/city/mole.service.ts` giữ lượt Đuổi Chuột Đồng trong Redis đến hạn nộp, đối chiếu thao tác bằng `@avoria/domain` và trả Phiếu qua ledger cùng khóa người chơi với làm thêm và PvP.
- `CityService.claimTempleBlessing` kiểm `assertNearPoi` quanh tâm Đền Ngọc Sơn rồi ghi ngày nhận bằng `updateMany` có điều kiện (`last_temple_blessing_day` là `DATE` nullable, ngày game giờ VN) và cộng Thể lực qua `changeEnergy`; `templeBlessing` trả trạng thái hôm nay để HUD ghi nút "đã nhận". Migration `20261221031000_temple_blessing_day` chỉ thêm cột nullable, không cần backfill; lùi bản thì giữ cột.
- `src/modules/shipper/` tạo bảng đơn, bật/tắt ca và đọc buffer hành trình Redis để xác nhận dừng đúng POI. `apps/realtime/src/shipper/` phát lời mời, xử lý hết hạn và theo dõi ca theo lượt vào phố. Hai tiến trình dùng cùng khóa dòng Player cùng các helper giao dịch trong `packages/database/src/shipper.ts` để ngăn hai đơn chạy song song.
- Migration `20261207170000_shipper_economy` thêm cột thống kê ca, điều kiện cước lúc nhận và loại giao dịch sổ cái. Áp migration trước API và realtime. Đơn đang chạy trước migration có thể giao theo điều kiện cũ. Khi cần khôi phục bản ứng dụng, giữ cột và các mục sổ cái đã ghi, rồi triển khai tiếp sau khi sửa.
- `shipper-profile.ts` xử lý đăng ký, nhận đồ nghề, nâng hạng và tiến độ chạy thử. `shipper-practice.ts` dùng chung hàm đọc mẫu ở `shipper-shift.ts` để chấm cọc và ô đỗ. Realtime ghi mẫu gần ô đỗ theo lượt ra phố, API lưu bước hoàn tất vào `ShipperProfile.tutorialStep`.
- S2-10 dùng `shipper-regular.ts` cho Độ thân và quà trong giao dịch hoàn tất đơn. `packages/database/src/shipper-leaderboard.ts` đọc đơn đạt chuẩn và lưu kết quả tuần cho Worker và realtime. Chạy `20261207220000_s210_shipper_progression` trước khi bật API, realtime và worker mới. Migration thêm hai bảng, tạo index trên đơn Shipper và bổ sung tổng đơn lịch sử còn thiếu từ bản ghi đã hoàn tất. Chọn lúc ít đơn vì tạo index và cập nhật hồ sơ có thể chặn ghi tạm thời. Khi lùi ứng dụng, giữ bảng, lịch sử quà và tổng đơn rồi triển khai bản sửa tiến.
- `shipper-handoff.ts` ở domain định nghĩa các bước giao nhận, API sinh mã và kiểm mẫu realtime tại điểm giao. Migration `20261207150000_shipper_handoff` thêm JSON nullable vào đơn, giữ luồng giao cũ cho đơn đang chạy trước migration. Áp dụng migration rồi cập nhật API, realtime và web cùng đợt để giao diện gọi được lệnh giao nhận mới. Nếu lùi phiên bản, giữ cột, hoàn tất hoặc hủy các đơn giao nhận mới trước khi mở lại giao đơn theo bản cũ.
- S2-07 dùng `shipper-incidents.ts` cho cấu hình, `shipper-incident.ts` cho bốc thăm và cách xử lý trên máy chủ. Migration `20261207160000_shipper_incidents` thêm JSON nullable vào đơn và không đổi các đơn đã nhận. Áp migration trước khi cập nhật API, realtime và web cùng đợt. Nếu lùi phiên bản, giữ cột, hoàn tất các đơn đang xử lý tình huống và giữ biên nhận bồi hoàn đã ghi.
- Quyết định Crab 09/12 dùng `shipperOrderExpiresAt` ở domain để API và realtime áp cùng hạn cứng cho đơn đang chở. Hai tiến trình ghi từ chối hoặc chuyển trả hàng qua helper chung ở database. Cước giảm dần theo số đơn đã giao trong ngày Việt Nam.
- Migration `20261207140000_shipper_onboarding` thêm cột tiến độ, chuỗi sao và mã nhiệm vụ trên đơn. Hồ sơ cũ bắt đầu ở M1, đơn cũ có mã nhiệm vụ trống. Chạy migration trước khi bật API và realtime mới. Đơn đã nhận vẫn giao được và biên nhận cũ giữ nguyên. Người từng nhận thưởng Chuyến đầu không nhận lại khoản đó khi làm M1. Nếu cần lùi ứng dụng, giữ các cột, danh hiệu và ledger đã ghi. Ưu tiên xử lý hết các đơn nhiệm vụ đang chạy trước khi dùng bản cũ.
- `src/modules/license/` quản lý lượt thi và cấp bằng trong `/v1/driving-exam`. API xác nhận xe trong vòng xuất phát trước khi bắt đầu tính giờ. Từ 23/12/2026, `apps/web/src/lib/driving-judge.ts` chấm thực hành trên client bằng `drivingGrader` của `@avoria/domain` (100 điểm, mỗi lỗi −5, đậu từ 80); API chỉ lưu kết quả và lỗi, loại lượt đậu nhanh phi lý.
- Luồng giao đơn kiểm tra xe đã sở hữu, chốt trừ hàng và cộng thưởng trong cùng transaction. Profile giữ uy tín nghề để mở VIP. Mỗi chuyến thành công cộng số điểm đó vào `Player.reputation` và giữ biên nhận trong PostgreSQL để replay cả khi cache hết hạn.
- Tra cứu [các module API](../../apps/api/src/modules/) theo tính năng. Khi kiểm tra một endpoint, đối chiếu controller, service và contract. Xem [quy ước đặt mã](#6-quy-ước-đặt-mã-nguồn) khi thêm module.
- `analytics/record-event.ts` xác thực sự kiện và gom event đến sau commit. `analytics/analytics.service.ts` tổng hợp KPI cho endpoint Admin. `analytics/playtime.ts` gộp nhịp online và `analytics/activity-report.ts` đối soát ledger với các kỳ chơi, lượt câu trong 7 ngày.
- UPG-13b lưu `players.profile_visibility` qua `GET/PUT /v1/characters/me/privacy` từ `play/PhoneSettings.tsx`. `social/social.service.ts` kiểm quyền thăm và thả tim. Test `apps/api/test/profile-visibility*.spec.ts` và `apps/web/test/phone-privacy.spec.tsx`.
- `social/steal.service.ts` (UPG-06): `respond` cho chủ vườn chọn Tha thứ (+XP qua `grantXp`, thư cho kẻ trộm) hoặc Trả đũa đúng 1 lần trong `responseDays`, ghi bằng `updateMany` điều kiện `response IS NULL` dưới `withIdempotency`; `caught` nhân phạt khi nạn nhân đang Trả đũa; trộm thành công cộng `players.notoriety`. `social.service.ts` giảm Tai tiếng khi giúp vườn và trả hàng đợi `GET /v1/farm-help` (chỉ đọc). Test mock `apps/api/test/steal-depth.spec.ts`, test PostgreSQL `steal-depth.db.spec.ts` (`RUN_DB_TESTS`). Migration `20261221042500_theft_depth` chỉ thêm cột `farm_interactions.response`, `responded_at` và `players.notoriety`.
- `src/common/`: helper dùng chung giữa module (xem mục 4).
- `src/modules/ops/`: trạng thái công khai `GET /v1/ops/status`, cache Redis 60 giây và kiểm tra bảo trì tại player Auth. `src/modules/admin/admin-ops.*` và `admin-event-schedules.service.ts` quản lý thay đổi có audit trong cùng transaction.
- `src/modules/marriage/`: `/v1/marriage`, cầu hôn và đám cưới, tiến độ `couple_daily`, đổ máng cho bạn đời, Rương Tân Hôn và ly hôn. Các thao tác chung khóa hai Player theo thứ tự ID. Hoàn phí và trả vật phẩm ghi thư có dedupe key trong cùng transaction, giữ đính kèm đến khi nhận. API quét lời cầu hôn hết hạn và gửi sự kiện hôn nhân đang chờ theo lô.
- `src/modules/leaderboard/` (UPG-04): `GET v1/leaderboards/:board` (`JwtAuthGuard`, `:board` kiểm bằng `WeeklyBoardSchema`) trả Top 10 tuần game và hạng của người hỏi qua `LeaderboardService`; chỉ đọc, không thưởng. Điểm được cộng ở nơi xảy ra hành động: `prisma-farming.repository.ts` `harvestCrop` (+1) và `farm-batch.ts` HARVEST (+số ô) cho bảng `farmer`. Hái quả cây ăn quả và vặt trộm không tính.

### `apps/realtime` — Socket.IO và tương tác trực tiếp

- [QA-001](../handoff/qa/load-2026-12-21/README.md) dùng `test/qa-local.cjs` dựng stack tạm, `qa-loop.cjs` kiểm vòng chơi và `qa-load.cjs` đo API, Socket.IO, AOI và nối lại.

- [zone/convoy.ts](../../apps/realtime/src/zone/convoy.ts) quản lý lời mời, đoàn và nối lại cùng phiên. Giới hạn lấy từ social.convoyMaxVehicles khi lập đoàn. Web dùng ConvoyStatus và vị trí AOI đã nhận để chỉ hướng trưởng đoàn.
- [zone/pillion.ts](../../apps/realtime/src/zone/pillion.ts) kiểm tra lời mời đi cùng, giữ chỗ và đồng bộ khách theo người lái.
- [server.ts](../../apps/realtime/src/server.ts) kết nối các tính năng. [Tên sự kiện](../../packages/contracts/src/realtime-session.ts) nằm trong contracts. [Shipper](../../apps/realtime/src/shipper/) xử lý ca giao hàng, chuyến xe và lượt sát hạch. [zone/visits.ts](../../apps/realtime/src/zone/visits.ts) kiểm vị trí để ghi dấu khám phá.

- `zone/resume.ts` giữ vùng và vị trí ngắn hạn cho tab nối lại cùng phiên. Checkpoint PostgreSQL dùng cho lần vào phố mới.
- `zone/movement.ts` kiểm di chuyển từ client. `zone/area-of-interest.ts` cập nhật vị trí và nhóm quan sát cho cả di chuyển thường lẫn chuyến Crab do server điều khiển.
- Khi qua ranh giới quầy, bàn lý thuyết hoặc vòng xuất phát, `zone/area-of-interest.ts` cập nhật vị trí Redis để API sát hạch kiểm tra. `shipper/license-runtime.ts` lấy vòng xuất phát từ sa hình đã lưu của lượt thi.
- `shipper/ride-gateway.ts` báo giá theo router, chạy xe NPC và chốt chuyến. `packages/domain/src/npc-ride.ts` tính cước và vị trí theo tuyến. `packages/database/src/npc-ride.ts` khóa Player khi đặt hoặc hoàn cước và đếm chuyến miễn phí theo ngày Việt Nam.
- Triển khai migration `20261208200000_npc_rides` trước API và realtime. Migration chỉ thêm bảng, chỉ mục và mã ledger. Nếu cần quay lại bản ứng dụng trước, giữ nguyên bảng và ledger. Realtime hoàn toàn bộ cước chuyến treo khi hết hạn nếu tiến độ trong bộ nhớ bị mất.

`socket-auth.ts` xác thực JWT và mã phiên từ Redis khi handshake. `server.ts` đối chiếu mã phiên định kỳ để thu hồi cả socket đang mở.
`server.ts` nối các phần; `voice.ts` kiểm tra vùng, ghế, chặn, chuyển tín hiệu WebRTC và lời mời bạn vào bàn; `chat-store.ts`, `chat-rate-limiter.ts`, `checkpoint-map.ts`; `interior/gateway.ts` (vào/ra/đổi tầng trong nhà: vùng riêng `in:<mã>` hoặc `in:<mã>#n` cho tầng n, `pickRoom` chọn tầng; presence vẫn ghi ở cửa ngoài phố); `minigame/` (`hub.ts` vòng đời bàn/lượt/bot, bàn gắn bàn 3D theo `spot`; `open-xu-match.ts` mở ván Xu; `table.ts` kiểu bàn/ghế, `HubError`, hàm thuần; `gateway.ts`, `config-source.ts`, `wallet-store.ts`). Tính năng mới = thư mục mới (`zone/`, `chat/`…), `server.ts` chỉ đăng ký.

Thông tin bạn đời đi qua snapshot, spawn và `player:marriage`. `marriage:celebration` phát tới zone Công viên. `RemotePlayers.tsx` hiển thị nhẫn và tên bạn đời, còn `MarriageHearts.tsx` vẽ tim trong phạm vi cấu hình.

BXH tuần (UPG-04): `shipper/runtime.ts` đọc `readShipperWeeklyBadges` và `readWeeklyBadges` mỗi 15 giây (và xoá ngay khi sang tuần game mới), gộp bằng `betterNameBadge` thành một huy hiệu mỗi người rồi gọi `syncBadges`; `server.ts` giữ bản đồ `nameBadges`, phát lại `player:state` khi huy hiệu đổi và gửi `weeklyBadge` (kèm `shipperWeeklyRank` cho client cũ) trong `stateOf`. `minigame/wallet-store.ts` cộng `addWeeklyScore(…, ARCADE)` cho ghế thắng trong cùng transaction tất toán ván Xu; ván quá ngắn bị gắn cờ, ván hoà và bàn Chơi vui/có Bot (không lưu `minigame_matches`) không tính. Test `test/weekly-badge.spec.ts`.

`vehicles/runtime.ts` tuần tự hóa việc ghi nhiên liệu và đọc xe đã chọn. Gateway ghi Redis presence ngay khi trạng thái lên/xuống xe đổi để API dùng khi kiểm tra quyền đổi xe.

### `apps/worker` — job nền BullMQ
1 file / job: `<tên>.worker.ts`, đăng ký trong `index.ts`. Job phải idempotent, có retry/backoff.
- `event-close.worker.ts` chuẩn bị quầy đổi và tiền sự kiện khi mở lịch, rồi đối soát vé và gửi thư khi hết hạn. Task 66 ghi lịch `SCHEDULED` với giờ UTC và JSON được kiểm bằng `EventComponentsSchema`, `EventTargetsSchema`, `EventOverrideSchema`. Giữ mã tiền cố định theo `eventCode` và xếp đợt tiếp theo sau hạn đổi quà của đợt trước. Worker cập nhật `LIVE`, `ENDED` và `CLOSED`.
- `mail-broadcast.worker.ts` lấy đợt gửi từ PostgreSQL, ghi các batch vào `mails` với dedupe key theo đợt và người chơi, đồng thời cập nhật số người đã nhận.
- Lịch đọc Game Config đã publish tại `startsAt`. Sau khi mở lịch, giữ nguyên `eventCode`, `startsAt`, `configOverride` và mốc mục tiêu để tiến độ, giá và thưởng cùng dùng một phiên bản. Công tắc trong `enabledComponents` có thể đổi riêng. Để retry job close đã hết lượt, dùng lại job thất bại trong BullMQ sau khi xử lý nguyên nhân.
- Danh hiệu Cư Dân Đầu Tiên dành cho đợt khai trương. Khi dùng lại kịch bản cho đợt khác, đặt phần thưởng mốc 3 mới trong `configOverride.communityGoal` ngay từ lúc lập lịch.
- `analytics-retention.worker.ts` duy trì phân vùng analytics và dọn lượt câu quá 13 tháng mỗi ngày.
- `notification.worker.ts` quét mỗi phút, đọc các lô từ `notification-candidates.ts`, ghi log in-app và gửi Web Push. Xem [runbook thông báo](../runbooks/notifications.md).
- `shipper-leaderboard.worker.ts` quét mỗi phút để chốt Top 10 tuần trước: `awardShipperWeeklyBadges` cho Vua Shipper rồi `awardWeeklyBadges` cho hai BXH Nông dân chăm chỉ và Cao thủ Cung Giải Trí (UPG-04). Cả hai đều idempotent theo (bảng, đầu tuần).

### `apps/web` — giao diện người chơi (Next.js App Router)

- [Hướng dẫn Web](../../apps/web/AGENTS.md) và [quy tắc UI](../../.agents/skills/avoria-game-ui/SKILL.md) áp dụng cho giao diện người chơi. Dùng CSS thuần và CSS Modules theo màn hình.
- Đặt CSS riêng của component trong `*.module.css` cạnh component. Với class toàn cục, tìm theo tên class trong [app/styles/](../../apps/web/src/app/styles/). `base.css` giữ biến và kiểu nền, `character-creation.css` dành cho màn tạo nhân vật. `ui/` giữ thành phần chung, `play/` chứa HUD và các bảng trong game, `phone/` chứa giao diện điện thoại và phần ghi đè bảng nhúng, `minigame/` chứa bàn chơi và hiệu ứng, `settings/` chứa cài đặt.
- [globals.css](../../apps/web/src/app/globals.css) chỉ liệt kê các tệp theo thứ tự áp dụng. Không tự sắp xếp import theo tên. [layout.tsx](../../apps/web/src/app/layout.tsx) tiếp tục nạp `hud-responsive.css`, `game-dialogs.css` và `game-select.css` sau đó.
- `hooks/use-progressive-list.ts` tăng dần số hàng render theo khung hình cho danh sách Kho, cửa hàng và HTX trên 100 mục.
- `components/play/PlayPlotOverlay.tsx` giữ ô đất đang chọn khi người chơi mở cửa hàng vật tư. Trang chơi tải sẵn `PlotPanel` và `TreePanel` cùng mã giao diện để lần mở đầu không chờ thêm một lượt tải động.
- `lib/play-loading.ts` dùng chung điều kiện che cảnh cho `PlayLoading` và hộp thoại hướng dẫn.
- `game-config/src/hanoi-discovery.ts` định nghĩa điểm khám phá và danh hiệu. `apps/realtime/src/zone/visits.ts` kiểm tra vị trí, `database/src/hanoi-discovery.ts` ghi dấu và trao danh hiệu. `apps/web/src/components/play/DiscoveryBook.tsx` đọc tiến độ qua collection và dùng tuyến của `hooks/use-city-route.ts`.
- `game-client/src/hooks/use-color-grade.ts` dùng chung bộ lọc màu TSL cho cảnh thường và Hàng Hành. Mức Thấp và Trung trên thiết bị cảm ứng bỏ qua hậu kỳ.
- `lib/loading-background.ts` chuẩn bị ảnh màn chờ và nhớ khu cuối. `game-client/src/scene-progress.ts` giữ tiến độ tăng dần theo từng lần chuyển cảnh, gửi qua bridge đến `PlayLoading`.
- `lib/city-discovery.ts` chọn điểm nhận ca và vị trí NPC theo lịch, dùng chung điều kiện hiện dấu ca còn trống giữa cảnh 3D và bản đồ. `lib/city-pin.ts` giữ điểm đã ghim để bản đồ chọn địa điểm mà không bật lộ trình.
- `components/CityPoiCard.tsx` vẽ thẻ địa điểm trên Bản đồ lớn từ `poiGuideCard`; `CityTripStrip.tsx` là dải Lộ trình. `hooks/use-city-trip.ts` giữ lộ trình nhiều chặng (tối đa 3 ghim, dẫn nối tiếp, lưu `localStorage`), luật thuần và đọc/ghi storage nằm trong `lib/city-stops.ts`.
- `components/play/NgocSonTemple.tsx` vẽ 4 nút ở sân Đền Ngọc Sơn bên trong dải `CityPoiPrompt` (đọc bia, vái lễ, thỉnh chuông với đếm ngược `bellCooldownLeft`, xin lời chúc qua `v1/city/temple/blessing`) cùng hai bảng `Sheet` bia và lời chúc; khách không có nút xin lời chúc.
- `components/play/TeaMenuSheet.tsx` là menu 3 món của quán Trà Đá Bà Tư (UPG-08), mở từ nút Gọi món trong `CityPoiSheet` sau khi bảng quán bị `suspended`; `CityPoiSheet.orderTea` gửi `item` lên `v1/city/rest/start`, báo lời Bà Tư rồi phần thưởng (`companion`) bằng hai thông báo liên tiếp.
- `hooks/use-world-weather.ts` đưa phản hồi API vào HUD `components/play/WeatherWidget.tsx` và GameCanvas. Icon WebP của hạt và nông sản theo mùa nằm tại `public/icons/crops/`.
- Điện thoại trong `/play` nhúng nội dung `components/GuildPanel.tsx` cho danh bạ, quỹ, thành viên, nông trại và BXH HTX. Icon WebP của giống thần thoại và huy hiệu nằm trong `public/icons/guild/`.
```
src/app/<route>/page.tsx     # route chỉ ghép component + hook (play, create, login, register, lab/*)
src/components/              # chỉ component
  public-site/               # trang chủ, Cẩm nang, luật board game và hỗ trợ đồ họa
  ui.tsx                     # UI kit: Sheet, GamePanel, AlertDialog, TabBar, Switch, Segmented, Slider, ItemCard, DetailBar
  <Tên>Panel.tsx             # bảng tính năng (Kitchen, Market, Barn, Quest, Mail…)
  play/                      # giao diện chỉ thuộc màn chơi (PlayLoading, PlayPanels, CityPoiSheet, ExpandPlotSheet, ChatReportSheet)
  settings/                  # Cài đặt trong game (GameSettings, AudioSettings)
  support/                   # SupportPanel nhận phiếu riêng tư từ Cài đặt hoặc phím L. ScenePreview khoanh ảnh chụp canvas và xem dữ liệu kỹ thuật.
  TicketForm.tsx             # trường nhập và thu nhỏ ảnh dùng chung cho Góp ý và Hỗ trợ
  minigame/                  # MinigamePanel, MoleGame (solo), boards/<code>.tsx (đăng ký renderer trong boards/index.ts)
src/hooks/use-*.ts           # mọi hook có file riêng
src/lib/                     # api.ts (REST + phiên), realtime.ts (Socket.IO), voice.ts (WebRTC cho play/VoiceDock.tsx), settings.ts
```
- `lib/minigame-rules.ts` chứa nội dung luật nhanh dùng chung giữa bàn chơi và trang công khai `/luat-board-game`.
- `components/work/` là lớp HUD của các quầy 3D. Cảnh nằm ở `packages/game-client/src/work/`: `WorkStage.tsx` có khung camera, đồ vật bấm được và khách; `DrinkBar.tsx` là quầy Rót trà đá và Pha chế; `ShopCounter.tsx` là quầy Bán hàng; `BikeStand.tsx` là tiệm sửa xe đạp; `SalonMirror.tsx` là tiệm tóc; `WardDesk.tsx` là quầy Duyệt hồ sơ phường. `FoodShift.tsx` nối quầy Nhà hàng và Phụ quán với `FoodCounter.tsx` và `Ingredient.tsx`. Đề do `apps/realtime/src/jobs/papers.ts` soạn từ `game-config/src/ward-papers.ts`.
- `lib/tutorial-target.ts` chọn hành động và ô đất cho cả mũi tên trong vườn và nút nhiệm vụ. Xem [chơi thử tân thủ](../handoff/gameplay/early-game/choi-thu-2026-12-23.md).
- [Chơi thử cấp 3–12](../handoff/gameplay/mid-game/README.md) ghi lại thẻ mở khóa, các bảng trong vườn và Điện thoại.
- [Chơi thử cấp 15–40](../handoff/gameplay/late-game/README.md) ghi lại thẻ lên cấp, nâng nhà, bạn bè, thú cưng và đi xe.
- Tên hiển thị của game là **Xóm Vườn**; `avoria` chỉ còn là tên gói và khoá nội bộ. Ảnh thương hiệu ở `apps/web/public/brand/xomvuon-*`; tiêu đề, địa chỉ chuẩn và ảnh chia sẻ chung ở `app/layout.tsx`, trang mới công khai thì thêm vào `app/sitemap.ts`, trang riêng tư thêm vào `public/_headers`.
- Trang chủ (`HomeContent.tsx`) kể một ngày trong game; số lượng cây, món, xe, trò chơi đếm từ `@avoria/game-config` lúc build. Ảnh chụp trong game là `public/images/landing/shot-*.webp` (1920) và `shot-*-sm.webp` (960); `avoria-key-art.webp` là nền gốc của ảnh chia sẻ `brand/xomvuon-chia-se.jpg`.
- `ShipperPanel.tsx` mở từ `PhonePanel`. `use-shipper.ts` đồng bộ đồng hồ và waypoint với `CityPoiNav`; điểm đón/giao vẫn có marker khi đóng bảng. `ShipperHud.tsx` dùng chung thẻ lời mời với bảng Shipper và hiển thị chặng ngoài phố.
- App Crab có năm tab: Đơn và ca, Hồ sơ, Vua Shipper (`play/ShipperCareer.tsx`), Nông dân và Cung Giải Trí (`play/WeeklyLeaderboard.tsx`, UPG-04: đọc `v1/leaderboards/:board`, hiện Top 10 và hạng của mình). Trong điện thoại, hàng tab xếp 3 + 2 bằng quy tắc trong `styles/phone/apps.css` (`.ph-inline-body[data-phone-app="crab"] .gpn .lg-seg`) để nhãn không bị cắt giữa từ. `hooks/use-city.ts` chuyển `weeklyBadge` từ realtime sang `RemotePlayerView`; `game-client/src/RemotePlayers.tsx` vẽ chữ và màu viền theo `nameBadgeStyle`. Test `apps/web/test/weekly-leaderboard.spec.tsx`.
- `play/NpcRidePanel.tsx` báo giá và đặt xe trong Crab, cùng trạng thái chuyến trên HUD. `use-city.ts` chuyển vị trí hành khách và tài xế từ realtime đến cảnh phố. `packages/game-client/src/hanoi/NpcRideDrivers.tsx` vẽ tài xế bằng mẫu xe máy của giao thông AI.
- `play/ShipperEconomy.tsx` hiện biên nhận giao đơn, lịch cước, báo cáo ca, lịch sử gần đây và tải ảnh báo cáo trong app Crab.
- `components/minigame/MinigameInvite.tsx` hiển thị danh sách trò trên thẻ người chơi và lời mời đến trên HUD. `apps/realtime/src/minigame/invites.ts` kiểm tra vị trí, chặn và giới hạn lời mời; `create-table.ts` dùng chung luật tạo bàn cho sảnh và lời mời.
- [Kiểm tra ngày 16/12](../handoff/qa/review-2026-12-16/README.md) ghi lại HUD khi chạy đơn, thao tác ở chòi câu, xuống xe, bộ lọc, nông trại và Điện thoại. [Nghiệm thu tám task](../handoff/qa/review-2026-12-16/README.md#nghiệm-thu-tám-task-trên-main) có đối chứng chi phí cắt mesh, [mật độ giao thông](../handoff/qa/review-2026-12-16/README.md#giao-thông-theo-giờ-việt-nam) và [áo mưa Meshy](../handoff/qa/review-2026-12-16/README.md#áo-mưa-meshy). [Nền quán Bà Tư và Cung Giải Trí](../handoff/qa/review-2026-12-16/README.md#nền-quán-bà-tư-và-cung-giải-trí) đối chiếu cao độ đặt công trình với bề mặt bản đồ.
- [Ảnh kiểm tra giao diện, phố và sảnh sát hạch](../handoff/qa/ui-2026-12-15/README.md) ghi lại các góc camera, thao tác cảm ứng và cửa sổ trên điện thoại ngày 15/12.
- `use-driving-exam.ts` đồng bộ lượt thi với `DrivingExam.tsx` và gửi course snapshot tới `game-client/src/interior/DrivingCourseMarks.tsx` qua bridge để vẽ vạch, cọc và biển theo từng bài. `DrivingGround.tsx` dựng nền, kiến trúc và cây từ `StreetTrees`. `DrivingGroundIslands.tsx` dựng đảo cỏ và bó vỉa từ kích thước trong game-config. `DrivingGroundBatch.tsx` và `DrivingGroundSigns.tsx` gộp hình lặp và biển chữ. `plaster-walls.tsx` là vữa tường dùng chung (texture vữa cũ, vệt ẩm ở chân) cho `DrivingLobbyWalls.tsx` (tường Nhà điều hành) và `DrivingEnclosure.tsx` (tường bao ngoài rào, kế hoạch ở `driving-enclosure-plan.ts`). Realtime giới hạn mẫu thi trong vùng riêng của người chơi. `/lab/driving-ground` dùng cùng scene để kiểm tra góc máy và draw call.
- `play/PlayPhone.tsx` ghép nội dung các app vào `PhonePanel`. Crab, Lán Xe và Hợp tác xã dùng thân `GamePanel` ở chế độ nhúng. Bản Đồ có nút Phóng to. Ví dùng `play/PhoneWallet.tsx` và lịch sử của người chơi từ `apps/api/src/modules/wallet/`.
- `play/PhoneToday.tsx` ghép việc vườn từ `usePhoneFarmSummary`, đơn hàng và nhiệm vụ từ `useBadges` cùng lịch sự kiện. `app/play/page.tsx` điều hướng về vườn và gọi `walkThen` không kèm động tác.
- `play/PhoneSettings.tsx` giữ danh sách hình nền và luật mở khoá thuần `isWallpaperUnlocked` (theo cấp, hoặc theo danh hiệu đọc từ API `v1/titles` sẵn có của Cài đặt). `play/PhoneFeedback.tsx` là app Góp ý: tái dùng `FeedbackBoard` và `feedback/FeedbackRoadmap.tsx` (đọc `v1/feedback?status=` cho ba trạng thái Admin đã duyệt). `play/HudChat.tsx` có nút mic dùng Web Speech API của trình duyệt, không có thư viện ngoài.

`MarriagePanel.tsx` nằm trong tab Kết Hôn của `FriendsPanel`. Icon nhẫn và trái tim nằm tại `apps/web/public/icons/marriage/`.

`ReferralPanel.tsx` nằm trong tab Mời bạn của `FriendsPanel`. Auth lưu quan hệ khi đăng ký. `social/referral.service.ts` đọc tiến độ từng mốc và ghi lượt nhận vào `player_referral_claims` cùng giao dịch sổ cái.

`FarmSocial.tsx` là tab Vườn của `FriendsPanel` (UPG-06): nhật ký vườn có nút Tha thứ / Trả đũa ở dòng trộm còn hạn (hỏi lại bằng `AlertDialog`, gửi `v1/farm-log/:id/respond` qua `idempotentApi`), thẻ Giúp nhanh (đọc `v1/farm-help`, chạy thanh tiến trình của `FarmSocial.module.css` đủ `seconds` rồi mới gọi API giúp sẵn có `v1/farms/<username>/help`), chó canh và danh sách đã chặn. `FriendsPanel.module.css` tô bậc Tai tiếng (`notorietyTier` do `v1/friends` tính từ config Published) trên thẻ bạn. Test `apps/web/test/farm-social-theft.spec.tsx`.

### `apps/admin` — bảng quản trị nội bộ

- Thế giới, Tổng quan và hồ sơ người chơi dùng tên nơi từ `game-config/src/player-presence.ts`. API hợp nhất phiên ở phố với dấu hoạt động từ JWT. `apps/realtime/src/presence-sampling.ts` lấy mẫu 5 phút một lần và lưu 24 giờ trong Redis.
- `apps/api/src/modules/admin/admin-observations.service.ts` đọc Chợ Trời, Nghề và bằng lái, Hợp tác xã và Trò chơi từ PostgreSQL. Hợp đồng nằm ở `packages/contracts/src/admin-observations.ts`; `apps/admin/src/components/ReportTable.tsx` và `hooks/use-admin-report.ts` phục vụ các trang tra cứu.
- [Nhãn nhật ký](../../apps/admin/src/constants/audit-labels.ts) phục vụ Tổng quan và Phân quyền. [CodeDetails](../../apps/admin/src/components/CodeDetails.tsx) hiển thị mã khi cần sao chép. [EmptyList](../../apps/admin/src/components/EmptyList.tsx) phân biệt lỗi tải, chưa có dữ liệu và bộ lọc không khớp.
- [useRewardItems](../../apps/admin/src/hooks/use-reward-items.tsx) dùng danh mục Admin để tìm quà theo tên hoặc mã trong thư hàng loạt và Giftcode.

- [Nhãn giao dịch](../../packages/contracts/src/wallet.ts) dùng chung cho API và [Admin](../../apps/admin/src/constants/ledger-labels.ts). Admin giữ mã gốc để tra cứu. [Kiểm tra giao diện Ví](../handoff/admin/wallet/README.md).
- Xem [hướng dẫn Admin](../../apps/admin/AGENTS.md). Dùng Tailwind và [bộ component của dashboard](../../apps/admin/src/components/ui/). Các trang trong `src/app/` gọi `/admin/v1/` qua [admin-api.ts](../../apps/admin/src/lib/admin-api.ts). Server kiểm quyền cho từng thao tác.
- `ConfigFieldResults` trong `src/components/config/` lọc ô theo đường dẫn và hiển thị lỗi. [Ảnh thử nghiệm](../handoff/admin/config-forms/README.md).
- `src/components/config/` chứa các editor domain, `StructuredConfig` (trình xem/sửa trực quan dùng chung cho các domain config và `/game-config`) và `ConfigEditorial` (sửa nháp patch notes, đăng qua Ops Announcement, tải Markdown wiki Published). `src/constants/config-meta.ts` giữ danh mục phân hệ, từ điển nhãn tiếng Việt và formatter hiển thị.
- `/ops` ghép các tab lịch sự kiện, thông báo, bảo trì, từ cấm và thư hàng loạt từ `src/components/ops/`. Form lịch dùng giờ Việt Nam (UTC+7) và đổi sang ISO UTC để gọi Admin API. `EventContent.tsx` xử lý tùy chỉnh và xem trước mẫu. `GET /admin/v1/ops/events/templates` dùng `readEventCatalog` theo giờ bắt đầu.
- `src/app/analytics/` và `src/components/analytics/` hiển thị KPI và báo cáo Xu/giờ, tỷ lệ câu cá cho vận hành game.

### Khác
- `tools/economy-sim/`: simulator kinh tế P1 (SIM-003/ADR-041), đọc số liệu từ `@avoria/game-config`. Chạy `pnpm economy:sim` để tái tạo `REPORT-v3.md` cho ba archetype và kịch bản xe đạp PD-16. Sau khi build game-config, chạy `pnpm --filter @avoria/economy-sim sim --early-game` để tái tạo `docs/handoff/gameplay/early-game/sim.md`.
- `pnpm --filter @avoria/economy-sim sim --careers` in bảng Xu ròng, chi phí, XP và điểm nghề theo bậc trong một giờ (NGHE-07).
- `pnpm economy:sim --shipper` tái tạo `docs/handoff/gameplay/shipper-economy-sim.md`, đối chiếu ca Crab 4/8 giờ với thu nhập trồng trọt cùng cấp.
- `scripts/`: script Blender/Python dựng & nén asset (`build-anim-library.py`, `compress-character.py`, `compress-glb-ktx2.py` nén texture GLB sang KTX2/Basis có mipmap, `vehicle-from-parts.py`, `vehicle-split-car-wheels.py` tách bánh ô tô thành node `wheel_*` + `vehicle-render-check.py` render kiểm…).
- `scripts/build-crab-helmet.py` và `scripts/build-helmet-hair.mjs` dùng chung số đo sọ và vành từ `scripts/shipper-helmet-fit.json`. `scripts/review-crab-helmet.py` render bộ GLB đã xuất cho [bàn giao mũ Crab](../handoff/gameplay/shipper-helmet-v2/).
- `scripts/hanoi-frontage.py` sinh nhà và lô Hà Nội. Chế độ nắn ngõ gọi `scripts/hanoi_alleys.py` để giữ lối vào, rút gọn đường và đặt tên ngõ.
- `packages/game-config/src/hanoi-map.ts` ghép snapshot gốc và bố cục trong `hanoi-planning.ts` thành `HANOI_MAP`. `/play`, `/lab/hanoi`, minimap và realtime dùng cùng nguồn. `hanoi-perimeter.ts` tính đường ven khu, `game-client/src/hanoi/HanoiPerimeter.tsx` dựng tường, cây và nền bốn cạnh.
- `hanoi-street-life.ts` tính vị trí và kích thước chân cột ngoài phố. `HanoiStreetLife.tsx` dùng dữ liệu đó để dựng cột, còn `createHanoiMapWalk` dùng cùng dữ liệu để kiểm tra va chạm. `hanoi-layout.ts` cấp vị trí cần chừa cho lối vào dịch vụ.
- `hanoi-ambient-paths.ts` ghép cạnh đồ thị Hà Nội với đa giác lòng đường và vỉa hè. Worker hình học gửi tuyến sau các mesh tĩnh để `HanoiAmbient.tsx` dựng xe và người đi bộ bằng instancing. `ambientDensity` trong `ambient-traffic.ts` điều chỉnh mật độ theo giờ Việt Nam. Đồ họa Thấp bỏ qua lớp này. So sánh trong `/lab/hanoi` với cùng góc đường và `traffic=low`, `traffic=off` hoặc `traffic=high`.
- `hanoi-poi-doors.ts` đặt vùng đứng theo mặt tiền. `poiDoorAreas` dùng cùng dữ liệu cho vạch xanh 3D và kiểm tra tương tác ngoài phố.
- `game-client/src/hooks/use-street-tree-instances.ts` cập nhật buffer cây phố theo khoảng cách và ẩn tán che đường nhìn từ camera đến người chơi.
- `game-client/src/hooks/use-game-frame-loop.ts` điều khiển nhịp render theo màn hình, tùy chọn giới hạn FPS và tạm dừng khi ẩn tab.
- `game-client/src/hooks/use-resolution-governor.ts` giới hạn megapixel và đổi DPR theo frame time. `ContactShadows.tsx` gom bóng tiếp đất của nhân vật và xe vào một `InstancedMesh` ở mức Thấp.
- `python scripts/hanoi-lab-access.py` sinh `packages/game-config/src/hanoi-access.generated.json` từ snapshot Hoàn Kiếm. Chỉnh generator khi đổi ngõ, lối vào và sân phát sinh. `createHanoiMapWalk` dùng footprint cùng bố cục, bổ sung đế và bậc GLB công viên chưa có trong snapshot, và mở đường ven khu đến tường bao. `HANOI_PARK_LANDMARKS` trong `hanoi-layout.ts` cấp tọa độ và góc xoay cho cả va chạm lẫn GLB. Gốc tọa độ checkpoint và ranh giữa hai zone giữ theo `HANOI_WALK_BOUNDS` cũ.
- `apps/web/public/models/`: file 3D runtime (`characters/`, `city/`, `crops/`, `npcs/`, `vehicles/`); `apps/web/public/basis/`: `basis_transcoder.{js,wasm}` phục vụ giải mã GLB nén KTX2; `apps/web/src/assests/models/`: file gốc để dựng (FBX…), không tải ở runtime.
- Sau khi dựng lại landmark nhiều vật liệu, chạy `python scripts/optimize-city-glbs.py <file.glb> --output-dir <staging>` với Pillow, NumPy, libktx của Blender và meshoptimizer của workspace. `scripts/city-glb-meshopt.mjs` giữ Meshopt ở đầu ra. Dùng `python scripts/audit-city-glbs.py [<directory>]` và kiểm mặt tiền trên `/lab/city` trước khi thay asset runtime.
- `scripts/build-npc-exteriors.py` dựng các nhà NPC ngoài phố từ `NPC_EXTERIORS` trong `hanoi-layout.ts`. Chạy `pnpm --filter @avoria/game-config build`, rồi `blender -b --factory-startup --python-exit-code 1 --python scripts/build-npc-exteriors.py -- --output-dir <raw>`. Có thể dùng `--only nha_van_hoa` để dựng riêng Nhà Văn Hóa hoặc `--preview-dir <dir>` để xuất ảnh mặt tiền. `optimize-city-glbs.py` giữ nét chữ bằng UASTC cho atlas màu chứa biển NPC 2048 × 512 px. `serviceBuildingFrame` dùng cùng dữ liệu để đặt GLB, xác định ngưỡng cửa và tạo va chạm.
- `scripts/build-tiem-xe-chu-bay.py` dựng riêng Cửa Hàng Xe Chú Bảy bằng Blender 5.3, bake AO trong Cycles và gọi script nén KTX2 trước khi thay `npc_tiem_xe_dap.glb`. Ảnh cùng góc nhìn trong lab Hà Nội nằm ở [handoff cửa hàng xe](../handoff/city/chu-bay-shop-review/).
- `scripts/build-trung-tam-sat-hach.py` dựng `npc_trung_tam_sat_hach.glb` bằng Blender 5.3 với hai material dùng vertex color. `city-glb-meshopt.mjs` nén GLB và giữ nguyên tọa độ đỉnh để chữ nhỏ không bị méo. Dùng `-- --preview-dir <dir> --icons` để render ba góc QA và hai ảnh WebP cho bản đồ. Lô 3254 phố Hai Bà Trưng dùng chung khung đặt nhà, vòm xe và vùng tương tác trong `hanoi-layout.ts` và `hanoi-poi-doors.ts`. `driving-exam.ts` dùng mốc Quảng Trường Bến Sen cũ để đọc tọa độ sa hình đã lưu.
- `apps/web/public/models/game-hall/` chứa GLB kiến trúc từng tầng và texture gỗ, nỉ. `GAME_HALL_ASSETS` nối asset với `game-client/src/interior/game-hall.tsx`. `packages/game-client/test/hall-rails.spec.ts` kiểm tra độ nhô của tay vịn sau khi giải nén. [Nguồn và lệnh dựng lại](../handoff/city/cung-giai-tri-visual-review/README.md).
- `apps/web/public/icons/pets/` có bốn chân dung WebP cho `VetPanel.tsx`. `apps/api/src/modules/pets/` quản lý quyền sở hữu và thao tác đi dạo, chăm sóc. Route `v1/dog` vẫn đọc và ghi qua bảng `pets`.
- Chạy `20261207130000_pet_accessories` và `20261207131000_pet_street_care` trước khi khởi động API/realtime có Thú cưng 2.0. Hai migration chỉ thêm cột có mặc định hoặc nhận null và bảng đếm lượt giao lưu. Nếu cần lùi phiên bản ứng dụng, giữ nguyên các cột và bảng để bảo toàn phụ kiện đã mua và lượt đã dùng trong ngày.
- `apps/web/public/icons/npc/`: chân dung WebP cho hội thoại và bảng NPC. `apps/web/public/images/shop-signs/`: ảnh WebP biển hiệu cửa hàng. Các bảng ảnh thiết kế cho bộ icon nằm trong `design/icon-redesign/`.
- Ki-ốt Trà Đá Bà Tư dùng mã `npc_tra_da_ba_tu` trong [assets-manifest](../../packages/assets-manifest/src/index.ts). `HanoiLandmarks.tsx` và `GameHall.tsx` lấy cao độ chân công trình theo `base` trong `hanoi-layout.ts`. `hanoi-geometry-build.spec.ts` kiểm tra bốn góc và hai chậu hoa trước quán bằng tia chiếu xuống mặt bản đồ.
- [Chân nhà trên 21 phố và các công trình quanh hồ](../handoff/qa/review-2026-12-16/README.md#chân-nhà-trên-21-phố-và-các-công-trình-quanh-hồ) dùng `extendBuildingBase` trong `hanoi/geo-utils.ts`. `HanoiPropsLayer.tsx`, `HanoiShops.tsx` và `HanoiLandmarks.tsx` nối đáy với nền đất, giữ nguyên cao độ sàn. `buildKitHouseGeometry` trong `HanoiPropsLayer.tsx` kê tường lên bệ trước khi ghép mesh nhà ống.
- `.agents/skills/`: quy trình lặp lại (migration, endpoint, realtime, game client, nhân vật…). Đọc skill phù hợp trước khi làm.
  - Asset Blender dùng [export-pipeline](../../.agents/skills/export-pipeline/SKILL.md) để xuất GLB và [qa-review](../../.agents/skills/qa-review/SKILL.md) để kiểm tra hình ảnh từ camera gameplay. Hai skill có bản tương ứng trong `.claude/skills/`.
- [REPORT.md](../../REPORT.md) ở gốc repo liệt kê báo cáo mới nhất trước. Mỗi ngày dùng một tệp [docs/reports/](../reports/)`YYYY-MM-DD.md` theo giờ Việt Nam, mỗi commit thêm một mục. [Mục lục docs](../README.md) hướng dẫn bàn giao giữa hai máy.
- [handoff/](../handoff/README.md) lưu hồ sơ theo nhóm và tính năng. Danh sách nhóm có thể mở rộng theo [hướng dẫn chọn nơi lưu](../handoff/README.md#chọn-nơi-lưu).
- [Kiểm tra S4, M7 và L4](../handoff/client/highvale-comparison/fix-s4-m7-l4/summary.json) lưu số đo và hướng dẫn đọc ảnh chạng vạng, áo shipper và xe đỗ trong lab thành phố.
- [Highvale T3 và T5](../handoff/client/highvale-t3-t5-2026-12-20/README.md) · Bóng đổ, màu, tán lá và cửa sổ.
- [Highvale T4 · Mặt đường mưa](../handoff/client/highvale-t4-2026-12-20/README.md) · Ảnh và số đo P95, draw call.
- [Highvale T7 · Thân xe khi tăng tốc, phanh và vào cua](../handoff/client/highvale-t7-2026-12-21/README.md) · So sánh WebGPU và WebGL2.
- [Highvale T7 phần 2](../handoff/client/highvale-t7-2026-12-21/README.md) · Ảnh lửa pô xanh-cam, đốm sáng dưới pô và kẹp phanh nóng trên WebGPU và WebGL2.
- [Bó vỉa Hà Nội và sân B](../handoff/client/highvale-curbs-2026-12-21/README.md) · Ảnh trước và sau ở mức Thấp cùng sơ đồ sân.
- [Highvale T8 · Hạt mưa trên GPU](../handoff/client/highvale-t8-2026-12-21/README.md) · Ảnh ngày đêm, thời gian CPU và FPS.
- `infra/`: `compose/` (`docker-compose.yml` cho local dev, `docker-compose.prod.yml` cho Dokploy/VPS), `docker/` (`backend.Dockerfile` dùng chung `api`, `realtime`, `worker`).
- Theo dõi lỗi (Sentry, chỉ bật khi có DSN): `apps/{api,realtime,worker}/src/sentry.ts` import đầu tiên ở entry, đọc `SENTRY_DSN` (project `avoria-server`, nhãn `service`); `console.error` tự gửi lên. API thêm `common/filters/sentry-exception.filter.ts` cho lỗi 500. Web: `components/ErrorReporting.tsx` đọc `NEXT_PUBLIC_SENTRY_DSN` (project `avoria-web`). Không gửi body, cookie, header.
- `.github/workflows/`: `ci.yml` kiểm chất lượng; `deploy-backend.yml` build & push Docker image backend lên GHCR.

Phố đi bộ Hồ Gươm dùng các điểm thế giới trong `packages/game-config/src/hanoi-discovery.ts`. Cổng và quầy nằm ở `packages/game-client/src/hanoi/WalkingGates.tsx`. Bảng check-in `apps/web/src/components/minigame/WalkingStreet.tsx` mở `QuickGame.tsx` cho Ném vòng. Realtime kiểm vị trí, lượt và thời gian ở `apps/realtime/src/minigame/quick.ts`, lưu tiến độ ngày và phát Phiếu qua `wallet-store.ts`.

## 3. Muốn làm X thì đặt ở đâu

| Việc | Chỗ đặt |
|---|---|
| Thêm/chỉnh con số gameplay | `packages/game-config/src/<domain>.ts` (+ schema trong `config.ts` nếu Admin chỉnh được; bắt buộc cập nhật `patch-notes.ts` & `guide-tables.ts` trong cùng PR) |
| Thêm loại dịch vụ/trạng thái/kiểu | Object hằng `as const` trong file config của thực thể đó, dùng qua tên |
| Hành vi khác nhau theo thực thể (POI, xe, item) | Khai báo trường dữ liệu trên thực thể (`services`, `soldAt`…), **không** `if (code === "…")` |
| Luật tính toán (thu hoạch, thưởng, ván cờ) | `packages/domain/src/<module>` + test `packages/domain/test/` |
| Payload REST/WS mới | `packages/contracts/src` |
| Endpoint mới | `apps/api/src/modules/<module>/` (controller → service → repository) — skill `avoria-api-endpoint` |
| Đổi bảng DB | migration mới trong `packages/database/prisma/migrations/` — skill `avoria-database-migration` |
| Sự kiện realtime mới | `apps/realtime/src/<tính năng>/` + tên sự kiện trong contracts — skill `avoria-realtime-zone` |
| Bảng/nút UI mới | `apps/web/src/components/<Tên>Panel.tsx` (dùng `Sheet`/`GamePanel`/`AlertDialog` trong `ui.tsx`; tuân thủ skill `avoria-game-ui` và `apps/web/AGENTS.md`) |
| Logic state của màn hình | `apps/web/src/hooks/use-<việc>.ts` |
| Web công khai & Góp ý | `apps/web/src/components/public-site/` giữ khung trang, Tài khoản và bảng cẩm nang. Hồ sơ Tài khoản đọc `apps/api/src/modules/account/`, ảnh preset tĩnh ở `apps/web/public/images/characters/`. Luồng Góp ý dùng `apps/web/src/components/feedback/` (có `FeedbackRoadmap.tsx` cho tab Lộ trình trong app Góp ý của điện thoại); hàng đợi duyệt dùng `apps/admin/src/components/feedback/`. |
| Phần khách thử trên trang chủ | `apps/web/src/components/public-site/tryout/`: vườn, điện thoại, biển báo, thử đồ, sơn xe, dựng nhà và bày sân 3D (`YardTry`, `YardScene`), thanh giờ |
| Phiếu hỗ trợ Admin | `apps/admin/src/components/support/` hiển thị danh sách, chi tiết và biểu mẫu xử lý qua Admin API. |
| Polling của `/play` | `apps/web/src/hooks/use-play-polling.ts` giới hạn tải vườn và chuồng theo cảnh. `apps/web/src/lib/play-inventory.ts` đọc túi đồ để HUD và vườn dùng chung trong một lượt làm mới. |
| Vật thể/cảnh 3D | `packages/game-client/src/<khu vực>/` — skill `avoria-game-client` |
| Phòng trong nhà mới (cửa hàng, Chợ Trời) | Khai báo trong `INTERIORS` (`game-config/src/interiors.ts`, gắn `poi`); `game-client/src/interior/NpcShopRoom.tsx` vẽ quầy và các sạp theo footprint dùng chung với va chạm. Cửa phố, màn chờ và realtime dùng luồng `interior/gateway.ts` hiện có. |
| Chuyển cảnh / đổi màn 3D / đổi đồ họa | **Bắt buộc** dùng chung `LoadingScreen` (`apps/web/src/components/LoadingScreen.tsx`, tuỳ biến `label`, `description`, `image`, `progress`, `tips`, `action`) kết hợp sự kiện `sceneLoading` trên `bridge` để biên dịch shader & warm-up trước khi mở cảnh — không tự viết màn chờ riêng |
| Phố cổ Hàng Hành | Layout và va chạm ở `game-config/src/hang-hanh.ts`; cảnh dùng chung giữa `/play` và `/lab/hang-hanh` ở `game-client/src/hanoi/hang-hanh/`; vào từ POI ngoài phố qua `interior/gateway.ts` |
| Tên phố và ngõ Hoàn Kiếm | Tên vị trí và phân khu ở `game-config/src/hanoi-road-names.ts` và `hanoi-districts.ts`; lớp chữ dùng chung trong `HanoiStreetLabels.tsx`; biển 3D ghép atlas ở `game-client/src/hanoi/HanoiSigns.tsx` |
| Bản đồ 2D ngoài phố | `CityMinimap.tsx` giữ chế độ của bản đồ nhỏ, `CityPoiNav.tsx` quản lý bản đồ lớn và dẫn đường, `CityMap2D.tsx` vẽ bản đồ dùng chung. `hooks/use-city-route.ts` tính lại tuyến khi đi lệch và đo quãng đường còn lại từ vị trí hiện tại. `CityMapControls.tsx` giữ các nút xem và phóng to bản đồ lớn. Phép tính góc, khung nhìn, ghim bám viền và tìm kiếm nằm trong `city-map-view.ts`. `CITY_MAP_POIS` trong `game-config/src/hanoi-world.ts` bổ sung điểm chỉ đường như Vườn hoa Lý Thái Tổ. |
| Tuyến chỉ đường Hà Nội | `findCityNavigationRoute` trong `game-config/src/hanoi-world.ts` nối cửa POI và cầu gỗ với `HANOI_ROAD_GRAPH`. `hanoi-road-closures.ts` khai báo vùng đóng theo tọa độ mét của `HANOI_MAP` để cả đồ thị và tuyến dự phòng tránh vùng đó. `CityPoiNav.tsx` gửi cùng tuyến cho minimap, bản đồ lớn và mũi tên 3D qua `setNavRoute`. `game-client/src/hanoi/nav-trail-lanes.ts` dời riêng mũi tên 3D sang làn phải khi lái xe. `apps/web/src/lib/city-navigation.ts` định dạng ETA đi bộ và xe đạp cho HUD và điện thoại. |
| Thẻ địa điểm và lộ trình nhiều chặng | Dữ liệu ở `game-config/src/city-guide.ts`. `CityPoiCard.tsx` vẽ thẻ; `hooks/use-city-trip.ts` ghép tối đa 3 ghim với đích dẫn đường của `CityPoiNav` (chặng đầu là đích, đến nơi chuyển chặng kế) và lưu ở `localStorage` (`avoria.city.stops`). `CityMap2D` nhận `stops` và `nextLegs` để vẽ số ghim và nét đứt các chặng sau trên bản đồ lớn lẫn minimap; nét đứt là xem trước bằng tuyến đi bộ, chỉ tính lại khi đổi ghim. Đích bị đổi hoặc hủy ở nơi khác thì bỏ lộ trình. |
| Điểm trả khách Crab | `cityCurbStop` trong `game-config/src/hanoi-world.ts` chọn điểm sát lề phía lối vào POI hoặc ghim. API Shipper dùng điểm này cho vòng dừng và xác nhận trả khách. Realtime Gọi xe dùng điểm cuối tuyến để xuống xe và gửi tuyến cho client. |
| Hình học Phố | `build-hanoi-meshes.ts` dựng nền phố và `geometry-cells.ts` chia các lớp chi tiết thành ô 80 m. `hanoi-geometry-data.ts` đóng gói typed array và bounding sphere cho `scene-geometry.worker.ts` chuyển sang `use-hanoi-geometry`. Hook gắn mesh dần trong khi màn tải còn mở. Cùng đường dựng chạy đồng bộ khi Worker không khả dụng. |
| Model GLB của Phố | `GameCanvas.tsx` chờ avatar và geometry phố trước khi mở điều khiển. Sau đó `game-client/src/hanoi/HanoiLandmarks.tsx` nạp và biên dịch một GLB mỗi lần. `landmark-lookahead.ts` ưu tiên hành lang theo hướng xe khi tốc độ trên 5 m/s. Apricot dùng một GLB giữ hình học tầng trệt và giảm tam giác ở các tầng trên, dựng bởi `scripts/build-apricot-hotel.py`. `HanoiModels.tsx` gắn các model trang trí độc lập. |
| Đắc Nguyệt Lâu và Đền Ngọc Sơn | `scripts/build-dac-nguyet-lau.py` dựng GLB của cổng phía đảo Ngọc. `hanoi-layout.ts` cấp vị trí và góc xoay cổng cho `HanoiModels.tsx` và va chạm của vách, trụ, tường cánh. Vòm giữa nối cầu Thê Húc với đảo. Va chạm của đền bám theo kích thước bệ và bậc đá của GLB. |
| Cổng chào và trang trí đại lộ | `scripts/build-cong-chao.py` dựng `apps/web/public/models/city/cong_chao_ha_noi.glb` với hai primitive (Blender Meshopt, sau đó chạy `scripts/compress-glb-ktx2.py`). `hanoi-layout.ts` dùng chung vị trí cổng cho cảnh và va chạm chân trụ, đồng thời cung cấp phụ đề cho atlas trong `hanoi-welcome-banner.ts`. `street-flags.tsx` gắn cụm cờ lên đèn. `hanoi-roads.ts` giữ một chiều ở hai nhánh dải phân cách. `hanoi-street-layout.ts` bám mép lòng đường để sơn bó vỉa đỏ trắng đến mũi đảo, còn `hanoi-median-shrubs.ts` dựng bụi cây thấp trên bồn đá. |
| Sàn câu Hồ Gươm | `hanoi-lake-boardwalk.ts` dùng bờ ngoài của hồ để xác định sàn vòng, lan can, lối phía Bến Sen, đoạn lát đá ở đầu Cầu Thê Húc và đường đi trên vòng. `hanoi-layout.ts` nối hai cầu nhánh vào sàn và dùng đường này trong lớp tìm đường chung. `lake.ts` ghép hình sàn và lan can vào mesh bờ hồ. |
| Ghế đá Hà Nội | `street-props.ts` dựng mẫu ghế chung. `hanoi-benches.ts` chọn vị trí khô ráo và chừa khoảng cách tới cây, nhà, trụ đèn và đồ trên vỉa hè. |
| Ngồi ghế | `player.tsx` chọn ghế gần nhất theo cảnh. `interior/constants.ts` dùng chung vị trí ghế chờ sát hạch cho tương tác và mô hình. `MobileContextAction.tsx` hiện nút. `apps/web/src/hooks/use-sit-shortcut.ts` xử lý phím E cho ghế nghỉ và bàn thi. |
| Nhân vật preset và động tác dùng chung | skill `avoria-avatar-pipeline` |
| Tóc, áo, quần và giày dép thay riêng trong `/lab/wardrobe` | [avoria-meshy-wardrobe](../../.agents/skills/avoria-meshy-wardrobe/SKILL.md) hướng dẫn tạo món bằng Meshy, fit theo base trong Blender và kiểm tra GLB với animation của Lab. |
| Giao thông nền Hà Nội | `game-config/src/hanoi-ambient-paths.ts` tạo làn, vỉa hè và lối qua đường theo vạch sơn. Trong `game-client/src/hanoi/`, `ambient-traffic.ts` xử lý di chuyển và nhường đường, `ambient-wheels.ts` gắn trục bánh và tạo chuyển động bằng TSL cho `HanoiAmbient.tsx` và `NpcRideDrivers.tsx`. `ambient-effects.ts` tính vệt phanh, khói và góc rung khi va chạm cho `HanoiAmbient.tsx` và `LocalRide.tsx`. `impact-camera.ts` điều khiển góc máy và nhịp quay chậm khi va chạm. |
| NPC dịch vụ ngoài phố | `game-client/src/city.tsx` giữ model và nameplate đã tải trong suốt vòng đời cảnh phố. NPC hiện khi vào trong 60 m và ẩn khi cách từ 72 m. |
| Job định kỳ | `apps/worker/src/<tên>.worker.ts` |
| Giám sát job worker | `apps/admin/src/app/monitoring/page.tsx` đọc Admin API `ops/queues`. Allowlist dùng chung với worker nằm trong `packages/contracts/src/ops.ts`. |
| Thay đổi cơ chế hoặc thông số gameplay | Áp dụng [quy tắc Notion 27 và ngoại lệ ADR-026](../../AGENTS.md#9-testing-and-definition-of-done). |
| Thay đổi người chơi thấy được | Ghi trong báo cáo ngày; nhật ký Có gì mới tạm dừng tới khi phát hành (AGENTS.md §9) |

## 4. Dùng lại trước khi viết mới

- `packages/game-config/src/vehicle-upgrades.ts` dùng chung `vehicleUpgradeView` cho hồ sơ và danh sách xe. `apps/web/src/components/VehicleUpgrades.tsx` so sánh chỉ số và dùng giá Xu, cấp mở bậc kế tiếp do server trả. Client và realtime dùng chung `vehicleAcceleration` trong game-config.
- Sơn xe dùng bảng màu, validation và giá tại `packages/game-config/src/vehicle-paint.ts`. Vật liệu dùng chung cho preview và người chơi ở `packages/game-client/src/vehicles/paint.ts`.

**API (`apps/api/src/common/`)**
| Helper | Dùng khi |
|---|---|
| `withIdempotency`, `requireIdempotencyKey` (`idempotency.ts`) | Mọi POST làm thay đổi tiền/đồ: chống gửi lặp |
| `lockPlayer`, `lockPlayerRow`, `grantXp`, `changeEnergy`, `getEffectiveEnergy`, `needsOf`, `gainMood` (`player-state.ts`) | Đọc/sửa thể lực, XP, nhu cầu, tâm trạng trong transaction |
| `addInventoryItem`, `removeInventoryItem`, `countInventoryItem`, `inventoryRoom`, `convertLegacyFunTickets` (`inventory.ts`) | Thêm/bớt/đếm đồ trong túi; `convertLegacyFunTickets` đổi Phiếu Giải Trí cũ (vật phẩm `fun_ticket`) trong túi/rương sang ví trong transaction (`InventoryService.list` gọi mỗi lần tải túi) |
| `removeShipperCargo` (`packages/database/src/shipper.ts`) | Thu hồi stack quán cấp theo ID đơn trong transaction của API hoặc realtime |
| `assertNearPoi`, `isPresentNearPoi` (`poi-range.ts`) | Kiểm người chơi đứng trong vùng POI. Shipper dùng cho nghiệp vụ hồ sơ; xác nhận lấy/giao dùng `shipperStoppedAt` với dữ liệu hành trình realtime. `isPresentNearPoi` là dạng không ném lỗi, dùng để kiểm người ngồi cùng ở quán Trà Đá (UPG-08). |
| `eatFood` (`food.ts`), `gainServiceAffinity` (`affinity.ts`), `settleBuildJobs` (`build-jobs.ts`) | Ăn uống, thân thiết NPC, chốt việc xây |
| `ZodValidationPipe` (`pipes/`), `DomainExceptionFilter`, `LedgerExceptionFilter` (`filters/`) | Kiểm input, đổi lỗi domain/ledger thành HTTP |
| `GameConfigService.get(domain)` (`modules/game-config`) | Đọc config đã publish (fallback mặc định) |
| `REDIS_REPLACE_CACHE_VALUE` (`@avoria/shared`) | Thay token cache bằng dữ liệu vừa đọc nếu Admin chưa vô hiệu hóa token đó |
| `applyLedger` (`packages/database/src/ledger.ts`) | **Mọi** thay đổi tiền tệ |
| `trackStoryQuest` (`packages/database/src/story-quest.ts`) | Cộng tiến độ cốt truyện/nhiệm vụ NPC từ API hoặc realtime, trong transaction của hành động |
| `ensureWeekly`, `weeklyView` (`apps/api/src/modules/quest/quest-weekly.ts`) | Chọn bộ tuần và dựng bảng Chuyên Cần dưới khóa người chơi |

**Web**
| Có sẵn | Dùng khi |
|---|---|
| `api()`, `ApiError` (`lib/api.ts`) | Gọi REST (tự làm mới phiên, thử lại) |
| `createRealtimeClient` (`lib/realtime.ts`) | Socket.IO: phố, chat, minigame |
| `CardTable` (`components/minigame/CardTable.tsx`) | Bố cục ghế và hiệu ứng chia, đánh bài dùng chung cho Tiến Lên, Tá Lả và Sâm Lốc |
| `Sheet`, `GamePanel`, `AlertDialog`, `TabBar`, `ItemCard`… (`components/ui.tsx`) | Khung bảng/UI chuẩn. CSS của Sheet và vùng né HUD nằm trong `app/game-dialogs.css`. |
| `GameSelect` (`components/GameSelect.tsx`) | Ô chọn dùng chung. `app/game-select.css` định kiểu nút và danh sách theo panel hoặc Điện thoại. |
| `LoadingScreen` (`components/LoadingScreen.tsx`) | Màn chờ chuyển cảnh dùng chung (hỗ trợ `label`, `description`, `image`, `progress`, `tips`, `action`, `error`) |
| `usePurchaseConfirmation` | Hiện xác nhận trước giao dịch mua lớn từ bảng cửa hàng. |
| `usePanelAction` | Nút gọi API có busy/lỗi và callback kết quả tùy chọn để hiện thông báo từ biên nhận |
| `useEscape`, `useChargeLeft`, `useFarm`, `useBadges`, `useGuidance`, `useCity` (`hooks/`) | Esc đóng bảng; đếm giờ sạc xe; state vườn; chấm đỏ HUD; tân thủ/cốt truyện; kết nối phố |
| `DishProgress` (`components/`) | Bậc, mức giảm và tiến độ món dùng chung cho Bếp và Sổ khám phá. API tính theo `CollectionEntry.count` qua `dishMastery` trong `game-config/src/cooking.ts`. [Kết quả mô phỏng](../handoff/gameplay/dish-mastery/README.md) |
| `useFarmKitchen` (`hooks/`) | Lấy trạng thái lò cho nhãn 3D khi về vườn nhà hoặc đóng bảng Bếp |
| `components/notifications/`, `public/sw.js` | Feed và cài đặt thông báo trong HUD. Service worker hiển thị Web Push và mở `/play`. `StaticAssetsWorker` đăng ký worker ở production. Nâng phiên bản `STATIC_CACHE` khi phát hành asset công khai có URL giữ nguyên. |
| `components/notifications/NotificationFeedPanel.tsx` | Đọc Announcement đang hiệu lực từ `GET /v1/ops/status` khi người chơi mở bảng bằng nút chuông. |
| `components/play/MobileWalkControls.tsx`, `hooks/use-touch-controls.ts` | Nhận thao tác trên canvas và đổi giữa joystick đi bộ với cụm lái theo trạng thái lên xe. |
| `components/hud-drag.ts` | Lưu vị trí bản đồ nhỏ, chat và tên đường theo máy khi màn hình rộng hơn 600 px. |
| `hooks/use-compact-hud.ts`, `app/hud-responsive.css` | Media query chung cho bố cục HUD mobile, minimap và thời lượng thông báo trong `components/play/PlayToast.tsx`. |
| `components/PhonePanel.tsx`, `components/play/PlayPhone.tsx`, `components/play/HudChat.tsx` | Màn hình Điện thoại dùng lại các panel HUD trên mobile. Chat khu vực dùng chung giữa HUD desktop và app Chat. |
| `components/play/MobileContextAction.tsx`, `game-client/src/hooks/use-context-interaction.ts` | Hiện hành động trong tầm gần nhất từ bridge và kiểm tra lại mục tiêu lúc chạm. |
| `usePlayProfile` (`hooks/use-play-profile.ts`) | Khôi phục phiên và đồng bộ hồ sơ, ví, xe, nhà và thú cưng cho `/play` |
| `ItemIcon`, `icons.tsx`, `svgIcons.tsx` | Icon đồ vật/HUD |

**Game client**: `useDispose` (bắt buộc cho geometry/material tự tạo), `usePlayerPos`, `usePlayerVehicle` (xe đang lái, hướng và vận tốc cho giao thông Hà Nội), `useClipPlayback`, `buildToolGroup` (`tools.tsx`), `createGameBridge`.

- `game-client/src/SceneWarmup.tsx` quản lý biên dịch và khung hình chuẩn bị trước khi tắt màn chờ. `hanoi/geometry-resource.ts` giữ một kết quả worker phố có giới hạn bộ nhớ trong phiên; `hooks/use-city-preload.ts` chuẩn bị dữ liệu khi vườn ổn định và máy không bật tiết kiệm dữ liệu.
- `hooks/use-city-surface-pixels.ts` chờ worker dựng pixel mặt đường, các kiểu lát nền và phong hóa tường trước khi gắn các lớp dùng chúng. `farm/FarmMount.tsx` chia nhóm nhà, NPC, người chơi qua các khung hình; `warm-render-budget.ts` chia lượt vẽ đầu theo ngân sách và biến thể ánh sáng/pass. `retain-pipelines.ts` giữ pipeline WebGPU qua các lần đổi khu.
- `hanoi/sidewalk-plan.ts` giữ bộ lập vị trí vật dụng vỉa hè thuần dữ liệu; `city-detail-plan.ts` ghép với bố trí cây và khoảng trống ghế đá để chạy trong `scene-geometry.worker.ts`. `hooks/use-city-detail-plan.ts` giữ kết quả theo bản đồ. `perimeter-trees.ts` chia sẻ vị trí cây vòng ngoài. `HanoiDetails.tsx` gắn từng lớp cửa hàng, đạo cụ, biển chữ, cây rồi mới báo cảnh sẵn sàng.
- `preparation-frame.ts` cho bước chuẩn bị chạy tiếp khi rAF ngừng: khung kế tiếp hoặc timeout, dùng MessageChannel khi tab ẩn. `canvas-resize-observer.ts` cho R3F đo kích thước ban đầu khi ResizeObserver chưa báo vì trang chưa vẽ. Khung vẽ ấm vẫn chờ trang hiện và renderer vẽ thật.
- `hooks/use-city-walk-ready.ts` khởi tạo lần lượt cache cột đèn, mặt phố và collider trước khi gắn detail để phép kiểm tra ghế không gộp cả khởi tạo chỉ mục vào task dựng đạo cụ.
- `WeatherRain.tsx` vẽ vệt mưa và nước bắn tại điểm chạm. `hanoi/HanoiLandmarks.tsx` gắn material TSL từ `hanoi/lake.ts` vào node `Aerated water` của đài phun Đông Kinh Nghĩa Thục.
- `hanoi/skyline.ts` dựng và đóng gói nhà, đèn và tán cây nền xa trong worker chi tiết phố. `HanoiSkyline.tsx` khôi phục hình học hoặc dựng tại chỗ khi worker lỗi. Chạy `scripts/hanoi-skyline.py` với tile gốc để tạo lại `hanoi/skyline.generated.ts`. `facade-retail.ts` chọn cạnh hướng ra phố và dựng cửa hiệu. `landmark-lighting.ts` bổ sung chi tiết trên GLB theo hệ trục cục bộ. Xem [bảng đối chiếu Hà Nội](hanoi-2026.md).
- `hanoi/nha-ong-weather.ts` dựng và giữ pixel phong hóa nhà ống, dùng chung giữa worker và material; dữ liệu hình học nhà vẫn ở `nha-ong.ts`.
- `avatar/asset-progress.ts` nghe ProgressEvent của GLTFLoader để báo byte tải nhân vật mà không tải lại hay giữ thêm bản sao GLB.
- `hooks/use-precompiled.ts` chuẩn bị cả buffer của các mesh dùng chung shader, giữ tập đèn đang bật và theo dõi promise compile để màn chờ không kết thúc khi còn việc dùng tài nguyên của cảnh.
- `hanoi/HanoiAmbient.tsx` và `hanoi/NpcRideDrivers.tsx` chờ `usePrecompiled` trước khi hiện và cập nhật instance, kể cả khi mô hình thay thế được nạp muộn. Bước chuẩn bị WebGL còn bao gồm sprite, đường và điểm trong góc nhìn.
- `Post` và `HangHanhPost` sở hữu và huỷ từng ScenePass/AO/RTT/Bloom; `RenderPipeline.dispose()` chỉ huỷ quad. Cleanup dùng `useDispose` và đợi `waitForSceneCompiles` để không huỷ target mà shader còn đang dùng. WebGL chuẩn bị cả pool instance bị ẩn bởi culling trước khi đi sang vùng khác.
- `game-client/src/audio/sfx.ts` cấp WebAudio dùng chung cho cảnh 3D và web qua `@avoria/game-client/audio`. `apps/web/src/components/settings/AudioSettings.tsx` chỉnh riêng nhạc, hiệu ứng, động cơ, âm báo chat và giọng nói. Âm chat trên máy chưa lưu mức riêng kế thừa mức hiệu ứng.
- `game-client/src/audio/output.ts` quản lý AudioContext, các bus âm lượng theo đường cong bình phương và bộ nén đầu ra. `samples.ts` phát hiệu ứng MP3, `background.ts` chuyển nhạc và tiếng nền bằng fade, phát nối tiếp radio trên bus music. `engine-worklet.ts` nạp `AudioWorkletProcessor` tổng hợp tiếng máy qua Blob URL, mỗi context một lần; `sfx.ts` dùng worklet khi đã nạp, giữ đường oscillator làm dự phòng và lọc dịu tiếng máy khi camera ở ghế lái. `apps/web/src/hooks/use-background-audio.ts` chọn âm thanh cho `/play` theo `game-config/src/audio.ts`; `components/play/VehicleRadio.tsx` điều khiển radio bằng phím O/nút HUD, nhớ kênh trong settings. Nhạc và ghi công nằm ở `public/mp3/radio/`.

**Domain/minigame**: `MinigameDefinition`, `seededRng`, `playToEnd` (test), `resolveEconomy`, `wagerPayout`, `rewardFor`.

## 5. Luồng một thao tác (ví dụ thu hoạch)

1. Cảnh gửi `openPlot` qua bridge. [play/page.tsx](../../apps/web/src/app/play/page.tsx) chọn ô và truyền callback cho giao diện luống.
2. [PlotPanel](../../apps/web/src/components/PlotPanel.tsx) gọi `act("harvest", …)`. Nếu có `onWalk`, trang chơi dùng `walkThen` và đợi `walkDone` trước khi gửi.
3. `onPatch` cập nhật tạm ô đất qua `useFarm.patchPlot`. Luống nhà gửi POST `v1/farming/harvest`. Khi giúp vườn khác, panel dùng `v1/farms/<username>/help`.
4. Với luống nhà, [module farming](../../apps/api/src/modules/farming/) kiểm tra yêu cầu và áp dụng luật domain. `repositories/prisma-farming.repository.ts` ghi thay đổi trong transaction.
5. `finally` gọi `onChanged` kể cả khi API báo lỗi. `refreshAll` đồng bộ vườn, hồ sơ, huy hiệu và lượt thăm từ server.

## 6. Quy ước đặt mã nguồn

| Loại mã | Vị trí |
| --- | --- |
| Thông số gameplay | `packages/game-config`, mỗi mảng một tệp |
| Hằng riêng một tệp | Đầu tệp, tên `SCREAMING_CASE` |
| Hằng dùng chung trong tính năng hoặc toàn ứng dụng | `<feature>/constants.ts` hoặc `src/constants/<topic>.ts` |
| Hook tách riêng hoặc export | `src/hooks/use-xxx.ts`, thêm thư mục theo tính năng khi có hơn 5 hook. Không đặt trong `components/` |
| Hook riêng một component | Cùng tệp, dưới component, không export |
| Hàm thuần dùng chung | `<feature>/utils.ts` hoặc `src/lib/<topic>.ts` |
| Kiểu dùng chung | `<feature>/types.ts` |
| Mã sinh tự động | `*.generated.ts`, ghi tên trình sinh ở đầu tệp và chỉ sửa qua trình sinh |

- Web và Admin đặt route trong `src/app/` để ghép giao diện, component trong `src/components/<feature>/`. Đặt hook, thư viện và hằng dùng chung ở cấp `src/`.
- API đặt module, controller, service trong `src/modules/<module>/`, thêm `dto/`, `repositories/`, `guards/` khi cần. Dùng `common/` cho phần dùng chung giữa các module.
- Realtime chia thư mục theo tính năng trong `src/`. Dùng `server.ts` để kết nối các phần.
- Game client đặt component, hằng và hàm thuần trong `src/<area>/`, hook trong `src/hooks/`. Export API công khai từ `src/index.ts`.
- Domain dùng `src/<module>/` khi một module có nhiều tệp.
- Component React dùng `PascalCase.tsx`, tệp TypeScript khác dùng `kebab-case.ts`. Giữ tên route theo Next.js.
- Comment tiếng Việt 1–2 dòng, giải thích lý do cho quy tắc khó thấy hoặc liên quan bảo mật. Ghi giới hạn bằng `// shortcut: <giới hạn>, <khi nào nâng cấp>`.

`packages/game-config/src/shop-income.ts` tính ký quỹ, quyết toán và sức chứa dùng chung với economy-sim. `SHOP_SITES` trong hanoi-world.ts giữ thứ tự lô đã lưu.

`apps/realtime/src/jobs/business.ts` phân lô theo tuần, quản lý quán, giữ tiền và quyết toán trong giao dịch ca nghề. Kiểm tra với `apps/realtime/test/business.db.spec.ts`.

[Chơi thử Dọn rác và Phát báo](../handoff/gameplay/outdoor-jobs/README.md) ghi lại giao diện và phản hồi của `JobTracker`, `use-city.ts` và `job-markers.tsx`.

`apps/web/src/components/play/BusinessPanel.tsx` dùng chung cho Trung tâm và điểm nhận ca. `packages/game-client/src/job-markers.tsx` nhận trạng thái biển quán từ Web. Ảnh kiểm tra và đặc tả ở [NGHE-09 · Chủ quán và nhân viên](../handoff/gameplay/nghe-09.md)

### Tủ đồ nhân vật

`packages/game-config/src/wardrobe/` chứa danh mục, quy tắc Blender và màu dùng chung cho Lab, API và realtime. Chạy `scripts/export-wardrobe.py` để sinh lại quy tắc. `apps/api/src/modules/character/` quản lý quyền sở hữu và ghi sổ. Migration `20261223180000_wardrobe` thêm JSONB nullable và bảng quyền sở hữu, không backfill. Triển khai migration trước ứng dụng. Khi quay lại bản cũ, giữ nguyên bảng và cột mới để bảo toàn giao dịch.
