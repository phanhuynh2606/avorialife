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
