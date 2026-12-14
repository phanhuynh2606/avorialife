# Mũi tên chỉ đường theo làn phải

Task Notion https://app.notion.com/p/431c4975382581b4b30af183b3673ef4

## Cách xử lý

`NavTrail` nhận trạng thái lên xuống xe qua sự kiện `rideControls`. Hàm `offsetNavTrail` tạo đường hiển thị riêng, nhận diện từng cạnh bằng `HANOI_ROAD_GRAPH` và dời theo hướng phải trong mặt XZ. `hanoiNavLaneOffset` dùng `roadWidth / 4` để đặt mũi tên giữa mỗi nửa lòng đường hai chiều. Đường một chiều (cả metadata OSM và nhánh phân làn), lối bộ, ngõ và đường service có offset bằng 0.

Hai đoạn lệch làn được nối bằng cubic Bézier với tiếp tuyến theo hướng chạy. Khoảng lùi mỗi đầu giới hạn ở nửa độ dài đoạn để cung trên đoạn ngắn không chồng nhau. Các đoạn nối ngoài cạnh đồ thị giữ vị trí cũ. Vòng đích lấy từ tuyến gốc.

## Ảnh kiểm chứng local

Ảnh chụp bằng Orca browser, WebGL2 fallback, preset Thấp, camera từ trên xuống. Dùng GameCanvas, City và NavTrail thực tế qua một trang QA tạm thời. Trang tạm đã được gỡ sau kiểm tra. Tọa độ dưới đây thuộc HANOI_MAP, chuyển bằng toHanoiWorld.

| Cảnh | Tuyến | Tâm camera |
| --- | --- | --- |
| straight | (327.16, 339.64) → (353.63, 347.79), phố Tràng Tiền | (340, 344) |
| turn | (369.8, 287.04) → (353.63, 347.79) → (327.16, 339.64), Nguyễn Xí rẽ vào Tràng Tiền | (351, 331) |

Camera mặc định TopDownCamera đặt ở (x, 85, z + 38), nhìn về (x, 0, z). Ảnh trước dùng build 51bdfe95, ảnh sau dùng bản sửa. Cảnh đêm theo giờ máy, nên độ sáng mũi tên và trạng thái tải facade có thể khác giữa hai ảnh.

| Chế độ | Trước | Sau |
| --- | --- | --- |
| Lái xe, đoạn thẳng | [Ảnh](straight-drive-before.png) | [Ảnh](straight-drive-after.png) |
| Lái xe, rẽ | [Ảnh](turn-drive-before.png) | [Ảnh](turn-drive-after.png) |
| Đi bộ, đoạn thẳng | [Ảnh](straight-walk-before.png) | [Ảnh](straight-walk-after.png) |
| Đi bộ, rẽ | [Ảnh](turn-walk-before.png) | [Ảnh](turn-walk-after.png) |

Ảnh lái xe cho thấy mũi tên nằm trong làn phải và nối cong ở ngã tư. Ảnh đi bộ dùng cùng tuyến tim đường.

## Kiểm chứng

- `pnpm typecheck` qua toàn monorepo.
- `pnpm --filter @avoria/game-client... build` qua.
- `pnpm exec vitest run packages/game-client/test/nav-trail-lanes.spec.ts packages/game-config/test/hanoi-navigation.spec.ts packages/game-config/test/hanoi-oneway-route.spec.ts packages/game-config/test/hanoi-road-markings.spec.ts apps/web/test/route-to-stop.spec.ts` qua 5 file, 39 test.
- `pnpm lint` exit 0. Các script lint hiện tại là no-op.
- `git diff --check` qua.
- Đã generate Prisma Client và build package dependencies để chuẩn bị root typecheck sau lỗi thiếu exports ở checkout mới.

## Kiểm tra bổ sung ngày 14/12/2026

Chrome WebGL2 chạy `/lab/city` với đoạn Phố Hàng Dầu từ (305,14 m, −351,18 m) tới (300,79 m, −387,08 m) trong HANOI_MAP. Chọn từng xe trong lab, đợi `rideControls.riding` bật rồi gửi cùng tuyến qua bridge. Mũi tên ở bên phải vạch vàng, vòng đích giữ nguyên. Ảnh chụp xe tại đầu tuyến.

[Xe đạp](hang-dau-bike.jpg) · [Xe cub cổ](hang-dau-motorbike.jpg) · [Ô tô Hatchback](hang-dau-car.jpg)

Vitest kiểm tra thêm khi đường hai chiều thu từ 12 m xuống 5 m. Độ dời giảm từ 3 m xuống 1,25 m, các điểm trên cung tiến về phía trước và tuyến gốc giữ nguyên.

## Giới hạn của lượt kiểm tra ban đầu

Chưa kiểm chứng trực quan WebGPU, GPU tích hợp, mobile hoặc Production. Chưa chạy full production build. Tuyến ảnh là fixture theo các cạnh đồ thị thật, chưa playtest chặng Shipper end-to-end. Chỉ sửa hiển thị mũi tên, nên trang Notion 27 về luật gameplay không cần đồng bộ trong task này.
