---
name: avoria-avatar-pipeline
description: Use when adding, replacing, or fixing player characters (preset Meshy models with Mixamo skeleton), recolor masks, the shared animation library anims.glb, the characters config domain, or updating scripts/build-anim-library.py, scripts/compress-character.py and packages/game-client/src/avatar/.
---

# Avoria Character Pipeline (nhân vật chọn sẵn)

Với tóc, áo, quần hoặc giày dép thay riêng trong `/lab/wardrobe`, dùng [avoria-meshy-wardrobe](../avoria-meshy-wardrobe/SKILL.md). Các quy tắc dưới đây áp dụng cho preset nguyên người.

Người chơi **chọn 1 nhân vật dựng sẵn** (không còn tóc/áo/quần rời). Mỗi nhân vật là 1 mesh + 1 material, xương chuẩn Mixamo; động tác dùng chung 1 file. Đổi màu áo/quần/tóc bằng mask (nếu nhân vật có mask).

**Nguyên tắc số 1: AI không sửa hình học hay weight của mô hình.** AI chỉ đóng gói bằng script, kiểm tra, khai báo config và sửa code game. Lỗi lưới/weight thì báo user sửa trong Blender hoặc làm lại ở Meshy.

## 1. Vị trí file

| File | Vai trò |
|---|---|
| `apps/web/public/models/characters/<code>.glb` | Nhân vật gốc runtime: mesh + xương, **không** động tác. `<code>` khớp `^[a-z0-9_]{1,32}$` (vd. `male_01`, `female_02`). |
| `apps/web/public/models/outfits/<code>.glb` | Trang phục Tiệm May (có `basePreset` trong `characters.ts`, vd. `male_01_aodai`, `female_01_aodai`): tách riêng khỏi nhân vật gốc và khóa theo đúng nhân vật gốc. |
| `apps/web/public/models/characters/<code>_mask.png` | Mask đổi màu (tuỳ chọn), cùng UV với texture gốc: **R = áo, G = quần, B = tóc**, đen = giữ màu gốc. |
| `apps/web/public/models/characters/anims.glb` | Kho động tác dùng chung (chỉ xương + clip), mọi nhân vật dùng chung. |
| `apps/web/src/assests/models/anim/*.fbx` | Động tác Mixamo gốc để retarget (digging, driving, hai_khe, jumping, nho_co, pick_fruit, planting, run, walk, watering, waving). |
| `packages/game-config/src/characters.ts` | Config domain `characters`: tên, giới tính, `recolor`, màu mặc định, giá Xu, cấp mở, bật/tắt, `defaultPreset`, phí đổi. Admin chỉnh ở `apps/admin/src/app/config/CharactersEditor.tsx`. |
| `packages/game-client/src/avatar/PresetAvatar.tsx` | Tải nhân vật + mask, đổi màu bằng TSL, phóng về cao 1,6 m, gắn clip. |
| `packages/game-client/src/hooks/use-clip-playback.ts` | Phát clip (lặp/1 lần), gắn dụng cụ vào tay theo clip. |
| `packages/game-client/src/avatar/constants.ts` | `AVATAR_CLIPS`: tên clip player dùng. |

**Không xoá asset cũ khỏi máy user:** bản gốc/bản Meshy tải về để ở `D:\Project\game\Assest\` (ngoài repo).

## 2. Game đọc nhân vật thế nào

- `PresetAvatar` đọc `CHARACTERS_CONFIG.presets[code].recolor`: `true` ⇒ tải thêm `<code>_mask.png` và thay material bằng node material đổi màu; `false` ⇒ giữ màu gốc.
- Đổi màu giữ nếp vải: độ sáng gốc chia độ sáng trung bình của từng vùng mask (đo 1 lần trên ảnh 128 px), giảm tương phản 40%, chặn 0,55–1,15. Vì vậy quần gốc màu tối vẫn lên được màu sáng.
- Phóng theo chiều cao bbox về **1,6 m** (Art Bible, Notion 29) — rig Meshy đặt tên xương không đồng nhất nên không đo theo xương đầu.
- Clip từ `anims.glb` gắn thẳng vào xương nhân vật: **bỏ kênh ngón tay** (trục ngón lệch tới ~17° giữa các nhân vật) và **khoá hông theo mặt phẳng ngang** (game tự di chuyển nhân vật).
- Clip không lặp (gieo, tưới, hái…) chạy 1 lần rồi gọi `onFinished`; clip lặp: `idle`, `walk`, `run`, `driving`.

## 3. Thêm một nhân vật mới

1. **Nguồn:** mô hình Meshy (hoặc nguồn khác) đã rig **xương Mixamo**, T-pose/A-pose, 1 mesh + 1 material. User tải về để ngoài repo.
2. **Tách thân (không đụng `anims.glb`):**
   ```
   "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup --python scripts/build-anim-library.py -- <nhân vật.glb> <thư mục tạm> <code> body
   ```
   Chỉ dùng chế độ không có `body` khi **dựng lại cả kho động tác** từ 1 nhân vật gốc (ghi đè `anims.glb`, mọi nhân vật dùng chung — phải kiểm lại tất cả).
3. **Nén:** `blender -b --factory-startup --python scripts/compress-character.py -- <vào.glb> apps/web/public/models/characters/<code>.glb [1024]` (texture 1024 px, Draco lượng tử cao — mục tiêu ~1,3 MB/nhân vật, không rách khớp khi cử động).
4. **Mask (nếu muốn đổi màu):** vẽ `<code>_mask.png` cùng UV texture gốc (R áo, G quần, B tóc). Mask là dữ liệu tuyến tính, không phải ảnh màu.
5. **Khai báo config:** thêm `presets.<code>` trong `packages/game-config/src/characters.ts` (`name`, `gender`, `recolor`, `defaultColors`, `priceXu`, `unlockLevel`, `enabled`). Không bịa giá/cấp — hỏi PO; mặc định đề xuất `priceXu: 0`, `unlockLevel: 1`. DB dev đã có bản config cũ thì publish bản mới qua Admin.
6. **Kiểm tra bằng mắt:** `/lab/preset?top=hex&bottom=hex&hair=hex&clip=walk` (không cần đăng nhập) và `/create`. Chụp ít nhất `idle`, `walk`, `digging`, `watering`; xem cổ tay, vai, ngón không vặn, chân không trượt.

## 4. Thêm/sửa động tác

1. Tải FBX Mixamo (**Without Skin**, cùng mẫu xương) vào `apps/web/src/assests/models/anim/<tên>.fbx`.
2. Chạy `build-anim-library.py` chế độ đầy đủ (không `body`) để retarget và ghi `anims.glb` (dang tay `ARM_SPREAD` 8° bù vai Meshy).
3. Clip mới cho player dùng thì thêm tên vào `AVATAR_CLIPS` (`avatar/constants.ts`); clip lặp thêm vào `LOOPS` trong `use-clip-playback.ts`; clip cầm dụng cụ thêm vào `CLIP_TOOLS`.
4. Kiểm lại **mọi** nhân vật trong `/lab/preset` vì `anims.glb` dùng chung.

## 5. Việc của AI sau mỗi thay đổi

1. Kiểm file (không sửa lưới): tên xương `mixamorig*` (không có `:`), nhân vật không chứa animation, `anims.glb` đủ clip trong `AVATAR_CLIPS`, kích thước file hợp lý.
2. `pnpm --filter @avoria/game-config test`, `pnpm --filter @avoria/game-client typecheck`, `pnpm -C apps/web run typecheck`.
3. Chụp `/lab/preset` gửi user so sánh trước khi commit.

## 6. Ghi chú kỹ thuật (lý do các quyết định)

- Đã thử bù tư thế gốc từng xương khi gắn clip của nhân vật khác ⇒ trục ngón/cổ tay lệch làm bàn tay vặn; gắn thẳng đẹp hơn (đã render kiểm Nam 2, Nữ 2).
- File Meshy kèm Icosphere ẩn: script lấy mesh là **con của Armature**, không lấy mesh đầu tiên.
- React dev chạy `useMemo` 2 lần: giữ material gốc trong `WeakMap` theo mesh. `userData` bị tuần tự hóa khi sao chép nhân vật.
- Hệ cũ (thân Mixamo + tóc/áo/quần rời, `split-avatar.py`, `OUTFIT_CATALOG`) đã bỏ ở commit `f558e65`/`50e7686`; đừng khôi phục.
