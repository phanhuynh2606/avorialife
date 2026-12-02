# Đánh Giá Camera Các Game Tham Khảo & Nguyên Nhân Gây Chóng Mặt — Avoria Life

> Ngày ghi nhận: 2026-12-03  
> Phạm vi: Đối chiếu các tài liệu Reverse Engineering trên Notion và audit trực tiếp code camera tại `packages/game-client`.

---

## 1. Camera ở các game Web 3D VN tham khảo (từ Notion)

> **Lưu ý**: Các trang RE trên Notion tập trung vào hiệu năng, asset và gameplay; chỉ ghi nhận các cơ chế camera nổi bật chứ chưa có bảng thông số số học (FOV, damping, pitch) của từng game.

| Game | Cơ chế Camera được ghi nhận | Điểm đáng học cho Avoria Life |
| --- | --- | --- |
| **Xe Ôm Online** (`xeomvn.online`) | Tách riêng preset `chaseCamera` (`vfov`, `boom`, `pitch`) cho **màn hình dọc (portrait)** và **ngang (landscape)**; chuyển 3rd-person ↔ 1st-person. | Chống hẹp/chóng mặt trên điện thoại dọc (`FIX-04`); giữ tầm nhìn thoáng khi lái xe. |
| **Phố Có Hẹn** (`phocohen.com`) | Dùng `seatcams.yml`: khi ngồi quán/ngồi bàn tự chuyển sang **góc camera điện ảnh cố định theo bàn**. | Giảm xoay camera thừa trong không gian hẹp và lúc tương tác xã hội. |
| **Hưu Ở Sài Gòn** (`game.mindtheoperation.com`) | Góc nhìn thứ nhất ẩn đầu bằng GPU Vertex Shader (`xb()`) giữ thân/tay/bóng; **Texel-snapped Shadow Camera** chống rung bóng đổ. | Tránh bóng đổ rung/nhấp nháy (shadow swimming) gây mỏi mắt khi di chuyển. |
| **Alo Khách Ơi!** (`alokhachoi.lctuan.space`) | Có **camera lùi** riêng khi vào số R (dừng hẳn mới vào số); lookahead theo hướng camera để stream chunk. | Tránh camera quay ngoắt 180° đột ngột khi lùi xe. |
| **Driver World** (Đà Nẵng) | Camera 3D preview xoay 360° + zoom cận mặt riêng cho Tủ đồ khi đứng yên (`speed < 0.28`). | Tách biệt camera xem đồ/tương tác khỏi camera di chuyển. |
| **Xóm Nông Trại** (`xom.farm`) | Góc nhìn nông trại ổn định (Notion chưa ghi thông số chi tiết). | Khu vườn cần góc cao và ổn định, hạn chế tự xoay. |

---

## 2. Hiện trạng & 6 Nguyên nhân gốc gây chóng mặt ở Avoria Life

Nguồn kiểm tra:
- `packages/game-client/src/player-camera.ts`
- `packages/game-client/src/player.tsx`
- `packages/game-client/src/GameCanvas.tsx`
- `packages/game-client/src/hooks/use-camera-colliders.ts`

### 2.1. FOV quá hẹp (`40°`), góc chúc thấp (`~12.6°`) và khoảng cách gần (`5.5 m`) — *Nguyên nhân chính*
- `GameCanvas.tsx` (`fov: 40`), `player-camera.ts` (`CAM.distance = 5.5`, `CAM.polar = 1.35`, `RIDE_VIEWS[0].fov = 40`).
- `vFOV = 40°` tạo hiệu ứng ống nhòm (tunnel vision): khi xoay nhẹ chuột trong phố hẹp hoặc trong nhà (`interior`), tường và nhà hai bên quét ngang màn hình rất nhanh.

### 2.2. FOV co giãn mạnh theo tốc độ khi lái xe (`40° → 52°`, góc nhìn 1 lên tới `78°`)
- `player-camera.ts`: `wantFov` cộng thêm `Math.min(1, sp / 13) * 12`.
- Tăng/giảm ga liên tục trong phố làm ống kính "thở" (lens breathing), là tác nhân mạnh gây buồn nôn (motion sickness).

### 2.3. Tâm nhìn văng quá xa trước mũi xe (`ahead3`) + chase-cam bám quá gắt
- `player-camera.ts`: `ahead3 = 2 + sp * 0.5` (ở 10 m/s, tâm nhìn dời ra trước đầu xe 7 m). Khi bấm `A/D` chỉnh hướng, điểm cách xe 7 m quét thành cung tròn lớn gây giật ngang (whiplash).
- `rotateTo` kéo theo đuôi xe với hệ số `dt * 6`, truyền `enableTransition = false` và ép `controls.update(0)` ngay trong frame nên không có độ êm tự nhiên.

### 2.4. Tắt làm mượt độ cao mặt đất khi lái xe & bám cứng vị trí khi đi bộ
- `player-camera.ts`: `cameraSurfaceHeight` có làm mượt (`1 - exp(-12 * dt)`) lúc đi bộ, nhưng khi `ride = true` lại gán thẳng `surfaceHeight` → xe leo lên/xuống bó vỉa hè làm camera nhảy bậc độ cao trong 1 frame.
- Khi đi bộ, `controls.moveTo(pos.x, ..., pos.z, false)` bám cứng 1:1 nên micro-jitter khi trượt dọc tường/vật cản truyền thẳng vào camera.

### 2.5. Tự xoay camera về sau lưng (`auto-recenter`) khi đi bộ
- `player-camera.ts`: giữ `W` quá `CAM.idle = 1.5s` là camera tự quay về sau lưng (`recenter = 1.2`). Chuyển động xoay ngoài ý muốn khiến người chơi mất phương hướng nếu đang nhìn xéo để quan sát vườn/phố.

### 2.6. Camera collider kéo giật đột ngột + chưa có preset màn hình dọc (Portrait)
- `use-camera-colliders.ts`: `controls.colliderMeshes` kéo camera giật sát lưng khi đi qua mái hiên/cột có `camBlock`, rồi bật phắt ra `5.5 m` ngay khi qua khỏi.
- Màn hình dọc (mobile) vẫn dùng `vFOV = 40°` làm góc nhìn ngang tụt xuống ~19°, cực kỳ chật và dễ chóng mặt.

---

## 3. Đề xuất tinh chỉnh & Trade-off

> Các con số dưới đây là mốc khởi điểm theo chuẩn cozy 3rd-person/life-sim; cần kiểm thử thực tế trên `/play` (vườn, phố, lái xe, mobile dọc) để chốt cuối cùng.

### Nhóm 1 — Ưu tiên làm trước (giải quyết ~80% cảm giác chóng mặt)

| Hạng mục | Hiện tại | Đề xuất | Ưu điểm | Nhược điểm (Trade-off) |
| --- | --- | --- | --- | --- |
| **FOV mặc định (landscape)** | `40°` | `50°–55°` (tự mở rộng `vFOV` khi `aspect < 1` cho mobile dọc) | Hết hiệu ứng ống nhòm, khung hình thoáng, giảm tốc độ trượt quang học hai bên phố. | Nhân vật nhìn nhỏ hơn ~15–20% (vẫn zoom gần bằng lăn chuột được). |
| **Góc nhìn đi bộ (`polar` / `distance`)** | `1.35` (~12.6°) / `5.5 m` | `1.15–1.20` (~21°–24°) / `7.0–8.0 m` | Nhìn rõ mặt đường, ô đất và không gian xung quanh mà không cần xoay chuột liên tục. | Góc nhìn cao hơn một chút so với kiểu ngang vai. |
| **FOV động khi lái xe** | `+12°` (`40° → 52°`, 1st lên `78°`) | Tối đa `+4°` (hoặc tắt hẳn / thêm toggle trong Cài đặt) | Chấm dứt cảm giác ống kính co giãn khi tăng/giảm ga. | Cảm giác "lao vút tốc độ cao" giảm nhẹ (hợp chất cozy hơn). |
| **Chase-cam lái xe (`ahead3` & xoay bám)** | `2 + sp * 0.5`, bám `dt * 6` | `1.2 + Math.min(2.5, sp * 0.25)`, bám `1 - exp(-3.5 * dt)` | Đánh lái êm, không văng ngang tâm nhìn, độc lập FPS. | Camera đuổi theo đuôi xe chậm hơn ~0.15s khi cua gấp 90°. |
| **Độ cao mặt đất khi lái (`cameraSurfaceHeight`)** | Gán cứng khi `ride = true` | Giữ làm mượt `1 - exp(-12 * dt)` cho cả đi bộ và lái xe | Leo/xuống vỉa hè không giật khung hình. | Không có nhược điểm đáng kể. |
| **Auto-recenter khi đi bộ + Position damping** | Tự xoay sau `1.5s` giữ `W`; `moveTo` cứng 1:1 | Tắt (hoặc cho toggle trong Cài đặt); thêm damping vị trí nhẹ (`1 - exp(-14 * dt)`) | Người chơi làm chủ 100% góc xoay, hết cảm giác say sóng và micro-jitter. | Khi đi bộ rẽ hướng, người chơi tự xoay chuột/chạm nếu muốn đổi góc nhìn. |

### Nhóm 2 — Tinh chỉnh bổ sung (sau khi test Nhóm 1)
- **Làm mượt collider zoom**: Kéo vào nhanh khi gặp mái hiên/cột nhưng nhả khoảng cách ra từ từ thay vì bật phắt về khoảng cách cũ.
- **Độ nhạy xoay mặc định**: Giảm nhẹ `cam.speed` mặc định từ `1.0` xuống `0.75` để chuột DPI cao / cảm ứng xoay đầm hơn.
- **Camera theo ngữ cảnh** (học từ `Phố Có Hẹn` & `Alo Khách Ơi!`): Góc camera cố định dịu mắt khi ngồi bàn/quán; camera lùi riêng khi vào số R.
