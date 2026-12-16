# Nghiệm thu khôi phục phiên /play · 09/12/2026

[Task và tiêu chí nghiệm thu trên Notion](https://app.notion.com/p/42fc49753825817b8a49faeb1de8a86f)

## Tiêu chí

| #   | Kết quả                                                                                                                                                                                                                                                    |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `createRealtimeClient` xử lý `online`, `offline`, `resume`, `pageshow` khi `persisted` và `visibilitychange` khi tab hiện lại. `dispose()` gỡ listener.                                                                                                    |
| 2   | Socket báo còn nối được kiểm tra qua `session:ping`. Hết 1,2 giây mà thiếu ACK thì client ngắt và nối mới. Khi nối lại, client giữ banner cho tới `zone:snapshot`.                                                                                         |
| 3   | Test gateway xác nhận cùng phòng, tọa độ và một lượt xuất hiện với người đứng gần. Test ngoài phố xác nhận cùng mã lượt ra phố và vẫn ngồi trên xe. Test worker xác nhận ca và đơn đang chở còn nguyên trong lúc chờ khôi phục. Xem số đo Chrome bên dưới. |
| 4   | `PlaySessionStatus` dùng `GiCycle`, một SVG có sẵn, với `role="status"`.                                                                                                                                                                                   |
| 5   | Test client bao phủ offline → online, ẩn → hiện, resume, pageshow từ bfcache, ping mất ACK, ping có ACK và việc gỡ listener.                                                                                                                               |
| 6   | Thêm một dòng tiếng Việt vào đầu mục 09/12 trong `apps/web/src/lib/whats-new.ts`.                                                                                                                                                                          |

## Nguyên nhân và phần sửa

Cache khôi phục cũ chỉ giữ mã lượt ra phố `cityVisit` cho sân sát hạch. Khi nối lại ngoài phố, người chơi có thể về đúng tọa độ và xe nhưng nhận mã lượt mới và mất bộ đếm quãng đường. Worker Crab cũng có thể đóng ca trong lúc vắng socket vì Redis đã xóa presence.

Realtime giữ `cityVisit` và `shipperMeters` trong cửa sổ khôi phục 6 phút sẵn có. Worker chờ đúng lượt ra phố còn có thể khôi phục, rồi đọc lại kết nối trước khi đóng ca. Máy chủ vẫn xác thực phiên đăng nhập và khóa khôi phục, vẫn chỉ lấy mẫu từ tài xế đang kết nối và vẫn xử lý thời hạn đơn theo luật hiện hành. Rời phố chủ động xóa trạng thái khôi phục. Cache nằm trong một tiến trình realtime.

Đã cập nhật mục “Kết ca” trên [Cẩm Nang 27](https://app.notion.com/p/415c49753825815fba9cd72f8c7b6845). Việc làm thêm ngoài phố vẫn kết thúc khi mất socket vì gateway quản lý ca theo kết nối. Notion yêu cầu tách việc giữ loại ca này thành lỗi riêng. Không có migration mới.

## Đo bằng Chrome DevTools Protocol

Chrome 158 trên Windows, với web, API, realtime, PostgreSQL và Redis local. Tài khoản thử nghiệm ngồi trên xe đạp và có đúng một đơn Crab `CARRYING` được tạo trước lần đo. Harness dùng `Network.emulateNetworkConditions` để tắt/bật mạng và `Page.setWebLifecycleState` để freeze/active. Bài tab ẩn đưa tab trống lên trước rồi kiểm tra `document.hidden` trước khi bắt đầu đếm. Đồng hồ khôi phục bắt đầu tại lệnh bật mạng, kích hoạt trang hoặc đưa tab lên trước. Kết quả “lái được” là thời điểm một socket quan sát nhận `player:moved` từ máy chủ sau khi bấm lái.

Chrome nhận file tĩnh từ thư mục `public` qua Playwright. API và realtime chạy thật. Cách đo này cô lập việc nối lại phiên khỏi việc tải cảnh 3D. Một lần chạy với tải asset qua HTTP cho thấy mất mạng khi cảnh còn tải có thể làm `/play` báo lỗi do texture hoặc model tải dở. Chưa xác nhận ngưỡng ≤ 5 giây cho trường hợp đó.

| Kịch bản                                          |    Gián đoạn |    Tới snapshot | Tới chuyển động được chấp nhận |
| ------------------------------------------------- | -----------: | --------------: | -----------------------------: |
| CDP offline → online                              |  30,010 giây |      0,157 giây |                     0,922 giây |
| CDP freeze → active, CPU chậm 4× trong lúc freeze |  65,003 giây | Socket hiện tại |                     0,435 giây |
| Tab ẩn thật → tab hiển thị                        | 120,010 giây | Socket hiện tại |                     0,938 giây |

Ở cả ba kịch bản, người chơi giữ `cityVisit`, xe đang lái và đúng một đơn Crab `CARRYING` thuộc cùng ca. Hai lần offline bổ sung cho kết quả 0,051 và 0,080 giây tới snapshot, 0,486 và 0,615 giây tới chuyển động. Lượt freeze trong bảng chạy với mô phỏng focus mặc định của Playwright. Khi tắt mô phỏng focus, lần freeze bổ sung không đưa được tài liệu về `visible` sau lệnh `active`, nên không có số đo điều khiển hợp lệ cho lượt đó. Lượt tab ẩn đã xác nhận các sự kiện `hidden` → `visible` với mô phỏng focus tắt. Chrome gửi ping và giữ socket đang dùng. Nhánh ping timeout được kiểm chứng riêng bằng unit test.

![Banner kết nối lại với icon SVG](reconnect.png)

Ảnh cắt từ `/play` trong lúc offline. Ẩn màn tải bằng CSS của harness khi chụp để thấy banner đang nằm bên dưới.

## Kiểm tra trên điện thoại thật

**Cần người dùng thử** bằng Chrome trên Android và Safari trên iOS:

1. Vào phố, lên xe rồi nhận một đơn Crab còn đủ hạn. Ghi lại chỗ đứng, biển tên đường và đơn đang chạy.
2. Chuyển sang ứng dụng khác 1 phút rồi 5 phút, mỗi lần quay lại bấm lái. Lặp lại với khóa màn hình 2 phút và chế độ máy bay 30 giây.
3. Bấm giờ từ lúc quay lại game hoặc bật lại mạng. Trong ≤ 5 giây, xác nhận xe lái được, vẫn ở đúng vị trí và đơn còn hạn hiện đúng một lần. Quay màn hình nếu banner kẹt hoặc nhân vật/xe bị đổi trạng thái.

## Kiểm tra tự động

- `pnpm --filter @avoria/database exec prisma generate` đã tạo Prisma Client cho checkout local.
- `pnpm -r --filter './packages/*' run build` đã qua.
- `pnpm --filter @avoria/api --filter @avoria/realtime run build` đã qua.
- `pnpm --filter @avoria/web --filter @avoria/realtime --filter @avoria/game-client run typecheck` đã qua.
- Lệnh `lint` ở ba workspace đã chạy thành công. Các script lint hiện là lệnh rỗng.
- `pnpm exec vitest run apps/web/test/realtime-chat.spec.ts apps/web/test/session-refresh.spec.ts apps/web/test/shipper-panel.spec.ts apps/web/test/shipper-clock.spec.ts apps/realtime/test/gateway.spec.ts apps/realtime/test/shipper-runtime.spec.ts --maxWorkers=2` đã qua 64 bài trong 6 tệp.

## Mất mạng khi tải nhân vật · 16/12/2026

Chrome local, tài khoản QA mới, PostgreSQL và Redis tách riêng. Vào phố qua /play, chờ zone:snapshot, ngắt mạng 30 giây khi tải male_01.glb rồi khôi phục mạng, không tải lại trang. Thử bằng Playwright theo hai cách, chặn yêu cầu khi tắt service worker và ngắt từ HTTP server khi cho phép service worker.

Trước sửa, cả hai lượt đều báo lỗi male_01_mask.png và hiện trang lỗi của Next.js. Sau khi bật mạng lại vẫn thấy trang lỗi ở giây 27 và giây 13 tương ứng. Bộ tải GLB và ảnh mask nay chờ sự kiện online nếu trình duyệt đang ngoại tuyến khi có lỗi. Với lỗi fetch hoặc ảnh, bộ tải chờ 250 ms để tránh gửi lại trước khi service worker nối mạng. Lỗi ở lần thử lại được chuyển cho bên gọi.

Sau sửa, hai lượt cho phép và chặn service worker lần lượt nhận zone:snapshot sau 53 và 75 ms, model sau 394 và 311 ms tính từ khi bật mạng. Cả sáu file nhân vật trả HTTP 200. Màn chờ tắt sau 11.166 và 9.715 ms. Sau khi đóng hướng dẫn và giữ D 900 ms, tọa độ X đổi từ 115,31 sang 116,51 và 116,53. Không có pageerror, không F5 hoặc đăng nhập lại. Đạt tự phục hồi, chưa đạt 5 giây nếu tính cả dựng cảnh lần đầu.
