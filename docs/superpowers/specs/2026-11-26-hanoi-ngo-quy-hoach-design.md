# Quy hoạch lại lòng khối phố Hoàn Kiếm: ngõ/ngách + xếp nhà không chồng + giảm tam giác

Người yêu cầu và review: Claude. Người làm: Codex. Người duyệt cuối: PO.

## 1. Vì sao làm
Khung phố lớn đã ổn. Trong lòng khối thì nhà tự lấp (`fill`) xếp thành lưới, mỗi vùng chỉ có 1 lối 3,5 m thông ra phố. Phần lớn nhà ở giữa khối không có mặt tiền quay ra lối nào nên trông bơ vơ. Ngõ thật **có trong dữ liệu OSM nhưng đang bị lọc bỏ** ở `simplify_roads` (`scripts/import-osm-vector-tile.py`), vì hàm này chỉ giữ phố có tên "Phố/Đường/Cầu". Cảnh hiện khoảng 2 triệu tam giác, đã nặng.

Mục tiêu: lòng khối có **ngõ/ngách giản lược theo ngõ thật**, nhà xếp thành dãy quay mặt ra phố hoặc ngõ, **mỗi vị trí đúng 1 nhà**, nhìn không lặp, và **tổng tam giác giảm** so với hiện tại.

## 2. Số liệu đo trước (Claude, 2026-11-26)
- Tile nguồn: `https://tiles.openfreemap.org/planet/20261115_080022_pt/14/13009/7212.pbf`.
- Lệnh gốc: `import-osm-vector-tile.py --tile 14 13009 7212 --bbox 105.8490 21.0245 105.8558 21.0330 --shift 145.47 -55.66 --simplify-roads`.
- Số lối nằm trong lòng khối (không nằm trong 9 m quanh phố có tên, không nằm trong vườn hoa): path 96 lối/3.221 m, service 27/1.217 m, minor 6/340 m.
- Tile **không có thẻ bề rộng**.
- Bản đồ hiện tại (`packages/game-config/src/hanoi-map.ts`) có 2.428 nhà đang hiện: 1.346 nhà fill, 546 nhà mặt phố, 536 nhà OSM. Có **8 cặp chồng nhau trên 1 m²**. OSM gốc có 43 cặp.

## 3. Phạm vi
Trong phạm vi:
- `scripts/import-osm-vector-tile.py` (lọc ngõ)
- `scripts/hanoi-frontage.py` (fill theo ngõ)
- Sinh lại `hanoi-map.ts` và `apps/web/public/maps/hanoi-preview.json`
- Dựng ngõ ở game-client: dùng lại đường hẹp `path`/`minor` có sẵn
- Tối ưu tam giác ở `packages/game-client/src/hanoi/*`

Ngoài phạm vi, **cấm đụng**:
- Vị trí và kích thước landmark (`FIXED_LANDMARKS`, `LANDMARK_POINTS`, các nhà `glb`)
- `LOT_REQUESTS`, `OPEN_SPACES`, `PROTECTED_IDS`, điểm NPC, vườn hoa, hồ
- Phố có tên và chiều đường một chiều
- Không đổi gameplay. Nếu buộc phải đổi thì dừng lại và báo.

## 4. Yêu cầu

### R1. Ngõ giản lược từ OSM
- Giữ lối `path`/`service`/`minor` không tên nằm trong lòng khối (định nghĩa như mục 2).
- Đơn giản hoá đường cong (Douglas-Peucker khoảng 1,5 m). Bỏ nhánh cụt ngắn hơn 15 m. Đầu ngõ cách phố dưới 6 m thì nối thẳng vào tim phố. Gộp các ngõ song song cách nhau dưới 8 m.
- Gắn loại để có bề rộng cố định:
  - `ngo`: 3,0 m. Gồm service, minor, và path có hai đầu đều chạm phố.
  - `ngach`: 2,0 m. Các path còn lại.
- Ngõ không có vỉa hè.
- Thêm `kind` mới thì phải cập nhật type trong `hanoi-map.ts` và `roadWidth` ở `apps/web/src/app/lab/hanoi/hanoi-roads.ts`.
- Ngõ đi bộ được và nằm trong đồ thị đi bộ. Xe **không** chạy vào ngõ: chỉ đường lái xe và traffic phải loại `ngo`/`ngach`.
- Ngõ không được cắt qua các vùng cấm ở mục 3. Đoạn nào cắt qua thì bỏ đoạn đó.

### R2. Xếp nhà theo phố và ngõ (thay cho lưới fill hiện tại)
- Lô fill cắm theo **cạnh lối**: chạy dọc từng phố và từng ngõ.
- Mặt tiền (`front`) quay ra lối gần nhất trong `front_reach`. Lô không với tới lối nào thì **không đặt nhà**; phần đất đó để làm sân trong hoặc ngách cụt. Không được có nhà không có lối vào.
- Kích thước giữ theo `FILL`/`FILL_FRENCH` hiện có. Nhà quay ra ngõ thấp hơn 1 tầng so với nhà mặt phố cùng khối (`floors` 2–3).
- Bỏ "1 ngõ chính 3,5 m": ngõ thật thay vai trò này. Khối nào không có ngõ OSM nhưng lõi khối rộng quá 40 m thì được sinh **1** ngõ thẳng ra phố, như logic cũ.

### R3. Mỗi vị trí 1 nhà
- Sau khi sinh, kiểm tra toàn bộ nhà đang hiện: **0 cặp chồng nhau trên 0,1 m²**. Nhà nào lấn lòng ngõ hoặc lòng đường thì cắt bớt hoặc bỏ.
- Nhà OSM nhỏ chồng lên nhà mặt phố hoặc nhà fill: ẩn bên **nhỏ hơn**, trừ landmark và `PROTECTED_IDS`.
- Thêm 1 test vitest (cạnh `apps/web/test/hanoi-walk.spec.ts`) để khẳng định 0 chồng và không nhà nào nằm trên lòng đường hay lòng ngõ.

### R4. Chống lặp giữa hai nhà kề nhau (theo Notion "Đối chiếu Phố Có Hẹn" mục 6.2)
Hash ổn định theo id lô (đừng dùng random theo toạ độ vùng). Mỗi quyết định nhận `prev` là nhà bên cạnh cùng dãy.
1. Hai nhà kề nhau có bề ngang chênh dưới 0,3 m và cùng số tầng: đổi số tầng nhà sau. Cấm 3 nhà thấp (tối đa 2 tầng) liền nhau.
2. Cấm 2 nhà kề nhau cùng màu gốc trong `HOUSE_PALETTE` (`hanoi-houses.ts`). Sau đó lệch nhẹ màu theo hash.
3. Trùng hàng xóm cả 3 thứ "số tầng + kiểu cửa sổ + ban công" thì lật sang biến thể khác. Kiểu cửa tầng trệt cấm trùng hàng xóm.
4. Cấm quá 3 nhà cùng một biến thể mặt tiền (`facade-*`) liền nhau trong một dãy.

Áp dụng cho cả nhà mặt phố lẫn nhà ngõ. Làm trong code sẵn có (`frontage.ts`, `hanoi-houses.ts`), không tạo hệ mới.

### R5. Không lag: ngân sách tam giác
Đo trước, sửa sau:
- **Bước 0**: in bảng tam giác của từng lớp: buildings, contact, windows, details, shops, signs, props/nha-ong, trees, crowd. Đo ở 2 góc: tầm mắt người đi bộ tại Hàng Hành (trong game) và camera trên cao /lab/hanoi. Lấy số từ `renderer.info` và tổng `index.count/3` theo từng `ChunkedMesh`. Ghi bảng này vào báo cáo.
- Ngân sách sau khi làm:
  - Tổng tam giác cả cảnh **≤ 1,2 triệu** (hiện khoảng 2 triệu).
  - Tam giác vẽ ra mỗi frame ở tầm mắt phố **≤ 600 nghìn**.
  - Draw calls không tăng.
  - Ngõ mới thêm không quá 30 nghìn tam giác.

Các cách giảm, làm theo thứ tự hiệu quả và dừng khi đạt ngân sách:
1. **Bỏ tường chung và tường áp lưng** (backhidden, mục 7.3 Notion). Tường nào nằm trọn trong hoặc áp sát dưới 0,3 m vào nhà bên cạnh thì không dựng, kể cả nửa mái phía đó. Nhà phố ống áp vai nhau nên đây là phần tiết kiệm lớn nhất.
2. **Nhà fill quay ra ngõ dùng mặt tiền rút gọn**: khối, mái, cửa sổ phẳng trong texture hoặc atlas. Không dựng hình học cửa chớp, ban công, phào. Mặt tiền đầy đủ chỉ dành cho nhà mặt phố có tên.
3. **Không dựng mặt đáy** của mọi khối. Mặt bên của chi tiết ốp sát tường (ở trong dưới 0,12 m) thì bỏ mặt sau. **Không** bỏ mặt mái, vì có camera nhìn từ trên.
4. **Thu khoảng cách**: chi tiết nhà ngõ ẩn từ 120 m (dùng `ChunkedMesh maxDistance`). Chi tiết mặt phố giữ `detailDistance` 200 m. Bóng đổ giữ `shadowDistance`.
5. **Bỏ hoa sân thượng** (PO chốt): nhánh "giàn hoa giấy + chậu cây sát lan can mặt tiền" (`if (r > 0.7)`) trong `rooftop()` ở `packages/game-client/src/hanoi/roofs.ts` **bỏ hẳn ở mọi nhà**. Đây là hoa trên sân thượng (tầng trên cùng). Hoa ban công và cây rủ lan can ở mặt tiền (`frontage.ts`, `nha-ong.ts`) giữ nguyên. Giữ lại tum, bồn nước, mái tôn và dù cà phê.
6. Cuối cùng còn thiếu mới được làm LOD khối gộp xa, và phải báo trước khi làm.

Không thêm thư viện. Không đổi renderer hay tone mapping.

## 5. Tiêu chí nghiệm thu (Claude sẽ kiểm)
1. Script chạy lại sinh ra đúng dữ liệu, lệnh ghi ở đầu `hanoi-map.ts`. Chạy 2 lần cho cùng kết quả (deterministic).
2. Có số liệu: số ngõ, tổng m ngõ, số nhà đang hiện theo từng loại, **0 cặp chồng nhau**, 0 nhà không có lối vào.
3. Bảng tam giác trước/sau cho từng lớp và 2 góc nhìn đạt ngân sách R5. Có FPS hoặc frame time trước/sau trên cùng máy.
4. Ảnh trước/sau: chụp cùng góc ở 4 chỗ (Hàng Hành, khối giữa Hàng Bạc/Hàng Bè, Tràng Tiền, nhìn từ trên /lab/hanoi). Thấy rõ ngõ và dãy nhà quay ra ngõ.
5. Pass các lệnh `pnpm typecheck`, `pnpm lint` và `pnpm test` cho các test liên quan (`hanoi-walk`, `hanoi-roads`, test mới ở R3, `scripts/test_import_osm_city.py`).
6. Đi bộ được vào ngõ. Xe không chạy vào ngõ. NPC và landmark đúng chỗ cũ.

## 6. Quy tắc làm việc
- Làm trên nhánh riêng. **Chỉ stage file mình sửa**, không dùng `git add -A`. Không push, không deploy.
- Ghi `// shortcut:` cho chỗ làm tắt. Comment viết tiếng Việt như code xung quanh.
- Làm theo `AGENTS.md`, `docs/engineering/STRUCTURE.md` và skill `avoria-game-client`.
- Mập mờ ở đâu thì **hỏi**, đừng tự đoán. Đặc biệt các chỗ: ngõ đâm vào vùng cấm, ngân sách không đạt sau bước 5, muốn đổi landmark.
- Báo cáo theo thứ tự: số liệu mục 5, rồi danh sách file đổi, rồi các quyết định tự chốt kèm lý do.
