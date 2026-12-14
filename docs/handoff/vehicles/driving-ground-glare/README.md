# Khu sát hạch: bớt chói sân A1, tường Nhà điều hành và tường bao

## Tường Nhà điều hành và tường bao ngoài rào

Phản hồi người chơi: tường sảnh kem phẳng, xanh đều như mới xây; quay camera ra ngoài rào thấy đồng cỏ trống mênh mông và mép nền kết thúc giữa trời. Lần sửa đầu (vân vữa quá nhẹ, thêm nẹp và bậu cửa) người dùng xem ảnh và nói "vẫn vậy". Lần này sửa thẳng mặt tường.

### Nguyên nhân

- Thân tường là các hộp một màu kem `#e5cfac` trong lưới instanced của `DrivingGround.tsx`. Nẹp và bậu không làm đổi bề mặt, nên cảm giác mới xây vẫn còn.
- Nền cỏ chỉ rộng hơn khu 21 m về mỗi phía. Từ mắt người chơi nhìn thấu tới mép nền.

### Thay đổi

- `plaster-walls.tsx` (mới): vữa tường dùng chung, vẽ một lần mỗi phiên. Nền xám be (214, 203, 181) thay kem (229, 207, 172); mảng loang sáng tối lệch nhau; vài mảng ngả xám xanh như vữa cũ; hạt mịn. Màu đỉnh: chân tường tối dần tới 36% ở mặt đất, vệt ẩm leo cao nhất 1,6 m với mép trên gợn theo chiều dài tường.
- `DrivingLobbyWalls.tsx`: mười đoạn tường Nhà điều hành dùng vữa này, thay hộp một màu. Va chạm giữ nguyên.
- `DrivingGround.tsx`: sơn khung đổi sang xanh xám nhạt (khung cửa sổ `#56695f`, cột `#5c7267`, cổng `#6a7d71`, chân tường `#66786f`); mái dốc phủ hết chiều sâu nhà và thò 0,7 m, có diêm mái và hai đầu hốc; cửa sổ có thanh khung nhô ra ngoài kính, viền vữa và bậu; cột có đế bê tông và đầu cột; nền cỏ rộng 900 m.
- `driving-enclosure-plan.ts` và `DrivingEnclosure.tsx` (mới): tường bao cách hàng rào 16 m, cao 2,3 m, dày 0,3 m, cùng chất vữa; chân sơn xanh xám, mũ xám, trụ nhỏ mỗi 6 m và trụ cao hơn hai bên cổng. Cổng bao rộng 10 m trùng tim cổng rào; sảnh có thêm một cổng ở cạnh bắc (lối ra sân). Vài cây điểm xuyết nằm ngay ngoài cổng bao: ba cây ở mỗi sân, năm cây ở sảnh, dùng `StreetTrees` sẵn có.

Thử nghiệm vành cây thấp-poly và rặng cây 2.5D đã bỏ theo yêu cầu mới; file và test của nó đã xoá.

### Số đo mặt tường

Chrome 158 headless, WebGL2, 1280 × 720, mức Trung, góc người chơi đứng trước Nhà điều hành. Đo trên một vùng tường phẳng.

| Vùng tường | Trước | Sau |
| --- | --- | --- |
| Giữa cửa sổ và cột, màu RGB | (195, 178, 139) | (184, 173, 142) |
| Cùng vùng, độ lệch chuẩn độ sáng | 0,2 đến 0,4 (phẳng tuyệt đối) | 3,8 đến 4,8 |
| Dưới cửa sổ (chân tường), độ sáng trung bình | 178 | 158 |

### Hiệu năng

WebGPU trên Intel UHD, Chrome headless không giới hạn khung hình, 1280 × 720, mức Trung. Trong lúc đo còn một cửa sổ Chrome khác dùng chung card đồ hoạ nên từng lượt lệch nhiều; bảng dùng trung vị của 6 lần bật/tắt liên tiếp trong cùng một trang.

| Cảnh | Cả ba thay đổi | Tắt tường bao | Tắt toàn bộ cây 3D |
| --- | ---: | ---: | ---: |
| Sân A1, hướng xuất phát | 50,3 FPS | 52,3 FPS | 59,6 FPS |
| Sân B, hướng xuất phát | 35,5 FPS | 35,5 FPS | 38,5 FPS |

Tường bao tốn khoảng 0,8 ms mỗi khung ở sân A1 và không đo được ở sân B. Số lượt vẽ (WebGL2): sảnh trong game 22 thành 27, sân A1 17 thành 19; tam giác 203 nghìn thành 239 nghìn (sảnh), 161 nghìn thành 183 nghìn (A1).

Lần thử thêm 5 cây mỗi sân làm sân A1 mất khoảng 4 ms mỗi khung (52,3 xuống 43,4 FPS). Cây 3D có tán lưới alpha là phần đắt nhất, nên chỉ giữ vài cây ngoài cổng.

### Đã kiểm tra (05:25)

- `pnpm --filter @avoria/game-client build` và `typecheck`: qua.
- `pnpm --filter @avoria/web typecheck`: qua.
- `pnpm exec vitest run packages/game-client packages/game-config packages/assets-manifest`: 119 file, 643 test qua, gồm `driving-enclosure.spec.ts` (tường bao nằm ngoài hàng rào, chừa cổng, cây không chắn lối cổng).
- WebGL2 và WebGPU trong Chrome headless: cả ba cảnh dựng được, ảnh WebGPU giống WebGL2.

### Ảnh

Cùng URL, cùng góc, cùng kích thước cửa sổ. Ảnh "trước" từ bản dựng lúc 02:40 ở cổng 39822. Ảnh "sau" từ bản dựng tạm có thay đổi.

- Mặt sảnh ở góc người chơi: [trước](tuong-sanh-truoc.jpg) · [sau](tuong-sanh-sau.jpg) · [sau, WebGPU](tuong-sanh-sau-webgpu.jpg)
- Mặt trước Nhà điều hành nhìn từ cổng: [trước](mat-sanh-truoc.jpg) · [sau](mat-sanh-sau.jpg)
- Nhìn dọc tường về phía tây: [trước](doc-tuong-truoc.jpg) · [sau](doc-tuong-sau.jpg); về phía đông: [trước](nhin-dong-truoc.jpg) · [sau](nhin-dong-sau.jpg)
- Nhìn ra ngoài cổng rào (ảnh người dùng thứ hai): sảnh [trước](ra-cong-truoc.jpg) · [sau](ra-cong-sau.jpg) · [sau, WebGPU](ra-cong-sau-webgpu.jpg); sân A1 [trước](a1-ra-cong-truoc.jpg) · [sau](a1-ra-cong-sau.jpg); sân B [trước](b-ra-cong-truoc.jpg) · [sau](b-ra-cong-sau.jpg)

### Giới hạn

- Chưa xem trên cửa sổ Chrome thật có card đồ hoạ. Headless báo adapter WebGPU Intel gen 9 nhưng chưa đối chiếu với máy đo chính thức.
- Chưa kiểm khi đang thi: góc ngồi trên xe, xe chạy sát tường bao.
- Từ camera cao (chế độ từ trên xuống của lab) nhìn qua được tường bao; khi đó chỉ thấy nền cỏ mờ dần vào sương.
- Chưa kiểm chất vữa ở mức đồ hoạ Thấp và trên máy cảm ứng.
- Không đổi luật thi, layout đường thi, collision, lối đi hay cổng; không cần migration hay đồng bộ Notion 27.

## Sân sát hạch A1 bớt chói

Phản hồi người chơi: map sân bằng (sân sát hạch A1) quá chói.

## Nguyên nhân

Sân A1 dùng một mặt phẳng lớn màu kem `#c5c2b3` (`DrivingGroundRoads.tsx`). Cả khu sát hạch được chiếu bằng đèn bán cầu 2,2 và đèn hướng 2,35, không có bóng đổ (`DrivingGround.tsx`), nên mặt kem sáng đều và chiếm phần lớn khung hình ở góc người chơi. Sân B dùng nhựa đường sẫm với cùng ánh sáng nên không bị chói. Vậy ánh sáng không phải nguyên nhân chính; màu nền sân A1 mới là.

## Thay đổi

Chỉ hai file trong `packages/game-client/src/interior/`:

- `DrivingGroundRoads.tsx`: màu nền sân A1 đổi từ `#c5c2b3` sang `#979b97` (bê tông xám trung tính).
- `DrivingGround.tsx`: đèn bán cầu 2,2 xuống 1,8, đèn hướng 2,35 xuống 2,2 cho cả sảnh, sân A1 và sân B. Ánh sáng trời bớt một chút để hình khối không bị phẳng và chói.

Không đổi layout, luật thi, vạch, biển báo, xe; không đổi exposure hay hậu kỳ của toàn game. Vạch trong sân A1 là màu xanh sẫm `#435d67` (vật liệu không chịu sáng), nên nền tối hơn thì vạch càng rõ.

## Số đo

Chrome 158.0.8127.108 chạy headless, 1280 × 720, mức Trung. Màu nền sân lấy tại ba điểm, cùng góc trước và sau.

| Vị trí | Trước | Sau |
| --- | ---: | ---: |
| Sân A1, góc người chơi trong GameCanvas, WebGL2 | (212, 205, 185) | (171, 167, 148) |
| Sân A1, góc ngồi trên xe trong lab riêng, WebGL2 | (213, 206, 185) | (173, 169, 149) |
| Nhựa đường sân B, GameCanvas | (62, 60, 50) | (55, 54, 44) |
| Cỏ sân B | (128, 158, 87) | (118, 148, 78) |

Độ sáng trông thấy của nền sân A1 giảm khoảng 19% (đo theo hệ số gamma), tương đương giảm 37% theo năng lượng tuyến tính.

## Ảnh

Cùng URL, cùng góc, cùng kích thước cửa sổ. Ảnh "trước" chụp từ bản dựng lúc 01:48 phục vụ tại cổng 39822. Ảnh "sau" chụp từ bản dựng tạm có thay đổi, dựng riêng trong `dist/glare-build` với cấu hình giống bản phát hành, để không đụng thư mục đang đo.

- Sân A1 trong game (GameCanvas qua `/lab/city.html?room=bai_sat_hach_a1&gl=1`): [trước](a1-game-truoc.jpg) · [sau](a1-game-sau.jpg) · [sau, WebGPU](a1-game-sau-webgpu.jpg)
- Sân A1, góc ngồi trên xe (`/lab/driving-ground.html?license=A1&view=driver&stage=1`): [trước](a1-lab-truoc.jpg) · [sau](a1-lab-sau.jpg)
- Sân B trong game (`room=bai_sat_hach_b_v2`): [trước](b-game-truoc.jpg) · [sau](b-game-sau.jpg) · [sau, WebGPU](b-game-sau-webgpu.jpg)
- Sảnh (`room=bai_sat_hach`): [trước](sanh-truoc.jpg) · [sau](sanh-sau.jpg)

## Đã kiểm tra

- WebGL2 và WebGPU trong Chrome headless: cảnh dựng được, số lượt vẽ không đổi (sân A1 17, sân B 37).
- `pnpm --filter @avoria/game-client build` và `pnpm --filter @avoria/game-client typecheck` qua.
- `pnpm exec vitest run packages/game-config/test/driving-exam.spec.ts packages/game-client/test/scene-pass-warmup.spec.ts` qua.

## Giới hạn

- Chưa xem trên cửa sổ Chrome thật có card đồ hoạ; headless báo backend WebGPU nhưng chưa xác nhận adapter.
- Chưa kiểm khi đang thi: góc nhìn ngồi trên xe, bóng xe và màu sơn xe dưới ánh sáng mới.
- Không có ảnh "trước" trên WebGPU: bản đang phục vụ tại cổng 39822 đã được dựng lại kèm thay đổi này trước khi chụp.
- Lab riêng và GameCanvas đều dùng ACES; lab không có hậu kỳ nên màu nhạt hơn một chút so với trong game. Ảnh trong game là ảnh cần đối chiếu.
- Đây là chỉnh màu và ánh sáng, không đổi luật, economy, API hay realtime; không cần migration hay đồng bộ Notion 27.
