# Đề xuất bản desktop Windows cho Avoria Life

**Đề xuất dùng Tauri 2 (Rust) + Microsoft Edge WebView2.** Phạm vi là bản Windows x64 có bộ cài `.exe`, cài nhẹ và chơi online cùng người dùng bản web. Lựa chọn này ưu tiên dung lượng bộ cài và công sức bảo trì. RAM, FPS và thời gian vào game cần đo trên máy thật.

## Cách hoạt động

- Tauri mở URL HTTPS của game đã triển khai trong một cửa sổ riêng. Rust quản lý cửa sổ và đóng gói bộ cài. `apps/web` và `packages/game-client` tiếp tục chạy và render 3D trên thiết bị người chơi. Bản desktop lấy cùng frontend với bản web, nên cập nhật nội dung game qua web deploy. [Cấu hình URL của Tauri](https://v2.tauri.app/reference/config/#webviewurl)
- Game dùng cùng tài khoản, API và Socket.IO. Backend vẫn quyết định trạng thái gameplay và lưu dữ liệu. Chơi game cần kết nối mạng.
- Tạo bộ cài NSIS `-setup.exe`. Dùng chế độ `downloadBootstrapper` để tải WebView2 khi máy thiếu runtime, giúp giữ bộ cài nhỏ. Giữ webview tải game ở quyền mặc định dành cho nội dung từ xa, với quyền gọi IPC native tắt. [Bộ cài Windows](https://v2.tauri.app/distribute/windows-installer/) · [Quyền truy cập native](https://v2.tauri.app/reference/config/#capabilityremote)

## Vì sao chọn Tauri

Tauri dùng WebView2 của hệ thống, giúp có bộ cài riêng với ít thành phần phải phân phối. Electron đóng gói Chromium cùng app, đổi lại kiểm soát được phiên bản renderer. PWA nhẹ hơn về khâu phát hành nếu chỉ cần biểu tượng trên Start Menu và cửa sổ riêng, còn Tauri phù hợp với mục tiêu phát hành `setup.exe`. [WebView của Tauri](https://v2.tauri.app/reference/webview-versions/) · [Đóng gói Electron](https://www.electronjs.org/docs/latest/tutorial/tutorial-packaging) · [Trải nghiệm cài PWA trên Windows](https://learn.microsoft.com/en-us/microsoft-edge/progressive-web-apps/ux)

## Kiểm chứng trước khi phát hành

1. Tạo bản thử tải URL staging. Cài trên Windows, mở từ Start Menu, đăng nhập, vào thành phố, tải model và thử kết nối lại Socket.IO sau khi mất mạng. Kiểm tra desktop và browser nhìn thấy nhau trong cùng zone.
2. Trên cùng máy và cùng cảnh, so sánh Tauri với Edge ở cùng độ phân giải và mức đồ họa. Ghi dung lượng bộ cài, thời gian từ mở app đến khi điều khiển được nhân vật, RAM và độ ổn định khung hình. Thử WebGPU và WebGL2 qua tùy chọn `forceWebGL` hiện có trong [GameCanvas.tsx](../../packages/game-client/src/GameCanvas.tsx).
3. Khi bản thử chạy ổn, ký bộ cài trước khi phát hành công khai để xác thực nhà phát hành. [Ký bộ cài Windows](https://v2.tauri.app/distribute/sign/windows/)
