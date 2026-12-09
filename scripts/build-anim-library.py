# Kho động tác dùng chung cho nhân vật Meshy (mẫu xương Mixamo): lấy 1 nhân vật làm gốc, retarget 12 động tác Mixamo cũ 1 lần,
# xuất anims.glb (chỉ xương + động tác) và <nhân vật>.glb (chỉ mesh + xương). Nhân vật Meshy khác dùng chung anims.glb.
# Chạy: blender -b --factory-startup --python scripts/build-anim-library.py -- <nhân vật.glb> <thư mục ra> <tên> [body]
#   body: chỉ xuất thân nhân vật (nhân vật thêm sau), không đụng anims.glb chung
import bpy, glob, os, sys
from mathutils import Matrix, Quaternion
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


def frames_of(action):
    return sorted({p.co.x for layer in action.layers for strip in layer.strips
                   for bag in strip.channelbags for fc in bag.fcurves for p in fc.keyframe_points})


def tidy_steps(action):
    """Keep the original knee/stride; only nudge a thigh when its ankle cuts inside its hip lane."""
    arm.animation_data.action = action
    arm.animation_data.action_slot = action.slots[0]
    bone = lambda name: next(b for b in arm.pose.bones if key(b.name) == "mixamorig" + name)
    hips = bone("Hips")
    chains = [(bone(side + "UpLeg"), bone(side + "Foot"), bone(side + "ToeBase")) for side in ("Left", "Right")]
    lane = 0.115 if action.name == "walk" else 0.076
    samples = []
    for frame in frames_of(action):
        bpy.context.scene.frame_set(int(frame), subframe=frame % 1)
        samples.append((frame, hips.matrix.translation.copy(), [[b.matrix.copy() for b in chain] for chain in chains]))
    for frame, hip, poses in samples:
        bpy.context.scene.frame_set(int(frame), subframe=frame % 1)
        for sign, (thigh, foot, toe), (upper, ankle, tip) in zip((1, -1), chains, poses):
            target = ankle.translation.copy()
            if sign * (target.x - hip.x) < lane:
                target.x = hip.x + sign * lane
                swing = (ankle.translation - upper.translation).rotation_difference(target - upper.translation)
                assert swing.angle < math.radians(9), (action.name, frame, "excessive thigh correction")
                thigh.matrix = Matrix.LocRotScale(upper.translation, swing @ upper.to_quaternion(), upper.to_scale())
                thigh.keyframe_insert("rotation_quaternion", frame=frame)
                bpy.context.view_layer.update()
            # Preserve the natural heel lift and roll; trim only excessive horizontal shoe yaw.
            forward = tip.translation - ankle.translation
            yaw = math.atan2(forward.x, -forward.y)
            # Parallel toes remain readable from the player's elevated front/rear views.
            turn = -yaw if abs(yaw) < math.radians(60) else 0
            turn *= max(0, min(1, (math.radians(60) - abs(yaw)) / math.radians(20)))
            foot.matrix = Matrix.LocRotScale(foot.matrix.translation, Quaternion((0, 0, 1), turn) @ ankle.to_quaternion(), ankle.to_scale())
            foot.keyframe_insert("rotation_quaternion", frame=frame)
    print("TIDY_STEPS", action.name, "minimum hip lane", lane)


for clip in ("walk", "run", "run_to_walk"):
    tidy_steps(bpy.data.actions[clip])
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
