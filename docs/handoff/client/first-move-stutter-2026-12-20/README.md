# Khung hình đầu khi đi bộ và lên xe trên WebGPU

Đo ngày 20/12/2026, mã nguồn game-client tại `4cd0dccd`. [Task gốc](https://app.notion.com/p/433c4975382581b887a1d0476cc4251e) · [Lịch sử đo chuyển cảnh](../scene-stall/README.md).

## Kết luận

Không tái hiện được khung bị chặn trên 50 ms do dựng shader trên CPU. Vẫn có nhiều khoảng rAF vượt 50 ms. Đỉnh 184,7 ms ở city3 sau khi nhấn ga có 86/108 mẫu idle, 0 mẫu shader và 0 lời gọi tạo shader hoặc pipeline. Đỉnh lúc đi bộ 161,1 ms ở cùng lượt có 95/111 mẫu idle và khoảng 8 ms ở nhánh chuẩn bị đồ họa. Cả sáu lượt không có Long Task bắt đầu trong 10 giây đo.

Vườn không tạo shader hay pipeline mới trong thời gian đo. Phố tạo 11/14/13 pipeline, lời gọi WebGPU lâu nhất 0,4 ms. Ước lượng CPU toàn nhánh dựng shader trong một khoảng rAF cao nhất 27,9 ms. Không đủ bằng chứng để tăng khối lượng dựng sẵn. Giữ nguyên mã và màn chờ, không có bản sau sửa.

Ở phiên bản đo, `SceneWarmup.tsx` đã gọi `precompileSceneMeshes` cho vườn và phố WebGPU. `cityWarmupQueue` trong `hooks/use-precompiled.ts` tiếp tục chuẩn bị các mesh ngoài khung có chung vật liệu theo đợt khi rảnh.

## Số đo

Đơn vị ms, ngoại trừ số khoảng, mẫu và tốc độ. Mỗi liên kết ở cột đầu mở bảng thời gian từng khoảng theo thứ tự giảm dần. Ước lượng shader lớn nhất là giá trị cao nhất trong cả lượt, có thể nằm ngoài khoảng dài nhất.

| Lượt | Tải | Số khoảng >50 / tổng | D | B | W | Dài nhất | Bắt đầu | Mẫu idle / tổng ở đỉnh | Mẫu shader ở đỉnh | Ước lượng shader lớn nhất | Tốc độ xe tối đa (m/s) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| [farm1](verified/farm1.csv) | 7772 | 68/231 | 64.0 | — | 78.1 | 92.9 | 9692.1 | 55/62 | 0 | 1.6 | — |
| [farm2](verified/farm2.csv) | 7070 | 61/249 | 68.5 | — | 90.9 | 90.9 | 4728.1 | 55/62 | 0 | 0.0 | — |
| [farm3](verified/farm3.csv) | 8403 | 95/186 | 111.3 | — | 121.8 | 131.2 | 1427.8 | 81/90 | 0 | 2.0 | — |
| [city1](verified/city1.csv) | 16633 | 89/181 | 147.5 | 118.4 | 101.2 | 147.5 | 856.6 | 75/95 | 0 | 25.1 | 2.78 |
| [city2](verified/city2.csv) | 15811 | 85/193 | 88.5 | 114.6 | 90.1 | 114.6 | 2626.5 | 60/77 | 3 | 27.9 | 2.78 |
| [city3](verified/city3.csv) | 24332 | 103/164 | 161.1 | 171.9 | 184.7 | 184.7 | 4879.1 | 86/108 | 0 | 25.0 | 2.78 |

## Phương pháp

- Không có API và DB local. Chạy Chrome 159.0.8154.112 headless bằng Playwright, Intel Gen-9, WebGPU theo sự kiện `ready`, 1280 × 900, mức Trung. Máy có tác vụ khác chạy đồng thời.
- Lab tạm dùng trực tiếp `GameCanvas` và `createGameBridge` của kho mã. Đóng gói bằng esbuild 0.28.2, React production, tải tài sản từ `apps/web/public`. Không chạy Next dev, HUD, đăng nhập hay realtime. Vườn dùng nhà cấp 3 và dữ liệu mặc định. Phố dùng điểm xuất phát đầu của lab city (Cổng Hàng Trống), xe đạp, không tự lên xe. Thử luân phiên vườn rồi phố ba vòng, cùng browser context, mỗi lượt mở trang mới. Loại các lượt thử ban đầu thiếu geometry worker. Mỗi lượt giữ lại có HTTP 200 cho `scene-geometry.worker.js`.
- Mốc 0 là lần đầu nhận `sceneLoading.active=false`. Bắt đầu giữ D ở mốc 40 ms, nhả ở 900 ms. Ở phố, bấm B từ 2.000 đến 2.140 ms, giữ W từ 400 đến 3.600 ms sau `rideControls.riding=true`. Ở vườn chỉ đi bộ, giữ W từ 4.200 đến 8.200 ms. Gửi KeyboardEvent vào window. Dùng thời điểm thực của phím và `cityMove.speed` trong JSON để kiểm tra.
- Đo khoảng cách giữa các callback rAF bằng `performance.now()`, từ lúc hết màn chờ đến callback đầu tiên sau 10 giây. Khoảng đầu tính từ mốc 0. Cột D lấy khoảng dài nhất giao với thời gian từ nhấn D tới mốc 1 giây, B từ 2 giây tới nhấn W, W trong giây đầu từ nhấn W. Khoảng có thể vắt qua ranh giới. “Tải” tính từ navigation start, gồm tải bundle và chi phí profiler.
- CDP Profiler và Performance.getMetrics đồng bộ theo NavigationStart. Lấy mẫu có tổ tiên hoặc hàm hiện tại khớp `compile|buildStage|buildCode|buildNode|nodeBuilder|createRenderPipeline|createShaderModule|createComputePipeline|buildShader|_buildMaterial|buildProgram|buildBindings` (không phân biệt hoa thường). Tổng timeDeltas của các mẫu đó trong mỗi khoảng là ước lượng rộng, có thể tính cả việc ngoài shader. Đo riêng thời gian gọi đồng bộ trên GPUDevice cho createShaderModule và createRenderPipeline, createComputePipeline cùng các biến thể Async. Không đo thời gian hoàn thành phía GPU.

## Dữ liệu

Trong [verified](verified/), mỗi lượt có một ảnh cuối lượt, một JSON chứa các mốc thô và một CPU profile nén gzip. Giải nén `.cpuprofile.gz` trước khi mở bằng Chrome DevTools. Trừ `start` khỏi các giá trị performance.now() trong JSON để lấy thời gian tương đối. `long` chứa cả giai đoạn tải, chỉ xét các task bắt đầu sau mốc 0.

- CSV ghi `t` là thời điểm bắt đầu, `ms` là thời lượng và `shaderEstimate` là ước lượng CPU nêu trên. `shader`, `idle`, `tot` là số mẫu liên quan shader, chờ và tổng mẫu. `gpu` đếm các lời gọi WebGPU đã theo dõi, `syncPipelines` đếm riêng createRenderPipeline đồng bộ, `maxGPU` là thời lượng gọi lớn nhất.
- Mốc GPUDevice chỉ đo chi phí gọi từ JavaScript. CPU profile không tách được chờ GPU, lịch của trình duyệt, tải hệ điều hành hay biên dịch phía driver. Nếu điều tra độ mượt chung, bước kế tiếp là trace GPU và compositor trên máy ít tải, cùng đường đi, có cả lượt đứng yên.

farm1 · [Ảnh](verified/farm1.jpg) · [Mốc thời gian](verified/farm1.json) · [CPU](verified/farm1.cpuprofile.gz)

farm2 · [Ảnh](verified/farm2.jpg) · [Mốc thời gian](verified/farm2.json) · [CPU](verified/farm2.cpuprofile.gz)

farm3 · [Ảnh](verified/farm3.jpg) · [Mốc thời gian](verified/farm3.json) · [CPU](verified/farm3.cpuprofile.gz)

city1 · [Ảnh](verified/city1.jpg) · [Mốc thời gian](verified/city1.json) · [CPU](verified/city1.cpuprofile.gz)

city2 · [Ảnh](verified/city2.jpg) · [Mốc thời gian](verified/city2.json) · [CPU](verified/city2.cpuprofile.gz)

city3 · [Ảnh](verified/city3.jpg) · [Mốc thời gian](verified/city3.json) · [CPU](verified/city3.cpuprofile.gz)
