# Kho động tác dùng chung cho nhân vật Meshy (mẫu xương Mixamo): lấy 1 nhân vật làm gốc, retarget 12 động tác Mixamo cũ 1 lần,
# xuất anims.glb (chỉ xương + động tác) và <nhân vật>.glb (chỉ mesh + xương). Nhân vật Meshy khác dùng chung anims.glb.
# Chạy: blender -b --factory-startup --python scripts/build-anim-library.py -- <nhân vật.glb> <thư mục ra> <tên> [body]
#   body: chỉ xuất thân nhân vật (nhân vật thêm sau), không đụng anims.glb chung
# Sau khi thay anims.glb, đổi ?v= trong ANIMATIONS_URL (PresetAvatar.tsx) để thoát CDN/SW cache.
# Thiếu nguồn Meshy: soften-gaits.mjs sửa ba gait từ thư viện gốc trước 65d6f495.
import bpy, glob, os, sys, subprocess
from mathutils import Matrix
import math

ARM_SPREAD = 8.0  # độ

args = sys.argv[sys.argv.index("--") + 1:]
SRC_GLB, OUT_DIR, NAME = args[:3]
BODY_ONLY = args[3:] == ["body"]
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ANIM = os.path.join(ROOT, "apps/web/src/assests/models")

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC_GLB)
arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
mesh = next(o for o in arm.children if o.type == "MESH")  # file Meshy kèm Icosphere ẩn, không phải nhân vật
key = lambda n: n.replace(":", "")
own = {a.name for a in bpy.data.actions}  # động tác Meshy sẵn trong file
if BODY_ONLY:
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    mesh.select_set(True)
    out = os.path.join(OUT_DIR, f"{NAME}.glb")
    bpy.ops.export_scene.gltf(filepath=out, use_selection=True, export_skins=True, export_animations=False,
                              export_image_format="WEBP", export_image_quality=85)
    print("EXPORTED", out, round(os.path.getsize(out) / 1e6, 1), "MB")
    sys.exit(0)


def world_rest(o, b):
    return o.matrix_world @ b.matrix_local


def bone_dir(o, b):
    return (o.matrix_world.to_3x3() @ (b.tail_local - b.head_local)).normalized()


def retarget(src, name):
    """Xoay thế giới xương nguồn, bù lệch tư thế gốc (trục xương Meshy ≠ Mixamo) theo hướng xương; hông chỉ giữ nhún dọc."""
    sb = {key(b.name): b for b in src.data.bones}
    pairs = []
    for b in arm.data.bones:  # cha trước con
        s = sb.get(key(b.name))
        # ngón tay giữ tư thế gốc: trục xương ngón Mixamo cũ xoắn khác Meshy, bù theo hướng xương vẫn ra ngón vặn vuốt
        if not s or any(f in b.name for f in ("Thumb", "Index", "Middle", "Ring", "Pinky")):
            continue
        swing = bone_dir(arm, b).rotation_difference(bone_dir(src, s))
        off = world_rest(src, s).to_quaternion().inverted() @ swing @ world_rest(arm, b).to_quaternion()
        pairs.append((b, s, off))
    hips_t = next(b for b in arm.data.bones if key(b.name) == "mixamorigHips")
    hips_s = sb["mixamorigHips"]
    t_z, s_z = world_rest(arm, hips_t).translation.z, world_rest(src, hips_s).translation.z
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    arm.animation_data_create()
    arm.animation_data.action = act
    f0, f1 = (int(v) for v in src.animation_data.action.frame_range)
    inv_arm = arm.matrix_world.inverted()
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
    # FBX cũ lưu vị trí hông theo cm còn tư thế gốc theo m: lấy hông cao nhất trong clip (lúc đứng thẳng) làm mốc
    hz = []
    for f in range(f0, f1 + 1):
        bpy.context.scene.frame_set(f)
        hz.append((src.matrix_world @ src.pose.bones[hips_s.name].matrix).translation.z)
    s_z = max(max(hz), 1e-4)
    for f in range(f0, f1 + 1):
        bpy.context.scene.frame_set(f)
        posed = {}
        for b, s, off in pairs:
            sw = src.matrix_world @ src.pose.bones[s.name].matrix
            rot = (sw.to_quaternion() @ off).to_matrix().to_4x4()
            # tay động tác cũ (người nam, khép sát) xuyên hông nhân vật nữ/hông rộng: dang cả chuỗi tay ra ARM_SPREAD
            side = "Left" if "Left" in b.name else "Right" if "Right" in b.name else None
            if side and any(k in b.name for k in ("Arm", "ForeArm", "Hand")):
                rot = Matrix.Rotation(math.radians(-ARM_SPREAD if side == "Left" else ARM_SPREAD), 4, "Y") @ rot
            par = posed.get(b.parent.name) if b.parent else None
            if par is not None:
                rel = b.parent.matrix_local.inverted() @ b.matrix_local
                pos = (arm.matrix_world @ par @ rel).translation  # xương con giữ độ dài, chỉ xoay
                Ma = inv_arm @ Matrix.Translation(pos) @ rot
                basis = rel.inverted() @ par.inverted() @ Ma
            else:
                pos = world_rest(arm, b).translation.copy()
                if b == hips_t:
                    pos.z = t_z * sw.translation.z / s_z
                Ma = inv_arm @ Matrix.Translation(pos) @ rot
                basis = b.matrix_local.inverted() @ Ma
            posed[b.name] = Ma
            pb = arm.pose.bones[b.name]
            pb.matrix_basis = basis
            pb.keyframe_insert("rotation_quaternion", frame=f - f0)
            if b == hips_t:
                pb.keyframe_insert("location", frame=f - f0)
    for l in act.layers:  # khoá từng khung → nội suy thẳng (Bezier xuất ra cubic spline gấp 3 dữ liệu)
        for st in l.strips:
            for cb in st.channelbags:
                for fc in cb.fcurves:
                    for k in fc.keyframe_points:
                        k.interpolation = "LINEAR"
    return act


# idle Meshy (cùng mẫu xương, khỏi retarget nên không ưỡn ngực/xoay bàn chân); file 17 MB kèm mesh nên để ngoài repo
IDLE_GLB = os.environ.get("MESHY_IDLE")
files = sorted(glob.glob(os.path.join(ANIM, "anim/*.fbx"))) + ([] if IDLE_GLB else [os.path.join(ANIM, "idle_male.fbx")])
for path in files:
    name = os.path.splitext(os.path.basename(path))[0].replace("_male", "")
    if name in ("walk", "run"):
        continue  # dùng Walking/Running của Meshy
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    src = next(o for o in new if o.type == "ARMATURE")
    old = src.animation_data.action
    retarget(src, name)
    for o in new:
        bpy.data.objects.remove(o, do_unlink=True)
    bpy.data.actions.remove(old)
    print("RETARGET", name)

# clip Meshy giữ lại → tên trong game; clip Meshy không có trong danh sách bị bỏ (trùng việc)
MESHY = {
    "Walking": "walk",
    "Running": "run",
    "Run_to_Walk_Transition": "run_to_walk",  # thả Shift: hãm từ chạy về đi cho mượt
    "Jump_Over_Obstacle": "vault",  # chống tay nhảy qua vật cản; "jumping" là bật qua vật thấp
    "Stand_to_Sit_Transition_M": "sit",  # đứng dậy = phát ngược clip này
}
for a in list(bpy.data.actions):
    if a.name in own and a.name not in MESHY:
        bpy.data.actions.remove(a)
        continue
    a.use_fake_user = True
    a.name = MESHY.get(a.name, a.name)
if IDLE_GLB:
    before, acts = set(bpy.data.objects), set(bpy.data.actions)
    bpy.ops.import_scene.gltf(filepath=IDLE_GLB)
    for o in [o for o in bpy.data.objects if o not in before]:
        bpy.data.objects.remove(o, do_unlink=True)
    idle = next(a for a in bpy.data.actions if a not in acts)
    idle.name, idle.use_fake_user = "idle", True
    print("MESHY idle", idle.frame_range)


arm.animation_data.action = None
for tr in list(arm.animation_data.nla_tracks):
    arm.animation_data.nla_tracks.remove(tr)


def export(path, objs, anim):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=path, use_selection=True, export_skins=True,
        export_animations=anim, export_animation_mode="ACTIONS",
        # Blender -b: lấy mẫu lại ra clip 2 khung đứng yên; clip đã có khoá từng khung nên ghi thẳng
        export_force_sampling=False,
        export_image_format="WEBP", export_image_quality=85,
    )
    print("EXPORTED", path, round(os.path.getsize(path) / 1e6, 1), "MB")


export(os.path.join(OUT_DIR, f"{NAME}.glb"), [arm, mesh], False)
export(os.path.join(OUT_DIR, "anims.glb"), [arm], True)
# Cùng bộ sửa gait cho nguồn Meshy và đường sửa GLB khi thiếu file nguồn.
library = os.path.join(OUT_DIR, "anims.glb")
subprocess.run(["node", os.path.join(ROOT, "scripts/soften-gaits.mjs"), library, library, library], check=True)
run_library = os.path.join(OUT_DIR, "mixamo-run.glb")
subprocess.run([bpy.app.binary_path, "-b", "--factory-startup", "--python-exit-code", "1",
                "-P", os.path.join(ROOT, "scripts/bake-run.py"), "--",
                os.path.join(ROOT, "apps/web/public/models/characters/male_01.glb"),
                os.path.join(ANIM, "anim/run.fbx"), run_library], check=True)
subprocess.run(["node", os.path.join(ROOT, "scripts/replace-run.mjs"), library, run_library, library], check=True)
