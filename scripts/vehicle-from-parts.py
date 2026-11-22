# Xe Sketchfab đã chia bộ phận → GLB game: gộp thành body / steer (tay lái + phuộc + bánh trước) / wheel_front / wheel_rear,
# đặt gốc bánh ở tâm bánh, gốc steer ở tâm bánh trước, xe chạm đất, đầu xe +Z glTF; nén Draco + texture 1024.
# Chạy: blender -b --factory-startup --python scripts/vehicle-from-parts.py -- <vào.glb> <ra.glb> '<json cấu hình>'
#   cấu hình: {"front": [regex tên bánh trước], "rear": [...], "steer": [... tay lái/phuộc], "keep_x": [xmin,xmax] (lọc khối rời), "length": m}
# In ra số cho MODELS trong vehicles.tsx: wheelRadius, steerAxis.
import bpy, json, re, sys
TIRES = None
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1:]
SRC, OUT, CFG = args[0], args[1], json.loads(args[2])

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
meshes = [o for o in bpy.data.objects if o.type == "MESH"]
for o in bpy.data.objects:
    o.select_set(o.type == "MESH")
bpy.context.view_layer.objects.active = meshes[0]
bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
for o in [o for o in bpy.data.objects if o.type != "MESH"]:
    bpy.data.objects.remove(o, do_unlink=True)


def bbox(objs):
    pts = [o.matrix_world @ v.co for o in objs for v in o.data.vertices]
    mn = Vector([min(p[i] for p in pts) for i in range(3)])
    mx = Vector([max(p[i] for p in pts) for i in range(3)])
    return mn, mx


# file gộp nhiều xe (bộ xe đạp): tách khối rời, chỉ giữ khối có tâm X trong keep_x, bánh = khối tròn dẹt
if "keep_x" in CFG:
    src = meshes[0]
    bpy.ops.object.select_all(action="DESELECT")
    src.select_set(True)
    bpy.context.view_layer.objects.active = src
    bpy.ops.mesh.separate(type="LOOSE")
    lo, hi = CFG["keep_x"]
    parts = [o for o in bpy.data.objects if o.type == "MESH"]
    for o in parts:
        mn, mx = bbox([o])
        if not lo <= (mn.x + mx.x) / 2 <= hi:
            bpy.data.objects.remove(o, do_unlink=True)
    parts = [o for o in bpy.data.objects if o.type == "MESH"]
    # tâm bánh = các khối tròn dẹt lớn (lốp); mọi mảnh nằm gọn trong vòng bánh (vành, nan, moay-ơ) thuộc bánh đó
    centers = []
    for o in parts:
        mn, mx = bbox([o])
        sz = mx - mn
        if sz.y > 0.55 and abs(sz.y - sz.z) < 0.08 and sz.x < 0.15:  # lốp ~0,62–0,68 m; khung tam giác ~0,45 m
            c = (mn + mx) / 2
            if all(abs(c.y - k.y) > 0.2 for k in centers):
                centers.append(c)
    centers.sort(key=lambda c: c.y * CFG.get("front_sign", -1), reverse=True)  # đầu xe trước
    R = max((bbox([o])[1] - bbox([o])[0]).z for o in parts if (bbox([o])[1] - bbox([o])[0]).y > 0.4) / 2 + 0.01
    for o in parts:
        mn, mx = bbox([o])
        for c, name in zip(centers, ("Front_auto", "Rear_auto")):
            if all(((p.y - c.y) ** 2 + (p.z - c.z) ** 2) ** 0.5 <= R for p in (mn, mx)):
                o.name = name + "_" + o.name
    CFG["front"], CFG["rear"] = ["^Front_auto"], ["^Rear_auto"]
    TIRES = centers[:2]  # tâm bánh lấy từ lốp: khung bao cả nhóm bị chắn bùn/chân baga kéo lệch
    meshes = parts
else:
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]


def pick(prefixes):
    # mẫu là regex: tên Sketchfab có dấu tiếng Pháp bị lỗi mã hoá (arri��re)
    return [o for o in bpy.data.objects if o.type == "MESH" and any(re.search(p, o.name) for p in prefixes)]


def join(objs, name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = name
    return o


front = join(pick(CFG["front"]), "wheel_front")
rear = join(pick(CFG["rear"]), "wheel_rear")
steer_parts = pick(CFG.get("steer", []))
steer = join(steer_parts, "steer") if steer_parts else None
rest = [o for o in bpy.data.objects if o.type == "MESH" and o not in (front, rear, steer)]
body = join(rest, "body")

# đặt xe: chạm đất, giữa hai bánh ở gốc toạ độ, đầu xe -Y Blender (= +Z glTF); tuỳ chọn co theo chiều dài thật
allobjs = [o for o in (body, front, rear, steer) if o]
mn, mx = bbox(allobjs)
fc, rc = TIRES if TIRES else (sum(bbox([front]), Vector()) / 2, sum(bbox([rear]), Vector()) / 2)
k = CFG.get("length", 0) / (mx.y - mn.y) if CFG.get("length") else 1.0
shift = Vector(((fc.x + rc.x) / 2, (fc.y + rc.y) / 2, mn.z))
# đầu xe đang ở +Y → quay 180° quanh Z ngay trên từng đỉnh (xoay cấp đối tượng bỏ sót thân xe sau khi join)
flip = fc.y > rc.y
for o in allobjs:
    for v in o.data.vertices:
        p = (o.matrix_world @ v.co - shift) * k
        v.co = Vector((-p.x, -p.y, p.z)) if flip else p
    o.matrix_world.identity()
if TIRES:
    TIRES = [Vector((-(c - shift).x, -(c - shift).y, (c - shift).z)) * k if flip else (c - shift) * k for c in TIRES]
bpy.context.view_layer.update()


def set_origin(o, p):
    for v in o.data.vertices:
        v.co -= p
    o.location = p


fmn, fmx = bbox([front])
rmn, rmx = bbox([rear])
fcen, rcen = (fmn + fmx) / 2, (rmn + rmx) / 2
if TIRES:
    fcen, rcen = TIRES
radius = ((fmx.z - fmn.z) + (rmx.z - rmn.z)) / 4
set_origin(front, fcen)
set_origin(rear, rcen)
axis = None
if steer:
    smn, smx = bbox([steer])
    top = Vector(((smn.x + smx.x) / 2, 0, smx.z))
    # trục cổ lái: từ tâm bánh trước tới đỉnh cụm tay lái (đường phuộc)
    ys = [(steer.matrix_world @ v.co) for v in steer.data.vertices if (steer.matrix_world @ v.co).z > smx.z - 0.08]
    top.y = sum(p.y for p in ys) / len(ys)
    axis = (top - fcen).normalized()
    set_origin(steer, fcen)
    front.parent = steer
    front.location = Vector((0, 0, 0))

for img in bpy.data.images:
    if img.size[0] > 1024:
        img.scale(1024, 1024)
bpy.ops.object.select_all(action="DESELECT")
for o in allobjs:
    o.select_set(True)
bpy.ops.export_scene.gltf(
    filepath=OUT, use_selection=True, export_image_format="WEBP", export_image_quality=88,
    export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=10,
    export_draco_position_quantization=16, export_draco_normal_quantization=12, export_draco_texcoord_quantization=14,
)
import os
bpy.context.view_layer.update()  # dời gốc/parent xong phải cập nhật matrix_world, không thì đo tay nắm lệch
mn, mx = bbox(allobjs)
# tay nắm trái: ở nửa trước xe (Blender -Y = đầu xe)
front_pts = [o.matrix_world @ v.co for o in allobjs for v in o.data.vertices if (o.matrix_world @ v.co).y < -0.15 * (mx.y - mn.y)]
# ghi đông xe 2 bánh cao 0,75–1,25 m; điểm rộng nhất dải đó là đầu tay nắm (kính chắn gió/gương cao hơn, bàn đạp thấp hơn)
band = [p for p in front_pts if 0.75 < p.z < 1.25 and p.x > 0]
g = max(band, key=lambda p: p.x)
grip = [round(g.x - 0.03, 3), round(g.z, 3), round(-g.y, 3)]  # lùi 3 cm vào trong: tay nắm, không phải đầu mút
# Blender (x, y, z) → glTF (x, z, -y)
print("RESULT", os.path.basename(OUT), round(os.path.getsize(OUT) / 1e6, 2), "MB",
      "size xyz", [round(v, 2) for v in (mx - mn)], "wheelRadius", round(radius, 3),
      "steerAxis", [round(axis.x, 3), round(axis.z, 3), round(-axis.y, 3)] if axis else None,
      "grip", grip, "pivot", [round(fcen.x, 3), round(fcen.z, 3), round(-fcen.y, 3)] if axis else None)
