---
name: avoria-avatar-pipeline
description: Use when adding, replacing, or fixing 3D player avatars, hairstyles, outfits (top_*, bottom_*, shoes_*, hat_*), Mixamo animations, or updating scripts/build-avatar.py and packages/game-client/src/avatar.tsx.
---

# Avoria Avatar & Clothing Pipeline

Quy trình chuẩn, mượt nhất để thêm/sửa nhân vật 3D, tóc, quần áo và animation Mixamo cho Avoria Life mà **không cần upload lại quần áo lên Mixamo**.

## 1. Vị trí file & quy tắc bảo toàn asset

- **Không xóa asset avatar cũ**: khi thay thế file cũ không dùng nữa, di chuyển ra ngoài repo vào `D:\Project\game\Assest\old_avatar\`.
- **File nguồn (chỉnh sửa ở đây):** `apps/web/src/assests/models/`
  - `idle_male.fbx`, `idle_female.fbx` (body + rig Mixamo + clip `idle`)
  - `anim/*.fbx` (10 clip còn lại: `walk`, `run`, `waving`, `jumping`, `digging`, `planting`, `watering`, `pick_fruit`, `nho_co`, `hai_khe`)
  - `hair_male_01.glb`, `hair_female_02.glb`
  - Nguồn thân/mắt/tóc nam gốc độ phân giải cao: `D:\Blender\Model\base_male_tach_toc.blend1` (`Base_male` cho thân/mắt, `Base_male.001` cho tóc nam)
- **File runtime (tự sinh, không sửa tay):** `apps/web/public/models/avatar/`
  - `avatar_male.glb`, `avatar_female.glb`, `hair_male_01.glb`, `hair_female_02.glb`
- **Script build:** [scripts/build-avatar.py](../../../scripts/build-avatar.py) chạy bằng Blender CLI (`"C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --python scripts/build-avatar.py`).

## 2. Quy ước đặt tên mesh & material

Khớp 100% với `OUTFIT_CATALOG` trong `packages/game-config/src/outfit.ts` và `packages/game-client/src/avatar.tsx`:

- **Mesh quần áo (T-pose, không cần rig):**
  - Áo: `top_tee`, `top_tank`, `top_longsleeve`, `top_baba`
  - Quần/váy: `bottom_shorts` (hoặc `bottom_short`), `bottom_pants`, `bottom_skirt`
  - Giày/mũ (nếu bổ sung hỗ trợ bật/tắt vào `avatar.tsx`): `shoes_<style>`, `hat_<style>`
- **Material:**
  - Đồ **cần nhuộm nhiều màu trong game**: dùng material trắng `(1, 1, 1, 1)` đặt tên bắt đầu bằng `top_mat` (áo), `bottom_mat` (quần/váy), `hair_mat` (tóc) (`avatar.tsx` dùng `startsWith` nên chịu được hậu tố `.001` của Blender). Các món cùng slot (như `bottom_cargo`) tái sử dụng chung `bottom_mat`.
  - Đồ **vẽ màu/hoa văn cố định**: giữ material + texture riêng (không đặt `top_mat`/`bottom_mat`/`hair_mat`) để `avatar.tsx` không phủ màu đè lên.

## 3. Các ràng buộc kỹ thuật bắt buộc (tránh lỗi tái diễn)

1. **Bỏ tiền tố `mixamorig:`** trên mọi bone, vertex group và fcurve (`strip_colon_rig`, `strip_colon_action`) để khớp `mixamorigHead`, `mixamorigLeftHand`, `mixamorigRightHand`.
2. **Bàn tay stylized (`collapse_finger_weights`)**: dồn toàn bộ trọng số các xương ngón (`Thumb`, `Index`, `Middle`, `Ring`, `Pinky`) vào `mixamorigLeftHand` / `mixamorigRightHand` để không bị gãy/tách ngón khi múa animation.
3. **Thân/mắt nam (`replace_male_body_clean`)**: khi giảm lưới thân từ `base_male_tach_toc.blend1`, khóa vùng mắt/mặt vào vertex group (`FACE_LOCK`) để `DECIMATE` không kéo da trùm vào khóe mắt, sau đó `DATA_TRANSFER` (`POLYINTERP_NEAREST`) weight từ `idle_male.fbx` và gọi `data.validate(verbose=False)`.
4. **Chống thủng áo, rách cổ, chui tay & rách quần:**
   - Áo: gộp đỉnh trùng (`dist=0.001`), giữ mọi island lớn (`len >= 50` vì vỏ ngoài & lưng/lót `top_tee` tách 2 island), giữ đúng 4 lỗ mở lớn nhất (gấu, cổ, 2 ống tay), bịt kín lỗ rách nhỏ; tách lớp lót (`-6 mm`) khỏi mặt ngoài để chống Z-fighting, đẩy gấu áo ngoài quần `>= 4 mm`, dồn weight `mixamorigHead`/`Neck` về `Spine2` và xóa weight tay ở vùng eo (`z < 1.05`).
   - Tay nữ (`spread_female_arms`): vai `Base_female` hẹp hơn `Base_male` nên cần dạng nhẹ `LeftArm`/`RightArm` (`9°`) cho các clip animation và ép gọn eo áo nữ (`z < 1.02`) để tay không chui vào áo/quần.
   - Quần nữ (`bottom_short`): **không** ép quần nam lên thân nữ; cắt/tạo trực tiếp từ vùng hông-đùi `Base_female` bằng `bmesh.ops.bisect_plane` (giữ nguyên 100% weight nội suy của nữ) để không kéo màng háng hay rách đùi khi ngồi xổm.
   - Quần nam (`bottom_short`): giữ khe hở `>= 0.011 m` khỏi `Base_male` để không lòi phần quần vẽ sẵn trên texture thân.
   - Quần dài/ống rộng từ Meshy (`bottom_cargo`, `bottom_pants`):
     - Cắt mở sạch nắp bịt kín đáy 2 ống (`z0 + 0.11`) và cạp trên (`z1 - 0.06`) bằng `bisect_plane`; hạ cạp trên `<= 0.885 m` để cúc/đỉa không lòi qua gấu áo.
     - Không để nguyên lưới raw `100k+` mặt cho `SkinnedMesh` (nặng FPS khi đông người); `Decimate` về mức đẹp **`8k–12k` mặt** để giữ nét túi hộp/nếp vải. Khi tổng file `.glb` lớn, kết hợp thêm nén **`meshopt` + `WebP`** (ưu tiên `meshopt` hơn `Draco` vì nén được cả animation và giải nén nhanh trên GPU).
     - Giữ 2 ống rộng tách khỏi trục `X = 0` (`tuck_x` nhỏ `~0.020–0.022`) và **khóa cứng weight ống trái/phải (`z < 0.66`)** sau `DATA_TRANSFER`: ống trái (`+X`) xóa sạch weight `Right*`, ống phải (`-X`) xóa sạch weight `Left*` để không kéo dải nối giữa 2 cổ chân khi chạy/nhảy.
5. **Chống cache trình duyệt:** Mỗi lần rebuild thay đổi `.glb` trong `public/models/avatar/`, tăng `AV_VER` (ví dụ `?v=11` -> `?v=12`) trong `packages/game-client/src/avatar.tsx`.

## 4. Workflow khi User đưa bộ quần áo hoặc kiểu tóc mới

1. Đặt file nguồn mới vào `apps/web/src/assests/models/` (hoặc trỏ từ `D:\Project\game\Assest\`).
2. Nếu là quần áo mới: đảm bảo đứng thẳng T-pose khớp form `Base_male` / `Base_female` (`1.6 m`) và cập nhật `attach_clothes` trong `scripts/build-avatar.py` để duyệt toàn bộ mesh `top_*` / `bottom_*` (chưa cần user up lên Mixamo).
   - *Trade-off dung lượng:* 1–4 bộ nhẹ có thể đóng gói chung vào `avatar_{male,female}.glb`; nếu số lượng lớn làm nặng file tải đầu game, cân nhắc tách từng bộ thành `.glb` riêng và ghép skeleton khi load trong `avatar.tsx`.
3. Chạy `build-avatar.py` bằng Blender CLI và nâng `AV_VER` trong `packages/game-client/src/avatar.tsx`.
4. **Kiểm tra bắt buộc trước khi bàn giao:**
   - Render Blender (bật `use_backface_culling = True` giống Three.js) kiểm tra mặt/mắt, bàn tay (`idle`), gập người (`watering`, `planting`), và góc sau lưng lúc nhấc chân (`run`, `jumping`) để bắt lỗi dính chéo weight 2 ống quần hoặc rách lưng áo.
   - Chạy `pnpm --filter @avoria/game-client build`, `pnpm --filter @avoria/game-client typecheck`, `pnpm -C apps/web run typecheck`, và `pnpm exec vitest run packages/game-client/test/avatar-proportions.spec.ts`.
