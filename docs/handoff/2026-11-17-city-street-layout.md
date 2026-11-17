# Quy hoạch hẻm và cụm nhà khu phố

## Phạm vi và lý do

Theo yêu cầu PO: mở hẻm rẽ nhánh, gom nhà quanh ngã ba/chợ/công viên, đồng bộ phố 3D và bản đồ 2D, giữ luật khoảng cách hiện có. Không đổi POI, spawn, zone, tốc độ, level mở khóa hay schema database.

Đối chiếu Notion 28.6 (ADR-033/045): giữ hai zone nối bằng Đường Hoa Sữa, PD-03 160 m / 400 m. Không đổi trạng thái Accepted/Proposed của tài liệu.

## Thay đổi

- `packages/game-config/src/world.ts`: giữ 6 đoạn đường trục; thêm 16 đoạn hẻm rộng 4 m, có ngã ba, ngõ gấp khúc và nhánh cụt. Bố trí lại nhà dân thành cụm nhỏ, thay đổi khoảng lùi và hướng mặt tiền; tổng layout có 22 đoạn đường và 79 lô công trình. `BUILDINGS` tiếp tục cung cấp collider dùng chung client/server.
- Xóm Chợ: các nhánh quanh chợ/Thú Y, ngã ba tiệm hạt giống, vòng ngõ xóm trà đá. Bến Sen: nhánh sau khu trò chơi, ngõ ven mép Tây công viên, cụm nhà ven sông. Chừa sân POI, vòng ghế công viên, sân khấu và bến câu.
- `apps/web/src/components/CityPoiNav.tsx`: minimap và bản đồ lớn cùng đọc `ROADS`/`BUILDINGS`; thêm lớp vỉa hè, hướng sống mái theo mặt tiền. Sửa sông về y=156 và cầu theo `PIER`, đồng bộ mảng công viên/quảng trường và trạng thái ẩn cây với 3D. Cảnh 3D tự nhận layout mới qua consumer hiện có, không cần sao chép tọa độ.
- `packages/game-config/test/world.spec.ts`: thêm kiểm tra tính liên thông của mạng đường, nhà không đè lòng đường, tim đường thông suốt, và lộ trình A* hợp lệ tới mọi POI P1. Khóa lại hai ngưỡng PD-03 bằng giá trị 160/400.

## Khoảng cách

Giữ đúng phép đo hiện có trong `world.spec.ts`: khoảng cách thẳng `distance(gate, poi.at)`. Điểm dùng hằng ngày xa nhất là Chợ Trời **150 m**; POI P1 xa nhất là Văn phòng Phường **389,0 m**. Không nới ngưỡng để làm test pass.

Khoảng cách trên khác tổng chiều dài tuyến A* bám đường. Đã đo riêng: Cổng → Chợ Trời khoảng 196,4 m theo tuyến dẫn đường; Cổng → Văn phòng Phường khoảng 478,1 m. Không tuyên bố mọi tuyến A* nằm trong 160/400 m; nếu muốn áp PD-03 lên độ dài tuyến thực tế thì cần chốt lại yêu cầu quy hoạch/đo khoảng cách, thay vì âm thầm thay nghĩa luật hiện có.

## Kiểm chứng

- `pnpm exec vitest run packages/game-config/test/world.spec.ts packages/game-client/test/city-surface.spec.ts apps/api/test/city.spec.ts apps/realtime/test/gateway.spec.ts`: **52 tests pass** trước khi thêm hai assertion khóa ngưỡng; chạy lại world test sau assertion ở bước cuối.
- `pnpm --filter @avoria/game-config build`, `pnpm --filter @avoria/game-client build`, `pnpm --filter @avoria/realtime build`: pass.
- `pnpm --filter @avoria/game-config typecheck`, `pnpm --filter @avoria/web typecheck`: pass.
- Prettier và `git diff --check` trên các file sửa: pass.
- Trình duyệt thật `localhost:3000/play`: vào phố qua event `enterCity` của bridge hiện có; quan sát cảnh 3D và bản đồ lớn. DOM của minimap và bản đồ lớn đều có **22 lòng đường, 22 lớp vỉa hè, 79 lô nhà**. Không có console error; còn warning `THREE.Clock` deprecated từ trước.
- Gateway development ban đầu không chạy; đã khởi động `pnpm --filter @avoria/realtime dev`, health `status=ok`, `redis=ready`, vào phố thành công.
- Đã đồng bộ mô tả quy hoạch vào Notion 27, mục Thành phố Avoria. Không đổi task status.

Chưa kiểm tra toàn bộ góc phố bằng playtest, WebGL2 fallback hay benchmark GPU. Không có migration/config mới. Cần reload client đang mở để nạp layout mới; các process server phải dùng bản build `game-config` cùng phiên bản.
