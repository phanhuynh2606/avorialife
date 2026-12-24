"""Blender 5.3 -b --factory-startup -P build.py -- <scratch>: ghép Chị Ngân từ tủ đồ nhân vật nữ."""
import bpy
import bmesh
import math
import sys
from pathlib import Path

out = Path(sys.argv[-1])
root = Path("apps/web/public/models/characters").resolve()
SKIN_SHARE = 0.94
# Lưới, số tam giác, màu theo từng vật liệu gốc.
PARTS = [
    ("Base_Female", 6500, None),
    ("hair-waves", 4200, ["4a2a22"]),
    ("Cardigan", 4200, ["d9778a", "c9647a", "fff4e6", "fff4e6", "fff4e6"]),
    ("Trousers", 1800, ["55495f"] * 5),
    ("Sandals", 1100, ["f0dcc6", "fff7ec", "b98a68", "e6c8ac", "d9778a", "b98a68", "e6c8ac"]),
]
VISIBLE = ("Head", "Neck", "Hand", "ForeArm", "Foot", "Toe")
bpy.ops.wm.read_factory_settings(use_empty=True)
for part in ("base", "hair-waves", "cardigan", "trousers", "sandals"):
    bpy.ops.import_scene.gltf(filepath=str(root / "wardrobe/nu" / (part + ".glb")))
bpy.ops.import_scene.gltf(filepath=str(root / "anims.glb"))
swatches = sorted({c for _, _, cs in PARTS if cs for c in cs})
body = bpy.data.objects["Base_Female"]
rig = body.parent
source = next(n.image for n in body.data.materials[0].node_tree.nodes if n.type == "TEX_IMAGE" and "color" in {l.to_socket.name.lower().split()[-1] for l in n.outputs["Color"].links})


def atlas():
    """Ảnh da ở dưới, dải màu trơn của quần áo ở trên: cả người chỉ một vật liệu, một lượt vẽ."""
    import numpy as np
    size = 1024
    skin_rows = round(size * SKIN_SHARE)
    img = source.copy()
    img.scale(size, skin_rows)
    pixels = np.empty(size * skin_rows * 4, np.float32)
    img.pixels.foreach_get(pixels)
    full = np.ones((size, size, 4), np.float32)
    full[:skin_rows] = pixels.reshape(skin_rows, size, 4)
    for i, c in enumerate(swatches):
        cell = size // len(swatches)
        full[skin_rows:, i*cell:(i+1)*cell, :3] = [v / 255 for v in bytes.fromhex(c)]
    result = bpy.data.images.new("chi_ngan", size, size)
    result.pixels.foreach_set(full.ravel())
    result.filepath_raw = str(out / "chi_ngan.png")
    result.file_format = "PNG"
    result.save()
    return bpy.data.images.load(str(out / "chi_ngan.png"))


mat = bpy.data.materials.new("Material_0")
mat.use_nodes = True
nodes, links = mat.node_tree.nodes, mat.node_tree.links
bsdf = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
bsdf.inputs["Roughness"].default_value = 0.9
tex = nodes.new("ShaderNodeTexImage")
tex.image = atlas()
links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
made = []
for name, budget, colors in PARTS:
    obj = bpy.data.objects[name]
    bpy.context.view_layer.objects.active = obj
    if obj.data.shape_keys:
        obj.shape_key_clear()
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    if colors is None:
        layer = bm.verts.layers.deform.active
        names = [g.name for g in obj.vertex_groups]
        def hidden(v):
            w = v[layer]
            return not w or not any(k in names[max(w.keys(), key=lambda i: w[i])] for k in VISIBLE)
        # Da dưới áo quần bỏ hẳn, không để lộ khi cử động.
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if all(hidden(v) for v in f.verts)], context="FACES")
    uv = bm.loops.layers.uv.verify()
    for f in bm.faces:
        for loop in f.loops:
            if colors is None:
                loop[uv].uv.y *= SKIN_SHARE
            else:
                loop[uv].uv = ((swatches.index(colors[f.material_index]) + 0.5) / len(swatches), (1 + SKIN_SHARE) / 2)
        f.material_index = 0
        f.smooth = True
    bm.to_mesh(obj.data)
    bm.free()
    # Khi gộp lưới, Blender ghép UV theo tên.
    keep = obj.data.uv_layers.active.name
    for name_uv in [u.name for u in obj.data.uv_layers if u.name != keep]:
        obj.data.uv_layers.remove(obj.data.uv_layers[name_uv])
    obj.data.uv_layers[0].name = "UVMap"
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    mod = obj.modifiers.new("Low", "DECIMATE")
    mod.ratio = min(1, budget / sum(len(p.vertices)-2 for p in obj.data.polygons))
    bpy.ops.object.modifier_move_to_index(modifier=mod.name, index=0)
    bpy.ops.object.modifier_apply(modifier=mod.name)
    while obj.data.color_attributes:
        obj.data.color_attributes.remove(obj.data.color_attributes[0])
    shade = obj.data.color_attributes.new("shade", "BYTE_COLOR", "POINT")
    for v in shade.data:
        v.color = (1, 1, 1, 1)
    if colors is not None:
        # Tối nhẹ ở nếp gấp thay cho bản đồ vân vải.
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        obj.data.color_attributes.active_color = shade
        bpy.ops.object.mode_set(mode="VERTEX_PAINT")
        bpy.ops.paint.vertex_color_dirt(blur_strength=0.6, blur_iterations=1, clean_angle=math.radians(150), dirt_angle=math.radians(60), dirt_only=True)
        bpy.ops.object.mode_set(mode="OBJECT")
        for v in obj.data.color_attributes["shade"].data:
            v.color = tuple(0.62 + 0.38*c for c in v.color[:3]) + (1,)
    for m in obj.modifiers:
        if m.type == "ARMATURE":
            m.object = rig
    print(name, len(obj.data.polygons))
    made.append(obj)
bpy.ops.object.select_all(action="DESELECT")
for obj in made:
    obj.select_set(True)
bpy.context.view_layer.objects.active = body
bpy.ops.object.join()
body.parent = rig
walk = bpy.data.actions["walk"]
walk.name = "Walking"
for action in list(bpy.data.actions):
    if action != walk:
        bpy.data.actions.remove(action)
for obj in list(bpy.data.objects):
    if obj not in (rig, body):
        bpy.data.objects.remove(obj)
rig.animation_data_create()
rig.animation_data.action = walk
rig.animation_data.action_slot = walk.slots[0]
bpy.ops.export_scene.gltf(
    filepath=str(Path("apps/web/public/models/npcs/npc_chi_ngan.glb").resolve()), export_format="GLB",
    export_image_format="WEBP", export_image_quality=82, export_draco_mesh_compression_enable=True,
    export_animation_mode="ACTIVE_ACTIONS", export_vertex_color="ACTIVE", export_all_vertex_colors=False)

# Chân dung cho hộp thoại: cùng góc nhìn ngang ngực với các NPC khác.
rig.animation_data.action = None
for bone in rig.pose.bones:
    bone.matrix_basis.identity()
for side in ("Left", "Right"):
    arm = rig.pose.bones["mixamorig:" + side + "Arm"]
    m = arm.matrix.copy()
    from mathutils import Matrix
    turn = Matrix.Rotation(math.radians(38 if side == "Left" else -38), 4, "Y")
    arm.matrix = Matrix.Translation(m.translation) @ turn @ Matrix.Translation(-m.translation) @ m
    bpy.context.view_layer.update()
scene = bpy.context.scene
camera = bpy.data.objects.new("c", bpy.data.cameras.new("c"))
scene.collection.objects.link(camera)
camera.data.lens = 70
camera.location = (0.45, -2.35, 1.5)
target = bpy.data.objects.new("t", None)
scene.collection.objects.link(target)
target.location = (0, 0, 1.42)
track = camera.constraints.new("TRACK_TO")
track.target = target
scene.camera = camera
for loc, power in (((1.6, -2.4, 2.6), 130), ((-2, -1.6, 1.6), 60)):
    light = bpy.data.objects.new("l", bpy.data.lights.new("l", "AREA"))
    light.data.energy = power
    light.data.size = 2
    light.location = loc
    scene.collection.objects.link(light)
    c = light.constraints.new("TRACK_TO")
    c.target = target
world = bpy.data.worlds.new("w")
world.use_nodes = True
next(n for n in world.node_tree.nodes if n.type == "BACKGROUND").inputs["Strength"].default_value = 0.5
scene.world = world
scene.view_settings.view_transform = "Standard"
scene.render.film_transparent = True
scene.render.resolution_x = scene.render.resolution_y = 512
scene.render.filepath = str(out / "chan-dung.png")
bpy.ops.render.render(write_still=True)
