# Gộp nhân vật Mixamo + các động tác thành public/models/avatar/avatar.glb (mỗi file động tác = 1 clip cùng tên), chép tóc sang.
# Chạy: "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup --python scripts/build-avatar.py
# Nguồn: apps/web/src/assests/models/anim/idle.fbx (With Skin) + *.fbx (Without Skin), hair_*.glb, face_*.png.
import bpy, glob, os, shutil

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "apps/web/src/assests/models")
OUT = os.path.join(ROOT, "apps/web/public/models/avatar")
os.makedirs(OUT, exist_ok=True)

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)

def imp_fbx(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=path)
    return [o for o in bpy.data.objects if o not in before]

# 1) Nhân vật + idle
objs = imp_fbx(os.path.join(SRC, "anim/idle.fbx"))
arm = next(o for o in objs if o.type == "ARMATURE")
body = [o for o in objs if o.type == "MESH"]
arm.animation_data.action.name = "idle"

def add_track(name, act):
    tr = arm.animation_data.nla_tracks.new()
    tr.name = name
    st = tr.strips.new(name, int(act.frame_range[0]), act)
    if hasattr(st, "action_slot") and act.slots:  # Blender 4.4+: action có slot, gắn rõ slot đầu
        st.action_slot = act.slots[0]

def hips_curves(a):
    fcs = [fc for l in a.layers for s in l.strips for cb in s.channelbags for fc in cb.fcurves]
    return {fc.array_index: fc for fc in fcs if fc.data_path.endswith('Hips"].location')}

# File With Skin giữ hông ở toạ độ cảnh Blender cũ (lệch vài mét), file Without Skin thì hông ở gốc:
# dời đường cong vị trí hông của mỗi clip để khung đầu trùng idle, không thì đổi động tác là nhân vật nhảy chỗ.
IDLE0 = {i: fc.keyframe_points[0].co.y for i, fc in hips_curves(bpy.data.actions["idle"]).items()}

# 2) Mỗi file động tác: lấy action, bỏ khung xương đi kèm
for f in sorted(glob.glob(os.path.join(SRC, "anim/*.fbx"))):
    name = os.path.splitext(os.path.basename(f))[0]
    if name == "idle":
        continue
    new = imp_fbx(f)
    a = next(o for o in new if o.type == "ARMATURE").animation_data.action
    a.name = name
    a.use_fake_user = True
    for i, fc in hips_curves(a).items():
        d = IDLE0[i] - fc.keyframe_points[0].co.y
        for k in fc.keyframe_points:
            k.co.y += d
            k.handle_left.y += d
            k.handle_right.y += d
    add_track(name, a)
    for o in new:
        bpy.data.objects.remove(o)
add_track("idle", bpy.data.actions["idle"])
arm.animation_data.action = None

# 3) Xuất. Tóc giữ nguyên toạ độ (cùng không gian mesh lúc bind); game tự gắn vào xương đầu qua boneInverse.
bpy.ops.object.select_all(action="DESELECT")
for o in [arm, *body]:
    o.select_set(True)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "avatar.glb"), use_selection=True, export_apply=True,
                          export_animation_mode="NLA_TRACKS")
# Ảnh mặt (mắt/miệng vẽ trên texture face_mat) chép theo, đổi mặt là chạy lại script
for f in glob.glob(os.path.join(SRC, "face_*.png")):
    shutil.copy(f, OUT)

# Tóc rời dựng trên thân hiện tại (game gắn vào xương đầu); kiểu nào không có file thì nhân vật để đầu trọc
for f in glob.glob(os.path.join(SRC, "hair_*.glb")):
    shutil.copy(f, OUT)
print("OK")
