# Review ngoài phố — animation nhân vật và ánh sáng ban đêm

Ngày: 2026-11-17. Người dùng xác nhận “mất hành động” là nhân vật không chạy animation/hành động, không phải thiếu nút tương tác cửa hàng.

Đây là kết quả đối chiếu Notion với source và hướng sửa cho Antigravity. Chưa sửa implementation, chưa playtest tái hiện từng tình huống, chưa xác nhận đạt Acceptance Criteria. Không tự thay status task trên Notion.

## 1. Hiện trạng và nguồn yêu cầu

- [28.1 — PD-17](https://app.notion.com/p/415c49753825819d9d7fe07558615340): 8 emote Thả tim, Vẫy tay, Ôm, Hôn gió, Cổ vũ, Ngồi, Cười, Buồn; phát trong AOI. Văn bản chưa quy định clip hoặc cách blend. Yêu cầu bổ sung trực tiếp của người dùng trong phiên này: nhân vật phải diễn hành động, không chỉ hiện biểu tượng.
- [Task 54](https://app.notion.com/p/416c49753825818ebd34eef18079d591): AC có 8 emote. Plan local hiện tập trung sprite/bubble và timer, chưa có mapping emote sang chuyển động cơ thể. Không coi việc hiện đủ 8 icon là bằng chứng animation đã hoàn tất.
- [28.6 — Bản đồ phố/NPC](https://app.notion.com/p/415c4975382581fcb0acea2991f6c26e): Xóm Chợ và Trung Tâm Bến Sen, NPC theo lịch; NPC không có mặt ngoài lịch không đồng nghĩa bị mất animation.
- [29 — Art Bible](https://app.notion.com/p/416c4975382581ceb5b2d6d37f3a31e0): lịch ánh sáng theo giờ thật Việt Nam; một hệ trời/nắng và hậu kỳ dùng chung. Ban đêm vẫn phải đọc được đường, nhân vật và POI.
- [Task 55](https://app.notion.com/p/416c4975382581bea3d5eb8d99db0257): shop/rest là hành vi gameplay riêng. Không tự biến emote Ngồi thành hồi thể lực hoặc giao dịch quán trà.

## 2. Vấn đề tìm thấy trong source

### R1 — Emote chưa điều khiển cơ thể của nhân vật local

**File:** `packages/game-client/src/player.tsx`, `avatar.tsx`, `speechBubble.tsx`.

`playEmote` chỉ cập nhật `emote` và timer rồi truyền cho `OverheadBubble`. Biến chọn clip `act` chỉ xét riding, moving, running và `oneShot`; không xét emote. Vì vậy nhận sự kiện thành công vẫn chỉ xuất hiện icon, cơ thể tiếp tục idle/walk.

GLB được khai báo 11 clip: idle, walk, run, waving, jumping, digging, planting, watering, pick_fruit, nho_co, hai_khe. Chỉ `waving` khớp trực tiếp một emote. Không gán jumping cho mọi emote hoặc giả vờ các clip ôm/ngồi/cười đã tồn tại.

### R2 — Người xem dùng renderer khác và cũng không có animation emote

**File:** `packages/game-client/src/RemotePlayers.tsx`, `character.tsx`.

Người chơi local dùng `Avatar` GLB; người chơi remote gần dùng `Character` procedural. `RemoteAvatar` chỉ truyền action idle/walk; emote truyền riêng cho bubble. Chỉ sửa clip của local sẽ khiến người gửi thấy diễn nhưng người khác vẫn thấy đứng yên.

Nếu chuyển remote sang GLB, phải clone skeleton cho từng instance và có AnimationMixer riêng. `Avatar` hiện dùng trực tiếp scene cache của `useGLTF`; không mount cùng scene đó cho nhiều người vì Object3D chỉ có một parent, đồng thời dễ dùng chung pose/material ngoài ý muốn. Giữ giới hạn LOD hiện có.

### R3 — Không chạy nhanh ở phố là giới hạn hiện hữu, không chỉ lỗi clip

**File:** `packages/game-config/src/world.ts`, `packages/game-client/src/player.tsx`.

Config ghi rõ runSpeed dùng trong vườn; ngoài phố server còn kẹp walkSpeed. Client dùng `CITY_SPEED = walkSpeed * 0.9` và chỉ cập nhật running khi `!city`. Không bật Shift chạy nhanh chỉ bằng frontend: sẽ lệch server validation và có thể bị kéo ngược vị trí.

Walk vẫn được chọn từ `moving` trong source. Chưa có bằng chứng runtime cho kết luận mọi animation đi bộ bị hỏng. Phải tái hiện riêng idle/walk và emote trước khi sửa mixer hoặc asset. Nếu muốn cho chạy thật ngoài phố, cần mở phạm vi riêng cho movement contract, validation server và test; không lén thay tốc độ trong lượt sửa presentation này.

### R4 — Đèn đường chỉ trông sáng, chưa chiếu sáng vật thể

**File:** `packages/game-client/src/cityBuildings.tsx`, `city.tsx`, `world.tsx`, `GameCanvas.tsx`.

`CityStatic` vẽ bulb emissive, biển hiệu emissive và các plane additive glow trên đường, nhưng không có pointLight/spotLight. Emissive không tự phát ánh sáng sang vật thể khác. Ban đêm chỉ còn moon directional intensity 0.45 và hemisphere intensity 0.22 với màu sky tối; nhân vật, mặt tiền và đường thiếu ánh sáng cục bộ.

Farm có `Lamps`, city không mount hệ đèn đó. Tăng độ sáng texture bóng đèn hoặc opacity glow sẽ không giải quyết gốc lỗi chiếu sáng.

## 3. Cách xử lý đề nghị

### A. Animation — làm đủ cả hai phía

1. Tái hiện bằng hai client: một người phát emote, một người đứng gần quan sát. Kiểm tra idle/walk độc lập để tránh gộp lỗi movement với lỗi emote.
2. Lập mapping đầy đủ 8 code từ `packages/game-config/src/chat.ts` tới motion phù hợp. Dùng `waving` hiện có cho wave. Các motion còn thiếu cần clip retarget vào rig hiện tại hoặc pose procedural có kiểm tra; ghi rõ lựa chọn và asset còn thiếu, không đổi tên/code protocol.
3. Dùng chung quy tắc chuyển trạng thái cho local/remote: nhận emote mới thay emote cũ; clip một lần kết thúc về locomotion; đi/chạy/đạp xe ưu tiên locomotion để không vừa trượt đường vừa ngồi. Giữ nguyên cooldown và quyền broadcast phía server.
4. Không dùng boolean kiểu “code vẫn là wave” làm trigger duy nhất: hai sự kiện wave liên tiếp phải có token/sequence để replay. Remote object đang được mutate tại chỗ; cần bảo đảm đổi riding/action được render lại hoặc đọc bằng ref đúng cách.
5. Nếu giữ hai renderer, cả GLB và procedural đều phải thực hiện được motion tương đương. Nếu thống nhất GLB, clone skeleton/mixer và quản lý tài nguyên đúng ownership; không dispose GLTF cache chung khi một người despawn.
6. Emote Ngồi chỉ là biểu cảm. Rest ở quán trà/công viên vẫn phải đi qua flow và validation hiện có; không tự cộng thể lực hoặc tạo trạng thái chiếm ghế.
7. Hủy action/timer khi rời phố, đổi zone theo scope hiện hành, despawn, disconnect và unmount; khôi phục pose đúng, không để tay/chân kẹt sau emote.

### B. Ánh sáng — giữ đêm, bổ sung ánh sáng thực tế

1. Giữ `vnHour`, hệ trời/nắng và hậu kỳ chung; không ép phố thành 12 giờ trưa và không thêm một hệ sun riêng.
2. Thêm nguồn sáng ấm thực sự tại đầu đèn/đèn mặt tiền, dùng cùng `lampLevel(night)` với bulb/glow để bật/tắt đồng bộ. Lấy vị trí từ config/build output đang có, tránh sao chép tọa độ không khớp model.
3. Chỉ duy trì một số nguồn sáng gần camera/người chơi theo budget đã đo; không bật shadow cho toàn bộ đèn hoặc tạo hàng chục dynamic lights cho cả map. Tái sử dụng slot để tránh đổi số light gây shader compilation liên tục khi đi đường.
4. Kiểm tra riêng ngõ cổng spawn, sân NPC và các khoảng cách giữa cột đèn: config đèn hiện chủ yếu nằm dọc hai đường lớn; chỉ bật đèn đại lộ có thể vẫn để cổng tối.
5. Chỉ cân lại moon/hemisphere dùng chung nếu kiểm chứng cho thấy vẫn thiếu fill; kiểm tra lại farm vì thay `lightAt` ảnh hưởng cả hai cảnh. Không dùng ambient trắng mạnh che hết cảm giác ban đêm.

## 4. Tiêu chí kiểm tra trước khi bàn giao

- [ ] Hai client nhìn thấy chuyển động cơ thể phù hợp cho đủ 8 emote, không chỉ icon.
- [ ] Wave hai lần liên tiếp vẫn diễn lại; emote mới thay emote cũ; kết thúc về idle/walk đúng trạng thái.
- [ ] Di chuyển lúc emote, đi xe lúc emote, đổi zone/rời phố, despawn/reconnect không để pose hoặc bubble cũ kẹt lại.
- [ ] Hai người dùng cùng model không giành scene, dùng chung pose hay biến mất.
- [ ] Idle/walk không bị mất sau khi chuyển vườn → phố → vườn; tốc độ phố vẫn khớp server.
- [ ] Chụp cùng camera tại 12:00, 18:30, 21:00 và 00:00; ghi rõ giờ override trong môi trường QA, không thay giờ production.
- [ ] Kiểm tra cổng spawn, đường lớn, đường Bắc, NPC và Bến Sen: ban đêm đọc được nhân vật/mặt đường, không cháy biển hiệu; ban ngày đèn tắt.
- [ ] Kiểm tra WebGPU/WebGL2 fallback và ít nhất mức Thấp/Cao; ghi FPS/frame time, số dynamic lights và draw calls trước/sau.
- [ ] Chạy typecheck/build packages game-client và apps/web; chạy test state transition/cleanup và test liên quan thực sự. Script `@avoria/game-client test` hiện là no-op, không dùng exit 0 của script đó làm bằng chứng test animation đã pass.

Không cần migration hoặc đổi economy cho sửa presentation này. Nếu triển khai thay đổi movement/rest thực sự thì phải làm rõ phạm vi và đồng bộ Notion 27 theo AGENTS.md trước khi đánh dấu Done.

## 5. Cập nhật triển khai lúc 21:54 cùng ngày

Sau ảnh người dùng xác nhận phố vẫn tối, đã sửa một phần trực tiếp:

- `world.tsx`: tách màu hemisphere khỏi màu nền trời tối, tăng night fill/moon; giữ lịch giờ VN và ánh sáng chung. `GameCanvas.tsx` gắn background thực cho renderer, tránh nền đen khi Sky ẩn ban đêm.
- `cityBuildings.tsx`, `city-lighting.ts`: 6 slot point light không shadow, chọn các đầu đèn gần người chơi, cập nhật 4 lần/giây; không bật đèn thật cho toàn map.
- `player.tsx`: nối wave với clip waving; replay bằng nonce, locomotion được ưu tiên, clearChatVisuals/emote khác hủy wave. `character.tsx` và `RemotePlayers.tsx`: thêm wave procedural cho renderer remote và fallback.
- Đã chụp cảnh phố thực tế lúc khoảng 21:52: thấy rõ nhân vật, mặt đường, nhà và pool đèn. Đã thấy farm khi người dùng chuyển cảnh; chưa thực hiện bộ so sánh cùng camera/ngày/đêm hoặc kiểm tra WebGL fallback.
- Đã chạy `pnpm --filter @avoria/game-client build`, `pnpm --filter @avoria/web typecheck`, `pnpm --filter @avoria/web build`: pass. `pnpm exec vitest run packages/game-client/test`: 3 file / 5 test pass; bao gồm giới hạn/chọn đèn gần, arm proportions và bubble wrapping. Các test này không thay thế playtest animation.

**Còn thiếu:** 7 emote khác vẫn chưa có animation cơ thể; chưa xác nhận wave qua hai client và toàn bộ lifecycle bằng playtest. Không đánh dấu cả Task 54 hoặc handoff này Done. Các mục 1–4 phía trên ghi nhận hiện trạng trước bản sửa nhỏ này; dùng mục 5 để phân biệt phần đã thay đổi với việc còn phải làm.

## 6. Cập nhật sau khi người dùng làm rõ “hành động chạy”

Người dùng đang yêu cầu động tác chạy locomotion, không phải chỉ emote; đồng thời ảnh cho thấy chân chìm trong mặt đường. Đã sửa tiếp:

- `player.tsx`: Shift + WASD/mũi tên chọn run cả ở phố, dùng runSpeed đã có trong config; giữ margin 10% ngoài phố và timeScale tương ứng. Thả Shift trở lại walk.
- `apps/realtime/src/server.ts`: kiểm runSpeed khi đi bộ; chỉ dùng bicycleSpeed khi riding và có quyền xe đạp. Không mở trần xe đạp cho người chưa mua. Test bổ sung xác nhận chạy không bị correction, riding giả vẫn false, vượt tốc vẫn bị correction.
- `city-surface.ts`: lấy độ cao mặt đường/vỉa hè/công viên/quảng trường/cầu gỗ cho rendering. Nhân vật local, remote và NPC dùng độ cao bề mặt; tọa độ mạng 2D giữ nguyên. Trước đó road/sidewalk cao 0,14/0,12 m nhưng người luôn ở y=0.
- `RemotePlayers.tsx`: suy ra locomotion từ các gói vị trí, nội suy được tốc độ chạy; cập nhật state riding khi object remote đổi tại chỗ.
- Đồng bộ mục 11 trên Notion 27: Shift để chạy trong vườn và ngoài phố, thông số runSpeed hiện hữu và biên an toàn mạng. Không đổi trạng thái task/ADR.

Đã chạy: build game-client, typecheck realtime, typecheck/build web; Vitest gateway + toàn bộ `packages/game-client/test`: **5 file / 26 test pass**. Đã xem trong browser thật: nhân vật diễn clip run khi Shift+W; ảnh sau khi dừng thấy đầy đủ bàn chân trên mặt đường. Chưa playtest hai client hoặc toàn bộ bề mặt bằng camera cố định.

## 7. Thử mặt tiền mới và tạm ẩn cây phố theo yêu cầu PO

- `CITY_SCENERY.treesEnabled = false` trong game-config: tạm ẩn cây phố và collider tương ứng, gồm cây riêng bên quán trà; giữ toàn bộ CITY_TREES để thay model/bật lại. Không thay cây nông trại. Realtime đã watch và restart với config mới.
- Mặt tiền mẫu: Tiệm Tiện Lợi, Trạm Thu Mua và một đoạn nhà đối diện gần ngõ cổng (các lô y=86, x từ 180 đến 220). Thay mảng cửa đen bằng shell có chiều sâu, cửa chia ô/tay nắm, ô trưng bày có kệ và ô cửa tầng trên sáng ấm. Các mặt tiền khác giữ bản cũ để so sánh.
- Giảm streetlight intensity 180 xuống 95; không thêm dynamic light slot. Các ô cửa mẫu dùng emissive nhẹ theo cùng lampLevel.
- Cao độ sidewalk/road/marking dùng chung lần lượt 0,18/0,04/0,045 m; tạo sidewalk bằng cách trừ lòng đường, không cho slab vỉa hè cao phủ lên giao lộ. Giữ logic đặt chân đồng bộ. Thêm ron gạch ở đoạn vỉa hè mẫu.
- Tests world và gateway chuyển case vật cản mỏng từ cây đã ẩn sang cột đèn còn hiện; thêm test cây ẩn không chặn đường và sidewalk không phủ road.
- Đã chạy build game-config, game-client, web và typecheck realtime. Vitest world + game-client: 18 pass; gateway: 19 pass (tổng 37). Đã xem ảnh thật hai góc ban đêm, thấy cây biến mất, cửa/ron gạch mới và Trạm Thu Mua có quầy trưng bày. Chưa đánh giá đầy đủ daylight, WebGL fallback hoặc GPU frame time.
- Đã đồng bộ ghi chú cây tạm ẩn vào mục 11 Notion 27. Đây là bản mẫu chờ PO xem, chưa nhân rộng mặt tiền toàn phố hoặc đánh dấu task Done.

## 8. Checkpoint vị trí phố

Theo câu hỏi PO về vị trí bị mất, đã xác nhận code có checkpoint PostgreSQL và DB thật có bản ghi. Không thay policy điểm xuất hiện: vào phố đọc checkpoint hợp lệ, lần đầu/điểm không hợp lệ mới về cổng; mở mới/F5 trang play hiện vẫn bắt đầu ở farm.

Lỗi tìm thấy và sửa trong `apps/realtime/src/server.ts`, `index.ts`:

- Lưu checkpoint từng player được serialize, chụp tọa độ trước khi socket state bị xóa. Join chờ lần lưu còn chạy, tránh thoát/vào nhanh đọc bản cũ.
- Lỗi đọc checkpoint trả CHECKPOINT_UNAVAILABLE; không giả lỗi DB thành chưa có bản ghi rồi spawn về cổng.
- SIGTERM/SIGINT chốt vị trí các socket đang online, đóng Socket.IO, chờ các lần lưu do disconnect rồi ngắt DB. Deadline shutdown 8 giây, lỗi được log và exit 1. Hard kill/mất điện vẫn chỉ bảo đảm checkpoint trước đó; không ghi DB mỗi tick.
- Gateway tests bổ sung tái hiện save chậm + rejoin ngay, flush trước 60 giây và lỗi đọc DB. `pnpm exec vitest run apps/realtime/test/gateway.spec.ts`: 22 pass; realtime typecheck/build pass. Chưa kiểm chứng shutdown với một người chơi đang nối trong runtime Windows vì browser lúc kiểm tra đã ở farm; không coi unit/integration tests là bằng chứng hard kill giữ được vị trí.
