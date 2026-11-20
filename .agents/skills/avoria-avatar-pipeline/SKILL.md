---
name: avoria-avatar-pipeline
description: Use when adding, replacing, or fixing 3D player avatars, hairstyles, outfits (top_*, bottom_*, shoes_*, hat_*), Mixamo animations, or updating scripts/build-avatar.py and packages/game-client/src/avatar.tsx.
---

# Avoria Avatar & Clothing Pipeline

**Nguyên tắc số 1: User fit và skin quần áo/tóc thủ công trong Blender. AI KHÔNG sửa hình học hay weight của đồ** (không bisect, bịt lỗ, đẩy gấu, xoá weight theo trục…). AI chỉ đóng gói, kiểm tra và sửa code game.

## 1. Vị trí file

- **File gốc để làm việc (source of truth):** `apps/web/src/assests/models/avatar_master_male.blend`, `avatar_master_female.blend`.
  - Tạo lần đầu bằng cách **import chính file runtime** `apps/web/public/models/avatar/avatar_{male,female}.glb` vào Blender (File → Import → glTF) rồi lưu `.blend`. File này đã có sẵn: xương bỏ tiền tố `mixamorig:` (tên `mixamorigHips`…), ngón tay đã dồn weight, body sạch, 11 clip animation, các bộ đồ hiện có.
  - **Không** dùng bản FBX tải từ Mixamo (`idle_*.fbx`, `anim/*.fbx`) để gắn đồ: tên xương còn `mixamorig:` và tay chưa xử lý, nên lúc vào game sẽ không khớp.
- **File runtime (game đọc):** `apps/web/public/models/avatar/`
  - `avatar_male.glb`, `avatar_female.glb`: body + Armature + toàn bộ đồ `top_*`/`bottom_*`/`shoes_*` + animation.
  - `hair_male_01.glb`, `hair_female_02.glb`: tóc rời, mesh tĩnh.
- **Không xoá asset cũ:** chuyển ra `D:\Project\game\Assest\old_avatar\`.
- `scripts/build-avatar.py`: **chỉ** dùng khi build lại body/animation từ đầu. **Không chạy sau khi đã sửa tay trong `.blend`**, vì nó ghi đè `avatar_*.glb` và làm mất đồ đã fit tay.

## 2. Game đọc đồ thế nào (`packages/game-client/src/avatar.tsx`)

- Duyệt mesh trong `avatar_*.glb`: tên bắt đầu `top_` / `bottom_` / `shoes_` là đồ, bật/tắt theo `top_${style}`… của `OUTFIT_CATALOG` (`packages/game-config/src/outfit.ts`).
- Material tên bắt đầu `top_mat` / `bottom_mat` / `hair_mat` (màu trắng `1,1,1,1`) sẽ được game nhuộm màu. Đồ có hoa văn cố định thì dùng tên material khác.
- Tóc: game gắn cả scene `hair_*.glb` vào xương `mixamorigHead`, quy đổi theo vị trí lúc bind. Vì vậy tóc chỉ cần **đặt đúng chỗ trên đầu ở T-pose**, không cần skin.

## 3. Quy trình thêm/thay đồ (user làm tay trong Blender)

1. Mở `avatar_master_<giới tính>.blend`. Chọn Armature → Object Data Properties → Pose → **Rest Position** để về T-pose (import glb thường gắn sẵn action làm nhân vật tạo dáng). Luôn mặc đồ ở T-pose. **Không** bấm "Apply Pose as Rest Pose". Import đồ mới (glb/fbx), đồ cũng phải ở T-pose (đồ A-pose thì chỉnh tay về ngang trước).
2. Chỉnh scale/vị trí để đồ khớp body ở T-pose. Fit bằng Sculpt (Grab/Smooth) hoặc `Shrinkwrap` + `Solidify` để đồ không xuyên người. Nếu đồ mới thay đồ cũ thì xoá hoặc đổi tên mesh cũ.
3. `Decimate` về khoảng **8k–12k mặt** mỗi món.
4. Skin:
   - Chọn đồ, Shift+chọn Armature → `Ctrl+P` → **With Empty Groups**.
   - Thêm modifier `Data Transfer` (nguồn: body; Vertex Data → Vertex Groups; *Nearest Face Interpolated*) → Apply.
   - Sửa tay trong Weight Paint ở háng, nách, giữa 2 ống quần, cổ áo.
5. Test: chọn Armature, đổi Action sang `run`, `jumping`, `planting`, `watering` rồi kéo timeline, xem đồ có rách/xuyên không.
6. Đặt tên mesh `top_<style>` / `bottom_<style>` / `shoes_<style>` khớp `OUTFIT_CATALOG`; đặt tên material theo mục 2.
7. Export **đè lên** `apps/web/public/models/avatar/avatar_<giới tính>.glb`:
   - Include: chọn Armature + body + mọi mesh đồ (hoặc *Visible Objects*).
   - Data → Mesh: bật *Apply Modifiers*. Skinning: bật.
   - Animation: bật, Mode = **Actions** (xuất cả 11 clip). Shape keys tắt nếu không dùng.
8. **Tóc:** chỉ chọn mesh tóc (không parent, không Armature, đặt sẵn trên đầu ở T-pose), material `hair_mat*`, Include → *Selected Objects*, bỏ tick Animation, export ra `hair_*.glb`.

## 4. Việc của AI sau khi user export

1. Kiểm tra file, **không sửa hình học**: tên xương vẫn là `mixamorig*` (không có `:`), có đủ 11 animation, tên mesh/material đúng quy ước, số mặt mỗi món đồ ≤ ~12k. Sai ở đâu thì báo user sửa trong Blender.
2. Style mới chưa có thì thêm vào `OUTFIT_CATALOG` (`packages/game-config/src/outfit.ts`).
3. Tăng `AV_VER` trong `avatar.tsx` (ví dụ `?v=17` → `?v=18`) để trình duyệt không dùng cache cũ.
4. File lớn thì nén bằng `gltf-transform` (`meshopt` + `WebP`). Chỉ nén, không đổi mesh.
5. Chạy `pnpm --filter @avoria/game-client build`, `pnpm --filter @avoria/game-client typecheck`, `pnpm -C apps/web run typecheck`, `pnpm exec vitest run packages/game-client/test/avatar-proportions.spec.ts`.

## 5. Ghi chú kỹ thuật (lý do các lỗi cũ, dùng khi user fit tay)

- Lớp lót áo phải cách mặt ngoài vài mm, nếu không sẽ nhấp nháy (Z-fighting). Gấu áo nên nằm ngoài quần ≥ 4 mm.
- Áo không nên có weight `Head`/`Neck` (để cổ áo khỏi bị kéo theo đầu). Vùng eo áo không nên có weight của tay.
- Quần: ống trái chỉ dùng weight `Left*`, ống phải chỉ dùng `Right*` ở đoạn dưới đùi, nếu không sẽ bị kéo dải nối giữa 2 cổ chân khi chạy.
- Vai nữ hẹp hơn nam, cần kiểm tra kỹ tay có chui vào áo ở clip `idle`/`walk` không.
- Bật `Backface Culling` trong Material Settings khi xem ở Blender để thấy đúng như Three.js.
