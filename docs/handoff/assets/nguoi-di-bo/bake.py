"""Blender 5.3 -b --factory-startup -P bake.py -- <scratch> <người>"""
import bpy
import bmesh
import json
import sys
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from pathlib import Path

out, person = Path(sys.argv[-2]), sys.argv[-1]
root = Path("apps/web/public/models/characters").resolve()
SKIN, SHIRT, PANTS = 0, 1, 2
WHITE = "ffffff"
SHOES = [0, 1, 2]
HEAD = ("Head", "Neck")
ARMS = ("ForeArm", "Hand")
# Lưới gốc, vật liệu (hoặc xương) giữ lại, số tam giác gần, màu sRGB, vùng đổi màu.
PEOPLE = {
    "nam": ("nam", ["base", "tee-base", "trousers", "sneakers", "hair-original"], [
        ("Body_Head", [0, 1], 334, "ffbd8e", SKIN),
        ("hair-original", [0], 260, "432c2a", SKIN),
        ("Body_UpperArm", [0], 70, "fab286", SKIN),
        ("Body_Forearm", [0], 142, "ffbd8e", SKIN),
        ("Tee_Base", [0], 190, WHITE, SHIRT),
        ("Trousers", [0, 1], 244, WHITE, PANTS),
        ("Sneakers", SHOES, 150, "f9e8d0", SKIN),
    ]),
    "nam-hoodie": ("nam", ["base", "hoodie", "joggers", "sneaker-slipon", "hair-curly"], [
        ("Body_Head", [0, 1], 334, "e9a67a", SKIN),
        ("hair-curly", [0], 300, "2a2326", SKIN),
        ("Body_Forearm", [0], 110, "e9a67a", SKIN),
        ("Hoodie", [0], 330, WHITE, SHIRT),
        ("Joggers", [0, 1], 200, WHITE, PANTS),
        ("Sneaker_SlipOn", [0, 1], 110, "3c3a40", SKIN),
    ]),
    "nu": ("nu", ["base", "cardigan", "trousers", "sneakers", "hair-ponytail"], [
        ("Base_Female", HEAD, 330, "ffc9a0", SKIN),
        ("Base_Female", ARMS, 110, "ffc9a0", SKIN),
        ("hair-ponytail", [0], 330, "4a2c22", SKIN),
        ("Cardigan", [2], 40, "fbf3e6", SKIN),
        ("Cardigan", [0, 1], 260, WHITE, SHIRT),
        ("Trousers", [0, 1], 200, WHITE, PANTS),
        ("Sneakers", SHOES, 110, "f4efe6", SKIN),
    ]),
    "nu-aodai": ("nu", ["base", "aodai-mai", "trousers-silk", "sandals", "hair-straight", "hat-nonla"], [
        ("Base_Female", HEAD, 300, "ffc9a0", SKIN),
        ("Base_Female", ("Hand",), 80, "ffc9a0", SKIN),
        ("hair-straight", [0], 230, "2b1f22", SKIN),
        ("Hat_NonLa", [0], 90, "ecd9a4", SKIN),
        ("AoDai_Mai", [0, 1, 3], 400, WHITE, SHIRT),
        ("Trousers_Silk", [0], 180, "f3ecdf", SKIN),
        ("Sandals", [0, 2], 90, "7a5540", SKIN),
    ]),
}
folder, files, parts = PEOPLE[person]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(root / "anims.glb"))
for part in files:
    bpy.ops.import_scene.gltf(filepath=str(root / "wardrobe" / folder / (part + ".glb")))
walk = bpy.data.actions["walk"]
scene = bpy.context.scene


def keep(obj, bm, chosen):
    """Bỏ phần da bị áo quần che: theo vật liệu, hoặc theo xương nếu thân là một lưới."""
    if isinstance(chosen, list):
        return [f for f in bm.faces if f.material_index not in chosen]
    layer = bm.verts.layers.deform.active
    names = [g.name for g in obj.vertex_groups]
    def wanted(v):
        weights = v[layer]
        return bool(weights) and any(k in names[max(weights.keys(), key=lambda i: weights[i])] for k in chosen)
    inside = {v for v in bm.verts if wanted(v)}
    return [f for f in bm.faces if not all(v in inside for v in f.verts)]


def drop_shards(mesh):
    """Giảm lưới làm lớp lót và gấu vỡ thành vài tam giác lơ lửng: bỏ các mảnh đó."""
    bm = bmesh.new()
    bm.from_mesh(mesh)
    left = set(bm.faces)
    shards = []
    while left:
        island, stack = [], [left.pop()]
        while stack:
            f = stack.pop()
            island.append(f)
            for v in f.verts:
                for g in v.link_faces:
                    if g in left:
                        left.remove(g)
                        stack.append(g)
        if len(island) < 5:
            shards += island
    bmesh.ops.delete(bm, geom=shards, context="FACES")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bm.to_mesh(mesh)
    bm.free()


def bake(scale):
    frames = [[] for _ in range(12)]
    colors, indices, masks = [], [], []
    spans = {}
    skin = None
    for name, chosen, budget, color, mask in parts:
        src = bpy.data.objects[name]
        obj = src.copy()
        obj.data = src.data.copy()
        scene.collection.objects.link(obj)
        rig = obj.parent
        rig.animation_data_create()
        rig.animation_data.action = walk
        rig.animation_data.action_slot = walk.slots[0]
        bpy.context.view_layer.objects.active = obj
        if obj.data.shape_keys:
            obj.shape_key_clear()
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        bmesh.ops.delete(bm, geom=keep(obj, bm, chosen), context="FACES")
        bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=0.0001)
        if name in ("Sneakers", "Sneaker_SlipOn", "Sandals"):
            bmesh.ops.delete(bm, geom=list(bm.edges), context="EDGES_FACES")
            for side in (-1, 1):
                bmesh.ops.convex_hull(bm, input=[v for v in bm.verts if side*v.co.x > 0])
            bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
            bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        for v in bm.verts:
            if name == "Trousers" and v.co.z < 0.21:
                v.co.z -= 0.035
            if name == "Joggers" and v.co.z < 0.3:
                v.co.z -= 0.08 * (0.3-v.co.z)/0.14
            if name == "hair-straight" and v.co.z > 1.6:
                v.co.z = 1.6 + (v.co.z-1.6)*0.3
            if name == "Body_Head" and v.co.z > 1.57:
                v.co.z -= (v.co.z-1.57)*0.18
            if name == "Body_UpperArm" and v.co.z > 1.13:
                v.co.x *= 0.94
                v.co.z = min(v.co.z, 1.19)
                v.co.y = 0.04 + (v.co.y-0.04)*0.7
            if mask == PANTS and v.co.z > 0.81:
                v.co.x *= 0.88
                v.co.y *= 0.85
            if name == "Tee_Base":
                v.co.x *= 1.06
                v.co.y *= 1.11
        bm.to_mesh(obj.data)
        bm.free()
        mod = obj.modifiers.new("Street", "DECIMATE")
        share = scale * (1.7 if scale < 1 and name.startswith("hair") else 1)
        mod.ratio = min(1, budget * share / sum(len(p.vertices)-2 for p in obj.data.polygons))
        bpy.ops.object.modifier_move_to_index(modifier=mod.name, index=0)
        bpy.ops.object.modifier_apply(modifier=mod.name)
        drop_shards(obj.data)
        if skin is None:  # phần đầu luôn đứng đầu danh sách
            skin = BVHTree.FromPolygons([v.co for v in obj.data.vertices], [p.vertices for p in obj.data.polygons])
        obj.data.calc_loop_triangles()
        start = len(colors)
        for tri in obj.data.loop_triangles:
            indices.extend(start+i for i in tri.vertices)
        for v in obj.data.vertices:
            colors.append(list(bytes.fromhex(color)))
            masks.append(mask)
        for i, frame in enumerate(frames):
            time = walk.frame_range[1] * i / len(frames)
            scene.frame_set(int(time), subframe=time % 1)
            posed = obj.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
            frame.extend((v.co.x, v.co.z, -v.co.y) for v in posed.vertices)
        spans[name] = (start, len(colors))
        print(person, name, len(obj.data.loop_triangles), len(colors)-start)
        bpy.data.objects.remove(obj)
    if person == "nu-aodai":
        lift_flaps(frames, spans)
    if scale == 1:
        face(frames, colors, indices, masks, skin)
    for i, frame in enumerate(frames):
        ground = min(p[1] for p in frame)
        frames[i] = [(x, y-ground, z) for x, y, z in frame]
    assert 0 < len(indices)//3 < (1500 if scale == 1 else 500)
    assert all(len(f) == len(colors) for f in frames)
    print("triangles, vertices:", person, scale, len(indices)//3, len(colors))
    return dict(colors=colors, masks=masks, indices=indices, frames=frames)


def lift_flaps(frames, spans):
    """Đùi đẩy tà áo ra trước và ra sau, để quần không đâm xuyên áo dài."""
    a, b = spans["AoDai_Mai"]
    legs = slice(*spans["Trousers_Silk"])
    rest = frames[0]
    front = [rest[i][2] > 0 for i in range(a, b)]
    for frame in frames:
        for i in range(a, b):
            x, y, z = frame[i]
            if y > 0.86:
                continue
            near = [p[2] for p in frame[legs] if abs(p[0]-x) < 0.09 and abs(p[1]-y) < 0.13]
            if near:
                push = max(z, max(near)+0.03) if front[i-a] else min(z, min(near)-0.03)
                frame[i] = (x, y, z + (push-z)*min(1, (0.86-y)/0.15))


def face(frames, colors, indices, masks, skin):
    """Thay hốc mắt và miệng bằng khối nhỏ gắn vào đầu."""
    rig = bpy.data.objects[parts[0][0]].parent
    head = rig.pose.bones["mixamorig:Head"]
    def detail(center, radii, color):
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1)
        bm.verts.index_update()
        # Đầu nữ là một lưới liền: dò mặt da thật để đặt mắt và miệng.
        if folder == "nu":
            spot = skin.ray_cast(Vector((center[0], -1, center[2])), Vector((0, 1, 0)))[0]
            center = (center[0], spot.y + center[1] + (0.088 if center[2] > 1.45 else 0.105), center[2])
        start = len(colors)
        for f in bm.faces:
            indices.extend(start+v.index for v in f.verts)
        points = [Vector(center) + Vector([v.co[j]*radii[j] for j in range(3)]) for v in bm.verts]
        colors.extend([list(bytes.fromhex(color))]*len(points))
        masks.extend([SKIN]*len(points))
        for i, frame in enumerate(frames):
            time = walk.frame_range[1] * i / len(frames)
            scene.frame_set(int(time), subframe=time % 1)
            transform = head.matrix @ head.bone.matrix_local.inverted()
            for p in points:
                x, y, z = transform @ p
                frame.append((x, z, -y))
        bm.free()
    for side in (-1, 1):
        detail((side*.058, -.088, 1.507), (.018, .013, .027), "39252c")
        detail((side*.058-.004, -.100, 1.516), (.005, .003, .006), WHITE)
    detail((0, -.105, 1.426), (.022, .006, .005), "9e4844")


for suffix, scale in (("", 1), ("-far", 0.28)):
    (out/f"{person}{suffix}.json").write_text(json.dumps(bake(scale)))
