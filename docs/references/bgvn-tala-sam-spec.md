# Đặc Tả Luật & Giao Diện Chi Tiết: Tá Lả (Phỏm) & Sâm Lốc (Chuẩn `boardgamevui.com`)

> **Nguồn bằng chứng (REA Static Analysis):**
> - Target: `https://boardgamevui.com/tala/` & `https://boardgamevui.com/sam/`
> - REA Evidence ID: `ev_6355cc67b65d555fdd29a045ee9e35228a69329a126e78c595ddc8fd700dcde9` (`8/8` file JS: `tala/js/{def,engine,bot,main}.js` và `sam/js/{def,engine,bot,main}.js`, `0` lỗi parse, `10,476` AST nodes, kết hợp đọc trực tiếp `tala.css`, `sam.css` và HTML).
> - Mục tiêu: cung cấp **spec không mơ hồ (zero-ambiguity)** đủ để Claude cài đặt trọn bộ vertical slice (`game-config` → `domain` → Vitest → `apps/web` board UI → `QuickRules`) giống hẳn BGVN và tuân thủ kiến trúc server-authoritative của Avoria Life.

---

## 0. Lưu Ý Tích Hợp Avoria Life (Đọc Trước Khi Code)

1. **Bẫy mã hóa lá bài với `PlayingCard.tsx`:**
   - `PlayingCard` trong `apps/web/src/components/minigame/PlayingCard.tsx` mặc định `{ code }` dùng mã **Tiến Lên** (`0..12 = 3..K, A, 2`).
   - Cả **Tá Lả** và **Sâm Lốc** của BGVN đều dùng mã **Át trước**: `c = 0..51`, `rank = c >> 2` (`0=A, 1=2, 2=3, ..., 9=10, 10=J, 11=Q, 12=K`), `suit = c & 3` (`0=♠, 1=♣, 2=♦, 3=♥`).
   - **Bắt buộc:** Trong `boards/tala.tsx` và `boards/sam.tsx`, truyền `{ rank: RANK_TXT[c >> 2], suit: c & 3 }` vào `<PlayingCard />` (KHÔNG truyền `{ code: c }`).
2. **Ranh giới `MinigameDefinition` của Avoria (`packages/domain/src/minigame/types.ts`):**
   - BGVN dùng `pid: string` và mutate `s` tại chỗ; Avoria dùng **`Seat = 0..seatCount-1`** và **`apply()` bất biến** (`const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T`).
   - `view(state, seat: Seat | null)` phải ẩn bài người khác & ẩn mảng `deck` (chỉ lộ `deckN: number` và `counts: number[]`); khi `seat === null` (khán giả) thì `hand: null`; chỉ `reveal` bài còn lại khi `phase === "ended"`.
   - `bot(view, seat, level, rng)` của Avoria **chỉ nhận `TView`** (không nhận raw `TState`), nên mọi dữ liệu bot cần (`hand`, `eaten`, `offer`, `deckN`, `turns`, `opts`, `stage` / `counts`, `table`, `sam`) phải có sẵn trong `TView`. Bản thân `bot.js` của BGVN đã chỉ dùng thông tin công khai + tay bài của chính nó nên map 1:1.
   - Bổ sung `timeoutAction(view, seat)` và `forfeit(state, seat)` đúng hợp đồng `MinigameDefinition` (chi tiết bên dưới từng game).
3. **Tính năng gợi ý (`hints`):**
   - Nút `💡 Gợi ý` của Sâm Lốc và chỉ báo ghép phỏm/điểm trên tay của Tá Lả phải tôn trọng prop `hints` (bàn chơi vui bật, bàn cược/đấu không bật gợi ý nước đi nếu `hints === false`). Riêng highlight **lá đã ăn bị khóa (🟧)** và **lá không được đánh (dim)** là chỉ báo luật hợp lệ nên luôn hiển thị.
4. **Hạng mục tuân thủ bắt buộc (`AGENTS.md`):**
   - Khai báo số liệu gameplay (số lượt, hệ số phạt, số ghế, `turnSec`, `presets`, `tweaks`, `tier: "card_party"`) trong `packages/game-config/src/minigame.ts` — không hard-code ở UI.
   - Khi merge/hoàn thành gameplay mới, nhớ đồng bộ Notion `27 — Cẩm Nang Thế Giới & Cơ Chế Gameplay (Player Wiki & Web Guide)`.

---

# PHẦN 1 — TÁ LẢ (PHỎM) (`code: "tala"`)

## 1.1. Cấu Hình & Phạm Vi Luật BGVN

- **Số người chơi:** `min: 2, max: 4` (chơi offline/một mình mặc định thêm 3 bot → bàn 4 người).
- **Tùy chọn bàn (`opts`):**
  - `turns`: `4` (mặc định — `4 lượt (chuẩn)`) hoặc `3` (`3 lượt (nhanh)`).
- **Điểm & mã hóa lá bài:**
  - `c = 0..51`: `rank(c) = c >> 2` (`0=A, 1=2, ..., 9=10, 10=J, 11=Q, 12=K`), `suit(c) = c & 3` (`0=♠, 1=♣, 2=♦, 3=♥`).
  - **Điểm lá lẻ:** `pts(c) = rank(c) + 1` → `A = 1`, `2..10 = 2..10`, `J = 11`, `Q = 12`, `K = 13`.
  - **Sắp xếp bài trên tay:** tăng dần theo `rank`, hòa thì tăng dần theo `suit`: `rank(x) - rank(y) || suit(x) - suit(y)`.
- **Các luật BGVN CỐ Ý ĐƠN GIẢN HÓA (KHÔNG thêm vào để giống hệt BGVN):**
  - **Không** có phạt **ăn chốt** (ăn lá lượt 4), **không** tính tiền riêng mỗi lần ăn cây (chỉ tính điểm/hạng/móm/ù cuối ván).
  - **Không** có **tái gửi** / tái phỏm (được thêm lượt đánh khi bị ăn chốt).
  - **Không** có **chuyển phỏm / đánh gửi tay thủ công** — hạ phỏm và gửi bài diễn ra **tự động tối ưu** khi người chơi đánh xong lá ở lượt cuối (`turns[seat] >= opts.turns`).
  - **Không** có ù khan (chia bài không có cạ) hay đền làng khi bị ăn 3 cây (chỉ có ù chuẩn 9/10 lá toàn phỏm).

## 1.2. Chia Bài & Trạng Thái Khởi Tạo (`create`)

1. Xáo trộn 52 lá (`[0..51]`) bằng Fisher-Yates với `rng`.
2. Chọn ngẫu nhiên `first = Math.floor(rng() * seatCount)`.
3. Chia bài:
   - Ghế `first`: nhận **10 lá**.
   - Các ghế còn lại: mỗi ghế nhận **9 lá**.
   - Phần còn lại là `deck` (Nọc). *(Với 4 người: `52 - 37 = 15` lá nọc; vừa khít tối đa `3 + 4 + 4 + 4 = 15` lần bốc trong 4 lượt!)*
4. Trạng thái ban đầu:
   - `phase = "play"`, `stage = "discard"`, `turn = first`, `first`.
   - `eaten[s] = []`, `piles[s] = []`, `laid[s] = null`, `sent[s] = []`, `done[s] = null`, `turns[s] = 0`.
   - `last = null`, `u = null`, `result = null`.
   - *(Lưu ý: người đi đầu cầm 10 lá nên ở lượt đầu chỉ **Đánh** hoặc **Ù ngay nếu 10 lá toàn phỏm**, KHÔNG bốc.)*

## 1.3. Thuật Toán Tạo Phỏm & Xếp Phỏm Tối Ưu (Cốt Lõi)

### Định nghĩa phỏm hợp lệ (`candidates(cards)`)
1. **Phỏm sáp (cùng số):** 3 hoặc 4 lá cùng `rank`.
   - **Chi tiết bắt buộc:** Khi có đủ **4 lá cùng số**, `candidates` PHẢI sinh ra **cả bộ 4 lá lẫn cả 4 bộ con 3 lá** (`g.filter((_, k) => k !== i)`). Lý do: 1 lá trong bộ 4 có thể tách sang ghép **phỏm dây** giúp tổng điểm lá lẻ nhỏ hơn!
2. **Phỏm dây (sảnh cùng chất):** từ **3 lá trở lên** liên tiếp cùng `suit`.
   - Sắp nhóm cùng chất theo `rank` tăng dần (`0..12`), sinh mọi đoạn con liên tiếp độ dài `>= 3` (`j - i >= 2`).
   - **`A-2-3` (`rank 0, 1, 2`) HỢP LỆ.**
   - **`Q-K-A` KHÔNG HỢP LỆ** (không nối vòng qua K → A).

### Xếp phỏm tối ưu (`arrange(cards, must = [])`)
- `must`: danh sách các lá đã ăn (`eaten[seat]`).
- **Lọc ứng viên:** chỉ giữ các phỏm `m` thỏa **mỗi phỏm chứa tối đa 1 lá đã ăn**:
  ```ts
  const cand = candidates(cards).filter(
    (m) => m.filter((c) => must.includes(c)).length <= 1,
  );
  ```
- **Backtracking đệ quy** duyệt mọi tập phỏm rời nhau (`used` không trùng lá):
  - Chỉ nghiệm hợp lệ khi **mọi lá trong `must` đều nằm trong `used`** (`must.every(c => used.has(c))`).
  - **Mục tiêu tối ưu:**
    1. **Tối thiểu hóa điểm lá lẻ** `left = totalPts - coveredPts`.
    2. **Hòa điểm `left`:** ưu tiên **nhiều phỏm hơn** (`melds.length > best.melds.length`).
- Trả về `{ melds: number[][], rest: number[], left: number }` hoặc `null` nếu không thể bọc hết `must`.

### Các hàm kiểm tra hợp lệ dùng chung (engine + bot + UI)
- **`offer(state)`:** trả về lá rác trên cùng vừa đánh của người ngồi **liền trước** (`prev = (turn - 1 + n) % n`), CHỈ KHI `stage === "draw"` và `last?.by === prev` và `last.card !== null`; ngược lại trả `null`.
- **`canEat(hand, eaten, card)`:**
  ```ts
  const a = arrange([...hand, card], [...eaten, card]);
  return !!a && a.melds.some((m) => m.includes(card));
  ```
  *(Tự động đảm bảo: lá ăn mới ghép được phỏm, không nằm chung phỏm với lá đã ăn trước đó, và các lá đã ăn cũ vẫn giữ nguyên phỏm hợp lệ.)*
- **`canDiscard(hand, eaten, c)`:**
  ```ts
  hand.includes(c) && !eaten.includes(c) && !!arrange(hand.filter((x) => x !== c), eaten)
  ```
  *(Không được đánh lá đã ăn, và không được đánh lá làm vỡ phỏm đang giữ lá đã ăn.)*
- **`uCard(hand, eaten)`:** kiểm tra điều kiện **Ù** ở `stage === "discard"`:
  1. Kiểm tra **Ù 10 lá (không cần bỏ rác):** `const all = arrange(hand, eaten); if (all && all.rest.length === 0) return -1;`
  2. Kiểm tra **Ù 9 lá (bỏ 1 lá rác `c`):** duyệt từng `c` trong `hand` (bỏ qua nếu `eaten.includes(c)`): nếu `a = arrange(hand \ {c}, eaten)` có `a && a.rest.length === 0 && a.melds.length > 0` → trả về `c`.
  3. Không thỏa → trả `null`.

## 1.4. Máy Trạng Thái Hành Động (`apply`) & Thông Báo Lỗi Chuẩn

Chỉ ghế `turn` được hành động khi `phase === "play"`.

| `action` | Điều kiện hợp lệ | Lý do từ chối chuẩn BGVN | Biến đổi state |
|---|---|---|---|
| `{ type: "eat" }` | `offer(s) != null` và `canEat(h, e, c)` | `"Không có lá nào để ăn."` / `"Lá này không ghép được thành phỏm với bài của bạn."` | Pop `c` khỏi `piles[from]`, push vào `hands[seat]` & `eaten[seat]`, đặt `last = { by: from, card: null, eatenBy: seat, ate: c }`, `stage = "discard"`. |
| `{ type: "draw" }` | `stage === "draw"` và `deck.length > 0` | `"Bạn đã bốc rồi – đánh một lá đi."` / `"Hết nọc rồi."` | Pop `deck` vào `hands[seat]`, `stage = "discard"`. |
| `{ type: "u" }` | `stage === "discard"` và `c = uCard(h, e) != null` | `"Bốc hoặc ăn trước đã."` / `"Chưa ù được: còn lá lẻ ngoài phỏm."` | Nếu `c >= 0`: bỏ `c` từ `hands[seat]` vào `piles[seat]`. Gọi ngay `finish(s, seat)`. |
| `{ type: "discard", card }` | `stage === "discard"`, `h.includes(c)`, `!e.includes(c)`, `canDiscard(h, e, c)` | `"Bốc bài hoặc ăn trước đã."` / `"Bạn không có lá đó."` / `"Lá đã ăn phải giữ lại trong phỏm."` / `"Đánh lá này thì phỏm có lá ăn sẽ bị vỡ."` | Bỏ `c` từ `hands[seat]` vào `piles[seat]`, `turns[seat]++`, `last = { by: seat, card: c }`. Nếu `turns[seat] >= opts.turns` → gọi `settle(s, seat)`. Sau đó gọi `next(s)`. |

### Chuyển lượt (`next(s)`)
1. Nếu **mọi ghế** đều đã có `turns[p] >= opts.turns` → gọi `finish(s)`.
2. Ngược lại: `turn = (turn + 1) % n`, `stage = "draw"`.
3. Guard hết nọc: nếu `deck.length === 0 && offer(s) === null` → gọi `finish(s)`.

## 1.5. Hạ Phỏm, Tự Động Gửi Bài (`settle`) & Tính Kết Quả (`finish`)

### Kiểm tra ghép gửi bài (`fits(meld, c)`)
- Nếu `meld` là **phỏm sáp** (`meld.every(x => rank(x) === rank(meld[0]))` và `meld.length < 4`): hợp lệ khi `rank(c) === rank(meld[0])`.
- Nếu `meld` là **phỏm dây**: hợp lệ khi `suit(c) === suit(meld[0])` và `rank(c) === minRank - 1` hoặc `rank(c) === maxRank + 1` *(vẫn không nối vòng `K → A`)*.

### Quy trình hạ & gửi (`settle(s, seat)`)
1. Chạy `a = arrange(hands[seat], eaten[seat]) || { melds: [], rest: [...hands[seat]] }`.
2. `laid[seat] = a.melds`, `rest = [...a.rest]`.
3. **Điều kiện được gửi:** CHỈ KHI `a.melds.length > 0` (người **móm KHÔNG được gửi bài**).
4. Lặp `while (moved)` *(cho phép gửi nối tiếp, vd gửi `5♥` rồi gửi tiếp `4♥` vào dây `6♥-7♥-8♥`)*:
   - Duyệt lần lượt mọi ghế `q` đã có `laid[q] != null` (kể cả chính mình) và mọi phỏm `m` trong `laid[q]`.
   - Tìm lá `c` trong `rest` sắp theo **điểm cao nhất trước (`pts(y) - pts(x)`)** sao cho `fits(m, c)`.
   - Nếu có: `m.push(c)`, sắp lại `m` theo `rank` tăng dần, xóa `c` khỏi `rest`, ghi `sent[seat].push({ c, to: q })`, đặt `moved = true`.
5. Lưu `hands[seat] = rest`, `done[seat] = { mom: a.melds.length === 0, pts: sum(rest) }`.

### Xếp hạng & Trả phần/xu (`finish(s, uBy = null)`)
1. Gọi `settle(s, p)` cho mọi ghế chưa có `done[p]`.
2. Sắp xếp `order` theo thứ tự ưu tiên **4 tầng**:
   1. Người Ù (`seat === uBy`) luôn đứng đầu.
   2. Có phỏm (`!mom`) đứng trên móm (`mom`).
   3. Điểm lá lẻ (`pts`) nhỏ hơn đứng trên.
   4. **Hòa điểm:** ai **hạ bài trước** (vị trí ghế gần `first` hơn theo vòng chơi `(seat - first + n) % n`) đứng trên!
3. **Công thức trả xu/phần (`chips`):**
   - Khởi tạo `chips[s] = 0` cho tất cả.
   - Duyệt các ghế thua `order.slice(1)` với chỉ số `i` (`0` = Nhì, `1` = Ba, `2` = Bét):
     - Nếu có **Ù (`uBy != null`)**: mỗi nhà thua trả **`5`**.
     - Ngược lại: nếu nhà thua **móm (`o.mom`)** → trả **`4`**; ngược lại trả **`i + 1`** (Nhì trả `1`, Ba trả `2`, Bét trả `3`).
     - Trừ `chips[o.seat] -= pay`, cộng toàn bộ vào người Nhất `chips[order[0].seat] += pay`.

## 1.6. Bot, Timeout & Forfeit

- **Bot BGVN (`tala/js/bot.js`):**
  - Helper `hope(h, c)`: `true` nếu trên tay còn lá `x !== c` cùng số (`rank(x) === rank(c)`) HOẶC cùng chất cách tối đa 2 bậc (`suit(x) === suit(c) && Math.abs(rank(x) - rank(c)) <= 2` — tức có **cạ**).
  - Ở `stage === "draw"`:
    - Nếu có `offer` và `canEat(h, e, c)`: so `before = arrange(h, e)` vs `after = arrange([...h, c], [...e, c])`. Ăn nếu `!before || after.left <= before.left + pts(c) / 2`.
    - Ngược lại: bốc nọc nếu `deckN > 0`; nếu hết nọc mà vẫn `canEat` thì bắt buộc ăn.
  - Ở `stage === "discard"`:
    - Nếu `uCard(h, e) != null` → đánh `{ type: "u" }` ngay.
    - Duyệt mọi lá `canDiscard(h, e, c)`, chọn lá tối thiểu hóa:
      `score(c) = arrange(h \ {c}, e).left + (hope(h, c) && !isLastTurn ? 6 : 0) - pts(c) * 0.01`
      *(giữ phỏm, giữ cạ khi chưa tới lượt cuối, bỏ lá lẻ điểm cao nhất khi hòa)*.
  - *(Map `BotLevel` của Avoria: `easy` có thể bỏ hệ số `hope` hoặc chọn top-2 ngẫu nhiên; `normal`/`hard` dùng đúng công thức BGVN trên.)*
- **`timeoutAction(view, seat)`:**
  - Nếu `stage === "draw"`: `{ type: "draw" }` (nếu `deckN > 0`, không thì `{ type: "eat" }`).
  - Nếu `stage === "discard"`: nếu `canU` → `{ type: "u" }`; ngược lại đánh lá điểm cao nhất thỏa `canDiscard`.
- **`forfeit(state, seat)`:**
  - Bàn 2 người: kết thúc ván, đối thủ còn lại thắng (chuyển toàn bộ phần thắng theo `GameResult`).
  - Bàn 3–4 người: đánh dấu ghế bỏ cuộc (đẩy xuống cuối bảng xếp hạng / tự động bốc-đánh hoặc kết thúc ván theo quy ước của `tienlen.ts`).

## 1.7. UI/UX & Thẩm Mỹ (`boards/tala.tsx`)

- **Bảng màu & mặt bàn:**
  - Accent cam đất `--acc: #c2410c`, nền ấm `#f4efe6`, mặt bàn nỉ xanh lá `radial-gradient(ellipse at 50% 40%, #2f8f63, #1d6b48)`, bo `22px`, viền trong `#ffffff1f`.
- **Header pill:** `🂠 Nọc {deckN} · lượt {min(opts.turns, turns[cur] + 1)}/{opts.turns}` (hoặc `🏁 Hết ván`).
- **Thẻ từng ghế (`.seats`, grid `repeat(auto-fit, minmax(110px, 1fr))`, mobile 2 cột):**
  - Tên + avatar + số lá úp `🂠 {n}` (hoặc `{pts} điểm` / `😵 móm` khi đã hạ). Ghế tới lượt viền cam `#c2410c` + halo; ghế đã hạ nền xanh nhạt `#f3f7ee`.
  - Hàng `Rác`: các lá rác xếp chồng ngang (`--cw: 26..38px`, margin `-0.45 * cw`); lá trên cùng nếu đang là `offer` phát sáng vàng `.hot` (`box-shadow: 0 0 0 2.5px #ffd54a, 0 0 14px #ffd54a`).
  - Hàng `Ăn` (đang đánh, nếu có lá đã ăn) → tự chuyển thành hàng `Phỏm` (sau khi hạ, nhóm từng phỏm tách bằng `gap: 10px`).
- **Giữa bàn (`.felt`):**
  - Trái: chồng **Nọc** mặt úp (`pickCardBack(tableId)`) + badge pill `{deckN} lá` (hoặc `Hết nọc`).
  - Phải: hiển thị lá `offer` to (`48..70px`, viền vàng `#ffd54a`) + tên người vừa đánh + dòng gợi ý trực tiếp (`"Lá này ghép được phỏm với bài bạn – ăn được!"` hoặc `"Không ghép được phỏm – bốc nọc thôi."`); hoặc thông báo `"🍽️ A ăn 7♥ của B"`.
- **Tay bài của mình (`.hand`):**
  - **Tự động gom phỏm trước, tách từng phỏm và nhóm lá lẻ bằng khoảng trống `.gap` (`0.5 * cardWidth`)**; dùng chồng động `--ov` tính từ `ResizeObserver` để vừa 1 hàng không tràn.
  - **Mã màu viền trên từng lá:**
    - `🟩 .in` (nằm trong phỏm): `box-shadow: 0 -4px 0 0 #33b36b`.
    - `🟧 .eat` (lá đã ăn — khóa): `box-shadow: 0 -4px 0 0 #f59e0b, 0 0 0 2px #f59e0b`.
    - `.no` (tới lượt đánh nhưng `canDiscard === false`): `filter: brightness(0.78)`.
    - `.sel` (đang chọn): nhấc `translateY(-14px)`, viền đỏ `#e0432f`.
  - **Chạm 2 lần vào cùng lá bài** ở `stage === "discard"` → đánh nhanh luôn (nếu vi phạm luật thì hiện toast lý do chuẩn).
  - Dải thông tin `.mine`: `🟩 trong phỏm · 🟧 lá đã ăn (phải giữ)` + `Điểm lá lẻ hiện tại: X` (+ `· chưa có phỏm (móm)` nếu 0 phỏm).
- **Thanh nút hành động (`.acts` có `.mg-turn-dock` khi `canAct`):**
  - `stage === "draw"`: nút `🍽️ Ăn lá này` (chỉ hiện khi `canEat`, là nút chính) + `🂠 Bốc nọc`.
  - `stage === "discard"`: nút `🎉 Ù!` (chỉ hiện khi `canU`, gradient cam-đỏ nhấp nháy `scale(1.05)`) + `🃏 Đánh {cardTxt}` (disabled khi chưa chọn lá).
- **Tổng kết cuối ván:** danh sách xếp hạng `1..n` kèm lý do (`ù – toàn phỏm` / `móm · lá lẻ: ...` / `X điểm · lá lẻ: ...`) và delta `+ / - xu`.

---

# PHẦN 2 — SÂM LỐC (`code: "sam"`)

## 2.1. Cấu Hình & Phạm Vi Luật BGVN

- **Số người chơi:** `min: 2, max: 5` (chơi offline/một mình mặc định thêm 3 bot → bàn 4 người).
- **Số lá mỗi người:** `HAND = 10`.
- **Tùy chọn bàn (`opts`):**
  - `sam`: `true` (mặc định — `Có báo Sâm`) hoặc `false` (`Không`).
- **Hằng số tính xu/phần (nên đưa vào `game-config`):**
  - `SAM_PAY = 20` (thắng báo Sâm ăn mỗi nhà 20; bị chặn Sâm đền `20 * (n - 1)`).
  - `CONG_PAY = 15` (cóng — chưa đánh được lá nào khi ván kết thúc).
  - `WHITE_PAY = 20` (ăn trắng ăn mỗi nhà 20).
- **Mã hóa & Sức mạnh lá bài (QUAN TRỌNG — KHÁC TIẾN LÊN):**
  - `c = 0..51`: `rank(c) = c >> 2` (`0=A, 1=2, 2=3, ..., 12=K`), `suitOf(c) = c & 3`.
  - **Chất KHÔNG phân hơn kém** (ví dụ `K♥` KHÔNG chặt được `K♠`, `2♥` KHÔNG chặt được `2♠`).
  - Sức mạnh lá lẻ / đôi / sám / tứ quý:
    ```ts
    export const power = (c: number) => (rank(c) + 11) % 13;
    // 3→0, 4→1, 5→2, 6→3, 7→4, 8→5, 9→6, 10→7, J→8, Q→9, K→10, A→11, 2→12 (2 lớn nhất)
    ```
  - Sắp xếp tay bài: tăng dần theo `power`, hòa thì tăng dần theo `suitOf`.
- **Các luật BGVN CỐ Ý ĐƠN GIẢN HÓA (KHÔNG thêm vào để giống hệt BGVN):**
  - **Không** có **đôi thông** (3 đôi thông / 4 đôi thông không tồn tại trong Sâm Lốc).
  - **Không** có phạt **thối 2 / thối tứ quý** riêng khi kết thúc (chỉ tính số lá còn lại hoặc cóng 15).
  - **Không** có luật **bắt buộc đánh 3♠** ván đầu (chọn ngẫu nhiên `first`, người đi đầu hoặc người báo Sâm đánh tự do bất kỳ bộ nào).
  - **Không** có **xin làng** nhiều vòng phức tạp — chỉ hỏi tuần tự 1 vòng từ `first`, **ai bấm `Báo Sâm` đầu tiên** lập tức giành quyền báo Sâm và đánh trước.
  - Ván **kết thúc ngay khi người đầu tiên hết bài** (hoặc ăn trắng / chặn Sâm thành công), không đánh tiếp tranh Nhì/Ba như Tiến Lên.

## 2.2. Nhận Dạng Bộ (`combo`) & Luật Chặt (`beats`)

### Nhận dạng bộ (`combo(cards)`)
Trả về `{ t: "single" | "pair" | "triple" | "four" | "straight", n: number, top: number }` hoặc `null`:

1. **Cùng số (`rs.every(r => r === rs[0])`):**
   - `n = 1` → `single`, `n = 2` → `pair`, `n = 3` → `triple` (sám cô), `n = 4` → `four` (tứ quý).
   - `top = power(cards[0])` (`0..12`, trong đó `2` có `top = 12`).
2. **Sảnh (`straight`):** yêu cầu `n >= 3` và tất cả `rank` khác nhau (`new Set(rs).size === n`), **không cần cùng chất**:
   - Sắp mảng `rank` gốc (`A=0, 2=1, ..., K=12`) tăng dần thành `s`:
   - **Trường hợp 1 — Sảnh thường / Át thấp (`A-2-3`, `2-3-4`, `3-4-5`, ..., `J-Q-K`):**
     - `s` liên tiếp từng bước `+1` → hợp lệ với **`top = s[n - 1]`** (`2..12`).
     - Ví dụ thứ tự mạnh dần sảnh 3 lá: `A-2-3` (`top=2`) `<` `2-3-4` (`top=3`) `<` `3-4-5` (`top=4`) `< ... <` `J-Q-K` (`top=12`).
   - **Trường hợp 2 — Sảnh Át cao (`...Q-K-A`, vd `Q-K-A`, `10-J-Q-K-A`, `5-6-7-8-9-10-J-Q-K-A`):**
     - `s[0] === 0` (có Át) và phần còn lại `s.slice(1)` khớp chính xác `13 - (n - 1) .. 12` → hợp lệ với **`top = 13`** (mạnh nhất trong mọi sảnh cùng độ dài).
   - **Cấm `K-A-2`:** `s = [0, 1, 12]` không thỏa cả 2 trường hợp → trả `null`.

### Luật chặt (`beats(tableCombo, playCombo)`)
- Nếu bàn trống (`!a`): bất kỳ `b != null` nào đều hợp lệ.
- **Tứ quý chặt lá 2 lẻ:** `b.t === "four" && a.t === "single" && a.top === 12` → `true`.
  *(Lưu ý: Tứ quý KHÔNG chặt được đôi 2; 2 tứ quý so nhau bằng `b.top > a.top`.)*
- **Chuẩn:** `a.t === b.t && a.n === b.n && b.top > a.top` (cùng loại, cùng số lá, **lớn hơn hẳn**, không xét chất).

### Luật cấm về bằng 2 (`badFinish(hand, cards)`)
```ts
export const badFinish = (hand: number[], cards: number[]) =>
  cards.length === hand.length &&
  cards.some((c) => rank(c) === 1) &&
  !hand.every((c) => rank(c) === 1);
```
- **Ý nghĩa chính xác (edge case quan trọng):**
  - Nếu đánh hết tay bằng một bộ có chứa lá `2` (ví dụ đánh sảnh `A-2-3` để hết bài) → **BỊ CẤM** (`"Không được về bằng 2 – đánh 2 ra trước đi."`).
  - Ngoại lệ **chống deadlock** của BGVN: nếu trên tay **chỉ còn toàn lá 2** (ví dụ còn đúng 1 lá `2` hoặc đôi `2`), `!hand.every(rank === 1)` là `false` nên vẫn cho phép đánh hết bài để ván không bị kẹt vĩnh viễn.

## 2.3. Ăn Trắng (`white(hand)`) — Kiểm Tra Ngay Khi Chia Bài

Sau khi chia 10 lá cho mỗi ghế, duyệt theo vòng từ ghế `first` (`(first + i) % n`), **người đầu tiên khớp** lập tức thắng ăn trắng (`finish(s, seat, { white: kind })`, bỏ qua luôn vòng báo Sâm).

Thứ tự kiểm tra ưu tiên đúng 5 trường hợp:
1. **`"Tứ quý 2"`:** `cnt[1] === 4` (có đủ 4 lá 2).
2. **`"Sảnh rồng"`:** `combo(hand) != null` (cả 10 lá tạo thành 1 sảnh hợp lệ — gồm `A..10`, `2..J`, `3..Q`, `4..K`, `5..A`).
3. **`"Đồng màu"`:** cả 10 lá đều đen (`suitOf(c) < 2`, tức ♠/♣) HOẶC cả 10 lá đều đỏ (`suitOf(c) >= 2`, tức ♦/♥).
4. **`"Ba sám cô"`:** `Object.values(cnt).filter(x => x >= 3).length === 3` *(lưu ý: bộ 4+3+3 cũng khớp điều kiện `>= 3`)*.
5. **`"Năm đôi"`:** `Object.values(cnt).reduce((n, x) => n + (x >> 1), 0) === 5` *(lưu ý: tứ quý được tính `4 >> 1 = 2` đôi)*.

## 2.4. Vòng Báo Sâm, Chơi Bài & Kết Thúc (`apply`)

### Giai đoạn 1: `stage === "sam"` (chỉ chạy nếu `opts.sam === true` và không ai ăn trắng)
- Hỏi lần lượt từng ghế từ `first`:
  - `{ type: "sam" }`: đặt `s.sam = seat`, chuyển ngay `stage = "play"`, giữ nguyên `turn = seat` (**người báo Sâm được đánh đầu tiên**), `last = { type: "sam", by: seat }`.
  - `{ type: "skip" }`: đánh dấu `asked[seat] = true`, chuyển `turn = (turn + 1) % n`. Khi mọi ghế đã `asked` mà không ai báo → `stage = "play"`, `turn = first`.

### Giai đoạn 2: `stage === "play"`

| `action` | Điều kiện hợp lệ | Lý do từ chối chuẩn BGVN | Biến đổi state |
|---|---|---|---|
| `{ type: "pass" }` | `table != null` | `"Bạn đang cầm lượt – phải đánh."` | `passed[seat] = true`, `last = { type: "pass", by: seat }`. Nếu chỉ còn đúng 1 ghế chưa `passed` và chính là `tableBy` → xóa bàn (`table = null`), reset toàn bộ `passed` về `false`, chuyển `turn = tableBy`. Ngược lại gọi `advance(s)` sang ghế kế tiếp chưa `passed`. |
| `{ type: "play", cards }` | `canPlay(s, seat, cards) === null` | `"Chọn lá trên tay bạn."` / `"Mấy lá này không thành bộ."` / `"Không chặt được bài trên bàn."` / `"Không được về bằng 2 – đánh 2 ra trước đi."` | Ghi `block = Boolean(s.sam != null && s.table && s.tableBy === s.sam && seat !== s.sam)`. Xóa `cards` khỏi `hands[seat]`, `played[seat]++`, đặt `table = { cards: sortHand(cards), cb }`, `tableBy = seat`, `last = { type: "play", by: seat, cards }`.<br>1. Nếu `block === true` → **kết thúc ngay** `finish(s, seat, { block: true })` (chặn Sâm thành công!).<br>2. Nếu `hands[seat].length === 0` → **kết thúc ngay** `finish(s, seat)`.<br>3. Ngược lại `advance(s)`; nếu quay lại đúng `seat` → reset `table = null` và reset `passed`. |

### Công thức tính xu/phần (`finish(s, winner, extra)`)
Mỗi ghế thua `p !== winner` trả `pay` cho `winner` (tổng dồn `chips[winner] = +pot`, `chips[p] = -pay`):

| Kịch bản kết thúc | `pay` của mỗi ghế thua `p` |
|---|---|
| **Ăn trắng (`extra.white`)** | `WHITE_PAY = 20` |
| **Chặn Sâm thành công (`extra.block`)** | Nếu `p === s.sam` → **`SAM_PAY * (n - 1)` (`20 * (n - 1)`)** (đền cả làng); các ghế khác trả **`0`**! |
| **Báo Sâm thành công (`s.sam === winner`)** | `SAM_PAY = 20` |
| **Thắng thường** | Nếu `played[p] > 0` → **`hands[p].length`** (1 phần/lá còn lại); nếu `played[p] === 0` (cóng) → **`CONG_PAY = 15`**. |

## 2.5. Liệt Kê Bộ (`allCombos`), Bot, Timeout & Forfeit

- **`allCombos(hand)` (dùng chung cho Bot và nút `💡 Gợi ý`):**
  1. Nhóm lá theo `rank` (đã sort theo `power`/`suit`): với mỗi nhóm có `m` lá, sinh 1 đại diện cho mỗi cỡ `k = 1..m` (`cs.slice(0, k)`).
  2. Sinh mọi sảnh dài `>= 3` theo 2 thứ tự:
     - Thứ tự Át thấp (`[0, 1, 2, ..., 12]`): sinh mọi đoạn liên tiếp hiện diện trong `by`.
     - Thứ tự Át cao (`[1, 2, ..., 12, 0]`): chỉ giữ các đoạn kết thúc bằng `0` (Át) và KHÔNG chứa `1` (lá 2), kiểm tra lại qua `combo(cards)`.
  3. Loại trùng bằng key `sortHand(cs).join(",")`.
- **Bot BGVN (`sam/js/bot.js`):**
  - Ở `stage === "sam"`: chỉ báo Sâm nếu có **`>= 3` lá 2** VÀ **`>= 8` lá lớn (`power >= 10`, tức K/A/2)**; ngược lại `skip`.
  - Lọc `opts` = tất cả `allCombos(h)` thỏa `(!table || beats(table.cb, cb)) && !badFinish(h, cs)`.
  - Nếu `opts` rỗng: có `table` thì `pass`, bàn trống thì đánh `[h[0]]`.
  - Nếu có bộ đánh **hết tay trong 1 lượt** (`o.cs.length === h.length`) → đánh ngay!
  - **Khi cầm lượt (`!table`):**
    1. Ưu tiên bộ nhiều lá (không phải tứ quý), sắp dài nhất trước rồi `top` nhỏ nhất trước; nếu `top < 11` (dưới Át) → đánh ngay.
    2. Nếu đánh lá lẻ: kiểm tra `minOther = min(số lá đối thủ)`. Nếu **có đối thủ báo 1 (`minOther === 1`)** → đánh **lá lẻ LỚN NHẤT** để chặn; ngược lại đánh **lá lẻ NHỎ NHẤT**.
  - **Khi theo vòng (`table != null`):**
    1. Lọc bỏ `four` trừ khi đang chặt `2` (`table.cb.top === 12`) hoặc chặt `four` khác; chọn bộ có `top` nhỏ nhất.
    2. Nếu phải tung `2` (`best.cb.top >= 12`) mà mình còn `> 4` lá và đối thủ gần nhất vẫn còn `> 2` lá → xác suất `50%` `pass` để giữ 2.
- **`timeoutAction(view, seat)`:**
  - `stage === "sam"` → `{ type: "skip" }`.
  - `stage === "play"`: nếu `table != null` → `{ type: "pass" }`; nếu bàn trống → đánh lá nhỏ nhất thỏa `!badFinish` (fallback `[hand[0]]`).
- **`forfeit(state, seat)`:**
  - Nếu bàn 2 người: kết thúc ngay, người còn lại thắng.
  - Nếu bàn 3–5 người: xử lý tương tự `tienlen.ts` (đánh dấu bỏ cuộc / bỏ lượt vĩnh viễn cho ghế đó hoặc kết thúc ván nếu là người đang báo Sâm).

## 2.6. UI/UX & Thẩm Mỹ (`boards/sam.tsx`)

- **Bảng màu & mặt bàn (phân biệt rõ với Tiến Lên & Tá Lả):**
  - Accent xanh dương `--acc: #1d4ed8`, `--acc2: #38bdf8`, nền xanh nhạt `#eef3f8`.
  - Mặt bàn nỉ **xanh dương đậm** `radial-gradient(ellipse at 50% 40%, #2b5fa8, #1c3f78)`.
- **Header pill:**
  - `🔥 Ai báo Sâm?` (ở `stage === "sam"`).
  - `🃏 Lượt mới – đánh gì cũng được` (bàn trống).
  - `🃏 Đang chặt {lá lẻ / đôi / sám cô / tứ quý / sảnh N lá}`.
  - `🏁 Hết ván`.
- **Thẻ đối thủ (`.seats`, chỉ hiển thị đối thủ trừ khi đang làm khán giả):**
  - Avatar + tên + số lá `🂠 {n}` + hàng mặt sau lá bài mini (`16..22px`, chồng `-0.6 * cw`, tối đa 10 lá).
  - **Badge trạng thái nổi bật:**
    - `🔥 báo Sâm` (pill đỏ `.tag.hot`: `#ffe1dc` / `#c0271d`).
    - `báo 1` (pill đỏ `.tag.hot` khi `n === 1 && !ended` — nhắc người chơi chặn lá to!).
    - `bỏ lượt` (pill xám + giảm opacity ghế `.passed` `0.6`).
  - Khi `ended`: lật ngửa toàn bộ bài còn lại (`reveal[seat]`) ngay trên từng thẻ đối thủ.
- **Giữa bàn (`.felt`):**
  - Hiện bộ bài vừa đánh chồng `-0.5 * cw` + tên người đánh + tên loại bộ (`lá lẻ`, `đôi`, `sám cô`, `tứ quý`, `sảnh`).
  - Ở `stage === "sam"`: `"🔥 Báo Sâm? Tới bạn quyết định."` hoặc `"Chờ X…"`.
- **Tay bài của mình:**
  - Xếp theo `power` tăng dần (3 → 2), chọn nhiều lá bằng tap toggle (`sel` Set), nhấc `-14px` viền đỏ; tự xóa lá không còn trong tay khi bàn đổi.
- **Thanh lời nhắc & nút hành động (`.acts` có `.mg-turn-dock` khi `canAct`):**
  - `stage === "sam"`: **`🔥 Báo Sâm`** (gradient cam-đỏ nhấp nháy) + **`Không báo`**.
  - `stage === "play"`:
    - Dòng `.msg` báo phản hồi trực tiếp theo `canPlay`: lý do lỗi nếu chọn sai, hoặc `"Bộ này đánh được 👍"`.
    - Nút **`🙅 Bỏ lượt`** (chỉ hiện khi `table != null`) + **`💡 Gợi ý`** *(chỉ hiện khi `hints === true`! Bấm liên tiếp xoay vòng qua danh sách `allCombos` hợp lệ, ưu tiên bộ dài nhất khi cầm lượt và `top` nhỏ nhất khi chặt)* + **`🃏 Đánh {N} lá`** (disabled nếu chưa chọn hoặc `canPlay` lỗi).
- **Âm thanh (dùng lại `apps/web/src/lib/minigame-sfx.ts`):**
  - Bổ sung tiếng riêng cho `sam` (fanfare 3 nốt tăng `392 → 523 → 784Hz`) khi có người báo Sâm, `eat` (`520 → 780Hz`) khi ăn bài ở Tá Lả, tái dùng tiếng đánh/bỏ lượt/kết thúc hiện có.

---

# PHẦN 3 — PROMPT DÙNG NGAY CHO CLAUDE

```text
Hãy triển khai đầy đủ 2 game bài mới là Tá Lả (code: "tala") và Sâm Lốc (code: "sam") cho Avoria Life, bám sát 100% đặc tả luật, thuật toán, bot và giao diện đã tổng hợp từ boardgamevui.com tại:
- docs/references/bgvn-tala-sam-spec.md
- docs/references/bgvn-minigame-ui-guide.md (mục 0 & 1 về shared layer)

Phạm vi triển khai (đọc AGENTS.md và docs/engineering/STRUCTURE.md trước khi sửa):
1. Config (`packages/game-config/src/minigame.ts`):
   - Thêm "tala" và "sam" vào MINIGAME_CODES và MinigameSchema.games (tier: "card_party", venues phù hợp như tienlen, presets/tweaks: Tá Lả có turns [4, 3], Sâm Lốc có sam [true, false], và các hằng số payout của Sâm/Tá Lả).
2. Domain (`packages/domain/src/minigame/games/tala.ts`, `sam.ts` + đăng ký trong `registry.ts`):
   - Thuần logic bất biến (clone state), server-authoritative, ẩn bài đối thủ & nọc trong `view(state, seat)`.
   - Tá Lả: mã bài 0..51 (A=0..K=12), `candidates` tách cả bộ 4 lẫn 4 bộ 3, `arrange(cards, must)` tối đa 1 lá ăn/phỏm + tie-break nhiều phỏm hơn, `canEat`/`canDiscard`/`uCard` (gồm cả ù 10 lá `-1` và ù 9 lá), `settle` + `fits` gửi nối tiếp ưu tiên lá điểm cao nhất (chỉ khi có >=1 phỏm), xếp hạng 4 tầng (ù → !móm → ít điểm → hạ trước), payout (ù 5 / nhì 1 / ba 2 / bét 3 / móm 4), `bot` + `timeoutAction` + `forfeit`.
   - Sâm Lốc: mã bài 0..51 (A=0..K=12), `power = (rank+11)%13` (không xét chất), `combo` (A-2-3 top=2 < 2-3-4 top=3 < ... < J-Q-K top=12 < Q-K-A top=13; cấm K-A-2), `beats` (tứ quý chặt 1 lá 2, không đôi thông), `badFinish` chống deadlock khi toàn 2, 5 trường hợp `white` ăn trắng theo đúng thứ tự ưu tiên, vòng `sam` → `play`, chặn Sâm kết thúc ngay & đền `20*(n-1)`, thắng thường đếm lá hoặc cóng `15`, `allCombos` + `bot` (kể cả chặn báo 1) + `timeoutAction` + `forfeit`.
3. Tests (`packages/domain/src/minigame/__tests__/tala.test.ts` & `sam.test.ts`):
   - Viết Vitest unit test phủ toàn bộ edge case trọng yếu của cả 2 game (tách bộ 4 sang phỏm dây, 2 lá ăn không chung phỏm, cấm đánh vỡ phỏm ăn, gửi bài nối tiếp, hòa điểm xét người hạ trước, ù 10 lá & 9 lá; Sâm: A-2-3 vs Q-K-A vs K-A-2, chất không hơn kém, tứ quý chặt 2, badFinish + toàn 2, 5 loại ăn trắng, chặn Sâm đền cả làng, cóng 15, không lộ bài trong view).
4. Frontend (`apps/web/src/components/minigame/boards/tala.tsx`, `sam.tsx`, đăng ký trong registry board + `QuickRules.tsx` + CSS):
   - Tái dùng `PlayingCard` và `pickCardBack`, BẮT BUỘC truyền `{ rank, suit }` thay vì `{ code }` để tránh lệch mã Tiến Lên.
   - Đúng layout/màu sắc BGVN (Tá Lả nỉ xanh lá, gom phỏm tách `.gap`, 🟩 trong phỏm / 🟧 đã ăn / dim không đánh được / double-tap đánh nhanh / nút Ù nhấp nháy; Sâm Lốc nỉ xanh dương đậm, badge `🔥 báo Sâm` & `báo 1`, nút `💡 Gợi ý` xoay vòng chỉ bật khi `hints === true`, lật bài cuối ván).
   - Tái dùng `lib/minigame-sfx.ts` và `.mg-turn-dock`.
5. Kiểm chứng: chạy typecheck, vitest cho domain, và build web; báo cáo rõ các lệnh đã chạy + nhắc đồng bộ Notion trang 27.
```
