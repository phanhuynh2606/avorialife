"""Render the shipped GLBs in their game scale and bind pose."""
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector


ROOT = Path(__file__).resolve().parents[1] / "apps/web/public/models"
PRESETS = ("male_01", "male_02", "female_01", "female_02", "male_01_aodai", "female_01_aodai")
VIEWS = {"front": (0, -1, 0.06), "three-quarter": (-0.81, -1, 0.14), "back": (0, 1, 0.11)}
CLOSE_VIEWS = {"close-back": (0, 1, 0.08), "close-rear-quarter": (-0.81, 1, 0.08), "close-side": (-1, 0, 0.08)}
FIT = json.loads(Path(__file__).with_name("shipper-helmet-fit.json").read_text())
SCALE = FIT["height"] / 1.7


def check_rim(preset, mesh, hair, head):
    cx, cy, cz = FIT["center"]
    rx, ry, rz = [r + FIT["clearance"] for r in FIT["radii"]]
    rim = FIT["rim"]
    outside = 0
    for point in hair.data:
        x, minus_z, y = mesh.matrix_world @ point.co - head
        across, forward = (x - cx) / rx, (-minus_z - cz) / rz
        cosine = forward / (math.hypot(across, forward) or 1)
        edge = rim["side"] + cosine * (rim["front"] - rim["side"] if cosine > 0 else rim["side"] - rim["back"])
        if y > edge + 0.003 and math.hypot(across, (y - cy) / ry, forward) > 1:
            outside += 1
    assert not outside, f"{preset}: {outside} vertices outside the envelope more than 3 mm above the rim"


def lighting(scene):
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = scene.render.resolution_y = 420
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = "AgX"
    scene.world = bpy.data.worlds.new("Studio")
    shader = next(node for node in scene.world.node_tree.nodes if node.type == "BACKGROUND")
    shader.inputs[0].default_value = (0.57, 0.60, 0.66, 1)
    shader.inputs[1].default_value = 0.85
    for name, energy, angles in (
        ("Key", 2.8, (38, -25, -25)), ("Fill", 1.1, (58, 18, 141)), ("Rim", 1.5, (-49, 15, 151))
    ):
        light = bpy.data.objects.new(name, bpy.data.lights.new(name, "SUN"))
        light.data.energy = energy
        light.data.angle = math.radians(15)
        light.rotation_euler = tuple(map(math.radians, angles))
        scene.collection.objects.link(light)


def setup(preset):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    lighting(scene)
    folder = "outfits" if preset.endswith("_aodai") else "characters"
    bpy.ops.import_scene.gltf(filepath=str(ROOT / folder / f"{preset}.glb"))
    arm = next(obj for obj in bpy.data.objects if obj.type == "ARMATURE")
    body = next(obj for obj in bpy.data.objects if obj.type == "MESH" and obj.data.shape_keys)
    arm.data.pose_position = "REST"
    arm.scale *= SCALE
    hair = body.data.shape_keys.key_blocks["HelmetHair"]
    assert any((a.co - b.co).length > 0.01 for a, b in zip(hair.data, hair.relative_key.data))
    hair.value = 1
    bpy.context.view_layer.update()
    bone = next(b for b in arm.data.bones if b.name in {"mixamorig:Head", "mixamorigHead", "Head"})
    head = (arm.matrix_world @ bone.matrix_local).translation
    check_rim(preset, body, hair, head)
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(ROOT / "crab-helmet.glb"))
    for part in set(bpy.data.objects) - before:
        if part.parent is None:
            part.location += head
    camera = bpy.data.objects.new("Camera", bpy.data.cameras.new("Camera"))
    scene.collection.objects.link(camera)
    scene.camera = camera
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = 0.59
    return scene, head, camera


args = sys.argv[sys.argv.index("--") + 1:]
output = Path(args[0]).resolve()
output.mkdir(parents=True, exist_ok=True)
for preset in args[1:] or PRESETS:
    scene, head, camera = setup(preset)
    views = VIEWS | CLOSE_VIEWS if preset in ("female_01", "female_02") else VIEWS
    for label, direction in views.items():
        close = label in CLOSE_VIEWS
        camera.data.ortho_scale = 0.52 if close else 0.59
        scene.render.resolution_x = scene.render.resolution_y = 580 if close else 420
        target = head + Vector((0, 0, 0.10 if close else 0.08))
        camera.location = target + Vector(direction).normalized() * 1.65
        camera.rotation_euler = (target - camera.location).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = str(output / f"{preset}-{label}.png")
        bpy.ops.render.render(write_still=True)
