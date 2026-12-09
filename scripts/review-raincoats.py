"""Blender 5.3: blender -b --factory-startup --python-exit-code 1 -P scripts/review-raincoats.py -- [--render DIR]

Kiểm thân xuyên áo trên clip walk/run/driving cho 6 thân và render ảnh duyệt, skin y như game.
"""

import importlib.util
import math
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

spec = importlib.util.spec_from_file_location("build_raincoats", Path(__file__).with_name("build-raincoats.py"))
rc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rc)

CHECKS = (("walk", "walk", None, 12), ("walk", "run", None, 12), ("ride", "driving", "bicycle", 6),
          ("ride", "driving", "ebike", 6), ("ride", "driving", "motorbike", 6))


def load_coats(names):
    glb = rc.Gltf(rc.MODELS / "outfits/raincoats.glb")
    remap = np.array([names.index(n) for n in glb.joints()])
    coats = {}
    for node in glb.nodes:
        if "mesh" not in node:
            continue
        prim = glb.json["meshes"][node["mesh"]]["primitives"][0]
        attr = prim["attributes"]
        targets = prim.get("targets")
        coats[node["name"]] = dict(
            co=glb.accessor(attr["POSITION"]).astype(float), idx=remap[glb.accessor(attr["JOINTS_0"]).astype(int)],
            w=glb.accessor(attr["WEIGHTS_0"]).astype(float), colors=glb.accessor(attr["COLOR_0"])[:, :3],
            morph=glb.accessor(targets[0]["POSITION"]).astype(float) if targets else None,
            faces=glb.accessor(prim["indices"]).astype(int).reshape(-1, 3).tolist())
    return coats


def coat_points(coat, pose, anims_ibm, names, morph=0.0):
    rest = coat["co"] + (coat["morph"] * morph if coat["morph"] is not None and morph else 0)
    return rc.skin(rest, coat["idx"], coat["w"], names, rc.coat_mats(pose, anims_ibm, names))


def bvh(points, faces):
    return BVHTree.FromPolygons([Vector(p) for p in points], faces, all_triangles=False)


def check(bodies, coats, anims, names):
    anims_ibm = anims.ibm()
    report = []
    for fit, clip, vehicle, frames in CHECKS:
        cape, cap = coats["RaincoatWalk" if fit == "walk" else "RaincoatRide"], \
            coats["RaincoatWalkHood" if fit == "walk" else "RaincoatRideHood"]
        length = rc.clip_length(anims, clip)
        for body in bodies:
            head_mask = np.isin(body["idx"][:, 0], [names.index(n) for n in rc.HEAD_BONES if n in names])
            sample = slice(None, None, 3)
            worst, count = 0.0, 0
            for t in np.linspace(0, length, frames, endpoint=False):
                pose = rc.clip_pose(anims, body["rig"], clip, t, vehicle)
                points = rc.posed(body, pose, names)[sample]
                neck = pose["mixamorig:Neck"][:3, 3]
                head = pose["mixamorig:Head"][:3, 3] + pose["mixamorig:Head"][:3, 1] * .055
                for morph in ((0.0,) if vehicle in (None, "bicycle") else (1.0,)):
                    depth = [d for _, _, d in rc.pokes(points, head_mask[sample], neck, head,
                                  bvh(coat_points(cape, pose, anims_ibm, names, morph), cape["faces"]),
                                  bvh(coat_points(cap, pose, anims_ibm, names), cap["faces"]))]
                    count = max(count, len(depth))
                    worst = max([worst, *depth])
            report.append((fit, vehicle or clip, body["name"], count, worst))
            print(f"POKE {fit:4} {vehicle or clip:9} {body['name']:16} poke_verts={count:4d} poke_max_m={worst:.4f}")
    return report


def render(bodies, coats, anims, names, folder):
    folder.mkdir(parents=True, exist_ok=True)
    anims_ibm = anims.ibm()
    walk_time = rc.walk_time(anims, bodies[0])
    for body in bodies:
        for fit, clip, t, vehicle in (("walk", "walk", walk_time, None), ("ride", "driving", 1.0, "motorbike")):
            bpy.ops.wm.read_factory_settings(use_empty=True)
            bpy.ops.import_scene.gltf(filepath=str(rc.MODELS / rc.BODIES[[b["name"] for b in bodies].index(body["name"])]))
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
            mat.use_nodes = True
            bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
            bsdf.inputs["Roughness"].default_value = .42
            tint = mat.node_tree.nodes.new("ShaderNodeVertexColor")
            tint.layer_name = "Color"
            mat.node_tree.links.new(tint.outputs["Color"], bsdf.inputs["Base Color"])
            for name in ("Raincoat" + ("Walk" if fit == "walk" else "Ride"),) * 1 + (("RaincoatWalkHood",) if fit == "walk" else ("RaincoatRideHood",)):
                coat = coats[name]
                me = bpy.data.meshes.new(name)
                me.from_pydata([Vector(p) for p in rc.to_blender(coat_points(coat, pose, anims_ibm, names, 1.0 if vehicle else 0.0))], [], coat["faces"])
                for p in me.polygons:
                    p.use_smooth = True
                attr = me.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
                for k, c in enumerate(coat["colors"]):
                    attr.data[k].color = (*c, 1)
                me.materials.append(mat)
                bpy.context.collection.objects.link(bpy.data.objects.new(name, me))
            if vehicle:
                add_vehicle(vehicle)
            shoot(folder, f"{body['name']}-{fit}", pose)


def add_vehicle(kind):
    """Đặt xe như trong game: avatar co 1.6/1.7 ngồi ở VEHICLE_RIDER nên xe phóng ngược và lùi theo chỗ ngồi."""
    url, seat = {"motorbike": ("scooter_ev.glb", (-.02, -.17)), "bicycle": ("bicycle.glb", (-.02, -.14))}[kind]
    before = set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=str(rc.MODELS / "vehicles" / url))
    root = bpy.data.objects.new("Vehicle", None)
    bpy.context.collection.objects.link(root)
    for ob in set(bpy.context.scene.objects) - before:
        if ob.parent is None and ob is not root:
            ob.parent = root
    root.scale = (1 / rc.PLAYER_SCALE,) * 3
    root.location = (0, seat[1] / -rc.PLAYER_SCALE * -1, -seat[0] / rc.PLAYER_SCALE)


def shoot(folder, stem, pose):
    scene = bpy.context.scene
    try:
        scene.render.engine = "BLENDER_EEVEE"
    except TypeError:
        scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.render.resolution_x, scene.render.resolution_y = 520, 680
    world = bpy.data.worlds.new("W")
    world.use_nodes = True
    next(n for n in world.node_tree.nodes if n.type == "BACKGROUND").inputs[0].default_value = (.62, .64, .67, 1)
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
    target = Vector((0, 0, .9))
    for label, angle in (("front", 0), ("three-quarter", 40), ("back", 180)):
        a = math.radians(angle)
        cam.location = target + Vector((4 * math.sin(a), -4 * math.cos(a), .35))
        cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = str(folder / f"{stem}-{label}.png")
        bpy.ops.render.render(write_still=True)


def main():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    anims = rc.Gltf(rc.MODELS / "characters/anims.glb")
    names = anims.joints()
    bodies = rc.load_bodies(names)
    coats = load_coats(names)
    if "--render" in args:
        render(bodies, coats, anims, names, Path(args[args.index("--render") + 1]))
    else:
        check(bodies, coats, anims, names)


if __name__ == "__main__":
    main()
