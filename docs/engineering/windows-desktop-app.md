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

## Giới hạn của bản desktop dùng webview (ghi chú 20/12/2026)

Tauri hay Electron đều chỉ là vỏ bọc trình duyệt. Game vẫn chạy như trên web, nên **không mượt hơn bản web**. Thứ có được là bộ cài và cửa sổ riêng.

- **Electron so với Tauri:** Electron kèm Chromium nên bộ cài khoảng 100–150 MB và tốn thêm khoảng 150–300 MB RAM cho vỏ app. Tauri trên Windows dùng WebView2, cũng là Chromium, nên RAM chênh không nhiều, chủ yếu lợi ở bộ cài khoảng 5–15 MB. Phần RAM và VRAM lớn nhất, cỡ 1–2 GB cho phố Hà Nội, là của chính game, chọn vỏ nào cũng vậy. Muốn nhẹ thì phải giảm tài nguyên, ví dụ task 17 GLB landmark vượt ngân sách. Phạm vi chỉ Windows thì giữ Tauri. Nếu sau này cần Mac hoặc Linux mà vẫn phải có WebGPU ổn định thì cân nhắc Electron, vì Tauri trên những hệ đó dùng WebKit.
- **Vì sao game tải về như game bắn súng chạy mượt hơn:** engine native biên dịch sẵn code thành mã máy, chạy được nhiều luồng, dịch shader sẵn lúc cài hoặc tải lần đầu, để tài nguyên trên ổ cứng ở định dạng GPU, và gọi thẳng DirectX, Vulkan hoặc Metal. Game web phải làm những việc đó trong lúc đang chơi: JavaScript chủ yếu chạy một luồng, trình duyệt dọn rác bộ nhớ, shader được dịch lúc chơi, và mọi lệnh vẽ đi qua lớp WebGPU hoặc WebGL. Đây là gốc của các lỗi khựng lần đầu di chuyển và màn chờ đứng hình.
- **Hướng dài hạn nếu cần độ mượt kiểu native:** viết client mới bằng Unity, C# (hoặc Godot), dùng lại nguyên backend (API NestJS, realtime, database) vì gameplay do server quyết định. Mô hình GLB dùng lại được phần lớn. Cái giá là dựng lại toàn bộ thế giới 3D, nhân vật và giao diện, rồi phải duy trì 2 client. Chỉ làm khi game đã có người chơi thật, gameplay ổn định và có nhu cầu lên Steam hoặc App Store. Trước đó giữ bản web, tối ưu tiếp, và nếu cần thì bọc Tauri.
