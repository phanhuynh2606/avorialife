# Task Notion — Đợt đối chiếu Highvale & Nâng cấp Client

- **Trạng thái tài liệu**: Đã tạo trên Notion.
- **Nguồn đối chiếu**: [highvale-comparison/README.md](README.md), [bug-audit.md](bug-audit.md), [2026-12-20.md](../../../reports/2026-12-20.md).
- **Lưu ý tránh trùng việc với máy kia (`cffeac3a..c4e0b7b4`)**:
  - Máy kia đã làm xong **bụi cây dải phân cách** (`d43ff8c0`, `ce5e6f7c`) và **vân tường trát + bóng gầm ban công nhà ống** (`c11468df`) → đã loại khỏi danh sách đề xuất bên dưới để tránh tạo task trùng.

## 9 task trên bảng Tasks của Avoria Life

| Task | Page ID | Trạng thái khi tạo | Ưu tiên |
| --- | --- | --- | --- |
| [T1](https://app.notion.com/p/43bc497538258140b5dfcf9df96293f9?pvs=204) | `43bc4975-3825-8140-b5df-cf9df96293f9` | Done | P2 - Normal |
| [T2](https://app.notion.com/p/43bc497538258176a38eef1e72daa051?pvs=204) | `43bc4975-3825-8176-a38e-ef1e72daa051` | Done | P2 - Normal |
| [T3](https://app.notion.com/p/43bc497538258136a35bc4fb01307d3d?pvs=204) | `43bc4975-3825-8136-a35b-c4fb01307d3d` | Backlog | P0 - Critical |
| [T4](https://app.notion.com/p/43bc4975382581caae35fa984a684b9c?pvs=204) | `43bc4975-3825-81ca-ae35-fa984a684b9c` | Backlog | P0 - Critical |
| [T5](https://app.notion.com/p/43bc4975382581b391f7ee0db74a85d1?pvs=204) | `43bc4975-3825-81b3-91f7-ee0db74a85d1` | Backlog | P0 - Critical |
| [T6](https://app.notion.com/p/43bc49753825819e8ce6d2256d57c7c6?pvs=204) | `43bc4975-3825-819e-8ce6-d2256d57c7c6` | Backlog | P0 - Critical |
| [T7](https://app.notion.com/p/43bc4975382581d29469cad6f0d23acd?pvs=204) | `43bc4975-3825-81d2-9469-cad6f0d23acd` | Backlog | P1 - High |
| [T8](https://app.notion.com/p/43bc497538258124b776f5b139e17dc4?pvs=204) | `43bc4975-3825-8124-b776-f5b139e17dc4` | Backlog | P1 - High |
| [T9](https://app.notion.com/p/43bc4975382581cd8cf6e16c94f2afaf?pvs=204) | `43bc4975-3825-81cd-8cf6-e16c94f2afaf` | Backlog | P1 - High |

---

## Phần 1 — Task ĐÃ LÀM (`Done`)

### T1. `[Done]` Rà soát và sửa 16 lỗi ổn định, rò tài nguyên và đường Hà Nội trong `game-client`
- **Commit đã push**: `b0e5f152`, merge `e183ff80`.
- **Tại sao tạo task**: Đã sửa 23 file trong `packages/game-client` (khôi phục mảng biến thiên ~20 m cho `RoadMaterial` bị rơi sau khi tách `roadsBy`; sửa 15 bug xác minh bởi Codex về sơn/cabin/biển số/cache xe `H2`, `H3`, `M6`, `L6`; dọn collider ghế đá & material Hà Nội/Hàng Hành `H4`, `M1`, `M2`, `M3`, `L12`, `L13`; giữ góc nhìn đi bộ 3 m `M10`, không teleport khi đổi đồ họa trong vườn `L2`, cleanup `PhotoMode` `M9`/`L3`, radio `L8`). Cần 1 task `Done` để sau này biết toàn bộ 46 mục audit đã xử lý tới đâu.
- **Bằng chứng**: `vitest` 96/96 file (`564/564`), [bug-audit.md](bug-audit.md), [measure-before-commit/summary.md](measure-before-commit/summary.md), [measure-after-merge/summary.md](measure-after-merge/summary.md).

### T2. `[Done]` Làm mượt chuyển sáng chạng vạng (`S4`), sửa dáng ngồi 5 xe hai bánh, bỏ hộp `bib` shipper (`M7`) và giữ nâng cấp xe đỗ (`L4`)
- **Commit đã push**: `8c536d9c`.
- **Tại sao tạo task**: Thay đổi trực quan rõ rệt mà người chơi thấy ngay:
  - `S4`: hết nhảy sáng/lật hướng đèn đột ngột 18:28→18:29 (`0.369 → 0.85` thành `0.783 → 0.786`).
  - `M7` + dáng ngồi 5 xe: bỏ 2 khối hộp tạm trước ngực shipper (giữ mũ Crab + thùng hàng GLB); dùng Blender 5.3 căn lại `Hips` + `Spine/1/2` + `seat.z` cho cả 5 xe hai bánh (`bicycle`, `ebike`, `motorbike`, `scooter_ev`, `adventure`) để hết gù lưng hình con tôm.
  - `L4`: xe đỗ giữ đúng kẹp phanh đỏ và ống xả đôi sau nâng cấp.
- **Bằng chứng**: `vitest` 97/97 file (`565/565`, gồm `light-at.spec.ts`), [bikes-5-after.jpg](fix-s4-m7-l4/bikes-5-after.jpg), [adventure-shipper-after.jpg](fix-s4-m7-l4/adventure-shipper-after.jpg), [after-dusk.jpg](fix-s4-m7-l4/after-dusk.jpg), [parked.jpg](fix-s4-m7-l4/parked.jpg).

---

## Phần 2 — Task BACKLOG · Nhóm P0 (ROI cao, chi phí GPU thấp)

### T3. `[P0 · Backlog]` Ổn định bóng đổ (Texel-snap) và hậu kỳ chống sọc màu (Dither + Split-tone TSL)
- **Tại sao tạo**:
  - Bóng `DirectionalLight` hiện dịch theo bước 2 m trên trục thế giới nên cạnh bóng vẫn rung lăn tăn khi di chuyển chéo hướng nắng.
  - Bầu trời hoàng hôn/đêm và sương mù dễ lộ dải màu 8-bit (banding); hình ảnh thiếu độ tách ấm-lạnh nhẹ giữa vùng nắng và vùng bóng.
- **Phạm vi**: `packages/game-client/src/GameCanvas.tsx` (`Sun`), `packages/game-client/src/hooks/use-color-grade.ts`.
- **Acceptance Criteria**:
  - Tâm shadow frustum snap theo bội số kích thước texel trên trục `right`/`up` của ánh sáng; chạy xe quay đầu trên WebGPU & WebGL2 không thấy viền bóng lăn tăn.
  - Thêm dither `±0.5/255` + split-tone dịu trong `useColorGrade` (không làm lệch preset `sunny`/`film`, không tạo giá trị RGB âm).
  - 0 draw call thêm, 0 render pass thêm.
- **Trade-off**: Gần như không có nhược điểm hiệu năng; cần kiểm tra mắt cả 3 preset màu (`default`, `sunny`, `film`) ngày & đêm.

### T4. `[P0 · Backlog]` Mặt đường mưa Hà Nội bằng TSL (vũng nước cục bộ & vệt lốp mòn)
- **Tại sao tạo**: Mặt đường nhựa khi mưa hiện vẫn đổi `roughness` đồng đều (`0.38`) nên trông phẳng như phủ dầu. Thêm vũng nước theo world-space noise (`roughness` cục bộ `0.04–0.35`) và vệt lốp mòn dọc làn giúp cảnh mưa Hà Nội có chiều sâu thật mà không tốn render target phản chiếu.
- **Phạm vi**: `packages/game-client/src/hanoi/HanoiGeometry.tsx` (`RoadMaterial`).
- **Acceptance Criteria**:
  - Viết thuần TSL, chạy đồng nhất WebGPU và WebGL2 (`asphalt` và `patchedAsphalt`).
  - Khô: thấy nhẹ vệt lốp/mảng mòn; Mưa: thấy vũng nước bóng xen kẽ vùng nhựa ẩm nhám, không lỗ/mặt đen.
  - 0 render target thêm; P95 không tăng đáng kể so với baseline `measure-isolated-e183ff80`.
- **Trade-off**: Tăng nhẹ vài phép toán fragment trên mặt đường (cần giữ biểu thức noise gọn để không nặng WebGL2 mưa).

### T5. `[P0 · Backlog]` Nướng Vertex AO tán cây & tăng chi tiết cũ cho mặt tiền cửa sổ phố cổ
- **Tại sao tạo**:
  - Tán cây phố và vườn hiện thiếu khối tối lõi tán nên trông hơi phẳng dưới nắng trưa.
  - Mặt tiền nhà ống đã có vân tường và bóng ban công (`c11468df`), nhưng các ô cửa sổ shader trong `buildingMaterial` còn trơn, chưa có rèm/mành kéo nửa chừng hay vệt nước mưa chảy dưới bậu cửa.
- **Phạm vi**: `packages/game-client/src/tree-geometry.ts` (nướng Vertex AO + smooth normal lúc dựng geometry), `packages/game-client/src/hanoi/HanoiGeometry.tsx` (`buildingMaterial` TSL).
- **Acceptance Criteria**:
  - Vertex AO tán cây tính 1 lần trong worker/build (**0 chi phí GPU runtime**), lõi tán tối dịu, viền ngoài sáng tự nhiên.
  - `buildingMaterial` thêm rèm cửa/vệt mưa dưới bậu cửa (+0 tam giác, +0 draw call), tương thích hoàn toàn với `tubePlasterAtlas` mới merge.
- **Trade-off**: Thêm vài chục ms lúc dựng geometry cây lần đầu trong worker; fragment tường thêm vài lệnh ở cự ly gần (`near`).

### T6. `[P0 · Backlog]` Nâng cấp mũi tên chỉ đường `NavTrail` (cảnh báo phanh trước ngã rẽ & ẩn khỏi gương hậu)
- **Tại sao tạo**: `NavTrail` + `nav-trail-lanes.ts` đã có sẵn; bổ sung đổi màu cam cảnh báo khi xe đang chạy nhanh gần ngã rẽ/điểm giao Crab và tách layer để mũi tên không lọt vào gương chiếu hậu (`RearMirrors.tsx`) tăng trực quan khi chạy Crab và thi A1/B.
- **Phạm vi**: `packages/game-client/src/hanoi/nav-trail-lanes.ts` (và component render `NavTrail`), `packages/game-client/src/vehicles/RearMirrors.tsx`.
- **Acceptance Criteria**:
  - Mũi tên đổi màu mượt xanh → cam dựa theo tốc độ và khoảng cách tới khúc cua/đích.
  - Gương chiếu hậu không hiển thị mũi tên chỉ đường mặt đường.
- **Trade-off**: Rất nhỏ, tái sử dụng toàn bộ hệ dẫn đường sẵn có.

---

## Phần 3 — Task BACKLOG · Nhóm P1 & Hiệu năng

### T7. `[P1 · Backlog]` Hiệu ứng động lực & chi tiết xe nâng cấp (`bodyMotion` visual-only + lửa pô/đĩa phanh nhiệt)
- **Tại sao tạo**: Tăng cảm giác đầm xe khi phanh/tăng tốc/vào cua (chỉ hiển thị client, giữ nguyên vật lý server-authoritative) và làm gói nâng cấp động cơ/phanh cấp 3 (`STR-13g/j`) đã mắt hơn.
- **Phạm vi**: `packages/game-client/src/vehicles.tsx`, `packages/game-client/src/vehicles/CarDetails.tsx`, `packages/game-client/src/hanoi/ambient-effects.ts`.
- **Điều kiện & Acceptance Criteria**:
  - Nhún thân xe (`pitch`/`roll`) hoàn toàn visual-only phía client, không ảnh hưởng hitbox, tốc độ hay đồng bộ server.
  - Biên độ kẹp an toàn: bánh không chìm xuống mặt đường và không làm rung/lệch camera ghế lái (tôn trọng tùy chọn `Giảm rung`).
  - Lửa pô xanh-cam + đốm sáng hắt đường và đĩa phanh đỏ nhiệt chỉ bật từ đồ họa `Trung` trở lên (tắt hẳn ở `Thấp`), tối đa `+2` draw call khi kích hoạt.
  - Kiểm chứng trên cả WebGPU và WebGL2, chụp đối chiếu trước/sau.
- **Trade-off**: Tốn công QA trên nhiều mẫu xe (nhất là xe mui trần & góc ghế lái).

### T8. `[P1 · Backlog]` Chuyển hạt mưa rơi `WeatherRain` sang GPU TSL & nâng cấp âm thanh máy xe `AudioWorklet`
- **Tại sao tạo**: Giảm tải CPU mỗi frame khi trời mưa (giữ vòng nước `splashes` chạm đúng mặt đất); âm thanh động cơ + gió + lọc kín cabin sống động hơn oscillator hiện tại.
- **Phạm vi**: `packages/game-client/src/WeatherRain.tsx`, `packages/game-client/src/audio/sfx.ts`.
- **Điều kiện & Acceptance Criteria**:
  - Hạt mưa rơi wrap theo `cameraPosition` trên vertex shader TSL (chạy đồng nhất WebGPU + WebGL2), giữ nguyên vòng `splashes` chạm đúng mặt đất/đài phun nước, không xuyên vào xe mui kín hay nội thất.
  - `AudioWorklet` tổng hợp tiếng máy/gió theo tốc độ + bộ lọc dịu khi vào cabin (`V`), **bắt buộc có fallback** về oscillator cũ nếu trình duyệt/WebView không hỗ trợ `AudioWorklet`.
  - Không thêm file mp3 nặng; có unit test fallback và đo CPU/FPS cảnh mưa trước & sau.
- **Trade-off**: Phức tạp hơn ở tầng WebAudio cross-browser và cần kiểm kỹ trên iOS Safari / WebView.

### T9. `[P1 · Backlog / Theo dõi]` Đo kiểm Production (`xomvuon.online/play`) & đánh giá tối ưu phạm vi `precompile` / khựng WebGL2 mưa
- **Tại sao tạo**: Hiện chỉ mới đo local `/lab/*`; chưa có số đo thực tế trên Production sau các commit ngày 19–20/12. Cũng ghi nhận lại việc `precompile` toàn city tăng `geo/tex` (`623/104 → 1.233/137`) và 1/3 lượt WebGL2 mưa có đợt khựng lẻ (`113 ms`) để tối ưu nếu thiết bị yếu/Production bị ảnh hưởng.
- **Phạm vi**: Chỉ đọc/đo trên `xomvuon.online/play` (tài khoản QA riêng); chỉ chỉnh `packages/game-client/src/hooks/use-precompiled.ts` / `SceneWarmup.tsx` nếu số đo chứng minh cần tối ưu.
- **Điều kiện & Acceptance Criteria**:
  - **Không** sửa dữ liệu Production hay chạy thao tác phá hủy DB.
  - Đo thực tế FPS/P95, thời gian vào vườn/ra phố, draw calls, `geo/tex`, heap và console errors trên WebGPU & WebGL2 (và CPU 4× / mobile nếu có).
  - Nếu đề xuất thu hẹp bán kính `precompile` (cờ/biển ngõ/contact/cửa sổ), **bắt buộc** đo kịch bản lái xe chạy xa & quay đầu để chứng minh không làm khựng lại frame đầu tiên thấy vật thể mới.
  - Ghi trace đợt khựng WebGL2 mưa trước khi đụng vào shadow/DPR.
- **Trade-off**: Không tự thu hẹp `precompile` khi chưa có bằng chứng đo lúc lái xe & quay đầu.

---

## Phần 4 — Mục KHÔNG tạo task (tránh over-engineer / sai bối cảnh)
- **Planar reflection đường mưa / Hồ Gươm, Dynamic `CubeCamera`, Volumetric mist / HDR Bloom 5 tầng (P2)**: nặng GPU tích hợp/mobile, chỉ cân nhắc rất sau cho `Cao` trên Desktop.
- **Cảnh quan đèo núi của Highvale**: núi băng, vách đá vôi/đá dăm, cầu dây văng/cọc tuyết, suối đá cuội, đường hầm bê tông (sai bối cảnh Hà Nội).
- **Cỏ viền 3D kiểu `verge.js` quanh Hồ Gươm**: có thể gộp vào Backlog riêng sau P0 nếu P0 xong mà ngân sách draw/FPS trên mobile vẫn dư.
