"""Blender 5.3: blender -b --factory-startup --python-exit-code 1 -P scripts/review-raincoats.py -- [--render DIR]

Kiểm tra trên GLB đã nén bằng đúng ma trận bind mà Three.js đọc. Trả mã lỗi khi phát hiện điểm xuyên.
"""

import importlib.util
import math
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

spec = importlib.util.spec_from_file_location("raincoat_rig", Path(__file__).with_name("raincoat-rig.py"))
rc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rc)

CHECKS = (
    ("idle", None, 12),
    ("walk", None, 24),
    ("run", None, 72),  # Khuỷu tay gập nhanh, 24 mẫu bỏ sót va chạm trong nếp gấp.
    ("driving", "bicycle", 12),
    ("driving", "ebike", 12),
    ("driving", "motorbike", 12),
)
POKE_EPS = 0.002


def load_coats():
    with TemporaryDirectory() as folder:
        decoded = Path(folder) / "raincoats.glb"
        rc.meshopt("decode", rc.MODELS / "outfits/raincoats.glb", decoded)
        glb = rc.Gltf(decoded)
    joints, ibm = glb.joints(), glb.ibm()
    coats = {}
    for node in glb.nodes:
        if "mesh" not in node:
            continue
        prim = glb.json["meshes"][node["mesh"]]["primitives"][0]
        attr, targets = prim["attributes"], prim.get("targets")
        idx = glb.accessor(attr["JOINTS_0"]).astype(int)
        weights = glb.accessor(attr["WEIGHTS_0"]).astype(float)
        assert np.allclose(weights.sum(1), 1)
        sleeve = np.any(np.array([n.endswith(("Arm", "Hand")) for n in joints])[idx] & (weights > 0), axis=1)
        faces = glb.accessor(prim["indices"]).astype(int).reshape(-1, 3)
        coats[node["name"]] = {
            "co": glb.accessor(attr["POSITION"]).astype(float),
            "idx": idx,
            "w": weights,
            "joints": joints,
            "ibm": ibm,
            "colors": glb.accessor(attr["COLOR_0"])[:, :3],
            "morph": glb.accessor(targets[0]["POSITION"]).astype(float) if targets else None,
            "faces": faces,
            "sleeve": sleeve[faces[:, 0]],
        }
    return coats


def coat_points(coat, pose, lifted=False):
    rest = coat["co"] + (coat["morph"] if lifted and coat["morph"] is not None else 0)
    joints = coat["joints"]
    return rc.skin(rest, coat["idx"], coat["w"], joints, rc.coat_mats(pose, coat["ibm"], joints))


def bvh(points, faces):
    return BVHTree.FromPolygons(points.tolist(), faces.tolist(), all_triangles=True)


def exposed(body, pose, names, cape, hood, vehicle):
    points = rc.posed(body, pose, names)
    garment = coat_points(cape, pose, vehicle not in (None, "bicycle"))
    cap = coat_points(hood, pose)
    faces = np.vstack((cape["faces"], hood["faces"] + len(garment)))
    outer = bvh(np.vstack((garment, cap)), faces)
    skin = bvh(points, body["faces"])
    # Kiểm toàn bộ đỉnh thuộc tam giác chạm vải, kể cả khi chỉ một góc nhô ra.
    hits = skin.overlap(outer)
    if not hits:
        return []
    vertices = np.unique(body["faces"][[i for i, _ in hits]])
    trunk = bvh(garment, cape["faces"][~cape["sleeve"]])
    cap_tree = bvh(cap, hood["faces"])
    if not vehicle:
        sleeves = bvh(garment, cape["faces"][cape["sleeve"]])
    neck = pose["mixamorig:Neck"][:3, 3]
    head = pose["mixamorig:Head"][:3, 3] + pose["mixamorig:Head"][:3, 1] * 0.1
    errors = []
    # Mỗi phần thử theo trục riêng. Tia qua miệng tay áo có thể thấy vạt bên kia thân.
    for i in vertices:
        name = names[body["idx"][i, 0]]
        p = points[i]
        if name in ("mixamorig:Head", "mixamorig:HeadTop_End", "mixamorig:Neck", "headfront"):
            centre, panel = head, cap_tree
        elif not vehicle and ("Hand" in name or name.endswith("Arm")):
            bone = pose[name.split("Hand")[0] + "Hand" if "Hand" in name else name]
            axis = bone[:3, 1]
            centre = bone[:3, 3] + np.dot(p - bone[:3, 3], axis) * axis
            centre[1] = p[1]
            panel = sleeves
        else:
            centre, panel = (neck[0], p[1], neck[2]), trunk
        origin, ray = Vector(p), Vector(p - centre)
        if ray.length < POKE_EPS:
            continue
        direction = ray.normalized()
        if outer.ray_cast(origin, direction, 2)[0] is not None:
            continue
        if skin.ray_cast(origin + direction * 0.001, direction, 2)[0] is not None:
            continue
        inside = panel.ray_cast(origin, -direction, ray.length)[0]
        if inside is not None and (inside - origin).length > POKE_EPS:
            errors.append((name, (inside - origin).length))
    return errors


def check(bodies, coats, anims, names):
    issues, frames = [], 0
    for body in bodies:
        for clip, vehicle, count in CHECKS:
            cape = coats["RaincoatRide" if vehicle else "RaincoatWalk"]
            for t in np.linspace(0, rc.clip_length(anims, clip), count, endpoint=False):
                pose = rc.clip_pose(anims, body["rig"], clip, t, vehicle)
                errors = exposed(body, pose, names, cape, coats["RaincoatHood"], vehicle)
                frames += 1
                if errors:
                    bone, depth = max(errors, key=lambda item: item[1])
                    issues.append((body["name"], vehicle or clip, t, bone))
                    print(
                        f"POKE {body['name']} {vehicle or clip} {t:.3f}s {bone} {len(errors)} vertices max={depth:.4f}m",
                        flush=True,
                    )
        print(f"CHECKED {body['name']} frames={frames} failures={len(issues)}", flush=True)
    assert not issues, f"{len(issues)}/{frames} frames with visible intersections"
    print(f"PASS {frames} frames, tolerance={POKE_EPS}m")


def render(bodies, coats, anims, names, folder):
    folder.mkdir(parents=True, exist_ok=True)
    walk_time = rc.clip_length(anims, "walk") / 4
    for body, source in zip(bodies, rc.BODIES, strict=True):
        for fit, clip, t, vehicle in (("walk", "walk", walk_time, None), ("ride", "driving", 1.0, "motorbike")):
            bpy.ops.wm.read_factory_settings(use_empty=True)
            bpy.ops.import_scene.gltf(filepath=str(rc.MODELS / source))
            for ob in list(bpy.context.scene.objects):
                if ob.type == "ARMATURE" or (ob.type == "MESH" and len(ob.data.vertices) < 100):
                    bpy.data.objects.remove(ob)
            ob = max((o for o in bpy.context.scene.objects if o.type == "MESH"), key=lambda o: len(o.data.vertices))
            ob.modifiers.clear()
            ob.parent = None
            ob.matrix_world.identity()
            if ob.data.shape_keys:
                ob.shape_key_clear()
            pose = rc.clip_pose(anims, body["rig"], clip, t, vehicle)
            ob.data.vertices.foreach_set("co", rc.to_blender(rc.posed(body, pose, names)).ravel())
            ob.data.update()
            mat = bpy.data.materials.new("Vinyl")
            bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
            bsdf.inputs["Roughness"].default_value = 0.42
            tint = mat.node_tree.nodes.new("ShaderNodeVertexColor")
            tint.layer_name = "Color"
            mat.node_tree.links.new(tint.outputs["Color"], bsdf.inputs["Base Color"])
            for name in ("RaincoatWalk" if fit == "walk" else "RaincoatRide", "RaincoatHood"):
                coat = coats[name]
                me = bpy.data.meshes.new(name)
                me.from_pydata(
                    [Vector(p) for p in rc.to_blender(coat_points(coat, pose, vehicle is not None))],
                    [],
                    coat["faces"],
                )
                for p in me.polygons:
                    p.use_smooth = True
                attr = me.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
                for k, c in enumerate(coat["colors"]):
                    attr.data[k].color = (*c, 1)
                me.materials.append(mat)
                bpy.context.collection.objects.link(bpy.data.objects.new(name, me))
            if vehicle:
                add_vehicle(vehicle)
            shoot(folder, f"{body['name']}-{fit}")


def add_vehicle(kind):
    """Đặt xe như trong game: avatar co 1.6/1.7 ngồi ở VEHICLE_RIDER nên xe phóng ngược và lùi theo chỗ ngồi."""
    url, seat = {"motorbike": ("scooter_ev.glb", (-0.02, -0.17)), "bicycle": ("bicycle.glb", (-0.02, -0.14))}[kind]
    before = set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=str(rc.MODELS / "vehicles" / url))
    root = bpy.data.objects.new("Vehicle", None)
    bpy.context.collection.objects.link(root)
    for ob in set(bpy.context.scene.objects) - before:
        if ob.parent is None and ob is not root:
            ob.parent = root
    root.scale = (1 / rc.PLAYER_SCALE,) * 3
    root.location = (0, seat[1] / -rc.PLAYER_SCALE * -1, -seat[0] / rc.PLAYER_SCALE)


def shoot(folder, stem):
    scene = bpy.context.scene
    try:
        scene.render.engine = "BLENDER_EEVEE"
    except TypeError:
        scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.render.resolution_x, scene.render.resolution_y = 520, 680
    world = bpy.data.worlds.new("W")
    next(n for n in world.node_tree.nodes if n.type == "BACKGROUND").inputs[0].default_value = (0.62, 0.64, 0.67, 1)
    scene.world = world
    sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
    sun.data.energy = 3.2
    sun.rotation_euler = (math.radians(50), math.radians(10), math.radians(-35))
    scene.collection.objects.link(sun)
    cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = 2.0
    scene.collection.objects.link(cam)
    scene.camera = cam
    target = Vector((0, 0, 0.9))
    for label, angle in (("front", 0), ("three-quarter", 40), ("back", 180)):
        a = math.radians(angle)
        cam.location = target + Vector((4 * math.sin(a), -4 * math.cos(a), 0.35))
        cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = str(folder / f"{stem}-{label}.png")
        bpy.ops.render.render(write_still=True)


def main():
    args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    anims = rc.Gltf(rc.MODELS / "characters/anims.glb")
    names = anims.joints()
    bodies = rc.load_bodies(names)
    coats = load_coats()
    if "--render" in args:
        render(bodies, coats, anims, names, Path(args[args.index("--render") + 1]))
    else:
        check(bodies, coats, anims, names)


if __name__ == "__main__":
    main()
