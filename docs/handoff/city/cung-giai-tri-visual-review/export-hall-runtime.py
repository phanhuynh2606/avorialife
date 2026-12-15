"""Export each furnished hall as a material-batched glTF set for the game."""

import json
from collections import defaultdict
from pathlib import Path
from runpy import run_path
from unittest.mock import patch

import bpy
from io_scene_gltf2.io.exp import meshopt
from mathutils import Vector

ROOT = Path(bpy.data.filepath).parent
OUTPUT = ROOT.parents[3] / "apps/web/public/models/game-hall"
TABLE = run_path(str(ROOT / "table-finishes.py"))["TABLE"]
TABLE_PARTS = ("Mặt nỉ", "Mặt bàn", "Chân bàn", "Ô cờ", "Ghế ·")
TEXTURES = {"Vôi kem": "plaster.webp", "Đất nung": "tile.webp", "Gỗ nâu": "trim-wood.webp"}
OFFSET = Vector((20, -30, 0))


def appearance(source, cache):
    if source in cache:
        return cache[source]
    material = bpy.data.materials.new("Hall · " + source.name)
    material.use_nodes = True
    original = source.node_tree.nodes.get("Principled BSDF")
    shader = material.node_tree.nodes["Principled BSDF"]
    for field in ("Base Color", "Roughness", "Metallic", "Emission Color", "Emission Strength"):
        shader.inputs[field].default_value = original.inputs[field].default_value
    texture = next((file for name, file in TEXTURES.items() if source.name.startswith(name)), None)
    if texture:
        image = material.node_tree.nodes.new("ShaderNodeTexImage")
        image.image = bpy.data.images.load(str(ROOT / "runtime/texture-source" / texture), check_existing=True)
        material.node_tree.links.new(image.outputs["Color"], shader.inputs["Base Color"])
        shader.inputs["Roughness"].default_value = 0.91
    cache[source] = material
    return material


def export_floor(source_scene, room):
    bpy.context.window.scene = source_scene
    for source in source_scene.objects:
        if source.type == "MESH" and len(source.data.polygons) > 1_200:
            modifier = source.modifiers.new("GlTF signage budget", "DECIMATE")
            modifier.ratio = 850 / len(source.data.polygons)
            modifier.use_collapse_triangulate = True
    bpy.context.view_layer.update()
    graph = bpy.context.evaluated_depsgraph_get()
    batches = defaultdict(lambda: ([], [], []))
    for source in source_scene.objects:
        if source.type != "MESH" or TABLE.fullmatch(source.name) or source.name.startswith(TABLE_PARTS):
            continue
        evaluated = source.evaluated_get(graph)
        mesh = evaluated.to_mesh()
        world = source.matrix_world
        try:
            vertices = [world @ vertex.co for vertex in mesh.vertices]
            for polygon in mesh.polygons:
                material = source.material_slots[polygon.material_index].material
                destination, faces, uvs = batches[material]
                points = [vertices[index] for index in polygon.vertices]
                faces.append(tuple(range(len(destination), len(destination) + len(points))))
                destination.extend(point + OFFSET for point in points)
                normal = world.to_3x3() @ polygon.normal
                normal_axis = max(range(3), key=lambda axis: abs(normal[axis]))
                u_axis, v_axis = [axis for axis in range(3) if axis != normal_axis]
                uvs.extend((point[u_axis] / 3, point[v_axis] / 3) for point in points)
        finally:
            evaluated.to_mesh_clear()

    export_scene = bpy.data.scenes.new("Game export")
    bpy.context.window.scene = export_scene
    cache = {}
    triangle_count = 0
    for material, (vertices, faces, uvs) in batches.items():
        mesh = bpy.data.meshes.new(material.name)
        mesh.from_pydata(vertices, [], faces)
        mesh.update()
        if material.name.startswith(tuple(TEXTURES)):
            uv = mesh.uv_layers.new()
            for loop in mesh.loops:
                uv.data[loop.index].uv = uvs[loop.vertex_index]
        mesh.materials.append(appearance(material, cache))
        obj = bpy.data.objects.new(material.name, mesh)
        export_scene.collection.objects.link(obj)
        triangle_count += sum(len(face) - 2 for face in faces)
    assert len(batches) < 20 and triangle_count < 30_000, (room, len(batches), triangle_count)
    path = OUTPUT / f"floor-{room}.glb"
    bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", export_yup=True,
                              export_image_format="AUTO", use_active_scene=True,
                              export_meshopt_compression_enable=True,
                              export_animations=False, export_cameras=False, export_lights=False)
    return {"floor": room, "materials": len(batches), "triangles": triangle_count, "bytes": path.stat().st_size}


floors = sorted((scene for scene in bpy.data.scenes if scene.name.startswith("Tầng ")), key=lambda scene: scene.name)
assert len(floors) == 3
OUTPUT.mkdir(parents=True, exist_ok=True)
# Blender 5.3 defaults to 12 bits, snapping brass posts and wood to the same plane at x=38 m.
with patch.object(meshopt, "EXP_FILTER_BITS", 18):
    report = [export_floor(scene, floor) for floor, scene in enumerate(floors, 1)]
(ROOT / "runtime" / "export-report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
