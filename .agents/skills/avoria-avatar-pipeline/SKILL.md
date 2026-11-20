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
- **File user export:** `apps/web/public/models/avatar/avatar_male.glb`, `avatar_female.glb` (body + Armature + toàn bộ đồ + animation). Game **không** đọc thẳng file này.
- **File runtime (game đọc), do `scripts/split-avatar.py` sinh ra, không sửa tay:**
  - `apps/web/public/models/avatar/<male|female>/body.glb`: thân + xương + animation.
  - `apps/web/public/models/avatar/<male|female>/<top_|bottom_|shoes_|hat_…>.glb`: mỗi món đồ 1 file (kèm cây xương, không animation). Game chỉ tải món đang mặc rồi gắn vào xương của thân theo tên xương, nên tủ đồ lên 15–20+ món không làm nặng lần tải đầu.
  - `packages/game-client/src/avatar-items.ts`: danh sách món có file thật; style trong catalog chưa có file thì game về đồ mặc định.
  - `hair_male_01.glb`, `hair_female_02.glb`: tóc rời, mesh tĩnh.
- Mọi món đồ phải fit trên **cùng một Armature trong file master**: đó là điều kiện để file đồ tách riêng khớp tên xương và tư thế bind với `body.glb`.
- **Không xoá asset cũ:** chuyển ra `D:\Project\game\Assest\old_avatar\`.
- `scripts/build-avatar.py`: **chỉ** dùng khi build lại body/animation từ đầu. **Không chạy sau khi đã sửa tay trong `.blend`**, vì nó ghi đè `avatar_*.glb` và làm mất đồ đã fit tay.

## 2. Game đọc đồ thế nào (`packages/game-client/src/avatar.tsx`)

- Món đang mặc = `top_${style}` / `bottom_${style}` / `shoes_${style}` theo `OUTFIT_CATALOG` (`packages/game-config/src/outfit.ts`); game tải `<giới tính>/<tên món>.glb` và gắn vào xương của `body.glb`.
- Material tên bắt đầu `top_mat` / `bottom_mat` / `hair_mat` (màu trắng `1,1,1,1`) sẽ được game nhuộm màu. Đồ có hoa văn cố định thì dùng tên material khác.
- Tóc: game gắn cả scene `hair_*.glb` vào xương `mixamorigHead`, quy đổi theo vị trí lúc bind. Vì vậy tóc chỉ cần **đặt đúng chỗ trên đầu ở T-pose**, không cần skin.

## 3. Quy trình thêm/thay/sửa đồ (user làm tay trong Blender)

**Hiểu đúng trước khi làm:**
- Mỗi món đồ có 2 thứ: **hình dáng** (fit ở T-pose) và **weight** (đỉnh nào đi theo xương nào). Export GLB mang theo cả hai, game hiện y như Blender.
- **T-pose luôn trông đẹp** vì xương chưa xoay, nên nó không chứng minh được weight đúng. Phải xem ở tư thế có cử động (action `test` bên dưới).
- **Weight sửa 1 lần cho món đó là đúng với mọi động tác.** Động tác chỉ để kiểm tra, không sửa theo từng động tác.

### 3.0. Chuẩn bị 1 lần: action `test` (3 tư thế kiểm tra)
1. Mở `avatar_master_<giới tính>.blend`, chọn Armature, vào **Pose Mode**.
2. Mở cửa sổ **Dope Sheet → Action Editor**, bấm **New**, đặt tên `test`, bấm nút khiên (Fake User) để không bị xoá.
3. Khung 1: tay buông xuôi hai bên (xoay xương `LeftArm`/`RightArm` xuống ~70°). Chọn hết xương, nhấn `I` để chèn khung hình.
4. Khung 10: hai tay đưa ra trước và giơ cao (như tưới cây). Nhấn `I`.
5. Khung 20: một đùi co lên ~80°, người cúi ~30° (`Spine`), tay buông. Nhấn `I`.
6. Từ nay kiểm tra đồ = chọn action `test`, kéo timeline 1→20. Qua được 3 tư thế này là gần như qua mọi động tác.
7. **Trước khi export** nhớ đổi Action của Armature về `idle` (hoặc để trống) và **không bật** action `test` khi xuất (xem bước export).

### 3.1. Sửa một món đang bị lỗi (ví dụ `top_oversize` bọc cả tay khi đứng)
Nguyên nhân thường gặp: vải rộng dưới nách lấy nhầm weight của `Hips`/`Spine` nên đứng yên khi tay buông. Cách sửa:
1. Mở file master, Armature về **Rest Position** (Object Data Properties → Pose → Rest Position).
2. Chọn `top_oversize` → tab Object Data (tam giác xanh) → **Vertex Groups**: chọn hết nhóm (mũi tên xuống → *Delete All Groups*) để làm lại weight từ đầu.
3. Skin lại theo **3.3 loại "đồ rộng"**.
4. Bật action `test`, kéo timeline. Chỗ nào còn lỗi thì vào **Weight Paint**, chọn xương đúng, tô thêm (xem 3.4).
5. Export (3.5).

### 3.2. Thêm một món mới
**Cách nhanh (nên dùng):** làm biến thể từ món đã skin tốt, weight giữ nguyên, khỏi skin lại.
1. Chọn món gần giống nhất (áo polo → từ `top_tee`; quần lửng → từ `bottom_short`), `Shift+D` nhân bản, chuột phải để nhả tại chỗ.
2. Đổi tên mesh theo quy ước: `top_polo`, `bottom_lung`… (mục 2).
3. Sửa hình bằng **Sculpt Mode** (Grab, Smooth, Inflate) hoặc Edit Mode. **Không** xoá/thêm nhiều đỉnh ở vùng nách, háng (weight đi theo đỉnh).
4. Kiểm tra bằng action `test`, rồi export (3.5).

**Món hoàn toàn mới (tải từ ngoài, Meshy, tự dựng):**
1. Armature về **Rest Position**. Import đồ (File → Import → glTF/FBX), đặt về T-pose, chỉnh scale/vị trí cho khớp người.
2. Fit: Sculpt Grab/Smooth, hoặc modifier `Shrinkwrap` (Offset ~0,005) rồi `Solidify` (Thickness ~0,005) để không xuyên người.
3. `Decimate` về khoảng **8k–12k mặt**.
4. Đặt tên mesh + material theo mục 2.
5. Skin theo 3.3, kiểm tra bằng `test`, export (3.5).

### 3.3. Skin theo loại đồ
| Loại | Cách làm |
|---|---|
| **Đồ ôm** (áo thun, ba lỗ, quần đùi, quần ôm) | Chọn đồ, Shift+chọn Armature → `Ctrl+P` → **With Empty Groups**. Thêm modifier **Data Transfer**: Source = body, bật *Vertex Data* → *Vertex Groups*, Mapping = *Nearest Face Interpolated*, bấm **Generate Data Layers** rồi **Apply**. |
| **Đồ rộng** (oversize, cargo, váy, bà ba) | `Ctrl+P` → **With Automatic Weights** (tính theo xương, tay áo bám tay tốt hơn). Hoặc nếu có addon **Robust Weight Transfer** (miễn phí) thì dùng addon chép từ body: nó chỉ chép ở vùng vải sát người, vùng vải rộng tự nội suy mượt. |
| **Giày, dép** | `Ctrl+P` → With Empty Groups. Edit Mode chọn cả chiếc trái → Vertex Groups chọn `mixamorigLeftFoot` → **Assign** (weight 1). Phần mũi chọn riêng gán `mixamorigLeftToeBase`. Làm tương tự chân phải. |
| **Mũ** | **Không skin, không parent.** Đặt đúng trên đầu ở T-pose, material tuỳ, export riêng như tóc (bước 3.5 mục tóc). |

Sau khi skin xong (đồ ôm và đồ rộng), vào **Weight Paint** → menu Weights: **Smooth** (Iterations 3–5) → **Limit Total** (Limit 4) → **Normalize All**.

### 3.4. Chỉnh tay chỗ còn lỗi (Weight Paint)
- Ctrl+click xương trong Weight Paint để chọn nhóm weight của xương đó. Đỏ = bám 100%, xanh = 0.
- Nách, dải vải dưới tay áo: tô theo `LeftArm`/`RightArm`, gần cổ chuyển dần sang `LeftShoulder`/`RightShoulder`.
- **Xoá weight `Hips` ở mọi chỗ cao hơn eo**; `Hips` chỉ giữ gấu áo/cạp quần.
- Quần: ống trái chỉ `Left*`, ống phải chỉ `Right*` ở đoạn dưới đùi (mục 5).
- Áo không có weight `Head`/`Neck`.

### 3.5. Export
1. Armature: Action về `idle`, về **Rest Position** cũng được.
2. File → Export → glTF 2.0, ghi **đè** `apps/web/public/models/avatar/avatar_<giới tính>.glb`:
   - Include: chọn Armature + body + mọi mesh đồ (hoặc *Visible Objects*).
   - Data → Mesh: bật *Apply Modifiers*. Skinning: bật.
   - Animation: bật, Mode = **Actions**. Nếu export cả action `test` cũng không sao (game bỏ qua), nhưng gọn hơn thì xoá Fake User của `test` trước khi xuất.
3. **Tóc / mũ:** chỉ chọn mesh đó (không parent, không Armature, đặt sẵn đúng chỗ ở T-pose), Include → *Selected Objects*, bỏ tick Animation, export ra `hair_*.glb` (mũ: báo AI tên file).
4. Báo AI: "đã export avatar_<giới tính>.glb". AI làm phần 4.

## 4. Việc của AI sau khi user export

1. Chạy `python scripts/split-avatar.py` để tách file user export thành `body.glb` + từng món (chỉ đóng gói, không đụng lưới).
2. Kiểm tra file, **không sửa hình học**: tên xương vẫn là `mixamorig*` (không có `:`), có đủ 11 animation, tên mesh/material đúng quy ước, số mặt mỗi món đồ ≤ ~12k. Sai ở đâu thì báo user sửa trong Blender.
3. Style mới chưa có thì thêm vào `OUTFIT_CATALOG` (`packages/game-config/src/outfit.ts`).
4. Tăng `AV_VER` trong `avatar.tsx` (ví dụ `?v=18` → `?v=19`) để trình duyệt không dùng cache cũ.
5. File lớn thì nén bằng `gltf-transform` (`meshopt` + `WebP`). Chỉ nén, không đổi mesh.
6. Chạy `pnpm --filter @avoria/game-client build`, `pnpm --filter @avoria/game-client typecheck`, `pnpm -C apps/web run typecheck`, `pnpm exec vitest run packages/game-client/test/avatar-proportions.spec.ts`.

## 5. Ghi chú kỹ thuật (lý do các lỗi cũ, dùng khi user fit tay)

- Lớp lót áo phải cách mặt ngoài vài mm, nếu không sẽ nhấp nháy (Z-fighting). Gấu áo nên nằm ngoài quần ≥ 4 mm.
- Áo không nên có weight `Head`/`Neck` (để cổ áo khỏi bị kéo theo đầu). Vùng eo áo không nên có weight của tay.
- Quần: ống trái chỉ dùng weight `Left*`, ống phải chỉ dùng `Right*` ở đoạn dưới đùi, nếu không sẽ bị kéo dải nối giữa 2 cổ chân khi chạy.
- Vai nữ hẹp hơn nam, cần kiểm tra kỹ tay có chui vào áo ở clip `idle`/`walk` không.
- Bật `Backface Culling` trong Material Settings khi xem ở Blender để thấy đúng như Three.js.
