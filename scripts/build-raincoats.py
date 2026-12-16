"""Blender 5.3: blender -b --factory-startup --python-exit-code 1 -P scripts/build-raincoats.py

Retopo hai mẫu Meshy trong design/raincoat, khớp theo sáu thân và đóng gói một GLB.
Toạ độ trong script theo glTF (Y lên, Z ra trước). Cần node và meshoptimizer của repo.
"""

import importlib.util
import math
import shutil
from itertools import pairwise
from pathlib import Path
from tempfile import TemporaryDirectory

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

spec = importlib.util.spec_from_file_location("raincoat_rig", Path(__file__).with_name("raincoat-rig.py"))
rc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rc)
INPUT = rc.ROOT / "design/raincoat"
VINYL = (0.010, 0.33, 0.37)  # xanh ngọc (tuyến tính) như ảnh mẫu đã duyệt
PLACKET = (0.05, 0.42, 0.45)
PIPING = (0.86, 0.90, 0.89)
TRIANGLE_BUDGET = 3200
BYTE_BUDGET = 93_470  # Bản 5b89519b cộng 30%.


class Surface:
    def __init__(self):
        self.points, self.colors, self.faces, self.part = [], [], [], []

    def add(self, point, color, part):
        self.points.append(np.asarray(point, float))
        self.colors.append(color)
        self.part.append(part)
        return len(self.points) - 1

    def grid(self, rows, closed):
        for a, b in pairwise(rows):
            for i in range(len(a) if closed else len(a) - 1):
                j = (i + 1) % len(a)
                self.faces.append((a[i], a[j], b[j], b[i]))


def smooth_columns(values, passes):
    for _ in range(passes):
        values = 0.5 * values + 0.25 * (np.roll(values, 1, 0) + np.roll(values, -1, 0))
    return values


def smoothstep(a, b, x):
    k = min(max((x - a) / (b - a), 0), 1)
    return k * k * (3 - 2 * k)


# Retopo theo từng tiết diện Meshy. Chỉ lấy mặt vải ngoài, bỏ người mẫu, cánh tay và chân bên trong.
def garment(fit, cap=False):
    glb = rc.Gltf(INPUT / f"raincoat-{fit}.glb")
    prim = glb.json["meshes"][0]["primitives"][0]
    points = glb.accessor(prim["attributes"]["POSITION"])
    triangles = glb.accessor(prim["indices"]).reshape(-1, 3)
    if cap:
        triangles = triangles[points[triangles, 1].mean(axis=1) > 0.258]
    return BVHTree.FromPolygons(points.tolist(), triangles.tolist(), all_triangles=True)


def radius(tree, centre, direction):
    start, axis = Vector(centre), Vector(direction)
    hit = tree.ray_cast(start + axis, -axis, 1)[0]
    return (hit - start).length if hit is not None else 0


def profile(tree, y, theta, x=0, z=-0.018):
    # Lấy mẫu quanh đường tâm, làm mượt nhiễu do các tam giác thưa của mẫu gốc.
    r = np.array([radius(tree, (x, y, z), (math.sin(a), 0, math.cos(a))) for a in theta])
    return smooth_columns(r, 2)


def bind(anims, name):
    return np.linalg.inv(anims.ibm()["mixamorig:" + name])[:3, 3]


def weights(surface, names):
    idx = np.zeros((len(surface.points), 4), int)
    w = np.zeros_like(idx, float)
    for i, (a, b, t) in enumerate(surface.part):
        idx[i, :2] = [names.index("mixamorig:" + n) for n in (a, b)]
        w[i, :2] = 1 - t, t
    return idx, w


def hood_mesh(tree, anims, bodies, names):
    # Dùng các điểm ở hệ trục đầu để vừa với tất cả kiểu tóc sau morph HelmetHair.
    name = "mixamorig:Head"
    hat = np.linalg.inv(anims.ibm()[name])
    hair = []
    for b in bodies:
        mask = np.isin(b["idx"][:, 0], [i for i, n in enumerate(names) if "Head" in n])
        m = b["ibm"][name]
        hair.append(b["co"][mask] @ m[:3, :3].T + m[:3, 3])
    centre = np.array((0, 0.101, -0.012))
    cloud = np.concatenate(hair) - centre
    length = np.linalg.norm(cloud, axis=1)
    unit = cloud / length[:, None]
    s, rows = Surface(), []
    angles = np.linspace(-math.pi, math.pi, 32, endpoint=False)
    axis = (0, 0.362, -0.008)
    steps = np.array([0, 0.015, 0.05, 0.11, 0.19, 0.28, 0.39, 0.5, 0.61, 0.72, 0.825, 0.917, 1])
    directions = []
    for t in steps:
        opening = 0.82 + 0.22 * np.cos(angles) ** 2 - 0.21 * np.cos(angles)
        arc = opening + (math.pi - opening) * t
        directions.append(np.stack((np.sin(angles) * np.sin(arc), np.cos(angles) * np.sin(arc), np.cos(arc)), -1))
    floor, shape = [], []
    for row in directions:
        radii, raw = [], []
        for d in row:
            near = unit @ d > 0.985
            extent = length[near].max() + 0.017 if near.any() else 0
            # Lọn tóc dưới tai còn chịu ảnh hưởng của xương cổ khi chạy.
            radii.append(max(extent, 0.207 + 0.091 * smoothstep(-0.28, -0.69, d[1])))
            raw.append(radius(tree, axis, d) * 1.98)
        floor.append(radii)
        shape.append(raw)
    floor = np.array(floor)
    r = np.maximum(floor, np.clip(shape, 0.188, 0.24))
    for _ in range(22):
        r = smooth_columns(r.T, 1).T
        r[1:-1] = (r[2:] + r[:-2] + 2 * r[1:-1]) * 0.25
        r[-2:] = r[-2:].max()
        r = np.maximum(r, floor - 0.003)
    for t, row, sizes in zip(steps[:-1], directions, r):
        ring = []
        for a, d, size in zip(angles, row, sizes):
            p = centre + size * d
            if t < 0.11:
                p[2] += max(0, math.cos(a)) ** 2 * (0.11 - t) * 0.52
            color = PIPING if t <= 0.015 else VINYL
            ring.append(s.add(hat[:3, :3] @ p + hat[:3, 3], color, ("Head", "Head", 0)))
        rows.append(ring)
    s.grid(rows, closed=True)
    pole = s.add(hat[:3, :3] @ (centre + (0, 0, -r[-1].max())) + hat[:3, 3], VINYL, ("Head", "Head", 0))
    for i, v in enumerate(rows[-1]):
        s.faces.append((v, rows[-1][(i + 1) % len(angles)], pole))
    return s


def sleeves(s, tree, anims):
    theta = np.linspace(-math.pi, math.pi, 16, endpoint=False)
    for sign, side in ((-1, "Right"), (1, "Left")):
        arm, fore = side + "Arm", side + "ForeArm"
        shoulder, elbow, wrist = [bind(anims, b) for b in (arm, fore, side + "Hand")]
        axis = wrist - shoulder
        axis /= np.linalg.norm(axis)
        x = np.cross(axis, (0, 0, 1))
        x /= np.linalg.norm(x)
        z = np.cross(x, axis)
        rows = []
        layers = (
            (-0.14, 0.045, 0),
            (-0.055, 0.098, 0),
            (0.09, 0.116, 0),
            (0.28, 0.116, 0),
            (0.39, 0.112, 0.12),
            (0.53, 0.122, 0.5),
            (0.64, 0.11, 0.91),
            (0.81, 0.106, 1),
            (0.915, 0.072, 1),
            (0.965, 0.076, 1),
            (1, 0.076, 1),
            (1, 0.07, 1),
        )
        for t, r, w in layers:
            middle = shoulder + (elbow - shoulder) * (2 * t) if t < 0.5 else elbow + (wrist - elbow) * (2 * t - 1)
            bones = (arm, fore, w)
            mesh = profile(tree, 0.178 - 0.16 * t, theta, sign * (0.089 + 0.061 * t))
            radii = r + np.clip(mesh - np.median(mesh), -0.018, 0.018) * 0.57
            rows.append(
                [
                    s.add(middle + size * (x * math.sin(a) + z * math.cos(a)), PIPING if t >= 0.965 else VINYL, bones)
                    for a, size in zip(theta, radii)
                ]
            )
        s.grid(rows, True)
        s.faces.append(tuple(reversed(rows[0])))


def walk_mesh(tree, anims, studs):
    s = Surface()
    theta = np.linspace(-math.pi, math.pi, 40, endpoint=False)
    rows = []
    # Cao, nửa rộng, chiều sâu, lát cắt tương ứng trên mẫu Meshy.
    for h, width, depth, cut in (
        (1.317, 0.094, 0.109, 0.235),
        (1.304, 0.14, 0.138, 0.233),
        (1.295, 0.19, 0.161, 0.228),
        (1.27, 0.216, 0.177, 0.222),
        (1.21, 0.236, 0.17, 0.19),
        (1.14, 0.235, 0.185, 0.158),
        (1.035, 0.227, 0.185, 0.1),
        (0.925, 0.222, 0.18, 0.02),
        (0.82, 0.241, 0.217, -0.08),
        (0.72, 0.269, 0.265, -0.18),
        (0.64, 0.292, 0.292, -0.255),
        (0.575, 0.306, 0.31, -0.30),
        (0.552, 0.314, 0.318, -0.324),
        (0.539, 0.321, 0.315, -0.333),
        (0.528, 0.323, 0.315, -0.348),
    ):
        ring = []
        x, z = np.sin(theta), np.cos(theta)
        raw = profile(tree, cut, theta)
        fold = np.clip(raw - smooth_columns(raw, 10), -0.015, 0.015)
        for i, (a, b) in enumerate(zip(x, z)):
            pt = np.array((a * (width + 1.5 * fold[i]), h, b * (depth + 1.7 * fold[i])))
            if h < 0.82:
                pt[1] += (0.82 - h) * (0.185 * a * a + 0.01 * b + 0.42 * max(0, -b))
            if h > 1.205:
                skinning = ("Spine2", "Neck", max(0, min(1, (h - 1.215) * 8)))
            elif h >= 0.925:
                skinning = ("Hips", "Spine2", (h - 0.925) / 0.28)
            else:
                leg = "LeftUpLeg" if a > 0 else "RightUpLeg"
                skinning = ("Hips", leg, (0.925 - h) * 1.11 * min(1, abs(a) * 5))
            color = PIPING if h <= 0.539 else PLACKET if i == len(theta) // 2 else VINYL
            ring.append(s.add(pt, color, skinning))
        rows.append(ring)
    s.grid(rows[::-1], True)
    fasten(s, rows[4:10], studs)
    sleeves(s, tree, anims)
    return s


def buttons():
    # Sáu khuy tách rời trên mẫu Meshy, đặt lại dọc nẹp sau khi đổi tư thế.
    glb = rc.Gltf(INPUT / "raincoat-ride.glb")
    prim = glb.json["meshes"][0]["primitives"][0]
    points = glb.accessor(prim["attributes"]["POSITION"])
    faces = glb.accessor(prim["indices"]).reshape(-1, 3)
    neighbours = [set() for _ in points]
    for f in faces:
        for i in f:
            neighbours[i].update(f)
    remaining = set(range(len(points)))
    parts = []
    while remaining:
        queue = [remaining.pop()]
        component = set(queue)
        while queue:
            extra = neighbours[queue.pop()] - component
            queue.extend(extra)
            component.update(extra)
        remaining.difference_update(component)
        if len(component) == 17:
            ids = sorted(component)
            centre = points[ids].mean(axis=0)
            tris = [tuple(ids.index(i) for i in face) for face in faces if face[0] in component]
            parts.append((centre[1], (points[ids] - centre) * 2, tris))
    assert len(parts) == 6
    return sorted(parts, reverse=True)


def fasten(s, rows, button_parts):
    for row, (_, vertices, faces) in zip(rows, button_parts):
        anchor = row[len(row) // 2]
        offset = len(s.points)
        for p in vertices:
            s.add(s.points[anchor] + p + (0, 0, 0.003), PIPING, s.part[anchor])
        s.faces.extend(tuple(i + offset for i in f) for f in faces)


def riding_cloud(anims, bodies, names, vehicle):
    # Mặt trên theo vai và cổ tay của cả sáu preset sau khi chạy IK ở tay nắm.
    ids = [i for i, n in enumerate(names) if any(k in n for k in ("Shoulder", "Arm", "Hand", "Spine"))]
    reference = rc.clip_pose(anims, bodies[0]["rig"], "driving", 1.0, vehicle)["mixamorig:Spine2"]
    clouds = []
    for v in ("bicycle",) if vehicle == "bicycle" else ("motorbike", "ebike"):
        for body in bodies:
            pose = rc.clip_pose(anims, body["rig"], "driving", 1.0, v)
            take = np.flatnonzero(np.isin(body["idx"][:, 0], ids))[::4]
            mat = rc.coat_mats(pose, body["ibm"], names)
            cloud = rc.skin(body["co"][take], body["idx"][take], body["w"][take], names, mat)
            m = reference @ np.linalg.inv(pose["mixamorig:Spine2"])
            clouds.append(cloud @ m[:3, :3].T + m[:3, 3])
    points = np.concatenate(clouds)
    points[:, 0] = np.abs(points[:, 0])
    # Chỉ giữ đỉnh cao nhất của mỗi ô 1 cm.
    order = np.argsort(-points[:, 1])
    _, first = np.unique(np.round(points[order][:, [0, 2]], 2), axis=0, return_index=True)
    return points[order[first]]


def ride_mesh(tree, anims, bodies, names, vehicle, studs):
    pose = rc.clip_pose(anims, bodies[0]["rig"], "driving", 1.0, vehicle)
    neck = pose["mixamorig:Neck"][:3, 3]
    motor = vehicle == "motorbike"
    points = riding_cloud(anims, bodies, names, vehicle)
    # Lần lượt từ trước xe qua tay nắm sang sau lưng, đối xứng qua đường nẹp.
    if motor:
        outline = [
            (0, 0.605),
            (0.10, 0.60),
            (0.20, 0.59),
            (0.285, 0.578),
            (0.37, 0.553),
            (0.45, 0.525),
            (0.51, 0.473),
            (0.53, 0.389),
            (0.49, 0.28),
            (0.425, 0.17),
            (0.36, 0.076),
            (0.315, -0.015),
            (0.288, -0.09),
            (0.245, -0.158),
            (0.169, -0.202),
            (0.083, -0.226),
            (0, -0.238),
        ]
    else:
        outline = [
            (0, 0.562),
            (0.087, 0.548),
            (0.16, 0.538),
            (0.234, 0.523),
            (0.293, 0.49),
            (0.331, 0.449),
            (0.355, 0.375),
            (0.354, 0.298),
            (0.342, 0.225),
            (0.326, 0.141),
            (0.31, 0.055),
            (0.293, -0.022),
            (0.275, -0.103),
            (0.229, -0.158),
            (0.157, -0.20),
            (0.08, -0.225),
            (0, -0.231),
        ]
    side = np.linspace(-1, 1, 56, endpoint=False)
    theta = side * math.pi
    fx, fz = (np.interp(np.abs(side), np.linspace(0, 1, len(outline)), a) for a in zip(*outline))
    s, rows = Surface(), []
    shoulders = (0, 0.08, 0.15, 0.215, 0.275, 0.33, 0.375, 0.414, 0.445, 0.475)
    skirt = (0.515, 0.58, 0.65, 0.73, 0.81, 0.888, 0.953, 0.973, 0.99, 1)
    for t in shoulders + skirt:
        span = min(1, t / 0.49)
        drop = max(0, (t - 0.49) / 0.51)
        amount = 1 - (1 - span) ** 1.55
        raw = profile(tree, 0.219 - 0.618 * t, theta)
        folds = np.clip(raw - smooth_columns(raw, 14), -0.02, 0.02)
        ring = []
        for i, a in enumerate(theta):
            u, v = math.sin(a), math.cos(a)
            x = (neck[0] + 0.111 * u) * (1 - amount) + np.sign(a) * fx[i] * amount
            z = (neck[2] + 0.104 * v) * (1 - amount) + fz[i] * amount
            support = np.max(points[:, 1] - 5.8 * ((points[:, 0] - abs(x)) ** 2 + (points[:, 2] - z) ** 2))
            h = max(support + 0.05, neck[1] + 0.01 - span * (0.15 + 0.11 * max(0, v)))
            end = 0.65 + 0.105 * max(0, v) ** 5 + 0.11 * (abs(u) ** 5) - 0.051 * max(0, -v) + 0.033 * math.cos(6 * a)
            if motor:
                # Chừa khoảng cho yên phụ của Cub và gối tựa của xe điện.
                end += 0.29 * smoothstep(0.61, 0.915, -v)
            h = h + (end - h) * drop
            ripple = (0.005 + 0.029 * drop) * math.cos(10 * a) + folds[i] * (0.26 + t)
            x += u * (ripple + 0.083 * drop)
            z += v * (ripple + 0.079 * drop) + (0.133 if motor else 0.057) * drop * smoothstep(0.65, 0.94, -v)
            color = PIPING if t >= 0.99 else PLACKET if i == len(theta) // 2 else VINYL
            ring.append(s.add((x, h, z), color, ("Spine2", "Hips", max(0, (t - 0.25) / 0.75) * 0.8)))
        rows.append(ring)
    verts = np.array(s.points).reshape(len(rows), len(theta), 3)
    for _ in range(3):
        ring_y = smooth_columns(verts[:, :, 1].T, 1).T
        verts[1:-1, :, 1] = (2 * verts[1:-1, :, 1] + ring_y[2:] + ring_y[:-2]) * 0.25
    s.points = list(verts.reshape(-1, 3))
    s.grid(rows[::-1], True)
    fasten(s, rows[3:16:3], studs)
    idx, w = weights(s, names)
    s.points = rc.unskin(np.array(s.points), idx, w, names, rc.coat_mats(pose, anims.ibm(), names))
    return s


def make_object(name, surface, rig, material, lifted=None):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(rc.to_blender(np.array(surface.points)).tolist(), [], surface.faces)
    mesh.update()
    assert not mesh.validate(), name
    for polygon in mesh.polygons:
        polygon.use_smooth = True
    colors = mesh.color_attributes.new(name="Color", type="FLOAT_COLOR", domain="POINT")
    for k, color in enumerate(surface.colors):
        colors.data[k].color = (*color, 1)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.parent = rig
    obj.data.materials.append(material)
    groups = {}
    for i, (a, b, t) in enumerate(surface.part):
        for joint, weight in ((a, 1 - t), (b, t)):
            if weight > 0:
                if joint not in groups:
                    groups[joint] = obj.vertex_groups.new(name="mixamorig:" + joint)
                groups[joint].add([i], float(weight), "REPLACE")
    obj.modifiers.new("Armature", "ARMATURE").object = rig
    if lifted is not None:
        obj.shape_key_add(name="Basis")
        key = obj.shape_key_add(name="RaisedHandlebar")
        key.value = 0
        key.data.foreach_set("co", rc.to_blender(lifted).astype(np.float32).ravel())
    mesh.calc_loop_triangles()
    return obj


def export(hood, cape, bike, moto, folder):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(rc.MODELS / "characters/anims.glb"))
    rig = next(o for o in bpy.context.scene.objects if o.type == "ARMATURE")
    for o in [o for o in bpy.context.scene.objects if o.type == "MESH"]:
        bpy.data.objects.remove(o)
    rig.animation_data_clear()
    for bone in rig.pose.bones:
        bone.matrix_basis.identity()
    for action in list(bpy.data.actions):
        bpy.data.actions.remove(action)
    material = bpy.data.materials.new("MAT_RaincoatVinyl")
    material.use_backface_culling = False
    bsdf = next(n for n in material.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Roughness"].default_value = 0.42
    tint = material.node_tree.nodes.new("ShaderNodeVertexColor")
    tint.layer_name = "Color"
    material.node_tree.links.new(tint.outputs["Color"], bsdf.inputs["Base Color"])

    parts = []
    for name, surface, lifted in (
        ("RaincoatWalk", cape, None),
        ("RaincoatRide", bike, moto.points),
        ("RaincoatHood", hood, None),
    ):
        parts.append(make_object(name, surface, rig, material, lifted))
    triangles = [len(ob.data.loop_triangles) for ob in parts]
    assert max(triangles[:2]) + triangles[2] <= TRIANGLE_BUDGET, triangles
    used = {g.name for ob in parts for g in ob.vertex_groups}
    for bone in rig.data.bones:
        bone.use_deform = bone.name in used
    bpy.ops.wm.save_as_mainfile(filepath=str(folder / "raincoats.blend"), compress=True)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in (rig, *parts):
        obj.select_set(True)
    target = folder / "garments.glb"
    bpy.ops.export_scene.gltf(
        filepath=str(target),
        use_selection=True,
        export_yup=True,
        export_animations=False,
        export_format="GLB",
        export_morph_normal=False,
        export_def_bones=True,
        export_armature_object_remove=True,
    )
    packed = folder / "raincoats.glb"
    rc.meshopt("encode", target, packed)
    assert packed.stat().st_size <= BYTE_BUDGET, packed.stat().st_size
    shutil.copyfile(packed, rc.MODELS / "outfits/raincoats.glb")
    shutil.copyfile(folder / "raincoats.blend", rc.ROOT / "design/raincoats.blend")
    print(f"RAINCOATS walk={triangles[0]} ride={triangles[1]} hood={triangles[2]} bytes={packed.stat().st_size}")


def main():
    anims = rc.Gltf(rc.MODELS / "characters/anims.glb")
    names = anims.joints()
    bodies = rc.load_bodies(names)
    hood = hood_mesh(garment("walk", cap=True), anims, bodies, names)
    studs = buttons()
    cape = walk_mesh(garment("walk"), anims, studs)
    ride = garment("ride")
    bike = ride_mesh(ride, anims, bodies, names, "bicycle", studs)
    moto = ride_mesh(ride, anims, bodies, names, "motorbike", studs)
    assert bike.part == moto.part and bike.faces == moto.faces
    with TemporaryDirectory() as folder:
        export(hood, cape, bike, moto, Path(folder))


if __name__ == "__main__":
    main()
