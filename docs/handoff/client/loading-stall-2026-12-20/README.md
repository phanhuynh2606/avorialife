# Khựng lúc tải vườn và sau khi vào phố ngày 20/12/2026

So với 70947feb, trung vị ba lượt local. [Số liệu từng lượt và thời gian CPU theo hàm](samples.csv) · [Đo production trước sửa](../../qa/loading-2026-12-20/README.md) · [Quy tắc chuyển khu](../scene-stall/README.md).

| Cửa sổ | Trước | Sau |
|---|---:|---:|
| Vườn 1×, rAF dài nhất | 507 ms | 216 ms |
| Vườn 1×, tác vụ dài nhất | 505 ms | 202 ms |
| Vườn 1×, thời gian chờ | 7.726 ms | 7.720 ms |
| Vườn 1×, số tác vụ dài trong 8 giây sau | 0 | 0 |
| Phố 4×, số tác vụ dài trong 8 giây sau | 27 | 54 |

## Vườn

Cả ba lượt trước sửa đều có một tác vụ 485–588 ms. Trong lượt 505 ms, React chạy Preset khoảng 445 ms, trong đó vòng chuẩn bị clip chiếm 327 ms. getVertexPosition chiếm 199 ms, applyBoneTransform 190 ms và plantMovingShoes 135 ms. Các số tính cả hàm con nên có chồng lấn.

PresetAvatar chia việc đo chân giữa các clip bằng setTimeout(0) như khi chuẩn bị shader. Cùng scene và bộ nguồn dùng lại promise qua các lần React thử render. Tư thế ghế vẫn theo từng model và chiều cao ghế. Chờ đủ clip mới báo sẵn sàng, không đổi thời điểm tắt màn chờ hay hoãn tính chân đến lúc đi.

Kiểm tra stack trên toàn bộ ba profile sau sửa cho thấy mẫu prepareClips cuối cùng cách lúc hết màn chờ lần lượt 7.318 / 4.981 / 5.707 ms về trước.

Sau sửa, rAF tối đa 359 / 216 / 206 ms. Hai lượt đạt ≤300 ms. Lượt đầu còn một tác vụ 323 ms với Tree 153 ms và YardScene 104 ms. Nên đo riêng việc dựng tre và lưới sân nếu vẫn vượt ngưỡng trên production.

## Phố

Chưa đạt dưới 20 tác vụ. Ba lượt trước 27 / 21 / 71, sau 59 / 37 / 54. Trung vị xấu hơn dù thời gian tải phố 4× giảm từ 44.560 xuống 41.911 ms. Trong lượt trước sửa có 27 tác vụ (1.511 ms), Three.js render chiếm khoảng 1.051 ms, gồm _renderObjects 569 ms, updateMatrixWorld 272 ms, _projectObject 217 ms và updateShadow 119 ms. Trong lượt sau sửa có 54 tác vụ, render chiếm 2.332 ms, _renderObjects 1.510 ms, updateMatrixWorld 417 ms, _projectObject 377 ms và updateShadow 288 ms. Đây là việc vẽ lặp lại. Chưa đổi renderer. Đề xuất đo số object cập nhật ma trận và số lượt vẽ bóng trên cùng góc nhìn trước khi quyết định tối ưu.

## Phương pháp

- Chrome headless 1366 × 768, bật cờ WebGPU, Playwright và CDP Profiler. Lab esbuild production dùng GameCanvas, GameBridge, scene-geometry.worker và tài nguyên web local, chất lượng Trung. Cùng trang và cache HTTP, mỗi lượt reload về farm ở 1×, đợi 8,2 giây sau sceneLoading inactive, đặt Emulation.setCPUThrottlingRate 4 rồi render city và đợi tương tự. Không đăng nhập, không đi bộ hay đo ra phố 1×. Không suy ra kết quả production từ lab.
- performance.now trên mỗi rAF, tính từ lúc gọi render tới khung đầu sau tín hiệu sẵn sàng. PerformanceObserver longtask theo thời điểm bắt đầu, 8 giây sau tín hiệu. CSV ghi peak_start_ms tính từ đầu cảnh. Với vườn lấy tác vụ dài nhất khi tải, với phố cộng mẫu của mọi tác vụ dài sau tải. Cộng timeDeltas theo stack CDP, căn cuối profile với performance.now ngay trước Profiler.stop, có sai số truyền lệnh và lấy mẫu. Số 0 nghĩa là không có mẫu hoặc dưới 0,5 ms. Máy có tiến trình khác, ba lượt chưa đủ để quy biến động ở phố cho bản sửa.

## Phố 4× sau 32f92906 — chi phí từng khung

**Giảm 246 object tĩnh, chưa chứng minh giảm tác vụ dài.** [1.412 khung](frames.csv) và [trung bình từng nhóm theo lượt](groups.csv). Bảng ghi trung bình mỗi khung trong 8 giây sau tải, riêng cột cuối là tổng số tác vụ dài trong cửa sổ đó.

| Lượt | Khung | Draw call | Tam giác | Visible | matrixAutoUpdate trong visible | Tác vụ dài |
|---|---:|---:|---:|---:|---:|---:|
| before0 | 225 | 75,1 | 485.960 | 1.118 | 959 | 10 |
| before1 | 237 | 74,3 | 486.196 | 1.137 | 958 | 5 |
| before2 | 251 | 74,0 | 484.508 | 1.166 | 956 | 2 |
| after0 | 215 | 73,7 | 484.424 | 882 | 715 | 16 |
| after1 | 230 | 73,0 | 485.531 | 931 | 714 | 16 |
| after2 | 254 | 73,3 | 488.434 | 956 | 715 | 0 |

Mỗi khung có một camera phối cảnh chính. 704 khung có thêm một lượt bản đồ bóng trực giao, trung vị 81 draw call và 607.752 tam giác. 708 khung còn lại có trung vị 66 và 363.040. Không có camera gương hoặc phản chiếu ở điểm đứng này. Không thay đổi lịch bóng.

### Nhóm chính trước sửa

Trung vị ba giá trị trung bình mỗi lượt. Tam giác bao gồm cả bóng. Số tam giác đo lượng hình học, không quy trực tiếp ra thời gian CPU.

| Nhóm | Visible | Tự cập nhật | Draw call | Tam giác |
|---|---:|---:|---:|---:|
| local-player | 73 | 73 | 1,5 | 154.648 |
| street-trees | 23 | 23 | 5 | 106.496 |
| hanoi-skyline | 4 | 4 | 3 | 51.954 |
| hanoi:props/nha-ong | 30 | 30 | 7,5 | 48.687 |
| ambient (xe và mô hình đường phố) | 11 | 11 | 7,1 | 41.065 |
| _Mesh (không tên) | 294 | 294 | 10,6 | 31.858 |
| sidewalk | 9 | 9 | 6 | 13.896 |
| hanoi:street life | 14 | 14 | 9 | 10.468 |
| hanoi:perimeter-scenery | 264 | 260 | 7 | 1.532 |
| hanoi:buildings | 116 | 1 | 2 | 1.505 |

### Thay đổi và kiểm tra

HanoiPerimeter đã vẽ trụ theo lô nhưng Drei vẫn giữ một PositionMesh cho từng trụ. Ghi trực tiếp vào bốn InstancedMesh dự kiến bỏ 53 + 70 + 53 + 70 = 246 nút. Nhóm tường bao thực tế giảm 264 → 18 nút, 260 → 18 nút tự cập nhật (bốn mesh cha mới dùng mặc định của Three.js). So tất cả 246 ma trận cục bộ với before0 sau mỗi lượt, sai số tuyệt đối từng phần tử dưới 0,00001. Cả 1.412 khung đều có 7 draw call và 1.532 tam giác của nhóm này. Không thay vật liệu, mức chi tiết hay lịch xuất hiện.

Dùng lại lab và CDP ở trên. Mỗi rAF có vẽ, lấy chênh lệch renderer.info.render.drawCalls và triangles quanh các lượt _renderScene ngoài cùng. Kiểm tổng theo Info.update khớp từng khung. Đếm traverseVisible một lần ở camera chính trước loại theo frustum. Nhận diện bóng bằng camera trực giao với overrideMaterial, bỏ qua quad hậu kỳ khi đếm camera. Gán nhóm theo hanoiLayer hoặc tên trong cây cha, gộp các biến thể cây, ambient và sidewalk. Nhóm không tên có thể gồm nhiều tính năng.

Lượt thăm dò trước sửa có 26 tác vụ dài. Ba lượt đối chứng sau đó đã dưới 20 trước khi sửa. Trung vị tăng từ 5 lên 16 sau sửa. Thời gian tải phố trước 42.105 / 33.621 / 27.477 ms, sau 30.762 / 37.546 / 31.397 ms. Máy chạy chung và bộ đếm thêm chi phí mỗi khung. Cần đo lại khi tắt bộ đếm và kiểm tra production trước khi đóng tiêu chí. Chưa so ảnh từng pixel.
