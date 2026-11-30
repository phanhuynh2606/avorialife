# Khu Trò Chơi — Wave 1 (10 game) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement your assigned task. Steps use checkbox (`- [ ]`) syntax. Read root `AGENTS.md` first. Every gameplay number goes in `packages/game-config` (no magic numbers). Code comments: Vietnamese, 1–2 lines, explain *why*. Commit messages in Vietnamese, prefix `feat(trò chơi):` / `fix(trò chơi):`, no `Co-Authored-By`/AI trailer.

**Goal:** Người chơi tới Công Viên Bến Sen hoặc Khu Trò Chơi Anh Phúc, mở bàn/vào bàn, chơi 10 mini-game với người thật hoặc bot, có thể chơi bằng Xu (thưởng hoặc cược có rào chắn) — mọi game, chế độ kinh tế, nơi đặt đều bật/tắt bằng config.

**Architecture:** Mỗi game là 1 plugin thuần (không DOM/IO) trong `packages/domain/src/minigame/games/` theo hợp đồng `MinigameDefinition` (học `DEF` của BGVN). `apps/realtime` giữ bàn chơi trong bộ nhớ (`MinigameHub`), điều phối lượt/bot/AFK và phát `view` đã lọc theo từng ghế. Xu đi qua `applyLedger` trong transaction Postgres; config domain `minigame` publish/version như các domain khác.

**Tech Stack:** TypeScript strict, zod, Socket.IO 4, Prisma/Postgres, Vitest, Next.js/React (panel 2D), R3F (bàn Tỷ Phú 3D).

**Spec:** Notion "Đối chiếu & Reverse Engineering: Board Game Vui → Khu Trò Chơi Avoria Life" (https://app.notion.com/p/41fc49753825811f8ebaff3e9ecd28d6) mục 2.2, 4, 5.1–5.4, 5.7 + các quyết định PO trong phiên 2026-11-22 (ghi lại ở "Quyết định đã chốt" dưới đây).

## Quyết định đã chốt (PO 2026-11-22)

> Sổ luật từng game (web gốc vs ngoài đời + quyết định PO): Notion "GameBoard — Khu Trò Chơi" https://app.notion.com/p/421c49753825819896b0d5c4294acce9 (mỗi game 1 trang con) — **làm/đổi luật game nào thì cập nhật trang game đó trong cùng việc.**

- Wave 1 = 10 game: `caro`, `oanquan`, `cotuong`, `covua`, `cothu`, `bantau`, `cangua`, `tienlen`, `baucua`, `typhu`.
- Nơi chơi theo `venues` trong config: game chơi được ngoài trời có `cong_vien`; mọi game có `khu_tro_choi`. Ngoài trời: caro, oanquan, cotuong, covua, cothu, tienlen, baucua. Trong nhà only: bantau, cangua, typhu.
- Kinh tế 4 chế độ: `free_chips`, `xu_reward`, `xu_wager` làm ở Wave 1; `ticket` chỉ có chỗ trong schema (chưa làm).
- **Bàn có Bot từ đầu ván ⇒ luôn `free_chips` (0 Xu cược, 0 Xu thưởng).** Chỉ bàn 100% người thật mới có Xu. Ngoại lệ: người rớt mạng giữa ván Xu ≥3 người thì bot đánh thay bằng phần cược của họ (không hoàn).
- `typhu` = "Cờ Tỷ Phú Phố Avoria": luật cổ điển như bản giấy là mặc định (preset `co_dien`, thêm `maxRounds: 40` cho bàn online), preset `vui_nhanh` lấy biến thể BGVN/ZingPlay (đất thế chấp vẫn giữ chủ cũ, chỉ không thu thuê — `mortgagedAsVacant: false`). Tên ô/thẻ theo Avoria, KHÔNG dùng tên/thẻ/hình của Monopoly. Bàn 3D trong Khu Trò Chơi.
- Chọn luật (PO 23/11, Notion 5.8): Wave 1 dùng **Preset**. Bàn Chơi vui chọn Preset + chỉnh `tweaks` trong danh sách config (số vòng, cỡ bàn, về heo); bàn Thưởng/Cược Xu chỉ dùng Preset `xu: true`, hiện nhãn luật ngoài sảnh. Toggle luật lẻ kiểu BGVN để Wave 2 (chỉ `free_chips`).
- Cờ Cá Ngựa (PO 23/11): Preset `truyen_thong` (mặc định) = `dice: 1` (ra 6 mới xuất quân) + `homeRule: 'vn'` (dừng đúng cửa, ra đúng số lên từng bậc) + `dblUp: true`, `fun: false`; Preset `vui_nhon` = `dice: 2` + `homeRule: 'thru'` + `fun: true` (ô an toàn + cổng +14). Bàn Chơi vui cho chỉnh `tweaks`: `dice` (1/2), `exit1` (6 / 1-6), `homeRule` để hợp luật từng vùng; bàn Xu chỉ dùng Preset. Luật chi tiết: Notion BGVN mục 4 #16.
- Tỷ Phú bàn cược: chặn giao dịch lệch giá quá 30% (`wagerOpts.tradeMaxSkew`), PO 23/11.
- Không chép tên/hình game thương mại; luật dân gian/cổ điển thì được.

## Tiến độ (cập nhật 2026-11-23)

Nhánh `trochoi-claude` (worktree `D:/Project/game/avorialife-t13`), chưa merge vào `main`. Test: game-config 120, domain 191, realtime 47 (+6 DB test chạy riêng `RUN_DB_TESTS`), web typecheck sạch.

| Task | Trạng thái | Ghi chú |
|---|---|---|
| 1 Config `minigame` | ✅ | + `presets`/`defaultPreset`/`tweaks`/`wagerOpts`, `resolveTableRules` |
| 2 Hợp đồng engine + contracts | ✅ | `TableView.actors`, `TableSummary.rules`, `LobbyAck` có preset/tweaks/stakes |
| 3 MinigameHub | ✅ | Codex; nhận `preset`/`tweaks`, chốt luật lúc mở bàn |
| 4 Caro | ✅ | Codex; Preset Chặn 2 đầu / Tự do, tweak cỡ bàn |
| 5 Ô Ăn Quan | ✅ | Codex; Preset Chuẩn / Cấm ăn quan non |
| 6 Cờ Tướng | ✅ | |
| 7 Cờ Vua | ✅ | perft 20/400/8902, Kiwipete 48/2039 |
| 8 Cờ Thú | ✅ | Codex |
| 9 Bắn Tàu | ✅ | Codex |
| 10 Cờ Cá Ngựa | ⬜ | chưa làm (Preset Truyền thống / Vui nhộn) |
| 11 Tiến Lên | ✅ | thiếu: tới trắng mới 4/7 trường hợp, chưa có thối hàng; bot 3 mức (chưa Monte Carlo) |
| 12 Bầu Cua | ⬜ | chưa làm |
| 13 Kinh tế Xu | ✅ | ví nối vào hub, hoàn cược khi khởi động; DB test 6/6 |
| 14 Tỷ Phú (luật + bot + HUD 2D) | 🟡 | xong cổ điển 40 vòng, Nhanh kiểu Việt (xây 1–4 nhà, Landmark, mua lại ×2 kèm nhà), thắng 1 cạnh không tính thế chấp, chặn giao dịch lệch ở bàn cược. **Còn lệch plan:** `vui_nhanh` vẫn bật đấu giá (plan: `auction:false`); mua lại chưa loại bến xe/công ty; du lịch chưa cấm bay tới Vào Tù/Bãi Đỗ; chưa có `tradeImpact`, chưa có preview `autoPayDebt`; HUD chưa có form đề nghị giao dịch |
| 15 Panel web | 🟡 | xong sảnh/mở bàn/bàn chơi/CSS, nối Anh Phúc + nút "Chơi cờ bàn đá"; **chưa chạy thử trên trình duyệt** |
| 16 Tỷ Phú 3D | ⬜ | PO: làm sau, 2D trước |
| 17 Tích hợp + wiki | ⬜ | chưa phát `minigame_play`, chưa publish config lên DB dev, chưa cập nhật Notion 27 |

## Việc còn lại (bàn giao — làm theo thứ tự)

Bắt đầu (code đã merge vào `main` ở d0b77b6, nhánh `trochoi-claude` đã xoá): `git pull` main, `pnpm install`, copy `.env` vào gốc + `packages/database/.env` + `apps/realtime/.env` (gitignore). **Máy mới/DB khác:** chạy `pnpm --filter @avoria/database exec prisma migrate deploy` (cần 2 migration mới: `20261122100000_character_presets`, `20261122230000_minigame_economy`) rồi `prisma generate`, build `pnpm run build`. Muốn test Khu Trò Chơi cần nhân vật Lv ≥ 10 (công viên thì không). Trước khi code mỗi việc: đọc file liên quan, chạy test tương ứng; commit tiếng Việt `feat/fix(trò chơi): …`, không `Co-Authored-By`; không push khi chưa được bảo.

Trạng thái bảng Tiến độ phía trên ghi "Nhánh `trochoi-claude`…" là lúc viết; nay mọi thứ đã ở `main`.

**A. Sửa lệch plan của Tỷ Phú** (`packages/domain/src/minigame/games/typhu.ts`, `packages/game-config/src/minigame-typhu.ts`, test `packages/domain/test/minigame/typhu.spec.ts`)
- [x] A1. `TYPHU_PRESETS.vui_nhanh.opts` thêm `auction: false` (từ chối mua thì bỏ qua, không đấu giá). Test: vui_nhanh `decline` ⇒ phase không phải `auction`.
- [x] A2. `buyback` chỉ áp dụng ô `street` (loại `station`/`utility`) và không áp dụng ô Landmark (đã có). Test: dừng ở bến xe của người khác ⇒ `buyback` bị từ chối.
- [x] A3. Du lịch (`travel{to}`): cấm bay tới ô `goToJail` và `parking`; ô đích do thẻ đẩy tới không kích hoạt du lịch tiếp. Test: `travel` tới ô 30 bị từ chối.
- [x] A4. `tradeImpact` trong view khi có `phase.t === "trade"`: cờ cho biết kèo giúp bên nào gom đủ bộ màu hoặc thắng độc quyền ngay. HUD `boards/typhu.tsx` hiện cảnh báo ⚠️.
- [x] A5. Preview `autoPayDebt`: hàm thuần `planAutoRaise(state, seat, need)` trả danh sách món sẽ bán/thế chấp; `autoRaise` dùng lại; view pha `debt` kèm preview, HUD hiện trước khi bấm.
- [x] A6. HUD: form **đề nghị giao dịch** (chọn ghế, chọn đất mình/đất họ không có nhà, tiền đưa/nhận, thẻ ra tù) gửi `{type:"trade", to, give, get}`.

**B. Game còn thiếu**
- [x] B1. Task 10 Cờ Cá Ngựa — `games/cangua.ts` + test + `boards/cangua.tsx`; opts đã có sẵn trong config (`fun, dice, moveMode, exit2, exit1, noJump, homeRule, dblUp, dblHalf, winRule, triple, playOn`). Thêm `presets`: `truyen_thong` (`dice:1`, `fun:false`, `homeRule:'vn'`, `dblUp:true`) / `vui_nhon` (`dice:2`, `fun:true`, `homeRule:'thru'`: ô an toàn + cổng dịch chuyển +14), `tweaks`: `dice`, `exit1`, `homeRule`, `defaultPreset: "truyen_thong"`. Parse toàn bộ opts bằng zod trong `parseOpts` — **không import `MINIGAME_CONFIG` trong file game**. Đăng ký `registry.ts`, `boards/index.ts`, bật `enabled`.
- [x] B2. Task 12 Bầu Cua — `games/baucua.ts` + test + `boards/baucua.tsx` theo bảng Task 12 (chip ảo trong ván, opts riêng: `startChips: 100`, mệnh giá `[5,10,20,50]`, `rounds: 10`, cháy túi cứu trợ 20 — theo Notion mục 4 #13). Cùng quy tắc parseOpts/đăng ký/bật như B1.
- [x] B3. Tiến Lên: thêm 3 trường hợp tới trắng còn thiếu (đối chiếu BGVN `toiTrang` 7 trường hợp) + `thoiHang` (thối heo/hàng tính vào `result.ranks`/điểm phạt). Test từng trường hợp.

**C. Chạy thử thật (Task 15 bước 4)**
- [ ] C1. Chạy api + realtime + web của nhánh này (Postgres/Redis dev). Ra Công Viên, bấm "🎲 Chơi cờ bàn đá", mở bàn Caro + Bot, đánh hết ván; ở Khu Trò Chơi (cần Lv ≥ 10) mở bàn Tỷ Phú 2 Bot, chơi vài lượt. Chụp màn hình, sửa CSS/lỗi gặp phải. Kiểm: nhãn luật ngoài sảnh, tải lại trang khi đang ngồi bàn thì panel tự mở lại, rời bàn quay về sảnh.
- [ ] C2. Thử 2 tài khoản thật cùng bàn `xu_reward` và `xu_wager` (khác IP hoặc tắt `blockSameIp` trên DB dev): xác nhận Xu trừ/cộng đúng trong ledger, bàn có Bot thì không có Xu.

**D. Task 17 — tích hợp**
- [x] D1. Hub phát `minigame_play` khi ván kết thúc cho từng người thật ⇒ Tâm trạng `needs.mood.sources.minigame_play` + nhiệm vụ `d_minigame` (`enabled: true`). Tìm use case quest/needs hiện có trong `apps/api` để gọi (Redis pub/sub hoặc gọi trực tiếp DB use case).
- [x] D2. (minigame v2, quest v6 trên DB dev 23/11) Publish config `minigame` bản mới lên DB dev (API chỉ seed v1 cho domain chưa có; DB dev đã có v1 cũ với mọi game `enabled:false`) qua admin/API publish.
- [x] D3. Cập nhật Notion trang 27 (Cẩm Nang): Khu Trò Chơi, 10 game + luật Preset, 3 chế độ Xu và rào chắn (cấp 5, lãi 3.000/ngày, 3 ván/cặp/ngày, cùng IP, phí 5%), bàn có Bot không có Xu, xúc xắc/xáo bài dùng `crypto.randomInt` + Fisher–Yates.
- [x] D4. `pnpm run build && pnpm run typecheck && pnpm run test` toàn repo, báo đúng kết quả.
- [x] D5. (Không cần: làm thẳng trên main, không còn nhánh trochoi-claude) Merge `trochoi-claude` vào `main` — **main đang có thay đổi chưa commit** (schema.prisma, `apps/realtime/src/index.ts`, `packages/contracts/src/index.ts`, migration `character_presets`…): commit/stash trước, rồi xử lý conflict (zod trong `packages/domain/package.json`, `minigame.ts`).

**E. Sau Wave 1**
- [x] E1. Task 16 Tỷ Phú 3D: Three.js procedural (0 .glb) `boards/typhu3d.tsx` + `typhu3d-tiles.ts` + phông Hà Nội `typhu3d-city.ts`; ô CanvasTexture cache theo chủ/nhà/thế chấp, cờ/nhà/khách sạn/Landmark, quân nhảy từng ô, xúc xắc rơi, 3 theme, 3 góc camera, raycast mở Sổ Đỏ, 30fps khi rảnh. HUD mới: toolbar 2D↔3D, dải người chơi, dock hành động, Sổ Đỏ, nút +10/+50/+100 đấu giá, RollFab. (24/11)
- [ ] E2. Thời gian mỗi lượt (`turnSec`) cho chủ bàn chỉnh trong giới hạn config (Notion 5.8 nhắc tới, hiện là mức game).
- [ ] E3. Bật/tắt luật lẻ kiểu BGVN cho bàn Chơi vui (Wave 2, chờ PO).

### F. Hình ảnh bàn chơi (23/11 — đã soát `/lab/boards` desktop + 390px tới 30/11; còn `/play` F6)

Chia kiểu hiển thị: **3D** Tỷ Phú (E1), Cá Ngựa sau; **2.5D** (CSS `rotateX`, quân sprite dựng đứng) Cờ Vua, Cờ Tướng, Cờ Thú, Bầu Cua; **2D** Caro, Ô Ăn Quan, Bắn Tàu, Tiến Lên. Sprite tạo bằng GPT Image (skill `gpt-image-bridge`), cắt nền trong ra `apps/web/public/minigames/<game>/*.webp`.

- [x] F1. Bầu Cua: chiếu Đông Hồ `mat.webp` làm nền 6 ô (padding % khớp viền ảnh), đĩa + bát úp nhấc lên khi có kết quả, xúc xắc `xx.webp` + hình linh vật.
- [x] F2. Cờ Thú: 8 tượng đứng trên đế, vòng màu dưới chân phân phe. Cờ Vua: 12 quân gỗ ngà/óc chó (`w-`/`b-` vì Windows không phân biệt hoa thường). Cờ Tướng: quân gỗ CSS (không dùng ảnh vì AI hay sai chữ Hán).
- [x] F3. Cá Ngựa: ngựa 4 màu theo `COLOR`. Tỷ Phú: nhà, khách sạn, Landmark, 4 ô góc, thẻ Tin Phố/Quỹ Xóm.
- [x] F4. Soát trên trình duyệt qua trang **`/lab/boards?g=<mã game>`** (chơi offline bằng luật domain thật, ghế 0 là mình, bot đi các ghế còn lại; không cần API/realtime/đăng nhập). Đã chụp đủ 10 bàn desktop + 3 bàn khổ 390px: 6 ô Bầu Cua trùng hình in, bát nhấc ra xúc xắc; Cờ Thú/Cờ Vua quân đứng không che ô; Cờ Tướng sửa tràn lưới + font dấu tiếng Việt; Bắn Tàu sửa 2 tàu chạm chữ T.
- [x] F5. Ô Ăn Quan: ô gỗ + sỏi theo số dân + đá quan. Bắn Tàu: nước biển, thân tàu 2–5 ô (tự dò dải ô vì view không gửi vị trí tàu), ảnh trúng/trượt/chìm.
- [x] F7. Làm đẹp lần 2 (ảnh GPT Image): Ô Ăn Quan bàn gỗ chạm sen + ô khoét lõm + sỏi rải theo số dân; Caro giấy kẻ ô khung gỗ + X/O bút lông; Tiến Lên mặt nỉ viền gỗ; Cá Ngựa khung gỗ, ô nhuộm màu từng cạnh, tranh chuồng ngựa giữa bàn. **Tỷ Phú không sửa 2D nữa — làm thẳng 3D (E1)** theo PO 23/11.
- [x] F8. Hiệu ứng (học từ BGVN, chỉ phần hiệu ứng): lớp chung `components/minigame/fx.tsx` (banner, chữ bay, rung bàn, lật thẻ, `usePrev`, `useSlide`, tiêu đề tab nhấp nháy khi tới lượt), pháo giấy canvas `WinBurst`, xúc xắc 3D CSS `Dice3D`, khung `[data-mg-board].my-turn`, nút lún. Từng game: Cờ Vua/Tướng quân trượt + chiếu đỏ; Caro nét xoay + vạch thắng; Cờ Thú nhảy sông + vòng ăn; Ô Ăn Quan rải từng viên (`last.steps` trong domain, có bước `stop`) + điểm bay; Bắn Tàu viền phát cuối + chìm tàu rung; Cá Ngựa xúc xắc 3D + đá ngựa; Tiến Lên xoè quạt + lượt trước mờ + chặt; Bầu Cua bát rung chờ + xúc xắc lệch nhịp + ×n; Tỷ Phú xúc xắc 3D + lật thẻ + tiền bay. Âm thanh để sau (WebAudio, 0 file).
- [ ] F6. Chưa xem trong panel thật ở `/play` (khung `GamePanel` hẹp hơn trang lab) — làm cùng C1.

### G. Trạng thái từng game (PO duyệt 24/11)

- [x] G1. Cờ Tướng — 2D SVG + 3D, gợi ý tự động, chấm nước đi, 7 chất liệu, mặt quân Việt/Hán/Hình vẽ, 7 kiểu chữ Hán.
- [x] G2. Cờ Vua — toạ độ, 2D/3D, gợi ý tự động, chấm nước đi, khay quân ăn, thanh thế cờ.
- [x] G3. Cờ Cá Ngựa — 3D + 2D fallback cùng bố cục, 3 góc camera, xúc xắc mp3.
- [x] G4. Cờ Thú — 2D + rừng 3D chibi, huy hiệu bậc, mắc bẫy/bơi sông, dải 8 thú.
- [x] G5. Bầu Cua.
- [x] G6. Bắn Tàu — xếp tàu xem trước, thanh hạm đội, dò tàu chạm nhau.
- [x] G7. Ô Ăn Quan — rải từng viên, nút ◀▶.
- [ ] G8. Caro — đã soát hiển thị `/lab/boards?g=caro` desktop + 390px (30/11, 0 lỗi/tràn); còn test live `/play` (C1).
- [ ] G9. Tiến Lên miền Nam — đã soát `/lab/boards?g=tienlen` desktop + 390px (30/11, sửa cắt 13 lá trên 390px); còn chơi thử đủ ván + live `/play`.
- [ ] G10. Cờ Tỷ Phú: E1 xong 24/11; đã soát `/lab/boards?g=typhu` desktop + 390px (30/11, bỏ nhãn trùng `🎲 Tới lượt bạn!`), còn chơi thử tay `co_dien + vui_nhanh`.
- [ ] G11. **Tá Lả** (game mới, Wave 2): đã có code/test + soát hiển thị `/lab/boards?g=tala` desktop + 390px (30/11); còn cập nhật Notion 27.
- [ ] G12. **Sâm Lốc** (game mới, Wave 2): đã có code/test + soát hiển thị `/lab/boards?g=sam` desktop + 390px (30/11); còn cập nhật Notion 27.
- Công cụ test C1/C2: `node --env-file=.env packages/database/scripts/dev-minigame.mjs <user...> [--level 10] [--xu 5000]` (chỉ DB dev); chạy realtime với `MINIGAME_DEV_ALLOW_SAME_IP=1` để 2 tài khoản cùng máy ngồi bàn Xu.

## Global Constraints

- Sự kiện WebSocket colon-delimited: `minigame:lobby`, `minigame:create`, `minigame:join`, `minigame:leave`, `minigame:cmd`, `minigame:act`, `minigame:state`.
- Bot chỉ nhận `view(state, botSeat)` — tuyệt đối không truyền raw state (chống nhìn trộm bài).
- Khán giả chỉ nhận `view(state, null)`.
- Mã bàn: 5 ký tự `/^[A-HJ-NP-Z2-9]{5}$/`, sinh bằng `crypto.randomInt`.
- Trạng thái ván sinh bằng RNG từ server (`crypto`), client không gửi seed/kết quả xúc xắc.
- Mọi biến đổi Xu: `applyLedger` (packages/database/src/ledger.ts) trong transaction, idempotency key cố định theo `matchId:playerId:kind`.
- Không sửa migration đã apply; chỉ thêm migration mới. Chạy migration trên DB dev, không đụng production.
- Không commit `.img2threejs/`, không tạo `tools/` cho file làm việc.

## Review Focus

1. Người chơi F5/rớt mạng giữa ván rồi vào lại → lấy lại đúng ghế, nhận `minigame:state` ngay (Task 3 test `reconnect giữ ghế`).
2. Hai request `minigame:act` cùng lúc / gửi lại action cũ → chỉ áp 1 lần, nhờ trường `turn` (Task 3 test `act sai turn bị từ chối`).
3. Admin tắt game/tier khi bàn đang chơi → bàn đang chơi chơi hết, không tạo bàn mới (Task 3 test `game bị tắt không tạo được bàn`).
4. Realtime restart khi đang có Xu trong escrow → hoàn cược lúc khởi động (Task 13 test `recoverOpenMatches hoàn cược`).
5. `view()` của game có thông tin ẩn (tienlen, bantau) không lộ bài/tàu đối thủ (mỗi game task có test `view không lộ`).

---

## Cấu trúc file

```
packages/game-config/src/minigame.ts          # schema + mặc định domain `minigame` (Task 1)
packages/game-config/test/minigame.spec.ts
packages/contracts/src/minigame.ts            # event names, zod intent schema, view types (Task 2)
packages/domain/src/minigame/types.ts         # MinigameDefinition, Seat, Rng, GameResult (Task 2)
packages/domain/src/minigame/registry.ts      # MINIGAMES: code → definition (Task 2; mỗi game task thêm 1 dòng)
packages/domain/src/minigame/economy.ts       # resolveEconomy, settle plan (Task 13)
packages/domain/src/minigame/testing.ts       # playToEnd(def, opts, rng) cho test (Task 2)
packages/domain/src/minigame/games/<code>.ts  # 1 file/game (+ thư mục con nếu lớn) (Task 4–12, 14)
packages/domain/test/minigame/<code>.spec.ts
apps/realtime/src/minigame/hub.ts             # MinigameHub: bàn, ghế, lượt, bot, AFK (Task 3)
apps/realtime/src/minigame/gateway.ts         # đăng ký socket handlers (Task 3)
apps/realtime/src/minigame/config-source.ts   # đọc config `minigame` đã publish (Task 3)
apps/realtime/src/minigame/wallet-store.ts    # escrow/settle Prisma (Task 13)
apps/realtime/test/minigame-hub.spec.ts
apps/web/src/lib/realtime.ts                  # thêm minigame emit/ack + onMinigameState (Task 15)
apps/web/src/components/minigame/MinigamePanel.tsx   # lobby + bàn (Task 15)
apps/web/src/components/minigame/boards/index.ts     # BOARDS registry (Task 15)
apps/web/src/components/minigame/boards/<code>.tsx   # renderer từng game (cùng task với game)
packages/game-client/src/minigame/TyPhuTable3D.tsx   # bàn 3D Tỷ Phú (Task 16)
```

## Thứ tự & song song

- **Đợt A (tuần tự, 1 worker):** Task 1 → Task 2. Đây là hợp đồng chung; merge xong mới mở đợt B.
- **Đợt B (song song):** Task 3 (hub), Task 15 (web shell), Task 4–12 (9 game), Task 14 (typhu luật).
- **Đợt C:** Task 13 (kinh tế Xu, sau Task 3), Task 16 (typhu 3D, sau Task 14 + 15), Task 17 (tích hợp nhiệm vụ/tâm trạng + wiki, người điều phối làm).
- Xung đột dự kiến chỉ ở `registry.ts`, `boards/index.ts`, `games` trong `minigame.ts` (mỗi game thêm 1 dòng/khối) — người merge gộp tay.

---

### Task 1: Config domain `minigame`

**Files:**
- Create: `packages/game-config/src/minigame.ts`, `packages/game-config/test/minigame.spec.ts`
- Modify: `packages/game-config/src/config.ts` (thêm `minigame: MinigameSchema` vào `CONFIG_SCHEMAS`, export `MinigameConfig`), `packages/game-config/src/index.ts` (export + thêm `minigame: MINIGAME_CONFIG` vào `DEFAULT_GAMEPLAY_CONFIG`)

**Interfaces — Produces:**
```ts
export const MINIGAME_CODES = ["caro","oanquan","cotuong","covua","cothu","bantau","cangua","tienlen","baucua","typhu"] as const;
export type MinigameCode = (typeof MINIGAME_CODES)[number];
export const ECONOMY_MODES = ["free_chips","ticket","xu_reward","xu_wager"] as const;
export type EconomyMode = (typeof ECONOMY_MODES)[number];
export const COMPLIANCE_TIERS = ["clean_skill","card_party","card_wager"] as const;
export const MINIGAME_VENUES = ["cong_vien","khu_tro_choi"] as const;
export type MinigameVenue = (typeof MINIGAME_VENUES)[number];
export type MinigameConfig = GameplayConfig["minigame"];
export type MinigameGameConfig = MinigameConfig["games"][MinigameCode];
export const MINIGAME_CONFIG: MinigameConfig;
/** Game mở được ở venue này không (enabled + tier bật + venue có trong danh sách). */
export function minigameAvailable(cfg: MinigameConfig, code: MinigameCode, venue: MinigameVenue): boolean;
```

Schema (giá trị mặc định ghi trong `MINIGAME_CONFIG`):
```ts
{
  tiers: { clean_skill: true, card_party: true, card_wager: true },
  runtime: { awayMs: 8000, seatHoldMs: 12000, botDelayMs: [600, 2500], maxTablesPerVenue: 12, endedTableTtlMs: 120000, actRatePerSec: 8 },
  economy: {
    free_chips: { startChips: 1000 },
    xu_reward: { win: 30, draw: 10, lose: 5, dailyCap: 300, minPlayers: 2 },
    xu_wager:  { stakes: [50,100,200,500], rakePercent: 5, minLevel: 5, dailyNetWinCap: 3000,
                 maxPairMatchesPerDay: 3, minMatchSec: 15, blockSameIp: true },
    ticket:    { dailyCap: 30 },
  },
  venues: { cong_vien: { name: "Bàn đá Công Viên" }, khu_tro_choi: { name: "Khu Trò Chơi Anh Phúc" } },
  games: Record<MinigameCode, {
    name: string; enabled: boolean; tier: ComplianceTier; venues: MinigameVenue[];
    economy: EconomyMode[];           // chế độ chủ bàn được chọn
    players: [min: number, max: number];
    turnSec: number;                  // 0 = không bấm giờ
    opts: Record<string, unknown>;    // luật riêng, domain plugin tự parse
  }>
}
```
Mặc định từng game (`enabled: false` cho tới khi plugin của game đó merge — game task tự bật):

| code | name | tier | venues | economy | players | turnSec |
|---|---|---|---|---|---|---|
| caro | Cờ Caro | clean_skill | cong_vien, khu_tro_choi | free_chips, xu_reward, xu_wager | 2,2 | 30 |
| oanquan | Ô Ăn Quan | clean_skill | cong_vien, khu_tro_choi | free_chips, xu_reward, xu_wager | 2,2 | 30 |
| cotuong | Cờ Tướng | clean_skill | cong_vien, khu_tro_choi | free_chips, xu_reward, xu_wager | 2,2 | 60 |
| covua | Cờ Vua | clean_skill | cong_vien, khu_tro_choi | free_chips, xu_reward, xu_wager | 2,2 | 60 |
| cothu | Cờ Thú | clean_skill | cong_vien, khu_tro_choi | free_chips, xu_reward, xu_wager | 2,2 | 30 |
| bantau | Bắn Tàu | clean_skill | khu_tro_choi | free_chips, xu_reward, xu_wager | 2,2 | 30 |
| cangua | Cờ Cá Ngựa | clean_skill | khu_tro_choi | free_chips, xu_reward, xu_wager | 2,4 | 30 |
| tienlen | Tiến Lên Miền Nam | card_wager | cong_vien, khu_tro_choi | free_chips, xu_reward, xu_wager | 2,4 | 30 |
| baucua | Bầu Cua Tôm Cá | card_wager | cong_vien, khu_tro_choi | free_chips, xu_reward | 1,8 | 20 |
| typhu | Cờ Tỷ Phú Phố Avoria | clean_skill | khu_tro_choi | free_chips, xu_reward, xu_wager | 2,6 | 60 |

`opts` mặc định lấy từ mục 4 của spec Notion cho game tương ứng (caro `{size:15, block:true}`, oanquan `{non:false}`, cangua theo `luat-mac-dinh.js`, tienlen `{toiTrang:true, chatChong:true, veHeo:"heoHang"}`, baucua `{rounds:10, chips:[5,10,20,50]}`; typhu do Task 14 điền).

- [x] **Step 1: Test** `minigame.spec.ts`: `parseConfigPayload("minigame", MINIGAME_CONFIG)` không ném; mọi `MINIGAME_CODES` có trong `games`; `players[0] <= players[1]`; schema từ chối `rakePercent: 50` (max 20) và venue lạ; `minigameAvailable(cfg,"bantau","cong_vien") === false`; tắt `tiers.card_wager` ⇒ `minigameAvailable(cfg,"tienlen","khu_tro_choi") === false`.
- [x] **Step 2:** `pnpm --filter @avoria/game-config test -- minigame` → FAIL.
- [x] **Step 3:** Viết schema zod + `MINIGAME_CONFIG` + `minigameAvailable`, đăng ký domain.
- [x] **Step 4:** `pnpm --filter @avoria/game-config test && pnpm --filter @avoria/api test -- game-config` → PASS (seed domain mới không vỡ test API).
- [x] **Step 5:** Commit `feat(trò chơi): domain config minigame — 10 game, cờ tier/kinh tế/venue`.

### Task 2: Hợp đồng engine + contracts

**Files:**
- Create: `packages/domain/src/minigame/{types,registry,testing,index}.ts`, `packages/contracts/src/minigame.ts`, `packages/domain/test/minigame/registry.spec.ts`
- Modify: `packages/domain/src/index.ts` (`export * from "./minigame"`), `packages/contracts/src/index.ts` (export + thêm các event vào `RealtimeEvents`)

**Interfaces — Produces (domain):**
```ts
export type Seat = number;                     // 0..n-1
export type Rng = () => number;                // [0,1)
export type BotLevel = 1 | 2 | 3;
export interface GameResult { winners: Seat[]; draw: boolean; /** thứ hạng 0=nhất, dùng chia thưởng nhiều người */ ranks?: Seat[]; /** chip cuối ván (free_chips) */ chips?: number[] }
export type ApplyResult<S> = { ok: true; state: S } | { ok: false; reason: string };
export interface MinigameDefinition<S = unknown, V = unknown, O = unknown> {
  code: MinigameCode;
  parseOpts(raw: unknown): O;                                  // zod; ném khi sai
  create(seatCount: number, opts: O, rng: Rng): S;
  apply(state: S, seat: Seat, action: unknown, rng: Rng): ApplyResult<S>;  // tự zod-parse action, KHÔNG mutate state cũ
  view(state: S, seat: Seat | null): V;                        // null = khán giả
  actors(state: S): Seat[];                                    // ghế cần hành động ngay; [] khi xong
  result(state: S): GameResult | null;
  bot(view: V, seat: Seat, level: BotLevel, rng: Rng): unknown; // chỉ dùng view
  forfeit(state: S, seat: Seat): S;                            // ghế bỏ cuộc (1v1 thua ngay; ≥3 người: loại ghế)
  timeoutAction?(view: V, seat: Seat): unknown;                // hết giờ lượt: hành động mặc định (vd. bỏ lượt, chốt cược)
}
export const MINIGAMES: Partial<Record<MinigameCode, MinigameDefinition<any, any, any>>>;
export function playToEnd(def: MinigameDefinition, seats: number, opts: unknown, rng: Rng, maxSteps?: number): { state: unknown; result: GameResult; steps: number }; // cho mọi ghế là bot level 2
export function seededRng(seed: number): Rng;                 // mulberry32, chỉ dùng cho test/bot
```

**Interfaces — Produces (contracts):**
```ts
RealtimeEvents.MINIGAME_LOBBY = "minigame:lobby"  // C→S {venue} ack LobbyAck
RealtimeEvents.MINIGAME_CREATE = "minigame:create" // C→S {venue, game, economy, stake?, botLevel?, opts?} ack {ok, tableId?, error?}
RealtimeEvents.MINIGAME_JOIN = "minigame:join"   // C→S {tableId} | {code}, spectate?: boolean
RealtimeEvents.MINIGAME_LEAVE = "minigame:leave"
RealtimeEvents.MINIGAME_CMD = "minigame:cmd"     // C→S {cmd: "start"|"addBot"|"removeBot"|"rematch"|"sit", seat?}
RealtimeEvents.MINIGAME_ACT = "minigame:act"     // C→S {turn: number, action: unknown}  (action ≤ 4 KB JSON)
RealtimeEvents.MINIGAME_STATE = "minigame:state" // S→C TableView
export interface SeatView { kind: "human" | "bot" | "empty"; playerId?: string; name?: string; connected?: boolean; away?: boolean }
export interface TableSummary { id: string; code: string; game: MinigameCode; economy: EconomyMode; stake: number; seats: number; filled: number; status: "waiting" | "playing" | "ended" }
export interface TableView extends TableSummary { venue: MinigameVenue; hostId: string; seatList: SeatView[]; mySeat: number | null; view: unknown; result: GameResult | null; deadline: number | null; turn: number; notice?: string }
export interface LobbyAck { ok: boolean; error?: string; tables: TableSummary[]; games: { code: MinigameCode; name: string; economy: EconomyMode[]; players: [number, number] }[]; myTableId: string | null }
```
(`MinigameCode`, `EconomyMode`, `MinigameVenue` re-export từ `@avoria/game-config` không được vì contracts chỉ phụ thuộc zod — khai báo lại literal union trong contracts và thêm test so khớp với `MINIGAME_CODES` ở `packages/game-config/test/minigame.spec.ts`.)

- [x] **Step 1: Test** `registry.spec.ts`: `seededRng(1)` cho cùng dãy 2 lần; với một game giả tối thiểu (khai trong test: đếm tới 3, 2 ghế luân phiên) `playToEnd` trả `result.winners.length === 1` và `steps === 3`.
- [x] **Step 2:** chạy `pnpm --filter @avoria/domain test -- minigame` → FAIL.
- [x] **Step 3:** Viết types/registry (rỗng)/testing + contracts (zod schema cho 6 intent).
- [x] **Step 4:** `pnpm -r --filter @avoria/contracts --filter @avoria/domain build && pnpm --filter @avoria/domain test` → PASS.
- [x] **Step 5:** Commit `feat(trò chơi): hợp đồng MinigameDefinition + sự kiện minigame:*`.

### Task 3: `MinigameHub` trong realtime

**Files:**
- Create: `apps/realtime/src/minigame/{hub,gateway,config-source}.ts`, `apps/realtime/test/minigame-hub.spec.ts`
- Modify: `apps/realtime/src/server.ts` (gọi `registerMinigameHandlers(socket, …)` trong `connection`, gọi `hub.disconnect(playerId)` trong `disconnect`; thêm opts `minigameConfig?: MinigameConfigSource`, `minigameWallet?: MinigameWalletStore`), `apps/realtime/src/index.ts` (tạo config source thật)

**Interfaces:**
- Consumes: `MINIGAMES`, `MinigameDefinition`, `minigameAvailable`, `MINIGAME_CONFIG`, contracts Task 2.
- Produces:
```ts
export interface MinigameConfigSource { get(): Promise<MinigameConfig> }   // Redis `config:published:minigame` → DB → cache 10s (chép mẫu getChatConfig trong chat-store.ts)
export interface HubDeps { config: MinigameConfigSource; emit(playerId: string, ev: TableView): void; now(): number; rng(): number; wallet?: MinigameWalletStore /* Task 13 */; setTimer(fn: () => void, ms: number): () => void }
export class MinigameHub {
  constructor(deps: HubDeps);
  lobby(playerId: string, venue: MinigameVenue): Promise<LobbyAck>;
  create(p: HubPlayer, intent: CreateIntent): Promise<{ tableId: string }>;   // ném HubError(code, message)
  join(p: HubPlayer, intent: JoinIntent): Promise<void>;
  leave(playerId: string): void;
  cmd(playerId: string, intent: CmdIntent): Promise<void>;
  act(playerId: string, intent: ActIntent): void;
  disconnect(playerId: string): void;
  tableOf(playerId: string): string | null;
}
export interface HubPlayer { playerId: string; name: string; ip: string; level?: number; pos: { x: number; y: number } | null }
```
Luật hub (đây là nơi duy nhất có các luật này):
- Tạo/vào bàn: phải đứng trong vùng POI venue (cùng phép đo với `apps/api/src/common/poi-range.ts`), game `minigameAvailable`, economy ∈ `games[code].economy`, mỗi người ≤ 1 bàn, venue ≤ `maxTablesPerVenue` bàn.
- Chủ bàn ngồi ghế 0; `addBot`/`removeBot`/`start` chỉ chủ bàn, chỉ khi `waiting`. Bot đặt tên từ danh sách `["Mochi","Bơ","Pudding","Kẹo","Xôi","Đậu","Nấm","Sữa"]` tránh trùng chữ cái đầu với người trong bàn.
- `start`: đủ `players[0]`; nếu có ghế bot ⇒ `economy = "free_chips"` và `notice = "Bàn có Bot nên không chơi bằng Xu"`.
- `act`: chỉ ghế thuộc `actors(state)`; `intent.turn !== table.turn` ⇒ từ chối `STALE_TURN`; áp xong `turn++`, broadcast.
- Lập lịch sau mỗi thay đổi: ghế bot hoặc ghế `away` trong `actors` ⇒ hẹn `bot(view(state,seat))` sau `botDelayMs` ngẫu nhiên; ghế người ⇒ hẹn deadline `turnSec`: hết giờ → `timeoutAction` nếu có, nếu không: bàn ≥3 người bot đánh thay, bàn 2 người `forfeit`.
- Rời/rớt mạng: `waiting` ⇒ trả ghế sau `seatHoldMs` (chủ bàn rời → chuyển chủ cho người kế, hết người ⇒ xoá bàn); `playing` ⇒ ghế `away`, quá `awayMs` bot đánh thay (bàn 2 người: `forfeit`). Vào lại (`lobby`/`join`) ⇒ bỏ `away`, nhận state ngay.
- Kết thúc: `result(state)` ≠ null ⇒ `status="ended"`, gọi `deps.wallet?.settle(...)` (Task 13), `rematch` chủ bàn đưa về `waiting` giữ ghế; bàn `ended` tự xoá sau `endedTableTtlMs`.
- Mỗi người nhận `view(state, mySeat)`; khán giả nhận `view(state, null)`. Rate limit `act` `actRatePerSec`/người.

- [x] **Step 1: Test** `minigame-hub.spec.ts` (dùng game giả đếm-tới-3 đăng ký tạm vào `MINIGAMES` trong test, timer giả qua `setTimer`): `tạo bàn ngoài vùng POI bị từ chối`; `game bị tắt không tạo được bàn`; `thêm bot rồi start ⇒ economy free_chips`; `act sai turn bị từ chối`; `bot tự đi tới khi có result`; `reconnect giữ ghế`; `bàn 2 người rớt mạng quá awayMs ⇒ forfeit`; `khán giả nhận view(null)`; `chủ bàn rời khi waiting ⇒ chuyển chủ`.
- [x] **Step 2:** `pnpm --filter @avoria/realtime test -- minigame` → FAIL.
- [x] **Step 3:** Viết hub/gateway/config-source; gateway validate zod mọi payload, trả ack `{ok:false, code, error}` khi `HubError`.
- [x] **Step 4:** `pnpm --filter @avoria/realtime test` → PASS (cả `gateway.spec.ts` cũ).
- [x] **Step 5:** Commit `feat(trò chơi): MinigameHub — bàn, ghế, lượt, bot, AFK`.

### Task 4–12, 14: Plugin từng game

Mỗi task = 1 game, cùng khuôn:

**Files:** Create `packages/domain/src/minigame/games/<code>.ts` (game lớn được tách thư mục `<code>/`), `packages/domain/test/minigame/<code>.spec.ts`, `apps/web/src/components/minigame/boards/<code>.tsx`. Modify: `registry.ts` (+1 dòng), `boards/index.ts` (+1 dòng, sau khi Task 15 merge; nếu chưa có thì tạo file theo interface của Task 15), `packages/game-config/src/minigame.ts` (`games.<code>.enabled = true` + opts).

**Interfaces — Consumes:** `MinigameDefinition`, `seededRng`, `playToEnd` (Task 2); `BoardProps` (Task 15). **Produces:** `export const <code>Game: MinigameDefinition<…>`.

Bước chung:
- [ ] **Step 1: Test luật** — các ca luật liệt kê ở bảng dưới, cộng 3 test bắt buộc: `apply không mutate state cũ`, `view không lộ` (game có thông tin ẩn), `playToEnd 50 ván seed 1..50 đều kết thúc, không ném` (bot level 1/2/3 lẫn lộn).
- [ ] **Step 2:** chạy `pnpm --filter @avoria/domain test -- <code>` → FAIL.
- [ ] **Step 3:** Viết luật + bot + renderer.
- [ ] **Step 4:** `pnpm --filter @avoria/domain test && pnpm --filter @avoria/web typecheck` → PASS.
- [ ] **Step 5:** Commit `feat(trò chơi): <Tên game> — luật + bot + bàn 2D`.

| Task | code | Luật cần test | Bot (mức 1/2/3) |
|---|---|---|---|
| 4 | caro | 5 liên tiếp thắng; `block:true` chặn 2 đầu không thắng; ≥6 quân không thắng; đầy bàn hoà; đặt vào ô có quân bị từ chối | Chấm 4 hướng `W=[0,1,12,130,1600,100000]` công+thủ chỉ ở ô cách quân ≤2; mức 1 chọn ngẫu nhiên trong top 5, mức 2 tốt nhất, mức 3 trừ nước đáp tốt nhất của đối thủ |
| 5 | oanquan | rải theo chiều, ăn dây chuyền qua ô trống, không được bốc ô quan, hết dân bên mình phải rải lại 5 (vay nợ), hết 2 quan tàn cuộc gom dân; `non:true` cấm ăn quan non | Thử mọi `(ô,chiều)`; mức 3 trừ nước ăn tốt nhất kế tiếp của đối thủ |
| 6 | cotuong | nước đi đúng 7 quân (mã cản, tượng cản, tượng không qua sông, sĩ/tướng trong cung), lộ mặt tướng cấm, chiếu bí, hết nước đi = thua, lặp 3 lần hoà | Alpha-beta + quiescence + PST; độ sâu 2/3/4 (mức 3 giới hạn 1s) |
| 7 | covua | nhập thành (2 phía, không qua ô bị chiếu), bắt tốt qua đường, phong cấp, chiếu bí, hết nước hoà, 50 nước hoà, lặp 3 lần hoà | Alpha-beta + quiescence + PST; độ sâu 2/3/4 |
| 8 | cothu | bậc Voi8›…›Chuột1, chuột ăn voi, voi không ăn chuột, chuột lội sông, sư tử/hổ nhảy sông (bị chuột chặn), bẫy địch tụt bậc 0, vào hang địch thắng | Alpha-beta độ sâu 1/2/4, phạt quân đứng bẫy |
| 9 | bantau | xếp 5 tàu (5,4,3,3,2) trên 10×10 không đè/không ra ngoài, `touch` cho chạm cạnh, `again` trúng bắn tiếp, chìm hết thắng; `view` không lộ tàu đối thủ chưa trúng | Hunt (bắn ô cờ theo tàu ngắn nhất còn sống) → Target (2 ô thẳng hàng bắn dọc) |
| 10 | cangua | ra chuồng theo `exit1/exit2`, đá quân, `noJump` cấm nhảy qua quân, về chuồng theo `homeRule`, 3 lần thưởng liền mất lượt (`triple`); xúc xắc do server `rng` | Ưu tiên: đá quân > về chuồng > ra quân > đi quân xa nhất an toàn |
| 11 | tienlen | 13 lá, thứ tự `3→A→2`, chất `♠‹♣‹♦‹♥`; bộ hợp lệ (lẻ/đôi/sám/sảnh/đôi thông/tứ quý); chặt heo bằng 3 đôi thông/tứ quý/4 đôi thông; tới trắng (`toiTrang`), thối hàng, bỏ lượt mất vòng; `view` không lộ bài người khác; `result.ranks` theo thứ tự về | Tách bộ heuristic (`split`, `handScore`, `isBoss`), mức 3 Monte Carlo `sampleWorld`+`rollout` giới hạn 300 ms |
| 12 | baucua | đặt cửa nhiều ô bằng mệnh giá `chips`, chốt cược đồng thời (actors = ai chưa chốt; `timeoutAction` = chốt), lắc 3 xúc xắc bằng `rng` server, trả ×1/×2/×3 + hoàn vốn cửa trúng, cháy túi cấp lại 20 chip, hết `rounds` ai nhiều chip thắng | Đặt ngẫu nhiên 1–3 cửa, mức cược theo tỉ lệ vốn |
| 14 | typhu | xem "Luật Tỷ Phú" dưới đây | Mua đất ưu tiên nhóm sắp đủ bộ, giữ tiền dự phòng theo mức, đấu giá ≤ giá trị đất × (0.9/1.0/1.15), xây khi đủ bộ (giữ nhà khi kho < 6), thế chấp đất lẻ trước khi phá sản |

**Luật Tỷ Phú (Task 14):** `packages/domain/src/minigame/games/typhu/` tách `board.ts` (đọc từ opts), `rules.ts`, `bot.ts`. Toàn bộ số nằm ở `games.typhu.opts` trong config:
- `board`: 40 ô Avoria (tên tự đặt theo địa điểm/phố trong `world.ts`/`hanoi-world.ts`): 22 ô đất 8 nhóm màu (giá 60→400, bảng thuê 6 mức: đất/1–4 nhà/khách sạn, giá nhà theo cạnh 50/100/150/200), 4 bến xe (thuê 25/50/100/200), 2 công ty Điện/Nước (×4/×10 điểm xúc xắc), Xuất Phát (+200), Thuế thu nhập 200, Thuế xa xỉ 100, Tù/Thăm tù, Vào Tù, Bãi đỗ xe, 3 ô "Tin Phố" + 3 ô "Quỹ Xóm".
- `cards`: 16 "Tin Phố" + 16 "Quỹ Xóm" nội dung Avoria, hiệu ứng thuộc tập: `moveTo`, `moveBy`, `nearestStation`, `collect`, `pay`, `payEach`, `collectEach`, `repairs(perHouse, perHotel)`, `jail`, `jailFree`.
- `presets.co_dien` (mặc định): `startMoney:1500, goSalary:200, auction:true, evenBuild:true, needFullSet:true, housing:{houses:32, hotels:12}, mortgageRate:0.5, unmortgageInterest:0.1, mortgagedAsVacant:false, jailFine:50, jailMaxTurns:3, doublesToJail:3, freeParking:"none", monopolyWin:false, maxRounds:40, buyback:false, travel:false`.
- `presets.vui_nhanh`: `buildOnLanding:true (xây 1–4 nhà/lượt; Landmark chỉ nâng ở lần dừng sau khi landH >= 4), needFullSet:false, evenBuild:false, auction:false, buyback:true (×2, trừ Landmark/bến xe/công ty), travel:true (travelFee:100, không bay tới Vào Tù/Bãi Đỗ, thẻ đẩy tới không kích hoạt), monopolyWin:true (3 nhóm màu | 4 bến xe | 1 cạnh không thế chấp), maxRounds:30, mortgagedAsVacant:false` — còn lại kế thừa `co_dien`.
- Hành động: `roll`, `buy`, `decline` (⇒ đấu giá nếu `auction`), `bid{amount}`/`passBid`, `build{tile, count?}`, `sell{tile}`, `mortgage{tile}`, `unmortgage{tile}`, `trade{to, give, get}` / `tradeAccept` / `tradeReject` (đổi đất+tiền+thẻ ra tù, không đổi nhà, `view` kèm cảnh báo `tradeImpact` khi kèo giúp gom đủ bộ/thắng ngay), `payJail`, `useJailCard`, `travel{tile}`/`stay`, `endTurn`, `autoPayDebt` (chọn món rẻ nhất vừa đủ bù phần thiếu, có preview trước khi bấm).
- Test bắt buộc: đi qua Xuất Phát +200; thuê ×2 khi đủ bộ chưa xây; xây không đều bị từ chối; kho hết nhà không xây được; đôi 3 lần vào tù; ở tù 3 lượt buộc nộp phạt; từ chối mua ⇒ đấu giá; phá sản chuyển tài sản cho chủ nợ; thẻ `repairs` tính theo số nhà; `vui_nhanh` thắng độc quyền.
- Renderer Task 14 chỉ cần bảng HUD giấy (tiền, đất, nút hành động, hộp giao dịch); bàn 3D ở Task 16.

### Task 13: Kinh tế Xu (`xu_reward`, `xu_wager`)

**Files:**
- Create: `packages/database/prisma/migrations/<ts>_minigame_economy/migration.sql`, `packages/domain/src/minigame/economy.ts`, `packages/domain/test/minigame/economy.spec.ts`, `apps/realtime/src/minigame/wallet-store.ts`, `apps/realtime/test/minigame-wallet.db.spec.ts`
- Modify: `packages/database/prisma/schema.prisma`, `apps/realtime/src/minigame/hub.ts` (gọi wallet ở `start`/kết thúc), `apps/realtime/src/index.ts`

**Schema:** thêm `LedgerReason`: `MINIGAME_STAKE`, `MINIGAME_WIN`, `MINIGAME_REFUND`, `MINIGAME_REWARD`. Bảng `minigame_matches(id uuid pk, game, venue, economy, stake int, status PLAYING|SETTLED|REFUNDED|FLAGGED, started_at, ended_at)` và `minigame_match_players(match_id fk, player_id fk, seat, ip_hash varchar(64), net_xu int, reward_xu int, PK(match_id, player_id))`, index `(player_id, started_at)`.

**Interfaces — Produces:**
```ts
// domain/economy.ts (thuần)
export function resolveEconomy(requested: EconomyMode, hasBot: boolean): EconomyMode;           // hasBot ⇒ "free_chips"
export function wagerPayout(stake: number, seats: number, result: GameResult, rakePercent: number): { net: number[]; rake: number }; // tổng net + rake = 0; hoà: hoàn hết, rake 0; nhiều người thắng chia đều, phần dư lẻ vào rake
export function rewardFor(cfg: MinigameConfig["economy"]["xu_reward"], result: GameResult, seat: Seat, earnedToday: number): number; // cắt theo dailyCap
// realtime/wallet-store.ts
export interface MinigameWalletStore {
  checkWager(players: { playerId: string; ip: string }[], stake: number, cfg): Promise<{ ok: true } | { ok: false; playerId: string; reason: "LEVEL" | "BALANCE" | "DAILY_CAP" | "PAIR_LIMIT" | "SAME_IP" }>;
  openMatch(input: { tableId: string; game; venue; economy; stake; players: { playerId; seat; ip }[] }): Promise<{ matchId: string }>;  // trừ stake mọi người trong 1 tx
  settle(matchId: string, result: GameResult, durationSec: number, forfeited: boolean): Promise<{ deltas: Record<string, number> }>;    // idempotent
  recoverOpenMatches(): Promise<number>;  // khởi động: hoàn cược mọi match PLAYING
}
```
Luật: `PAIR_LIMIT` đếm match đã SETTLED hôm nay (ngày game `getGameDayStart`) có cùng 2 người; `DAILY_CAP` = tổng `net_xu` dương hôm nay ≥ `dailyNetWinCap`; ván `durationSec < minMatchSec` có forfeit ⇒ hoàn hết, status `FLAGGED`; `ip_hash` = sha256(ip). Wager không đạt rào chắn ⇒ start bị từ chối kèm lý do tiếng Việt cho người đó (không tự đổi chế độ). Riêng `xu_reward` không trừ gì lúc start, chỉ người thật nhận thưởng.

- [x] **Step 1: Test** `economy.spec.ts`: `resolveEconomy("xu_wager", true) === "free_chips"`; `wagerPayout(100,4,{winners:[2]},5)` ⇒ `net=[-100,-100,280,-100], rake=20`; hoà ⇒ net toàn 0; `rewardFor` không vượt `dailyCap`.
- [x] **Step 2: Test DB** `minigame-wallet.db.spec.ts` (chạy với DB dev như `apps/api/test/concurrency.db.spec.ts`): settle gọi 2 lần song song chỉ cộng 1 lần; `recoverOpenMatches hoàn cược`; cặp thứ 4 trong ngày ⇒ `PAIR_LIMIT`; cùng ip ⇒ `SAME_IP`; Lv 4 ⇒ `LEVEL`.
- [x] **Step 3:** FAIL → viết migration, `pnpm --filter @avoria/database exec prisma migrate dev` trên DB dev, viết code → PASS.
- [x] **Step 4:** `pnpm --filter @avoria/domain test && pnpm --filter @avoria/realtime test` → PASS.
- [x] **Step 5:** Commit `feat(trò chơi): chơi bằng Xu — thưởng và cược có rào chắn, hoàn cược khi khởi động`.

### Task 15: Web — panel lobby/bàn

**Files:**
- Create: `apps/web/src/components/minigame/MinigamePanel.tsx`, `apps/web/src/components/minigame/boards/index.ts`, `apps/web/src/components/minigame/minigame.css` (nếu dự án dùng CSS module thì theo mẫu `KitchenPanel`)
- Modify: `apps/web/src/lib/realtime.ts` (thêm `minigame(event, payload): Promise<ack>` timeout 5s và handler `onMinigameState`), `apps/web/src/app/play/page.tsx` (POI `khu_tro_choi` mở panel; POI `cong_vien` thêm nút "🎲 Chơi cờ bàn đá" cạnh nút ghế đá)

**Interfaces — Produces:**
```ts
export interface BoardProps<V = unknown> { view: V; mySeat: number | null; seats: SeatView[]; canAct: boolean; act(action: unknown): void; deadline: number | null }
export const BOARDS: Partial<Record<MinigameCode, React.ComponentType<BoardProps<any>>>>;
```
Panel: (1) Lobby — danh sách game theo venue (`LobbyAck.games`), bàn đang mở (nút Vào/Xem), "Mở bàn" chọn game + chế độ (free_chips/xu_reward/xu_wager + mức cược) + mức bot; ô nhập mã bàn 5 ký tự. (2) Bàn — ghế (tên, bot 🤖, away 💤), nút chủ bàn `+ Thêm Bot`/`Bắt đầu`/`Chơi tiếp`, nhãn `💰 Bàn Xu 100` hoặc `🎲 Bàn Vui`, đếm ngược `deadline`, `notice`, kết quả + Xu nhận/mất, nút Rời bàn. Game chưa có renderer ⇒ "Sắp có". Giao diện khung gỗ/giấy kem như các panel hiện có (không kiểu app sheet), dùng ảnh trong `brand/` nếu có.

- [x] **Step 1:** Viết `realtime.ts` + test nhỏ trong `apps/web` nếu đã có test cho realtime client (theo mẫu sẵn có), không thì bỏ qua.
- [x] **Step 2:** Viết panel + wiring POI.
- [x] **Step 3:** `pnpm --filter @avoria/web typecheck && pnpm --filter @avoria/web build` → PASS.
- [ ] **Step 4:** Chạy thử local (api + realtime + web): ra Công Viên, mở bàn Caro + bot, đánh tới hết ván. Ghi lại kết quả thật (có/không chạy được).
- [x] **Step 5:** Commit `feat(trò chơi): panel Khu Trò Chơi — lobby, mở bàn, bàn chơi`.

### Task 16: Bàn Tỷ Phú 3D

**Files:** Create `packages/game-client/src/minigame/TyPhuTable3D.tsx` (+ export ở `packages/game-client/src/index.ts`); Modify `apps/web/src/components/minigame/boards/typhu.tsx` (gắn canvas 3D vào khung HUD của Task 14).

Đọc skill `.agents/skills/avoria-game-client`. Bàn 40 ô vẽ thủ tục (BoxGeometry + texture chữ canvas), xúc xắc lăn (animation tới mặt `view.lastRoll`), quân cờ nhảy từng ô theo `view.moves`, nhà/khách sạn mọc theo `view.buildings`; camera nhìn xuống bàn; chạy được WebGPU + fallback WebGL2. Ngồi ghế bằng nhân vật 3D trong cảnh phố để sau (ghi `ponytail:` comment).

- [ ] **Step 1:** Viết component nhận `view` Tỷ Phú (kiểu từ Task 14).
- [ ] **Step 2:** `pnpm --filter @avoria/game-client typecheck && pnpm --filter @avoria/web build` → PASS.
- [ ] **Step 3:** Chụp màn hình bàn chơi thật (dùng trang lab nếu cần) đính kèm báo cáo.
- [ ] **Step 4:** Commit `feat(trò chơi): bàn Cờ Tỷ Phú 3D`.

### Task 17: Tích hợp gameplay + wiki (người điều phối)

- Hub phát `minigame_play` cho từng người thật khi ván kết thúc (qua Redis pub/sub sang API hoặc gọi use case quest/needs hiện có) ⇒ Tâm trạng `needs.mood.sources.minigame_play` + nhiệm vụ `d_minigame` (`enabled: true`).
- Cập nhật Notion trang 27 (Cẩm Nang): Khu Trò Chơi, 10 game, chế độ Xu và rào chắn, luật Bot = không Xu.
- Chạy `pnpm run build && pnpm run typecheck && pnpm run test`, báo cáo đúng kết quả.
