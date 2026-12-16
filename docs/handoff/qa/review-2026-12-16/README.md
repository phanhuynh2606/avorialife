# Rà soát giao diện và phố Hà Nội ngày 16/12/2026

Chrome local, Playwright, web export từ nhánh main sau `b7866f79`, tài khoản thử riêng và API, realtime, Redis, PostgreSQL local. Trình duyệt mô phỏng cảm ứng khi đo HUD. PO đã duyệt phần máy thật trước đợt này. Không đo lại benchmark tổng thể.

## Điều khiển và HUD

ChatGPT Image tạo 16 biểu tượng riêng trong cùng một bảng 4 × 4. Sharp tách từng ô và xuất WebP trong suốt. Vô lăng và đế joystick 256 px, các biểu tượng khác 128 px. Dùng nhãn Rẽ trái và Rẽ phải cho trình đọc màn hình.

Trước sửa, Radio và thẻ chặng cùng bắt đầu ở (98, 12) khi chạy đơn ở 375 px. Sau sửa, mở Điện thoại, nhận đơn Crab ở Trạm Thu Mua, đóng điện thoại và lên xe. Khi có thẻ chặng, Radio chỉ hiện khi mở chi tiết tốc độ. Đã chạm mở, đóng và kiểm tra trạng thái ở cả hai chiều.

| Ảnh | Đáy HUD trên | Đỉnh nút lái | Khoảng giữa |
| --- | ---: | ---: | ---: |
| [375 × 812](finalhud-hud375.jpg) | 92 | 744 | 80,3% |
| [812 × 375](finalhud-hud812.jpg) | 76 | 315 | 63,7% |

Đo theo [MOB-04](../../mobile/mob-04/README.md), lấy khoảng cách giữa hai cụm chia cho chiều cao. Nút ngữ cảnh ở sát điểm nhận hàng vẫn xuất hiện trong vùng này. Cả hai số đo dùng kiểu lái nút bấm mặc định.

## Bến Sen

[Trước](fish-bait.jpg) · [Sau](fishQA-bait.jpg) · [Giằng dây](fishQA-reel.jpg) · [Kết quả](fishQA-result.jpg) · [Rời chòi](fishQA-outside.jpg).

Mua mồi, quăng, giật, giữ và nhả ở 375 px. Nhận Cá Chép 0,59 kg và 28 XP. Khi câu, ẩn NPC tại đúng chòi để bảng tên và nón không che phao hay khuôn mặt người chơi. Rời chòi thì Ông Năm hiện lại. Huy hiệu vàng đi cùng tên hạng do API trả về, huy hiệu tím đánh dấu kỷ lục cá nhân. Không thêm hạng hay quy tắc thưởng.

## Camera và màu cảnh

Từ (64 / 625,5) tại quán Bà Tư, kéo chuột để nhìn xuống, zoom gần và giữ W tới (64 / 624,63). Xem [trước khi tiến](tea-before.jpg), [tại vạch](tea-line.jpg) và [sau phím R](tea-reset.jpg). Không gặp tóc che khung hình. Đây là thao tác Playwright, còn thiếu bước thử tay ghi trong AC.

Chọn từng bộ lọc qua Cài đặt → Đồ họa & Chơi. Kiểm tra giá trị lưu trên máy và ảnh bằng Chrome 1280 × 800. Màu cảnh thay đổi, chữ và nút HUD vẫn rõ. Canvas giữ nguyên khi đổi màu ở lượt Bà Tư. Không đo chi phí FPS riêng.

| Chế độ Chrome | Mặc định | Nắng Hà Nội | Phim xưa |
| --- | --- | --- | --- |
| Có WebGPU | [Ảnh](tea-default.jpg) | [Ảnh](tea-sunny.jpg) | [Ảnh](tea-film.jpg) |
| Tắt WebGPU để thử WebGL2 | [Ảnh](gl-default.jpg) | [Ảnh](gl-sunny.jpg) | [Ảnh](gl-film.jpg) |

## Xuống xe

Tải lại /play tại ngách 750 và sát tiệm hoa. Dùng phím B với xe Sport. Playwright đưa hai xe đạp mô phỏng vào phía nhận của WebSocket bằng player:spawn và player:moved. Khi cả hai cửa bị chặn, game báo [Đỗ xe chỗ thoáng hơn](alley-blocked.jpg). Khi xe phía đối diện rời chỗ, nhân vật xuống ở cửa còn trống, gửi player:move với riding=false. Điểm đáp ở [ngách](alley-exit.jpg) là (356,17 / 71,95), ở [tiệm hoa](exit2-exit.jpg) là (73,52 / 497,52). Đây là kiểm tra client với vật cản mô phỏng. Xem thêm [hai tài khoản và kiểm tra bản đồ](../ui-2026-12-15/README.md#xuống-xe-trong-ngách).

## Nông trại

Đo từ sự kiện openPlot của game đến khung hình đầu có bảng ô đất trong DOM, sau khi vườn đã sẵn sàng. Hai tài khoản trước sửa mất 334,5 và 305,9 ms ở lần đầu. Sau khi tải trực tiếp component cùng trang chơi, hai lượt đầu mất 9,5 và 10,1 ms. Phép đo không bao gồm thời gian tải trang.

Với một hạt lúa mì, mở [luống trống](fixfarm-plot.jpg), mua một hạt ở cửa hàng, xác nhận lượng hạt trong DB tăng từ một lên hai. Sau khi nhân vật đi đến luống và gieo, mở [luống đang trồng](fixfarm-growing.jpg) và [mua phân](fixfarm-fert.jpg). Ba POST mua hạt, gieo, mua phân trả 201, kho có một phân bón. Hai phiên, mỗi phiên ba vòng vườn → phố → vườn bằng bridge. Theo dõi getContext('webgpu') và danh tính canvas, mỗi phiên chỉ thấy một context trên cùng canvas. Chưa đo bộ nhớ GPU dài hạn.

## Điện thoại và danh sách

Mở lần lượt 21 ứng dụng tại 375 × 812, không có pageerror. Góp ý là liên kết ngoài, không tính vào 21 ứng dụng. Nhận thư và nhận quà ngày đầu qua giao diện, hai POST trả 201. [Tải lại](claim-reload.jpg) cho thấy cả hai badge đã tắt, số thư chưa nhận là 0/1. Không kiểm mọi thao tác ghi trong 21 ứng dụng.

[Điện thoại](phone-launcher.jpg) hiện 21 ứng dụng. Mua hạt trong Cửa hàng trả 201, mở Túi thấy hai hạt. Nhận đơn Crab bằng giao diện thật. Với danh sách dài, chỉ thay phản hồi GET ở trình duyệt bằng 137 hàng thử, không ghi dữ liệu mẫu vào máy chủ. MutationObserver ghi được 24 → 48 → 72 → 96 → 120 → 137 mục ở cả ba bảng. Từ đợt đầu đến đợt cuối mất 216 ms ở Túi, 293 ms ở Cửa hàng và 215 ms ở HTX. Không suy ra FPS từ các số này.

## Phố Hà Nội

Lab city ở mức Trung, Chrome WebGPU. Tải chín GLB thành công, mỗi mẫu có một InstancedMesh. Dữ liệu ambientJoint có bốn trục bánh trên từng mẫu npc_lp2/3/4/7/8/9/10, hai trên bicycle và ebike. Material có phép xoay bánh. Xe được chọn ngẫu nhiên theo mẫu và giữ sơn gốc. Chưa đổi màu riêng từng xe cùng mẫu.

Đếm 18 người đi bộ, kiểm tra tọa độ thay đổi sau 1,6 giây và xem [vỉa hè](walker1.jpg), [sát cửa hàng](walker2.jpg). Mức Thấp không bật giao thông nền. Các test hình học đối chiếu làn xe, đường đi bộ, footprint nhà và chiều rộng đường render. Không có giao lấn vượt ngưỡng kiểm thử. Chưa thể kết luận hết nhấp nháy ở mọi góc camera hay draw call bằng bản trước.

## Kiểm tra tự động

Các nhóm Vitest dưới đây không trùng file. Tổng 256 bài qua trong 22 file.

```powershell
pnpm exec vitest run packages/game-client/test/hanoi-streaming.spec.ts apps/web/test/mobile-drive-controls.spec.tsx apps/web/test/vehicle-radio.spec.tsx apps/web/test/shipper-panel.spec.ts apps/web/test/fishing-panel.spec.tsx apps/web/test/color-preset.spec.tsx packages/game-client/test/bicycle-dismount.test.ts packages/game-client/test/player-camera.spec.ts --maxWorkers=2
pnpm exec vitest run packages/game-client/test/ambient-vehicles.spec.ts packages/game-client/test/ambient-traffic.spec.ts packages/game-client/test/ambient-readiness.spec.ts packages/game-client/test/hanoi-geometry-build.spec.ts apps/web/test/hanoi-building-overlap.spec.ts apps/web/test/hanoi-roads.spec.ts apps/web/test/phone-events.spec.ts apps/web/test/phone-panel.spec.ts --maxWorkers=2 --testTimeout=45000
pnpm exec vitest run packages/game-config/test/hanoi-ambient-paths.spec.ts packages/game-config/test/hanoi-street-layout.spec.ts packages/game-config/test/hanoi-world.spec.ts apps/web/test/farm-visit-steal.spec.ts packages/game-client/test/city-surface.spec.ts --maxWorkers=2 --testTimeout=50000
pnpm exec vitest run apps/web/test/play-plot-overlay.spec.tsx --maxWorkers=1
```
