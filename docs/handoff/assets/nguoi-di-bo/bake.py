"""Blender 5.3 -b --factory-startup -P bake.py -- <scratch>"""
import bpy
import bmesh
import json
import sys
from mathutils import Vector
from pathlib import Path

out = Path(sys.argv[-1])
root = Path("apps/web/public/models/characters").resolve()
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(root / "anims.glb"))
for part in ("base", "tee-base", "trousers", "sneakers", "hair-original"):
    bpy.ops.import_scene.gltf(filepath=str(root / "wardrobe/nam" / (part + ".glb")))

walk = bpy.data.actions["walk"]
scene = bpy.context.scene
frames = [[] for _ in range(12)]
colors, indices, masks = [], [], []
# Source mesh, selected materials, triangle budget, sRGB, clothing mask.
parts = [
    ("Body_Head", [0, 1], 334, "ffbd8e", 0),

    ("hair-original", [0], 260, "432c2a", 0),
    ("Body_UpperArm", [0], 70, "fab286", 0),
    ("Body_Forearm", [0], 142, "ffbd8e", 0),
    ("Tee_Base", [0], 190, "ffffff", 1),
    ("Trousers", [0, 1], 244, "ffffff", 2),
    ("Sneakers", [0, 1, 2], 150, "f9e8d0", 0),
]
for name, materials, budget, color, mask in parts:
    src = bpy.data.objects[name]
    obj = src.copy()
    obj.data = src.data.copy()
    scene.collection.objects.link(obj)
    rig = obj.parent
    rig.animation_data_create()
    rig.animation_data.action = walk
    rig.animation_data.action_slot = walk.slots[0]
    bpy.context.view_layer.objects.active = obj
    obj.shape_key_clear()
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index not in materials], context="FACES")
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=0.0001)
    if name == "Sneakers":
        bmesh.ops.delete(bm, geom=list(bm.edges), context="EDGES_FACES")
        for side in (-1, 1):
            shoe = [v for v in bm.verts if side*v.co.x > 0]
            bmesh.ops.convex_hull(bm, input=shoe)
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    for v in bm.verts:
        if name == "Trousers" and v.co.z < 0.21:
            v.co.z -= 0.035
        if name == "Body_Head" and v.co.z > 1.57:
            v.co.z -= (v.co.z-1.57)*0.18
        if name == "Body_UpperArm" and v.co.z > 1.13:
            v.co.x *= 0.94
            v.co.z = min(v.co.z, 1.19)
            v.co.y = 0.04 + (v.co.y-0.04)*0.7
        if name == "Trousers" and v.co.z > 0.81:
            v.co.x *= 0.88
            v.co.y *= 0.85
        if name == "Tee_Base":
            v.co.x *= 1.06
            v.co.y *= 1.11
    bm.to_mesh(obj.data)
    bm.free()
    mod = obj.modifiers.new("Street", "DECIMATE")
    mod.ratio = budget / len(obj.data.polygons)
    bpy.ops.object.modifier_move_to_index(modifier=mod.name, index=0)
    bpy.ops.object.modifier_apply(modifier=mod.name)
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
    print(name, len(obj.data.loop_triangles), len(colors)-start)
# Replace eye sockets and mouth detail with small shapes attached to the head.
rig = bpy.data.objects["Body_Head"].parent
head = rig.pose.bones["mixamorig:Head"]
def detail(center, radii, color):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1)
    bm.verts.index_update()
    start = len(colors)
    for face in bm.faces:
        indices.extend(start+v.index for v in face.verts)
    points = [Vector(center) + Vector([v.co[j]*radii[j] for j in range(3)]) for v in bm.verts]
    colors.extend([list(bytes.fromhex(color))]*len(points))
    masks.extend([0]*len(points))
    for i, frame in enumerate(frames):
        time = walk.frame_range[1] * i / len(frames)
        scene.frame_set(int(time), subframe=time % 1)
        transform = head.matrix @ head.bone.matrix_local.inverted()
        for p in points:
            x, y, z = transform @ p
            frame.append((x,z,-y))
    bm.free()

for side in (-1, 1):
    detail((side*.058,-.088,1.507), (.018,.013,.027), "39252c")
    detail((side*.058-.004,-.100,1.516), (.005,.003,.006), "ffffff")
detail((0,-.105,1.426), (.022,.006,.005), "9e4844")
for i, frame in enumerate(frames):
    ground = min(p[1] for p in frame)
    frames[i] = [(x, y-ground, z) for x, y, z in frame]
assert 0 < len(indices)//3 < 1500
assert all(len(f) == len(colors) for f in frames)
print("triangles, vertices:", len(indices)//3, len(colors))
(out/"walk.json").write_text(json.dumps(dict(colors=colors, masks=masks, indices=indices, frames=frames)))
