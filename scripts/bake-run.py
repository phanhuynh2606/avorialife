"""Bake the approved Mixamo jog onto the runtime rig, without changing its bind pose.

blender -b --factory-startup --python-exit-code 1 -P scripts/bake-run.py -- target.glb run.fbx output.glb
"""
import math
import sys
import bpy
from mathutils import Matrix, Quaternion, Vector

target_path, source_path, output_path = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=target_path)
target = next(o for o in bpy.data.objects if o.type == "ARMATURE")
before = set(bpy.data.objects)
bpy.ops.import_scene.fbx(filepath=source_path)
source = next(o for o in bpy.data.objects if o not in before and o.type == "ARMATURE")
source_action = source.animation_data.action
key = lambda name: name.replace("mixamorig", "").replace(":", "").split(".")[0]
source_bones = {key(b.name): b for b in source.pose.bones}
source_rest = {key(b.name): (source.matrix_world @ b.matrix_local).to_quaternion() for b in source.data.bones}
bones = sorted((b for b in target.data.bones if key(b.name) in source_bones), key=lambda b: len(b.parent_recursive))
target_rest = {b.name: (target.matrix_world @ b.matrix_local).to_quaternion() for b in bones}
up = Vector((0, 1, 0))
alignment = {}
for bone in bones:
    name = key(bone.name)
    correction = Quaternion()
    if any(part in name for part in ("Arm", "Leg", "Foot", "Toe", "Hand", "Shoulder")):
        if any(part in name for part in ("Toe", "Thumb", "Index", "Middle", "Ring", "Pinky")):
            correction = alignment[key(bone.parent.name)]
        elif "Shoulder" not in name:
            correction = (target_rest[bone.name] @ up).rotation_difference(source_rest[name] @ up)
    alignment[name] = correction
    target_rest[bone.name] = correction @ target_rest[bone.name]

hips = next(b for b in bones if key(b.name) == "Hips")
source_height = (source.matrix_world @ source_bones["Hips"].bone.head_local).z
target_height = (target.matrix_world @ hips.head_local).z
scale = target_height / abs(source_height)
target.animation_data_clear()
target.animation_data_create()
action = bpy.data.actions.new("run")
target.animation_data.action = action
start, end = source_action.frame_range
scene = bpy.context.scene
scene.frame_set(round(start))
source_origin = (source.matrix_world @ source_bones["Hips"].matrix).translation.z
duration = (end - start) / (scene.render.fps / scene.render.fps_base)
inverse = target.matrix_world.inverted()
object_scale = Matrix.Diagonal((*target.matrix_world.to_scale(), 1))
for pb in target.pose.bones:
    pb.rotation_mode = "QUATERNION"
for frame in range(round(end - start) + 1):
    scene.frame_set(round(start) + frame)
    for bone in bones:
        name = key(bone.name)
        # Fingers are posed per preset at runtime; foreign finger axes must not leak through.
        if any(part in name for part in ("Thumb", "Index", "Middle", "Ring", "Pinky")):
            continue
        pb = target.pose.bones[bone.name]
        rotation = (source.matrix_world @ source_bones[name].matrix).to_quaternion() @ source_rest[name].inverted() @ target_rest[bone.name]
        if name in ("LeftUpLeg", "RightUpLeg", "LeftLeg", "RightLeg"):
            direction = (rotation @ up).normalized()
            angle = math.atan2(direction.y, -direction.z) * 0.85
            length = math.hypot(direction.y, direction.z)
            desired = Vector((direction.x, length * math.sin(angle), -length * math.cos(angle)))
            rotation = direction.rotation_difference(desired) @ rotation
        if name in ("LeftUpLeg", "RightUpLeg"):
            rotation = Quaternion((0, 1, 0), math.radians(-4.5 if name.startswith("Left") else 4.5)) @ rotation
        if name in ("LeftLeg", "RightLeg", "LeftFoot", "RightFoot"):
            side = 1 if name.startswith("Left") else -1
            direction = (rotation @ up).normalized()
            angle = math.degrees(math.asin(max(-1, min(1, direction.x * side))))
            minimum = 1 if name.endswith("Leg") else 4
            # Smooth toe-out keeps a few degrees of authored swing instead of a fixed rail.
            wanted = math.radians(minimum + 1.25 * math.log1p(math.exp((angle - minimum) / 2.5)))
            length = math.hypot(direction.y, direction.z)
            desired = Vector((side * math.sin(wanted), direction.y / length * math.cos(wanted), direction.z / length * math.cos(wanted)))
            rotation = direction.rotation_difference(desired) @ rotation
        position = (target.matrix_world @ pb.matrix).translation
        if name == "Hips":
            h = (source.matrix_world @ source_bones[name].matrix).translation
            # Rest FBX hips are below the posed pelvis; runtime grounding measures real soles.
            position = Vector((0, 0, target_height + (h.z - source_origin) * scale))
        pb.matrix = inverse @ Matrix.Translation(position) @ rotation.to_matrix().to_4x4() @ object_scale
        bpy.context.view_layer.update()
        pb.keyframe_insert("rotation_quaternion", frame=frame)
        if name == "Hips":
            pb.keyframe_insert("location", frame=frame)
for layer in action.layers:
    for strip in layer.strips:
        for bag in strip.channelbags:
            for curve in bag.fcurves:
                for point in curve.keyframe_points:
                    point.interpolation = "LINEAR"
for other in list(bpy.data.actions):
    if other != action:
        bpy.data.actions.remove(other)
bpy.ops.object.select_all(action="DESELECT")
target.select_set(True)
bpy.context.view_layer.objects.active = target
bpy.ops.export_scene.gltf(filepath=output_path, use_selection=True, export_animations=True,
                          export_animation_mode="ACTIONS", export_force_sampling=False)
print("BAKED run", duration, "seconds;", len(bones), "bones; no mesh exported")
