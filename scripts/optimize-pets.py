"""Blender 5.3: blender -b --factory-startup --python-exit-code 1 -P scripts/optimize-pets.py -- <source-dir> <output-dir>"""

import json
import math
import struct
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Vector


PETS = (
    ("muop-tabby-cat", "tabby-cat", .60, 0, 30, ("cat_idle1", "cat_walk", "cat_run")),
    ("corgi", "corgi", .55, 0, 24, ("dog_idle1", "dog_walk", "dog_run")),
    ("Rabbit", "white-rabbit", .63, math.pi / 2, 24,
     ("rabbit_ANIM_Rabbit_IdleAlertLookAround", "rabbit_ANIM_Rabbit_Gallop")),
)
TRIANGLE_TARGET = 8000


def optimize(source, output, height, yaw, fps, clips):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = fps
    bpy.ops.import_scene.gltf(filepath=str(source))
    armature = next(obj for obj in bpy.context.scene.objects if obj.type == "ARMATURE")
    mesh = next(obj for obj in bpy.context.scene.objects if obj.type == "MESH" and obj.find_armature() == armature)
    armature.animation_data.action = None
    for track in list(armature.animation_data.nla_tracks):
        if track.name not in clips:
            armature.animation_data.nla_tracks.remove(track)
    for action in list(bpy.data.actions):
        if action.name not in clips:
            bpy.data.actions.remove(action)
    for bone in armature.pose.bones:
        bone.matrix_basis = Matrix.Identity(4)

    bpy.context.view_layer.objects.active = mesh
    mesh.data.calc_loop_triangles()
    decimate = mesh.modifiers.new("Pet triangle budget", "DECIMATE")
    decimate.ratio = TRIANGLE_TARGET / len(mesh.data.loop_triangles)
    bpy.ops.object.modifier_move_up(modifier=decimate.name)
    bpy.ops.object.modifier_apply(modifier=decimate.name)
    mesh.data.calc_loop_triangles()
    assert 7000 <= len(mesh.data.loop_triangles) <= TRIANGLE_TARGET
    assert all(vertex.groups for vertex in mesh.data.vertices), mesh.name

    for image in bpy.data.images:
        if max(image.size) > 1024:
            image.scale(*(round(side * 1024 / max(image.size)) for side in image.size))

    rotation = Matrix.Rotation(yaw, 4, "Z")
    corners = [rotation @ mesh.matrix_world @ Vector(point) for point in mesh.bound_box]
    low = Vector(min(point[i] for point in corners) for i in range(3))
    high = Vector(max(point[i] for point in corners) for i in range(3))
    center = (low + high) / 2
    scale = height / (high.z - low.z)
    root = bpy.data.objects.new(output.stem, None)
    bpy.context.scene.collection.objects.link(root)
    for obj in (armature, mesh):
        if not obj.parent:
            obj.parent = root
    root.matrix_world = Matrix.Translation(-scale * Vector((center.x, center.y, low.z))) @ rotation @ Matrix.Scale(scale, 4)
    bpy.context.view_layer.update()
    bpy.ops.object.select_all(action="DESELECT")
    for obj in (root, armature, mesh):
        obj.select_set(True)

    bpy.ops.export_scene.gltf(
        filepath=str(output), use_selection=True, export_animation_mode="ACTIONS",
        export_optimize_animation_size=True, export_image_format="WEBP", export_image_quality=88,
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=8,
        export_draco_position_quantization=16, export_draco_normal_quantization=12,
        export_draco_texcoord_quantization=14, export_draco_generic_quantization=16,
    )
    raw = output.read_bytes()
    json_length = struct.unpack_from("<I", raw, 12)[0]
    gltf = json.loads(raw[20:20 + json_length])
    assert {animation["name"] for animation in gltf["animations"]} == set(clips)
    assert len(gltf["meshes"]) == len(gltf["skins"]) == len(gltf["materials"]) == 1
    assert "KHR_draco_mesh_compression" in gltf["extensionsRequired"]
    print(output.name, len(raw), "bytes;", len(mesh.data.loop_triangles), "triangles;", clips, flush=True)


if __name__ == "__main__":
    input_dir, output_dir = map(Path, sys.argv[sys.argv.index("--") + 1:])
    output_dir.mkdir(parents=True, exist_ok=True)
    for source, name, height, yaw, fps, clips in PETS:
        optimize(input_dir / f"{source}.glb", output_dir / f"{name}.glb", height, yaw, fps, clips)
