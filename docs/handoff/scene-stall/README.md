# Khựng khi lần đầu ra phố và về vườn

**Trạng thái WIP** · Chưa đạt tiêu chí 300 ms. Hai commit `a22e355d` (worker) và `dc98e96c` (màn chờ) đã sẵn để review. Cần xử lý các shader còn thiếu trong khung vẽ ấm và kiểm lại thời gian vào vườn trước khi gộp. Các mẫu dùng bản production export tại máy đo, qua `GameCanvas` và `GatePortal` trong lab.

**Vòng tiếp theo 10/12 — chưa được gộp:** [17 mẫu A/B đã hoàn tất trước khi Orca khởi động lại](measurements-followup-v1.json) thuộc candidate `4d0b2d25`, so với main `65d6f495`. Phần lớn mẫu có CPU nền vượt 20%; chỉ dùng so sánh dưới tải theo chỉ dẫn bổ sung của điều phối. Vườn candidate có một mẫu 269 ms nhưng tổng 13.087 ms, vẫn quá mức tăng cho phép. Phố lần hai đã tái dùng worker data (11,1 ms nhận dữ liệu cache, so với 10.552 ms CPU dựng lần đầu), nhưng GPU geometry ở hai lần vào phố tăng từ 899 lên 1.699; chưa đạt kiểm tra bộ nhớ.

Candidate kế tiếp giảm queue compile bằng cách chọn một mesh đại diện cho cấu trúc material/attribute/bone giống nhau (giữ riêng instanced/batched và các biến thể shader), giữ Fog cùng identity khi đổi màu/khoảng nhìn, và không mở khu khi renderer còn promise compile. Ngân sách warm-up cũng nhận biết cache miss thực qua callback NodeBuilder, thay vì tin rằng family đã vẽ một lần sẽ luôn trúng cache. Tiến độ byte và geometry được cộng chung, nên geometry về trước không làm mất tiến độ tải nhân vật. Chưa có số chứng nhận cho candidate này.

Vòng thử tiếp theo cho thấy compile toàn cảnh vẫn làm tổng vườn tăng: 8.100 ms, thử 3 batch song song còn 7.681 ms, so với main mới đo 3.862 ms. Phương án hiện tại bỏ lượt compile toàn cảnh lặp với lượt vẽ ấm: renderer dựng đúng shader/pass đang cần trong các khung vẽ có ngân sách **16 ms cho công việc mới**. Vẫn giữ precompile cho model nạp riêng, chờ chúng xong trước khi vẽ ấm, rồi yêu cầu 4 khung đầy đủ không bỏ nhóm nào. Xóa timer và helper deadline không còn dùng; tiến độ 78–92% dựa trên nhóm đã thực sự xử lý. Pilot vườn: **3.637 ms**, task lớn nhất **205 ms**, không thấy task >100 ms sau màn; main đối chứng: **3.861,5 ms / 841 ms**. CPU nền pilot tăng từ 19,0% trước lượt lên trung bình 24,1% trong lượt, nên đây vẫn chưa là chứng nhận đủ tải rảnh.

## Bằng chứng và nguyên nhân

### Vòng a88ccfe4: số đo không dùng để chứng nhận

[16 lượt đã hoàn tất](measurements-followup-v2.json) so `a88ccfe4` với main `65d6f495`. Phố lạnh: candidate 17,4–19,5 giây, main 21,9–22,6 giây. Candidate vẫn có hai task dựng cảnh khoảng 0,8–1,1 giây, nên chưa đạt trần 300 ms. CPU nền về sau lên 80–94%; dừng các lượt còn trong hàng đợi sau lượt đang chạy. Các lượt này thiếu cờ `--disable-renderer-backgrounding` và lịch sử visibility/rAF, vì vậy không dùng để chứng nhận, kể cả những lượt có CPU trung bình dưới 20%.

Harness mới ghi số rAF, từng thay đổi `document.visibilityState`, `navigationStart` và có đủ ba cờ chống background/occlusion theo hướng dẫn điều phối. `certificationEligible` yêu cầu cả tải CPU phù hợp lẫn thông tin visibility; dữ liệu cũ không tự được nâng thành số chứng nhận. Đặt `SCENE_BENCH_ALLOW_OCCLUSION=1` để kiểm tra tải khi tab/cửa sổ ẩn bằng Chrome thông thường, không dùng ba cờ đó.

[Profile dựng phố](city-construction-profile.json) được đo riêng với CPU profiler, CPU nền khoảng 81%, chỉ dùng tìm hàm gây nghẽn. Task đầu nằm chủ yếu trong `HanoiDetails` → `planSidewalkLife`, kiểm tra khoảng trống đi bộ và cây; task tiếp theo gồm `HanoiSigns`, atlas chữ và hình đạo cụ. Tách nguyên thuật toán lập vỉa hè sang `sidewalk-plan.ts`, chạy bằng tác vụ mới của worker chung và giữ dữ liệu qua các lần vào phố. Các lớp detail được gắn từng khung hình; readiness của phố chờ cả geometry, toàn bộ nhóm detail và texture cây. Bảy test vỉa hè hiện có đã chạy và đạt sau khi tách; package game-client build đạt. Chưa có số đo hiệu năng cho thay đổi này.

Pilot tiếp theo sau khi chỉ chuyển vỉa hè: 18.122 ms, task đầu 660 ms; các lớp sau 253/293/117 ms, warm-up 177 ms. Profile riêng tiếp theo (CPU nền 18,2%, bật profiler) xác định task đầu còn 854 ms inclusive trong bố trí cây, trong đó 526 ms là khởi tạo walkability lần đầu cho phép kiểm tra khoảng trống của cây. Chuyển cả bố trí cây và vật cản ghế sang cùng tác vụ detail worker. Giữ nguyên thuật toán và vị trí; chưa chứng nhận hiệu năng cho bước này.

Pilot sau khi chuyển cây: task mount đầu còn 201 ms, nhưng khởi tạo collision cache bị dời sang dựng ghế/đạo cụ (707 ms) và còn task biển chữ 511 ms, dưới CPU nền 30,5%. `use-city-walk-ready.ts` chuẩn bị riêng ba cache hiện có (cột đèn, mặt phố, collider) qua các lượt chờ trước khi gắn detail, tránh gộp khởi tạo vào factory đạo cụ. Không đổi quy tắc va chạm hoặc số liệu cấu hình. Đây là candidate cuối cho vòng A/B kế tiếp, không phải tuyên bố đã đạt.

### Điều tra tiếp 10/12: khóa cache lượt vẽ ấm

Mẫu chẩn đoán mới qua GatePortal, WebGPU Trung, tắt CPU profiler: vườn **8.034,5 ms**, task lớn nhất khi chờ **341 ms**. CPU toàn máy **54,77%**, chỉ dùng xác định nguyên nhân, không phải số chứng nhận. Sau khi compile hoàn tất vẫn có **45** lần build đồng bộ, tổng **207,8 ms** trong lượt vẽ ấm: 35 không có cùng cặp object/material trong compile trước (gồm shadow override); 10 có context và lighting khác. [Từng build, object/material, pass, khóa và lần compile trước](garden-key-audit.json). Script `audit-builds.mjs INPUT OUTPUT` tái tạo đối chiếu; cần đọc nhóm dùng chung shader trước khi coi “không có cùng object/material” là chưa compile cấu trúc tương ứng.

Đã xác nhận trong Three r186: `RenderContexts.get` đưa call depth vào khóa, `Renderer.compileAsync` dùng depth 0, còn scene pass chạy bên trong fullscreen quad nên render ở depth 1 (context ID quan sát được 0 và 2). Ngoài ra `precompile` ép mọi object visible, kể cả đèn ẩn; lighting key lúc compile không trùng lúc render. ShadowNode bỏ qua updateBefore khi `_isPreCompiling`, nên compile cảnh chính chưa dựng các shadow override. ContactShadows của dự án là mesh instanced, không phải một render pass riêng. Chưa sửa deadline trong lượt điều tra này.

Phát hiện lỗi probe: `sceneBenchWalkAfter` ưu tiên đi +Z. Từ chỗ về vườn (z=21), hướng này đi lại vào cổng phố (z≈25). Mẫu `avoria-scene-key-audit/vuon-1-1.json` ghi `enterCity` sau khi tắt màn vườn khoảng 2,3 giây. Vì cửa sổ phục hồi là 3 giây, một số task “sau vườn” có thể thuộc lần dựng phố kế tiếp. Chưa đủ bằng chứng quy task 1.250 ms cho texture Canvas của vườn; phải đo lại với đường đi tránh cổng và kiểm không có sự kiện chuyển khu thứ hai trong cửa sổ phục hồi.

Sửa runtime đang kiểm: vẽ scene pass trước fullscreen quad để dùng cùng depth/context với compile; tăng `info.calls` trước compile để vô hiệu cache đèn r186 theo call ID (compileAsync vốn không tăng); không bật đèn ẩn khi compile. Sau hai sửa đầu, mẫu chẩn đoán không còn nhóm build do đổi context/lighting, chỉ còn 27 build chưa có cùng object/material trước đó, tổng 91,1 ms. Mẫu này CPU 82,35%, không dùng chứng nhận thời gian.

Các nhóm dùng chung material giữa các ô phố: contact (basic, vertex color), cửa sổ thường (roughness 0,38, metalness 0,08), cửa sổ sáng (roughness 0,4, emissive theo đêm), mặt tiền (roughness 0,85), bó vỉa (màu cố định), bó vỉa dải phân cách (vertex color), cây bụi dải phân cách (vertex color) và atlas biển hiệu. Trước đó JSX trong `ChunkedMesh` tạo material riêng cho mỗi ô; nay mỗi nhóm giữ một material, cập nhật `emissiveIntensity` của nhóm cửa sáng. Không gộp các texture khác nhau hoặc các cấu trúc node khác nhau chỉ vì cùng lớp material. Three r186 đã giảm giá trị màu/số thông thường thành cấu trúc tương đương trong shader cache; số material không đồng nghĩa số shader độc lập.

Giới hạn cache worker: một biến thể phố chính, **192 MiB desktop / 24 MiB touch hoặc Thấp**. Dữ liệu thực đo là **150.602.666 byte**, nên desktop giữ được còn touch/Thấp bỏ cache sau khi giao cho cảnh hiện tại. Chưa giữ GPU geometry/material qua unmount. Khi vườn ổn định 3 báo cáo FPS (≥30 FPS, p95≤40 ms), desktop Trung/Cao có thể dựng dữ liệu phố; bỏ qua saveData và dừng/bỏ kết quả khi FPS giảm hơn 20%. Cần phép đo FPS và 5 vòng bộ nhớ bên dưới trước khi coi preload đã đạt.

Pixel lát nền và phong hóa nhà được chuyển sang worker; [SHA-256 pixel của main](surface-pixel-hashes.json) được tạo trực tiếp từ nguồn `65d6f495` với Canvas giả chỉ ghi ImageData. Test `city-surface-pixels.spec.ts` xác nhận tất cả mảng pixel mới trùng byte, không đổi hướng hay cách tạo CanvasTexture ở client. Tab ẩn giữ màn chờ cho tới khi trở lại và vẽ đủ các nhóm; không phát ready chỉ vì tab bị ẩn. Dữ liệu preload dùng đúng biến thể `street` như phố, tránh dựng/cache nhầm biến thể overview.

Tiến độ tải nhân vật dùng ProgressEvent có sẵn của GLTFLoader, tổng hợp byte của model và bốn thư viện động tác được preload. Chỉ báo tỷ lệ byte khi biết Content-Length của tất cả tệp; thiếu kích thước thì dùng số tệp hoàn thành từ LoadingManager. Không fetch lần hai và không giữ thêm GLB ArrayBuffer. Test `avatar-asset-progress.spec.ts` kiểm tỷ lệ byte, giữ callback cũ và tránh bọc loader hai lần; `/lab/preset` đã chụp và xem nhân vật sau thay đổi.

Kiểm tra sau sửa: `pnpm typecheck` qua; build game-client và web qua. `pnpm exec vitest run apps/web packages --testTimeout 30000 --maxWorkers 2`: 1.127 test qua, 1 Caro timeout. Chạy riêng `packages/domain/test/minigame/caro.spec.ts --testTimeout 60000 --maxWorkers 1`: 19/19 qua (21,44 giây). `pnpm lint` qua (các workspace hiện dùng lệnh lint no-op). Test tiến độ byte thêm sau lượt toàn bộ: 1/1 qua. Chưa coi các số đo hiệu năng WIP dưới đây là chứng nhận đạt.

- Bản gốc `65d6f495` đã có cache từ `1aee14d9`. Ba lượt đầu ra phố có một long task dựng cảnh dài **3.414–5.319 ms**. CDP quy nhiều thời gian trong task này về hàm nhiễu và vòng lặp tạo pixel trong `hanoi-surfaces.ts`, tạo vân tường trong `nha-ong.ts` và đo chữ biển hiệu qua `measureText`. Lượt đầu về vườn đo được một task dựng cảnh **919 ms**, có nhiều thời gian ở thao tác hình học và thu gom rác.
- Lượt đầu ra phố #1 có hai task **718 ms** và **1.142 ms**, trong đó các lời gọi đồng bộ `NodeBuilder.build` chiếm khoảng **616 ms** và **1.045 ms**. Chúng bắt đầu trước lần gọi `precompile` toàn cảnh, lần gọi đó xuất hiện ở khoảng 38.007 ms tính từ khi mở tài liệu. `Post` đã bắt đầu vẽ trong thời gian chờ hình học. Một số lời gọi `compileAsync` sớm đến từ các mô hình riêng.
- Three.js r186 thực sự có `buildAsync` và nhường luồng giữa các đối tượng trong `compileAsync`. Giả thuyết mọi bước dựng node của `compileAsync` đều đồng bộ không khớp với mã phiên bản này. Lần vẽ trực tiếp vẫn gọi `NodeBuilder.build` khi thiếu trạng thái node. Lượt bỏ qua chờ sau timeout cũng có thể đi vào đường vẽ đó.
- Cache pipeline có thể lệch nếu target chưa chạy `PassNode.setup`; mức Trung dùng MSAA 4 mẫu và mức Cao dùng 0 mẫu cho scene pass. Chưa đo đủ khóa cache của hai đường để quy toàn bộ phần còn lại cho target, đèn, bóng hay fog. Thay material JSX mỗi lần mount cũng chưa được xác nhận là nguyên nhân chính. Cache node dùng thuộc tính vật liệu và ngữ cảnh, trong khi đối tượng instanced có UUID trong khóa.

## Thay đổi

### Chuẩn bị khi trang ẩn

`preparation-frame.ts` dùng khung kế tiếp hoặc tối đa 100 ms cho chuyển cảnh và gắn nhóm; khi `document.hidden`, dùng MessageChannel và gộp lô geometry/detail để tránh hàng trăm timer bị Chrome giảm nhịp. `CanvasResizeObserver` bổ sung lần đo đầu cho R3F `useMeasure`, vì notification native không tới khi mở trang đã ẩn. Vòng render vẫn dừng khi ẩn; không báo vẽ xong hoặc tắt màn chờ bằng timeout.

Thử Chrome thật không dùng ba cờ chống occlusion: bản chưa có observer fallback giữ 12%, renderer chưa mount sau hơn 240 giây; bản mới mount renderer và chuẩn bị tới 78% lúc khoảng 8,9 giây dù tab vẫn ẩn. [Snapshot sau 60 giây](hidden-initial-preparation.json) xác nhận renderer đã mount và 0 draw, không có lỗi. **Chưa đạt chứng nhận hiện lại trong 3 giây**: cửa sổ thử vẫn báo `document.hidden = true` sau activate/bringToFront và Orca restore, nên harness dừng thay vì giả lập trang hiện. Chưa kiểm đủ `/play` có đăng nhập hoặc chuỗi ẩn/hiện. Bảy test helper/observer đã chạy và đạt; game-client và web build đạt.

- Dùng worker dựng cảnh hiện có làm đầu vào chung cho hình phố, pixel mặt đường, hình vườn và ngõ. Pixel và thuộc tính lưới đi qua buffer chuyển quyền sở hữu. Hình phố gắn theo lô, độc lập với nhịp vẽ 3D trong lúc màn chờ che canvas, và vườn, ngõ vẫn được dùng lại trong phiên. Một bản thử với nhiều entry worker nhận kết quả vườn khi gửi yêu cầu cho phố trong bản Turbopack. Worker chung chọn tác vụ theo loại thông điệp.
- Giữ lượt vẽ `Post` đến khi cảnh đủ dữ liệu và bước chuẩn bị shader hoàn tất hoặc chạm timeout. Chuẩn bị samples và loại texture của scene pass trước lần biên dịch. Luồng khung hình dùng để gắn hình thành phố vẫn chạy. Khi shader quá hạn, game tiếp tục dùng các khung hình vẽ ấm và có đường thoát nếu tab ẩn.
- Màn chờ nhận phần trăm từ mốc hồ sơ, dữ liệu vườn hoặc kết nối phố, nhân vật, hình học, callback biên dịch và khung hình đã vẽ. Mỗi lượt chỉ phát số nguyên tăng dần. Mốc 100% đến sau khi vẽ đủ khung hình. Một lượt mới bỏ kết quả từ lượt cũ.
- Ảnh nền phố, vườn và khu sát hạch có đường tải và giải mã trước khi dựng cảnh, với thời gian chờ tối đa 400 ms. Khi chơi, trình duyệt có thể chuẩn bị ảnh của khu ngoài trời còn lại nếu người chơi không bật chế độ tiết kiệm dữ liệu. Có tám chuyện Hà Nội cho màn chờ phố, sau phần nhiệm vụ và gợi ý.

## Máy đo và cách chạy lại

Chrome **158.0.8127.108** cửa sổ thật, Windows build **26300**, Intel Core i7-10750H, Intel UHD Graphics driver **31.0.101.2125**. Mỗi lượt dùng hồ sơ Chrome mới, cửa sổ **1280 × 900**, DPR thiết bị **1**, đồ họa **Trung** trừ khi ghi khác. Bridge nhận `rendererInfo.backend = "WebGPU"`. Chrome báo adapter Intel Gen 9 và bộ điều hợp phần cứng, không dùng SwiftShader. NVIDIA GTX 1650 Ti hiện diện trên máy nhưng Chrome chọn Intel.

`probe.patch` thêm điểm đo cục bộ cho lab và renderer. Áp patch trong checkout cần đo, sau đó dựng lại package và web export. Dùng node 24 và phục vụ thư mục export trên localhost.

```powershell
git apply docs/handoff/scene-stall/probe.patch
pnpm --filter @avoria/game-client build
pnpm --filter @avoria/web build
python -m http.server 39817 --bind 127.0.0.1 --directory apps/web/out
```

Chạy từ terminal khác. Dùng thư mục đầu ra mới cho mỗi bản và mức đồ họa. Tập lệnh đo bốn tình huống, mỗi tình huống ba lượt mặc định. Một lượt bắt đầu bằng khu đối diện, chạy các lượt chuyển trước đó nếu cần và chỉ ghi CDP Profiler cho lượt chuyển cần đo. `PerformanceObserver` giữ mọi long task trên 100 ms. Các file JSON kèm khoảng thời gian và hàm lấy mẫu nhiều nhất. File `.cpuprofile` mở được trong Chrome DevTools.

```powershell
node docs/handoff/scene-stall/measure.mjs http://127.0.0.1:39817/lab/city.html "$env:TEMP/avoria-scene-baseline"
node docs/handoff/scene-stall/measure.mjs http://127.0.0.1:39817/lab/city.html "$env:TEMP/avoria-scene-cao" 3 Cao
node docs/handoff/scene-stall/measure.mjs http://127.0.0.1:39817/lab/city.html "$env:TEMP/avoria-scene-webgl" 1 Trung WebGL2 pho-1
node docs/handoff/scene-stall/measure.mjs http://127.0.0.1:39817/lab/city.html "$env:TEMP/avoria-scene-memory" 1 Trung WebGPU bo-nho
```

Để lưu ảnh theo các khoảng phần trăm thật, đặt `SCENE_BENCH_CAPTURE_PROGRESS=1`. Đặt `SCENE_BENCH_WIDTH=375` và `SCENE_BENCH_HEIGHT=812` cho khung hẹp. Từng lượt xuất JSON chứa cả lần đổi trạng thái và lần ảnh nền được đánh dấu đã giải mã. Các mốc nhảy nhanh hơn vòng lấy mẫu có thể không có ảnh. Đo ảnh riêng với lượt lấy số hiệu năng để CDP chụp ảnh không ảnh hưởng thời gian chuyển cảnh.

Để đo thêm cơ chế chuẩn bị ảnh nền hiện tại, áp `background-probe.patch` sau `probe.patch`, rồi build lại web. Patch bổ sung cho lab gọi cùng hàm giải mã và chờ ảnh của `/play`, phục vụ đo hình ảnh trên bản sau.

Đặt `SCENE_BENCH_PORTAL=walk` để dùng vòng chuyển cảnh thật hoặc `SCENE_BENCH_PORTAL=run` để giữ Shift khi ra phố. Probe đặt nhân vật ở điểm tiếp cận cách vòng 4,4 m, sau đó đặt đích để bộ điều khiển trong game đi bộ hoặc chạy. Mốc 0 lấy từ chính sự kiện `enterCity` hoặc `returnFarm`. Mốc màn chờ dùng khung rAF sau khi lớp phủ được gắn vào DOM, có ít nhất một cơ hội vẽ ở giữa. Sau khi tắt màn, probe điều khiển nhân vật đi tiếp và lấy khoảng cách giữa các rAF trong ba giây. Đặt `SCENE_BENCH_NO_CPU_PROFILE=1` để đo đối chứng chỉ với long-task observer và rAF.

Máy đo không có PostgreSQL, Redis, Docker hoặc WSL local. Cấu hình sẵn có trỏ đến DB dev dùng chung. API gọi seed config và quét quan hệ hôn nhân khi khởi động, còn realtime gọi `recoverOpenMatches()` để hoàn các ván Xu chưa kết thúc. Các tác vụ đó có thể ghi ngoài tài khoản tester. Chúng tôi dùng GatePortal trong lab, chưa đo được `joinZone` và `snapshot`.

## Kết quả

| Tình huống WebGPU Trung | Gốc tổng thời gian (ms) | Sau tổng thời gian (ms) | Gốc long task lớn nhất khi chờ (ms) | Sau long task lớn nhất khi chờ (ms) |
| --- | ---: | ---: | ---: | ---: |
| Phố lần đầu | 29.176 / 27.580 / 36.184 | 25.252 / 22.599 / 21.666 | 3.414 / 3.563 / 5.319 | 4.534 / 2.757 / 3.118 |
| Vườn lần đầu | 3.965 / 3.763 / 3.778 | 9.504 / 6.955 | 919 / 770 / 807 | 386 / 604 |
| Phố lần hai | 29.705 / 32.299 / 29.179 | — | 2.495 / 1.431 / 1.516 | — |
| Vườn lần hai | 10.922 / 3.954 / 2.914 | — | 508 / 512 / 474 | — |

Lượt vườn lần hai #3 ở bản gốc còn task 567 ms sau khi tắt màn. Mẫu vào vườn ở bản sau vượt giới hạn tăng 20%. [Dữ liệu từng long task đã đo](measurements.json).

Ảnh phố mức Trung cùng vị trí xuất phát Cổng Hàng Trống cho thấy mặt đường, vỉa hè và vật thể tĩnh ở cùng vị trí. Hai lượt có ánh nắng khác nhau theo giờ máy, và ảnh chụp khi mô hình nền vẫn đang nạp. Cặp ảnh này chưa đủ để kết luận toàn bộ cảnh giữ nguyên. [Trước](pho-trung-truoc.png), [Sau](pho-trung-sau.png).

| Qua vòng thật, bản sau | Màn chờ được vẽ (ms) | Tổng (ms) | Long task lớn nhất lúc chờ (ms) | Long task lớn nhất sau (ms) | Khung dài nhất trong 3 giây sau (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Đi bộ ra phố lần đầu | 70 | 19.672 | 2.254 | — | 67 |
| Đi bộ về vườn lần đầu | 56 | 6.752 | 551 | 652 | 666 |
| Giữ Shift ra phố lần đầu, tắt CDP CPU Profiler | 131 | 19.722 | 3.422 | — | 8 |

Mẫu đi bộ ra phố có khoảng **2.115 ms** từ chạm vòng tới khi worker bắt đầu. Worker dựng 730 phần trong **5.962 ms** CPU, và trả kết quả sau **6.708 ms** tính từ lúc khởi động. Gắn lưới mất thêm **1.758 ms**, chia 180 lát CPU, lát dài nhất **1,9 ms**. Bước biên dịch chạm hạn **2.502 ms** kể từ khi bắt đầu, sau đó lần vẽ ấm còn task đồng bộ **2.254 ms**. Từ lúc bắt đầu vẽ ấm tới lúc màn chờ tắt là **6.574 ms**. Trình duyệt nhận khoảng **5,17 MB** tài nguyên trong cửa sổ đo, phần lớn chạy đồng thời với các bước khác. Các GLB xe cuối cùng về trong khoảng **46 ms** sau khi được yêu cầu. Không cộng thời gian từng yêu cầu tài nguyên vào tổng vì chúng chồng lấp.

Mẫu giữ Shift tắt CDP CPU Profiler vẫn mất **19.722 ms** và có task lớn hơn **3 giây**. So với một lượt đi bộ bật profiler, chênh lệch tổng là **50 ms**. Sự khác nhau về thao tác và số mẫu chưa đủ để quy 50 ms này cho profiler. Sau khi về vườn, task **652 ms** có nhiều mẫu trong hàm tạo texture Canvas 2D và thu gom rác. Chưa có đủ bằng chứng hiệu năng hoặc bộ nhớ để dựng trước khu còn lại khi người chơi ở gần vòng, nên bản này chỉ tải trước ảnh nền.

Thời gian hiển thị phần trăm trong hai lượt đi bộ qua vòng, tính bằng ms từ các sự kiện có giá trị phần trăm. Số 0 ở một khoảng nghĩa là luồng chuyển qua khoảng đó bằng một mốc hoàn thành thực tế.

| Khu | 0–9% | 10–19% | 20–29% | 30–39% | 40–49% | 50–59% | 60–69% | 70–79% | 80–89% | 90–98% | 100% |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Phố | 0 | 8.807 | 301 | 234 | 871 | 107 | 136 | 2.618 | 0 | 6.452 | 122 |
| Vườn | 0 | 119 | 0 | 0 | 407 | 0 | 0 | 1.584 | 916 | 1.428 | 2.278 |

Ảnh nền phố ở probe gốc xuất hiện khoảng **2,37 giây** sau khi chạm vòng. Probe này chưa gọi hàm chuẩn bị ảnh của `/play`. Kết quả giúp tái hiện hiện tượng nền bị trễ khi scene bắt đầu dựng ngay sau hai khung hình, chưa chứng nhận điều kiện 500 ms của luồng mới.

## Thử nghiệm WIP về hạn biên dịch

Thay hạn cố định bằng **2,5 giây không có tiến triển**, với **trần 8 giây**. Chỉ callback báo thêm đối tượng đã biên dịch mới gia hạn. Sáu test tập trung về tiến độ, hạn chờ và ảnh nền đã qua.

| Đi bộ qua vòng, WebGPU Trung | Màn chờ được vẽ (ms) | Tổng (ms) | Task lớn nhất lúc chờ (ms) | Task lớn nhất sau (ms) | Tải CPU toàn máy trung bình | Material / biến thể node đã dựng |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Phố lần đầu | 166 | 37.248 | 4.145 | — | 77,8% | 125 / 207 |
| Vườn lần đầu | 145 | 10.261 | 841 | 1.250 | 84,2% | 76 / 132 |

Ở phố, shader vẫn có tiến triển sau mốc 2,5 giây. Trần cứng kích hoạt ở **8.021 ms**, rồi `NodeBuilder.build` vẫn gây task **2.698 ms** trong lúc vẽ ấm. Ở vườn, compile kết thúc trước timeout nhưng lượt vẽ ấm vẫn có task 841 ms. Số biến thể là khóa cache node duy nhất quan sát được trong khoảng đo, chưa phải số pipeline GPU duy nhất. Hai mẫu chạy khi CPU tải cao, chưa đủ làm số chứng nhận. Dữ liệu không cho thấy kéo dài deadline giải quyết khựng.

Ở mẫu phố thử nghiệm, ảnh đã giải mã và được gắn lớp hiển thị sau khoảng **205 ms** kể từ lúc chạm vòng. Mốc khung của probe đến muộn hơn trong lúc main thread bận, nên chưa xác nhận ảnh thực sự được vẽ trong 500 ms.

Việc tiếp theo là tách các lần dựng shader đồng bộ còn lại khi vẽ ấm, đo riêng các nhóm vật thể khi màn chờ đang che cảnh và xác nhận ảnh đầy đủ trước khi mở điều khiển. Cần kiểm lại phần texture Canvas 2D nạp muộn khi vào vườn. Chỉ thử dựng trước khu khác sau khi có số liệu FPS và bộ nhớ trên máy đại diện. Claude tiếp tục kiểm tra WebGL2, đổi preset, tab ẩn/hiện, ảnh hai kích thước và số đo qua `/play` trên môi trường thử nghiệm cô lập.

## Kiểm tra và phần còn thiếu

- `pnpm install --frozen-lockfile`, `pnpm --filter @avoria/database prisma:generate` và build các package đã chạy thành công.
- `pnpm typecheck` đã qua. `pnpm --filter @avoria/web build` đã qua, kèm cảnh báo `metadataBase` có sẵn.
- `pnpm exec vitest run apps/web packages --testTimeout 30000 --maxWorkers 4` có 1.119 test qua và một test Cờ Caro vượt mốc 30 giây. Chạy lại riêng Cờ Caro cùng test chuyển lưới, phần trăm và chuyện Hà Nội với `--maxWorkers 1` đã qua 31/31 test.
- Bản sau chưa đủ mẫu cho bốn trường hợp. Phần còn lại bàn giao cho Claude gồm ảnh Trung/Cao cùng góc, WebGL2, đổi preset, ẩn rồi mở lại tab và `gl.info.memory` qua 5 lượt đổi qua lại.
- Chưa đo được mốc 500 ms vẽ ảnh nền từ cache lạnh và mức chờ trên mạng Fast 4G. Chưa có đủ ảnh tại các mốc 10%, 50%, 90% ở hai viewport. Không có thay đổi cơ chế gameplay hay dữ liệu bền vững.
- Theo lượt bàn giao rút gọn, không chạy lại bộ test toàn bộ, build production sau khi bỏ probe hoặc các phép kiểm trình duyệt mở rộng sau thử nghiệm deadline. Bản build đo từ lab thành công, và các test tập trung mới đã chạy.
