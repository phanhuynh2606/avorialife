"""Xuất asset riêng cho /lab/wardrobe. Chạy Blender 5.3 -b avoria-male.blend -P scripts/export-wardrobe.py."""
import json
from pathlib import Path
import sys

import bpy

args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
out = Path(args[0]) if args else Path(__file__).resolve().parents[1] / "apps/web/public/models/characters/wardrobe"
objects = bpy.data.objects
arm = objects["SmartRigArmature"]
items = ["Tee", "Sweatshirt", "Hoodie", "Blazer", "Bomber", "Shorts", "Joggers", "Cargo", "Trousers",
         "Sandals", "Sandals-flipflop", "Sneakers", "Oxford", "hair-fluffy", "hair-curly", "hair-wolf", "hair-bun", "hair-original"]
assert bpy.app.background and all(name in objects for name in items)

# A short edge jumping straight from torso to upper arm produced spikes when reaching forward.
def check_sleeves(obj):
    arms = {obj.vertex_groups["mixamorig:" + side + "Arm"].index for side in ("Left", "Right")}
    weights = [sum(g.weight for g in v.groups if g.group in arms) for v in obj.data.vertices]
    for edge in obj.data.edges:
        a, b = edge.vertices
        p, q = obj.data.vertices[a].co, obj.data.vertices[b].co
        if 0.14 < abs(p.x) < 0.33 and p.z > 1.01 and (p - q).length < 0.02:
            assert abs(weights[a] - weights[b]) < 0.5, f"Kiểm tra weight tay áo Bomber tại cạnh {a}, {b}"


check_sleeves(objects["Bomber"])
out.mkdir(parents=True, exist_ok=True)
arm.animation_data_clear()
arm.data.pose_position = 'REST'
arm.delta_location.z = 0
arm.hide_set(False)
arm.hide_viewport = False
for obj in arm.children:
    obj.animation_data_clear()
    obj.hide_set(False)
    obj.hide_viewport = obj.hide_render = False

# Generated noise and the dye switch are Blender nodes. Feed the actual albedo to glTF.
for material in {m for o in arm.children if o.type == 'MESH' for m in o.data.materials}:
    tree = material.node_tree
    shader = next(n for n in tree.nodes if n.type == 'BSDF_PRINCIPLED')
    # glTF has a sheen colour but Blender's exporter drops the separate strength.
    strength = shader.inputs['Sheen Weight'].default_value
    if strength:
        tint = shader.inputs['Sheen Tint']
        # IBL on glTF fabrics in Three.js otherwise washes out dark dyes.
        shader.inputs['Specular IOR Level'].default_value *= 0.5
        tint.default_value = [c * 0.12 * strength for c in tint.default_value[:3]] + [1.0]
    for node in tree.nodes:
        if node.label in ('Màu vải', 'Gốc / Nhuộm'):
            base = shader.inputs['Base Color']
            tree.links.remove(base.links[0])
            if node.inputs[1].is_linked:
                tree.links.new(node.inputs[1].links[0].from_socket, base)
            else:
                base.default_value = node.inputs[1].default_value
        if node.type == 'BUMP':
            normal = shader.inputs['Normal']
            tree.links.remove(normal.links[0])
            if node.inputs['Normal'].is_linked:
                tree.links.new(node.inputs['Normal'].links[0].from_socket, normal)
        if node.type == 'TEX_IMAGE' and max(node.image.size) > 1024:
            assert node.image.size[0] == node.image.size[1]
            node.image.scale(1024, 1024)

def evaluated(obj):
    deps = bpy.context.evaluated_depsgraph_get()
    return bpy.data.meshes.new_from_object(obj.evaluated_get(deps), preserve_all_data_layers=True, depsgraph=deps)

def freeze(obj):
    obj.data = evaluated(obj)
    for mod in list(obj.modifiers):
        if mod.type != 'ARMATURE':
            obj.modifiers.remove(mod)

def fix_smile_uv(mesh):
    # A tiny island on the left corner samples a blank strip at lower mip levels.
    # Map the smile to the intact right half of the same atlas without moving the lips.
    from mathutils import Vector, geometry
    from mathutils.bvhtree import BVHTree

    uv = mesh.uv_layers.active.data
    coords = [v.co.copy() for v in mesh.vertices]
    tris = [t for t in mesh.loop_triangles if t.center.x >= 0 and t.center.y < -0.05 and 1.39 < t.center.z < 1.47]
    tree = BVHTree.FromPolygons(coords, [t.vertices[:] for t in tris], all_triangles=True)
    for face in mesh.polygons:
        x, y, z = face.center
        if y >= -0.06 or not -0.046 < x < 0 or abs(z - 1.431) > 0.014:
            continue
        # Keep the entire polygon in one island, including its boundary vertices.
        for i in face.loop_indices:
            x, y, z = coords[mesh.loops[i].vertex_index]
            point, _, index, _ = tree.find_nearest(Vector((abs(x), y, z)))
            tri = tris[index]
            uv[i].uv = geometry.barycentric_transform(
                point, *(coords[v] for v in tri.vertices), *(uv[k].uv.to_3d() for k in tri.loops)).xy

# Preserve the same smoothed topology for both collar states so morph deltas stay aligned.
head = objects["Body_Head"]
keys = head.data.shape_keys
keys.animation_data_clear()
neck = keys.key_blocks["Cổ • Bomber"]
neck.value = 1
fitted = evaluated(head)
neck.value = 0
freeze(head)
fix_smile_uv(head.data)
head.shape_key_add(name="Basis")
morph = head.shape_key_add(name="BomberNeck")
assert len(fitted.vertices) == len(morph.data)
for v, point in zip(fitted.vertices, morph.data):
    point.co = v.co
assert max((v.co - p.co).length for v, p in zip(fitted.vertices, head.data.vertices)) > 0.001

# The Blender mask removes faces under sleeves and trousers. Store just the two cuts for each region.
for region, short in [("Forearm", "Hand"), ("Shin", "Ankle"), ("UpperArm", "Sleeve")]:
    body = objects["Body_" + region]
    cut = body.copy()
    cut.name = "Body_" + short
    bpy.context.scene.collection.objects.link(cut)
    for obj in (body, cut):
        mask = next(m for m in obj.modifiers if m.type == 'MASK')
        mask.show_viewport = obj == cut
        freeze(obj)
    assert len(cut.data.polygons) < len(body.data.polygons)

def export(name, parts):
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = arm
    arm.select_set(True)
    for obj in parts:
        obj.select_set(True)
    path = out / (name + ".glb")
    bpy.ops.export_scene.gltf(
        filepath=str(path), use_selection=True, export_skins=True, export_animations=False,
        export_image_format="AUTO" if name == "base-male" else "WEBP", export_image_quality=94, export_apply=False,
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=10,
        export_draco_position_quantization=16, export_draco_normal_quantization=12,
        export_draco_texcoord_quantization=14, export_draco_generic_quantization=16,
    )
    data = path.read_bytes()
    gltf = json.loads(data[20:20+int.from_bytes(data[12:16], "little")])
    assert len(gltf['meshes']) == len(parts) and not gltf.get('animations')
    order = [gltf['nodes'][i]['name'] for i in gltf['skins'][0]['joints']]
    assert len(order) == len(arm.data.bones)
    assert all([gltf['nodes'][i]['name'] for i in s['joints']] == order for s in gltf['skins'])
    assert all('skin' in n for n in gltf['nodes'] if 'mesh' in n)
    if name == 'base-male':
        assert any(m.get('extras', {}).get('targetNames') == ['BomberNeck'] for m in gltf['meshes'])
    if name == 'bomber' or name.startswith('hair-'):
        assert 'baseColorTexture' in gltf['materials'][0]['pbrMetallicRoughness']
    print('WARDROBE', name, len(data))
    return order

bone_order = export('base-male', [o for o in arm.children if o.name.startswith('Body_')])
for item in items:
    order = export('sandals-slide' if item == 'Sandals' else item.lower(), [objects[item]])
    assert order == bone_order, item
