# Nghiệm thu Điện thoại · 09/12/2026

Điện thoại theo kiểu máy thật (người dùng duyệt 09/12): khung titan, viền đen, dynamic island, thanh trạng thái, widget kính mờ (Xóm Vườn, giờ game, buổi), lưới 4 cột xếp từ trên, dock kính chỉ có icon, thanh vuốt. Chỉ icon app giữ phong cách game. Trong app: thanh điều hướng màu thương hiệu kéo lên cả thanh trạng thái, tiêu đề một dòng ở giữa, **‹ Về** bên trái và nút ⤢ chỉ icon bên phải. Phóng to giữ nguyên app, nội dung và khung điện thoại.

Ảnh bản đã duyệt: [375 trang chính](screenshots/real-375-home.png) · [375 Crab](screenshots/real-375-crab.png) · [375 Lán Xe](screenshots/real-375-garage.png) · [1280 trang chính](screenshots/real-1280-home.png) · [1280 Crab](screenshots/real-1280-crab.png). Bảng before/after bên dưới chụp ở vòng trước (khung gỗ), giữ để đối chiếu chức năng.

## Tiêu chí

| Tiêu chí | Kết quả | Bằng chứng |
| --- | --- | --- |
| Props `badges`, `bridge`, `inCity`, `level`, `targetCode`, `onNotice` | Đạt | Luồng `/play` lấy badge Sự kiện và Vườn & Thú từ `useBadges`, lấy vị trí gần nhất từ bridge và chia sẻ đích dẫn đường với HUD. Lab hiển thị ba chấm đỏ, chọn đích, vẽ tuyến xanh và dừng tuyến. |
| Crab, Ví & Chợ, Vườn & Thú, Nhiệm vụ, Lán Xe mở trong máy | Đã sửa | Gọi xe, Gửi quà và Tài xế nằm trong Crab. Ví & Chợ có sao kê và Chợ trời, kể cả xác nhận mua. Sự Kiện có mục Nhiệm vụ hôm nay để xem tiến độ. Vườn & Thú hiển thị tóm tắt và Lán Xe hiển thị các xe sở hữu. |
| Việc phải đến POI có tra cứu và chỉ đường một chạm | Đã sửa | Crab giữ hướng dẫn tới điểm đăng ký, nhận đồ nghề và thi bằng. Lán Xe thêm chỉ đường tới tiệm xe hoặc trạm phù hợp với nhiên liệu của xe đang chọn. Máy chủ tiếp tục xử lý các điều kiện tại POI. |
| Giao diện Avoria, CSS thuần, chữ tiếng Việt ở 375 px | Đã sửa | Bỏ cụm trạng thái và hiệu ứng mở app kiểu điện thoại hệ điều hành. Khung dùng container query, nội dung dài xuống dòng và cuộn dọc. Chrome chạy ở 1280×800 và 375×812 với cảm ứng giả lập, kiểm chiều ngang và chuyển phóng to/thu nhỏ. |
| Các thao tác chính mở trực tiếp từ HUD | Đạt khi đối chiếu mã | `Hud` nối trực tiếp tới Bạn bè, Túi/Kho, Đơn hàng, Nhiệm vụ, Bếp và Chợ trời. Bản đồ ngoài phố đi từ minimap hoặc phím M. Ví gom Chợ thành tab phụ. Kho và Bếp mở từ HUD. |
| Mở mọi app trong máy, kể cả Maps và xác nhận | Đã sửa | Chrome mở từng app Crab, Sự Kiện, Vườn & Thú, Lán Xe, Hợp tác xã, Ví & Chợ, Bản Đồ, Cài đặt. Maps giữ nguyên một hộp thoại khi phóng to. Chọn POI hoặc ghim trong Crab quay về đúng bước gọi xe. Chợ trời giữ xác nhận mua trong app. Góp ý Là liên kết web công khai có dấu ↗. |
| Phiên đăng nhập và di chuyển thật ngoài phố | Chưa làm được | Đã kiểm luồng UI bằng app thật trong lab với dữ liệu giả lập. Thử vào `/play` với phiên khách không tới được HUD để kiểm tra tương tác. Chưa có xác nhận trên tài khoản thật, Socket.IO và thiết bị cảm ứng thật. |

Tiêu chí tham chiếu từ Notion. [Nối props](https://app.notion.com/p/42cc49753825811a8c07d610da0cfd88) · [App mở inline](https://app.notion.com/p/42cc497538258148b9d5e4104b541b01) · [Giao diện và HUD](https://app.notion.com/p/42dc49753825810c8ab5f7fc14adc17f)

## Ảnh trước và sau

Ảnh Chrome từ `/lab/phone-qa` với cùng tập dữ liệu kiểm thử. Ảnh bản đồ chụp khi nút **Dừng** và tuyến xanh đang hiện. Cảnh nền của lab là nền phẳng.

| Màn hình | Trước · 1280×800 | Sau · 1280×800 | Trước · 375×812 | Sau · 375×812 |
| --- | --- | --- | --- | --- |
| Trang chính, chấm đỏ | [PNG](screenshots/before-1280-home-badges.png) | [PNG](screenshots/after-1280-home-badges.png) | [PNG](screenshots/before-375-home-badges.png) | [PNG](screenshots/after-375-home-badges.png) |
| Crab Tài xế | [PNG](screenshots/before-1280-crab.png) | [PNG](screenshots/after-1280-crab.png) | [PNG](screenshots/before-375-crab.png) | [PNG](screenshots/after-375-crab.png) |
| Ví | [PNG](screenshots/before-1280-wallet.png) | [PNG](screenshots/after-1280-wallet.png) | [PNG](screenshots/before-375-wallet.png) | [PNG](screenshots/after-375-wallet.png) |
| Vườn & Thú | [PNG](screenshots/before-1280-farm.png) | [PNG](screenshots/after-1280-farm.png) | [PNG](screenshots/before-375-farm.png) | [PNG](screenshots/after-375-farm.png) |
| Maps có tuyến dẫn đường | [PNG](screenshots/before-1280-map-route.png) | [PNG](screenshots/after-1280-map-route.png) | [PNG](screenshots/before-375-map-route.png) | [PNG](screenshots/after-375-map-route.png) |

| Luồng mới | 1280×800 | 375×812 |
| --- | --- | --- |
| Chọn điểm đến trong Crab | [PNG](screenshots/after-1280-ride-picker.png) | [PNG](screenshots/after-375-ride-picker.png) |
| Maps phóng to | [PNG](screenshots/after-1280-map-wide.png) | [PNG](screenshots/after-375-map-wide.png) |
| Chợ trời phóng to | [PNG](screenshots/after-1280-market-wide.png) | [PNG](screenshots/after-375-market-wide.png) |
| Cài đặt phóng to | [PNG](screenshots/after-1280-settings-wide.png) | [PNG](screenshots/after-375-settings-wide.png) |

## Kiểm tra

- `pnpm --filter @avoria/database prisma:generate` và `pnpm --filter './packages/*' run build` chạy thành công. Cần tạo Prisma Client cục bộ trước khi build package database.
- `pnpm --filter @avoria/game-client typecheck` chạy thành công.
- `pnpm exec vitest run --testTimeout 15000 apps/web/test/phone-panel.spec.ts apps/web/test/phone-events.spec.ts apps/web/test/shipper-panel.spec.ts apps/web/test/city-map-view.spec.ts apps/web/test/map-search.spec.ts` là nhóm regression cho luồng điện thoại.
- `pnpm --filter @avoria/web dev` phục vụ lab. Playwright dùng Chrome thật, mock dữ liệu API và chạy ở hai viewport. Profile trình duyệt và script kiểm thử ở ngoài repo.
- `git diff --check` kiểm lỗi khoảng trắng.

Thay đổi giao diện và điều hướng, không đổi luật gameplay, cấu hình hoặc schema. Đã thêm dòng tiếng Việt trong `whats-new.ts`. Claude gửi ảnh cho PO duyệt trước khi gộp.
