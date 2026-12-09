"""Blender 5.3: blender -b --factory-startup --python-exit-code 1 -P scripts/build-raincoats.py

Dựng áo mưa cánh dơi (đi bộ / ngồi xe) bao trọn 4 preset + 2 áo dài, trọng số chuyển từ thân.
Mọi toạ độ tính theo glTF (Y lên, Z ra trước) và mô phỏng đúng cách PresetAvatar phát clip.
"""

import json
import math
import re
import struct
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

ROOT = Path(__file__).resolve().parents[1]
MODELS = ROOT / "apps/web/public/models"
BODIES = ["characters/male_01.glb", "characters/male_02.glb", "characters/female_01.glb",
          "characters/female_02.glb", "outfits/male_01_aodai.glb", "outfits/female_01_aodai.glb"]
# Giống PresetAvatar: bỏ kênh ngón tay và offset bàn chân của clip dùng chung.
DROPPED = re.compile(r"Hand(Thumb|Index|Middle|Ring|Pinky)|(Toe_End|ToeBase|Foot)\.(translation|scale)$")
COMPONENTS = {"SCALAR": 1, "VEC3": 3, "VEC4": 4, "MAT4": 16}
VINYL = (0.010, 0.33, 0.37)  # xanh ngọc (tuyến tính) như ảnh mẫu đã duyệt
PLACKET = (0.05, 0.42, 0.45)
PIPING = (0.86, 0.90, 0.89)
TRIANGLE_BUDGET = 3200
HEAD_BONES = ("mixamorig:Head", "mixamorig:HeadTop_End", "mixamorig:Neck", "headfront")
POKE_EPS = .002
# Khung clip dùng khi khớp trọng số và khi kiểm xuyên: (áo, clip, xe, số khung).
FIT_CLIPS = {"walk": (("walk", None, 8), ("run", None, 8)),
             "ride": (("driving", "bicycle", 4), ("driving", "ebike", 4), ("driving", "motorbike", 4))}
PLAYER_SCALE = 1.6 / 1.7
# Tay nắm và chỗ ngồi theo toạ độ xe (vehicles.tsx GRIPS, VEHICLE_RIDER), quy về toạ độ model chưa co.
GRIPS = {"bicycle": ((.185, .831, .115), (-.02, -.14)), "ebike": ((.277, .978, .293), (-.10, -.16)),
         "motorbike": ((.36, 1.076, .21), (-.02, -.17))}
VEHICLE_MODELS = {"bicycle": "bicycle.glb", "motorbike": "scooter_ev.glb"}
# Ngả thân như RiderRig khi lái xe hai bánh (radian quanh trục X cục bộ).
LEAN = {"Spine": .25, "Spine1": .22, "Spine2": .18, "Head": -.34}


class Gltf:
    def __init__(self, path):
        data = Path(path).read_bytes()
        size = struct.unpack_from("<I", data, 12)[0]
        self.json = json.loads(data[20:20 + size])
        self.bin = data[28 + size:]
        self.nodes = self.json["nodes"]
        self.parent = {c: i for i, n in enumerate(self.nodes) for c in n.get("children", [])}
        self.index = {n.get("name"): i for i, n in enumerate(self.nodes)}

    def accessor(self, i):
        acc = self.json["accessors"][i]
        n = COMPONENTS[acc["type"]]
        out = self.view(acc.get("bufferView"), acc.get("byteOffset", 0), acc["componentType"], acc["count"] * n)
        if out is None:  # sparse accessor: nền bằng 0, chỉ ghi các chỉ số được nêu
            out = np.zeros(acc["count"] * n, np.float32)
        if "sparse" in acc:
            sp = acc["sparse"]
            at = self.view(sp["indices"]["bufferView"], sp["indices"].get("byteOffset", 0),
                           sp["indices"]["componentType"], sp["count"]).astype(int)
            values = self.view(sp["values"]["bufferView"], sp["values"].get("byteOffset", 0),
                               acc["componentType"], sp["count"] * n)
            out = out.reshape(-1, n).copy()
            out[at] = values.reshape(-1, n)
        if acc.get("normalized"):
            out = out / np.iinfo(out.dtype).max
        return out.reshape(acc["count"], n) if n > 1 else out.reshape(-1)

    def view(self, index, offset, component, count):
        if index is None:
            return None
        dtype = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}[component]
        start = self.json["bufferViews"][index].get("byteOffset", 0) + offset
        return np.frombuffer(self.bin, dtype, count, start)

    def rest_trs(self):
        return {i: [np.array(n.get(k, d), float) for k, d in
                    (("translation", (0, 0, 0)), ("rotation", (0, 0, 0, 1)), ("scale", (1, 1, 1)))]
                for i, n in enumerate(self.nodes)}

    def joints(self):
        return [self.nodes[j]["name"] for j in self.json["skins"][0]["joints"]]

    def ibm(self):
        m = self.accessor(self.json["skins"][0]["inverseBindMatrices"]).reshape(-1, 4, 4)
        return {name: m[k].T.astype(float) for k, name in enumerate(self.joints())}

    def world(self, trs):
        cache = {}

        def get(i):
            if i not in cache:
                local = compose(*trs[i])
                cache[i] = get(self.parent[i]) @ local if i in self.parent else local
            return cache[i]
        return {n.get("name"): get(i) for i, n in enumerate(self.nodes)}


def compose(t, q, s):
    x, y, z, w = q / np.linalg.norm(q)
    m = np.eye(4)
    m[:3, :3] = np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]) * s
    m[:3, 3] = t
    return m


def sample(times, values, t, path):
    k = int(np.clip(np.searchsorted(times, t) - 1, 0, len(times) - 2))
    a = float(np.clip((t - times[k]) / max(times[k + 1] - times[k], 1e-9), 0, 1))
    p, q = values[k].astype(float), values[k + 1].astype(float)
    if path != "rotation":
        return p + (q - p) * a
    q = -q if p @ q < 0 else q
    out = p + (q - p) * a
    return out / np.linalg.norm(out)


def clip_pose(anims, rig, clip, t, vehicle=None):
    """Ma trận thế giới của xương `rig` khi phát clip chung, lọc track như PresetAvatar (+ RiderRig nếu có xe)."""
    trs = rig.rest_trs()
    anim = next(a for a in anims.json["animations"] if a["name"] == clip)
    for ch in anim["channels"]:
        name, path = anims.nodes[ch["target"]["node"]]["name"], ch["target"]["path"]
        if DROPPED.search(f"{name}.{path}") or name not in rig.index:
            continue
        if clip != "run" and "ToeBase" in name and path == "rotation":
            continue
        sm = anim["samplers"][ch["sampler"]]
        values = anims.accessor(sm["output"])
        value = sample(anims.accessor(sm["input"]), values, t, path)
        if name.endswith("Hips") and path == "translation":
            value[[0, 2]] = values[0][[0, 2]]
        trs[rig.index[name]][("translation", "rotation", "scale").index(path)] = value
    if vehicle is None:
        return rig.world(trs)
    for bone, angle in LEAN.items():
        q = trs[rig.index["mixamorig:" + bone]][1]
        trs[rig.index["mixamorig:" + bone]][1] = quat_mul(q, (math.sin(angle / 2), 0, 0, math.cos(angle / 2)))
    world = rig.world(trs)
    grip, seat = GRIPS[vehicle]
    for side, sign in (("Left", 1), ("Right", -1)):
        target = np.array((grip[0] * sign, grip[1] - seat[0], grip[2] - seat[1])) / PLAYER_SCALE
        two_bone(world, rig, side, target)
    return world


def quat_mul(a, b):
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    return np.array((aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx,
                     aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz))


def rotate_between(u, v):
    u, v = u / np.linalg.norm(u), v / np.linalg.norm(v)
    axis, c = np.cross(u, v), float(u @ v)
    s = np.linalg.norm(axis)
    if s < 1e-9:
        return np.eye(3)
    k = np.array(((0, -axis[2], axis[1]), (axis[2], 0, -axis[0]), (-axis[1], axis[0], 0))) / s
    return np.eye(3) + k * s + k @ k * (1 - c)


def two_bone(world, rig, side, target):
    """IK hai khớp vai–khuỷu–cổ tay giống solveTwoBone: giữ mặt phẳng gập, chặn 96% tầm với."""
    arm, fore, hand = (f"mixamorig:{side}{n}" for n in ("Arm", "ForeArm", "Hand"))
    a, b, c = (world[n][:3, 3].copy() for n in (arm, fore, hand))
    lab, lbc = np.linalg.norm(b - a), np.linalg.norm(c - b)
    span = target - a
    lat = min(max(np.linalg.norm(span), .01), (lab + lbc) * .96)
    d = span / np.linalg.norm(span)
    side_dir = (b - a) - ((b - a) @ d) * d
    side_dir /= max(np.linalg.norm(side_dir), 1e-9)
    cos_a = np.clip((lab * lab + lat * lat - lbc * lbc) / (2 * lab * lat), -1, 1)
    elbow = a + lab * (cos_a * d + math.sqrt(1 - cos_a * cos_a) * side_dir)
    def spin(names, pivot, rot):
        m = np.eye(4)
        m[:3, :3] = rot
        m[:3, 3] = pivot - rot @ pivot
        for n in names:
            world[n] = m @ world[n]
    below = lambda root: [n for n in world if n == root or is_child(rig, n, root)]
    spin(below(arm), a, rotate_between(b - a, elbow - a))
    wrist = world[hand][:3, 3]
    spin(below(fore), elbow, rotate_between(wrist - elbow, a + d * lat - elbow))


def is_child(rig, name, root):
    i = rig.index.get(name)
    while i in rig.parent:
        i = rig.parent[i]
        if rig.nodes[i].get("name") == root:
            return True
    return False


def clip_length(anims, clip):
    anim = next(a for a in anims.json["animations"] if a["name"] == clip)
    return max(float(anims.accessor(s["input"])[-1]) for s in anim["samplers"])


def blend(idx, w, names, mats):
    stack = np.stack([mats[n] for n in names])
    return np.einsum("nk,nkij->nij", w, stack[idx])


def skin(points, idx, w, names, mats):
    m = blend(idx, w, names, mats)
    return np.einsum("nij,nj->ni", m[:, :3, :3], points) + m[:, :3, 3]


def unskin(points, idx, w, names, mats):
    m = np.linalg.inv(blend(idx, w, names, mats))
    return np.einsum("nij,nj->ni", m[:, :3, :3], points) + m[:, :3, 3]


def to_gl(a):
    return np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1)


def to_blender(a):
    return np.stack([a[:, 0], -a[:, 2], a[:, 1]], 1)


def load_body(rel, names):
    """Đỉnh thân ở tư thế bind (toạ độ glTF) với morph HelmetHair (áo mưa luôn nén tóc), kèm 4 trọng số lớn nhất."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(MODELS / rel))
    ob = max((o for o in bpy.context.scene.objects if o.type == "MESH"), key=lambda o: len(o.data.vertices))
    me = ob.data
    count = len(me.vertices)
    co = np.empty(count * 3)
    me.shape_keys.key_blocks["HelmetHair"].data.foreach_get("co", co)
    gid = {g.index: names.index(g.name) for g in ob.vertex_groups}
    idx, w = np.zeros((count, 4), int), np.zeros((count, 4))
    for v in me.vertices:
        for k, (weight, joint) in enumerate(sorted(((g.weight, gid[g.group]) for g in v.groups), reverse=True)[:4]):
            idx[v.index, k], w[v.index, k] = joint, weight
    w /= w.sum(1, keepdims=True)
    me.calc_loop_triangles()
    faces = np.empty(len(me.loop_triangles) * 3, int)
    me.loop_triangles.foreach_get("vertices", faces)
    return to_gl(co.reshape(count, 3)), idx, w, faces.reshape(-1, 3)


def load_bodies(names):
    bodies = []
    for rel in BODIES:
        rig = Gltf(MODELS / rel)
        co, idx, w, faces = load_body(rel, names)
        bodies.append({"name": Path(rel).stem, "rig": rig, "ibm": rig.ibm(), "co": co, "idx": idx, "w": w, "faces": faces})
    return bodies


def posed(body, pose, names):
    return skin(body["co"], body["idx"], body["w"], names, {n: pose[n] @ body["ibm"][n] for n in names})


def coat_mats(pose, anims_ibm, names):
    # Áo dùng nghịch đảo bind của chính nó (rig anims) nên bám xương preset theo vị trí tương đối.
    return {n: pose[n] @ anims_ibm[n] for n in names}


class Surface:
    def __init__(self):
        self.points, self.colors, self.faces, self.part = [], [], [], []

    def add(self, point, color, part):
        self.points.append(np.asarray(point, float))
        self.colors.append(color)
        self.part.append(part)
        return len(self.points) - 1

    def grid(self, rows, closed):
        for a, b in zip(rows, rows[1:]):
            for i in range(len(a) if closed else len(a) - 1):
                j = (i + 1) % len(a)
                self.faces.append((a[i], a[j], b[j], b[i]))


def angular_hull(points, centre, theta, y_rows, window):
    """Bán kính 'rèm' theo cột góc: lớn nhất của mọi điểm thân cao hơn mỗi hàng, vì nhựa buông từ trên xuống."""
    rel = points[:, [0, 2]] - centre
    radius = np.hypot(rel[:, 0], rel[:, 1])
    angle = np.arctan2(rel[:, 0], rel[:, 1])
    order = np.argsort(-points[:, 1])
    ys, radius, angle = points[order, 1], radius[order], angle[order]
    hull = np.zeros((len(theta), len(y_rows)))
    for c, th in enumerate(theta):
        # Điểm sát trục phủ góc rộng hơn nên nới cửa sổ theo bán kính.
        diff = np.abs((angle - th + math.pi) % math.tau - math.pi)
        near = diff < window + np.arcsin(np.clip(.02 / np.maximum(radius, .02), 0, 1))
        if not near.any():
            continue
        cum = np.maximum.accumulate(radius[near] * np.cos(np.minimum(diff[near], math.pi / 2)))
        k = np.searchsorted(-ys[near], -y_rows, side="right") - 1
        hull[c] = np.where(k >= 0, cum[np.maximum(k, 0)], 0)
    return hull


def smooth_columns(values, passes):
    for _ in range(passes):
        values = .5 * values + .25 * (np.roll(values, 1, 0) + np.roll(values, -1, 0))
    return values


def cape_shape(cloud, spec):
    """Toạ độ lưới thân áo (cột góc × hàng cao) bao trọn đám điểm thân."""
    columns, rows = spec["columns"], spec["rows"]
    centre, collar = np.array(spec["centre"]), spec["collar"]
    theta = np.linspace(-math.pi, math.pi, columns, endpoint=False)
    # Gờ áo: chỗ nào tay/vai nhô cao hơn cổ áo thì nhựa vồng lên qua đỉnh rồi mới buông xuống.
    rel = cloud[:, [0, 2]] - centre
    spread, angle = np.hypot(rel[:, 0], rel[:, 1]), np.arctan2(rel[:, 0], rel[:, 1])
    crest, reach = np.full(columns, collar), np.zeros(columns)
    for c, th in enumerate(theta):
        near = (np.abs((angle - th + math.pi) % math.tau - math.pi) < spec["window"] * 4) & (spread > .16)
        if near.any() and cloud[near, 1].max() > collar - .03:
            top = cloud[near, 1].max()
            crest[c] = max(collar, top + .04)
            reach[c] = spread[near & (cloud[:, 1] > top - .05)].max()
    # Lan độ vồng sang các cột bên (giảm dần theo góc) để nhìn từ sau không thấy ngón tay nhô qua vai.
    gap = np.abs((theta[:, None] - theta[None, :] + math.pi) % math.tau - math.pi)
    crest = np.max(crest[None, :] - .03 * gap - (crest[None, :] <= collar) * 9, 1).clip(collar)
    reach = np.max(reach[None, :] * np.clip(1 - gap / 1.2, 0, 1), 1)
    crest = np.maximum(smooth_columns(crest, 2), crest - .01)
    t = np.linspace(0, 1, rows - 1) ** 1.25
    hem = np.array([spec["hem"](th) for th in theta])
    y = np.concatenate([np.full((columns, 1), collar), crest[:, None] - (crest - hem)[:, None] * t[None, :]], 1)
    flat = np.unique(np.round(y.ravel(), 3))
    hull_flat = angular_hull(cloud, centre, theta, flat, spec["window"])
    hull = np.stack([np.interp(y[c], flat, hull_flat[c]) for c in range(columns)])
    drop = np.clip(spec["shoulder"] - y, 0, None)
    radius = hull + spec["ease"] + spec["flare"](theta)[:, None] * drop
    radius[:, 1] = np.maximum(radius[:, 1], np.where(reach > 0, reach + spec["ease"], 0))
    radius[:, 0] = np.maximum(radius[:, 0], spec["neck"])
    radius = np.maximum(smooth_columns(radius, 3), hull + spec["ease"] * .7)
    for r in range(2, rows):  # không thu hẹp khi đi xuống để vạt rủ thẳng
        radius[:, r] = np.maximum(radius[:, r], radius[:, r - 1] * (.985 if r > 3 else 0))
    # Nếp rủ nhẹ ở nửa dưới, như nhựa võng giữa các điểm tựa.
    radius[:, 1:] *= 1 + .035 * np.cos(theta * 9)[:, None] * t[None, :] ** 1.5
    for c in range(columns):  # nhựa dốc từ cổ qua vai/tay như mái lều rồi mới buông thẳng
        radius[c, 1:] = concave_majorant(crest[c] - y[c, 1:], radius[c, 1:])
        # Cổ áo luôn ôm cổ; tay nắm cao hơn cổ không được kéo miệng áo mở rộng.
        radius[c, 0] = min(np.clip(radius[c, 0], spec["neck"], spec["neck"] + .03), radius[c, 1] - .005)
    points = np.stack([centre[0] + radius * np.sin(theta)[:, None], y, centre[1] + radius * np.cos(theta)[:, None]], -1)
    return theta, points


def concave_majorant(depth, radius):
    hull = []
    for p in zip(depth, radius):
        while len(hull) >= 2 and (hull[-1][1] - hull[-2][1]) * (p[0] - hull[-2][0]) <= \
                (p[1] - hull[-2][1]) * (hull[-1][0] - hull[-2][0]):
            hull.pop()
        hull.append(p)
    hull = np.array(hull)
    return np.interp(depth, hull[:, 0], hull[:, 1])


def cape(surface, points, centre, split=False):
    """Thân áo cánh dơi: viền trắng ở cổ đứng và mép gấu gập trong tạo độ dày nhựa.
    `split` xẻ nẹp trước thành hai vạt chồng mép để mỗi vạt đi theo tay/đùi bên đó."""
    columns, rows = points.shape[:2]
    front = columns // 2
    order = [(c % columns, 0.0) for c in range(front, front + columns)]
    if split:  # vạt trái phủ ngoài lấn sang phải, vạt phải lót trong lấn sang trái
        order = [(front - 1, .005)] + order + [(front, 0.0), (front + 1, -.005)]
    axis = np.array((centre[0], 0, centre[1]))
    grid = []
    for r in range(rows):
        ring = []
        for c, offset in order:
            out = (points[c, r] - axis) * (1, 0, 1)
            seam = abs(c - front) <= (1 if split else 0) and offset == 0 and c == front or offset != 0
            color = PIPING if r in (0, rows - 1) else PLACKET if seam else VINYL
            ring.append(surface.add(points[c, r] + out / np.linalg.norm(out) * offset, color, "cape"))
        grid.append(ring)
    collar = [surface.add(surface.points[i] + (0, .028, 0), PIPING, "cape") for i in grid[0]]
    inner = []
    for i in grid[-1]:
        out = (surface.points[i] - axis) * (1, 0, 1)
        inner.append(surface.add(surface.points[i] - out / np.linalg.norm(out) * .006 + (0, .022, 0), PIPING, "cape"))
    surface.grid([collar] + grid + [inner], closed=not split)


def hood_shape(cloud, centre, spec):
    """Mũ trùm: bán kính lớn nhất của đầu + tóc theo từng hướng, làm mượt, đáy phủ ngoài cổ áo."""
    lon = np.linspace(-math.pi, math.pi, spec["columns"], endpoint=False)
    lat = np.linspace(math.radians(80), math.radians(-66), spec["rows"])
    rel = cloud - centre
    dist = np.linalg.norm(rel, axis=1)
    unit = rel / dist[:, None]
    def reach(d):
        cone = unit @ d > math.cos(math.radians(14))
        return (dist[cone] * (unit[cone] @ d)).max() if cone.any() else 0
    dirs = np.array([[(math.cos(la) * math.sin(lo), math.sin(la), math.cos(la) * math.cos(lo)) for lo in lon] for la in lat])
    radius = np.array([[max(reach(d) + spec["ease"], spec["min"]) for d in row] for row in dirs])
    floor = radius.copy()
    for _ in range(4):
        radius = np.maximum((np.roll(radius, 1, 1) + np.roll(radius, -1, 1) + 2 * radius) / 4, floor * .99)
        radius[1:-1] = np.maximum((radius[:-2] + radius[2:] + 2 * radius[1:-1]) / 4, floor[1:-1] * .99)
    pts = centre + dirs * radius[..., None]
    top = centre + np.array((0, max(reach(np.array((0, 1, 0))) + spec["ease"], spec["min"]), 0))
    axis, bottom, theta, ring = spec["skirt"]
    for c, lo in enumerate(lon):  # hàng đáy phủ ra ngoài cổ đứng của thân áo
        r = np.interp(lo, theta, ring, period=math.tau)
        pts[-1, c] = (axis[0] + r * math.sin(lo), bottom, axis[1] + r * math.cos(lo))
    return lon, lat, pts, top


def hood(surface, shape, spec):
    lon, lat, pts, top = shape
    oval = lambda la, lo: math.hypot(lo / spec["face_lon"], (la - spec["face_mid"]) / spec["face_half"])
    face = lambda la, lo: oval(la, lo) < 1
    centre = pts[:-1].reshape(-1, 3).mean(0)
    for r, la in enumerate(lat):  # kéo đỉnh viền ô mặt về đúng elip cho mép tròn
        for c, lo in enumerate(lon):
            k = oval(la, lo)
            if .55 < k < 1.45 and r < len(lat) - 1:
                l2, a2 = lo / k, spec["face_mid"] + (la - spec["face_mid"]) / k
                d = np.array((math.cos(a2) * math.sin(l2), math.sin(a2), math.cos(a2) * math.cos(l2)))
                pts[r, c] = centre + d * np.linalg.norm(pts[r, c] - centre)
    grid = [[surface.add(pts[r, c], PIPING if face(la, lo) else VINYL, "hood") for c, lo in enumerate(lon)]
            for r, la in enumerate(lat)]
    pole = surface.add(top, VINYL, "hood")
    n = len(lon)
    for c in range(n):
        surface.faces.append((pole, grid[0][(c + 1) % n], grid[0][c]))
    open_face = {(r, c) for r, la in enumerate(lat) for c, lo in enumerate(lon) if face(la, lo)}
    for r in range(len(lat) - 1):
        for c in range(n):
            j = (c + 1) % n
            corners = ((r, c), (r, j), (r + 1, j), (r + 1, c))
            if sum(k in open_face for k in corners) >= 2:
                continue
            surface.faces.append(tuple(grid[a][b] for a, b in corners))
    # Vành trước trán: dải chìa ra từ mép trên ô mặt.
    edge = []
    for c, lo in enumerate(lon):
        rows = [r for r, la in enumerate(lat) if (r, c) in open_face]
        if rows:
            edge.append((c, rows[0] - 1))
    rim = [grid[r][c] for c, r in edge]
    brim = []
    for c, r in edge:
        p = surface.points[grid[r][c]]
        out = (p - pts[r].mean(0)) * (1, 0, 1)
        out /= max(np.linalg.norm(out), 1e-6)
        brim.append(surface.add(p + out * spec["brim"] + (0, -.01, 0), VINYL, "hood"))
    for k in range(len(rim) - 1):
        surface.faces.append((rim[k], rim[k + 1], brim[k + 1], brim[k]))


ARM_BONES = re.compile(r"(Arm|ForeArm|Hand)")


def transfer_weights(surface, cloud, cloud_idx, cloud_w, names, spec):
    """Chuyển trọng số từ thân sang: trung bình các điểm thân gần nhất phía trên, rồi làm mượt cho vạt rủ."""
    tree = KDTree(len(cloud))
    for i, p in enumerate(cloud):
        tree.insert(p, i)
    tree.balance()
    count = len(surface.points)
    arm = np.array([bool(ARM_BONES.search(n)) for n in names])
    dense = np.zeros((count, len(names)))
    for v, p in enumerate(surface.points):
        if surface.part[v] == "hood":
            dense[v, names.index("mixamorig:Head")] = 1
            continue
        hits = [(i, d) for _, i, d in tree.find_n(p, 48) if cloud[i][1] > p[1] - .06][:16] or \
            [(i, d) for _, i, d in tree.find_n(p, 16)]
        for i, d in hits:
            np.add.at(dense[v], cloud_idx[i], cloud_w[i] / (d + .01) ** 2)
        if p[1] > spec["arm_cut"] and dense[v, ~arm].sum() > 0:
            dense[v, arm] = 0  # vai và cổ áo bám thân, không bị tay kéo nhàu
        dense[v] /= dense[v].sum()
    neighbours = [set() for _ in range(count)]
    for face in surface.faces:
        for a in face:
            neighbours[a].update(face)
    looseness = np.array([spec["loose"](p) if part == "cape" else 0 for p, part in zip(surface.points, surface.part)])
    for _ in range(spec["smooth"]):
        avg = np.array([dense[list(n)].mean(0) if n else dense[v] for v, n in enumerate(neighbours)])
        dense = dense + (avg - dense) * looseness[:, None]
    return dense


def pokes(body_points, head_mask, axis, head_centre, cape_tree, hood_tree):
    """Điểm thân lòi ra ngoài áo: phía ngoài không còn lớp áo nhưng giữa điểm và trục lại có áo.
    Trả về (chỉ số điểm, điểm cắt trên áo, độ sâu)."""
    found = []
    for i, (p, on_head) in enumerate(zip(body_points, head_mask)):
        tree, centre = (hood_tree, head_centre) if on_head else (cape_tree, np.array((axis[0], p[1], axis[2])))
        out = p - centre
        dist = np.linalg.norm(out)
        if dist < 1e-4:
            continue
        out /= dist
        if tree.ray_cast(Vector(p), Vector(out), 1.0)[0] is not None:
            continue
        hit = tree.ray_cast(Vector(p), Vector(-out), dist)[0]
        if hit is not None and (Vector(p) - hit).length > POKE_EPS:
            found.append((i, np.array(hit), (Vector(p) - hit).length))
    return found


def pose_frames(anims, clip, count):
    return np.linspace(0, clip_length(anims, clip), count, endpoint=False)


def limit(dense):
    top = np.argsort(-dense, 1)[:, :4]
    w = np.take_along_axis(dense, top, 1)
    w[w < .01] = 0
    return top, w / w.sum(1, keepdims=True)


def fit_weights(dense, targets, surface, hood_start, names, anims, bodies, fit, rounds=2):
    """Khớp trọng số theo chuyển động: chỗ nào thân đâm qua áo thì kéo trọng số vùng áo quanh đó về xương đang đâm."""
    ibm = anims.ibm()
    cape_faces = [f for f in surface.faces if max(f) < hood_start]
    hood_faces = [tuple(v - hood_start for v in f) for f in surface.faces if min(f) >= hood_start]
    owner = []
    for n in names:  # ngón tay/chân về xương bàn tay/cẳng chân cho trọng số gọn
        side = "Left" if "Left" in n else "Right"
        owner.append(names.index(f"mixamorig:{side}Hand") if "Hand" in n else
                     names.index(f"mixamorig:{side}Leg") if ("Foot" in n or "Toe" in n) else names.index(n))
    neighbours = [set() for _ in range(hood_start)]
    for face in cape_faces:
        for v in face:
            neighbours[v].update(face)
    samples = [(b, slice(None, None, 4)) for b in bodies]
    heads = [names.index(n) for n in HEAD_BONES if n in names]
    for round_ in range(rounds):
        idx, w = limit(dense)
        rests = [unskin(points, idx, w, names, coat_mats(pose, ibm, names)) for points, pose in targets]
        push, total = np.zeros_like(dense), 0
        for clip, vehicle, count in FIT_CLIPS[fit]:
            rest = rests[0 if vehicle in (None, "bicycle") else -1]
            for body, sub in samples:
                co, bidx, bw = body["co"][sub], body["idx"][sub], body["w"][sub]
                head_mask = np.isin(bidx[:, 0], heads)
                for t in pose_frames(anims, clip, count):
                    pose = clip_pose(anims, body["rig"], clip, t, vehicle)
                    pts = skin(co, bidx, bw, names, {n: pose[n] @ body["ibm"][n] for n in names})
                    coat = skin(rest, idx, w, names, coat_mats(pose, ibm, names))
                    cape_tree = BVHTree.FromPolygons([Vector(p) for p in coat[:hood_start]], cape_faces)
                    hood_tree = BVHTree.FromPolygons([Vector(p) for p in coat[hood_start:]], hood_faces)
                    head = pose["mixamorig:Head"][:3, 3] + pose["mixamorig:Head"][:3, 1] * .055
                    found = pokes(pts, head_mask, pose["mixamorig:Neck"][:3, 3], head, cape_tree, hood_tree)
                    total += len(found)
                    if not found:
                        continue
                    tree = KDTree(hood_start)
                    for v in range(hood_start):
                        tree.insert(coat[v], v)
                    tree.balance()
                    for i, hit, depth in found:
                        if head_mask[i]:
                            continue
                        bone = owner[bidx[i, 0]]
                        for _, v, d in tree.find_range(hit, .16):
                            push[v, bone] = max(push[v, bone], (1 - d / .16) * min(1, .3 + depth / .04))
        print(f"FIT {fit} round {round_}: {total} poke samples")
        if total == 0:
            break
        share = np.clip(push.sum(1, keepdims=True), 0, .7)
        dense = dense * (1 - share) + share * push / np.maximum(push.sum(1, keepdims=True), 1e-9)
        smooth = dense.copy()
        for v in range(hood_start):  # làm mượt nhẹ để vùng được kéo không gãy nếp
            smooth[v] = .7 * dense[v] + .3 * dense[list(neighbours[v])].mean(0)
        dense = smooth
    return limit(dense)


def author(bodies, anims, names, clip, t, reference, vehicle=None):
    """Đám điểm thân của 6 preset quy về khung xương preset tham chiếu ở cùng tư thế."""
    ref = next(b for b in bodies if b["name"] == reference)
    ref_pose = clip_pose(anims, ref["rig"], clip, t, vehicle)
    clouds, idx, w = [], [], []
    for body in bodies:
        pose = clip_pose(anims, body["rig"], clip, t, vehicle)
        mats = {n: ref_pose[n] @ np.linalg.inv(pose[n]) for n in names}
        clouds.append(skin(posed(body, pose, names), body["idx"], body["w"], names, mats))
        idx.append(body["idx"])
        w.append(body["w"])
    return np.concatenate(clouds), np.concatenate(idx), np.concatenate(w), ref_pose, clouds


def drape_shape(colliders, faces, start, spec):
    """Cho thân áo (dáng rèm ban đầu) rủ theo trọng lực bằng mô phỏng vải Blender, ghim cổ, va chạm 6 thân."""
    columns, rows = start.shape[:2]
    sheet = start.transpose(1, 0, 2).reshape(-1, 3)
    quads = [(r * columns + c, r * columns + (c + 1) % columns, (r + 1) * columns + (c + 1) % columns,
              (r + 1) * columns + c) for r in range(rows - 1) for c in range(columns)]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    # Gộp 6 thân thành một vật va chạm thô để mô phỏng nhanh; độ hở áo nằm ở thickness_outer.
    offset, verts, tris_all = 0, [], []
    for points, tris in zip(colliders, faces):
        verts.append(points)
        tris_all.append(tris + offset)
        offset += len(points)
    me = bpy.data.meshes.new("Bodies")
    me.from_pydata([Vector(p) for p in to_blender(np.concatenate(verts))], [], np.concatenate(tris_all).tolist())
    ob = bpy.data.objects.new("Bodies", me)
    scene.collection.objects.link(ob)
    ob.modifiers.new("Decimate", "DECIMATE").ratio = .04
    # Áp decimate một lần; để modifier sống thì mỗi khung mô phỏng phải giảm lại ~500k đỉnh.
    low = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    ob.modifiers.clear()
    ob.data = low
    ob.modifiers.new("Collision", "COLLISION")
    ob.collision.thickness_outer = spec["ease"]
    ob.collision.cloth_friction = 8
    me = bpy.data.meshes.new("Sheet")
    me.from_pydata([Vector(p) for p in to_blender(sheet)], [], quads)
    ob = bpy.data.objects.new("Sheet", me)
    scene.collection.objects.link(ob)
    pin = ob.vertex_groups.new(name="Pin")
    pin.add(list(range(columns)), 1.0, "REPLACE")
    cloth = ob.modifiers.new("Cloth", "CLOTH")
    st = cloth.settings
    st.quality, st.mass, st.air_damping = 5, .25, 2
    st.tension_stiffness = st.compression_stiffness = 18
    st.shear_stiffness, st.bending_stiffness = 6, .8  # nhựa vinyl: ít giãn, gập mềm
    st.vertex_group_mass = "Pin"
    cloth.collision_settings.distance_min = .006
    cloth.collision_settings.collision_quality = 2
    frames = 30
    scene.frame_start, scene.frame_end = 1, frames
    cloth.point_cache.frame_end = frames
    for f in range(1, frames + 1):
        scene.frame_set(f)
    data = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
    co = np.empty(len(data.vertices) * 3)
    data.vertices.foreach_get("co", co)
    return to_gl(co.reshape(-1, 3)).reshape(rows, columns, 3).transpose(1, 0, 2)


def vehicle_points(kind):
    """Đỉnh xe trong toạ độ model avatar (glTF), để vạt trước trùm qua tay lái và ốp đầu xe."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(MODELS / "vehicles" / VEHICLE_MODELS[kind]))
    points = []
    for ob in bpy.context.scene.objects:
        if ob.type == "MESH":
            points += [ob.matrix_world @ v.co for v in ob.data.vertices]
    seat = np.array((0, GRIPS[kind][1][0], GRIPS[kind][1][1]))
    return (to_gl(np.array(points)) - seat) / PLAYER_SCALE


def smoothstep(a, b, x):
    k = min(max((x - a) / (b - a), 0), 1)
    return k * k * (3 - 2 * k)


def walk_time(anims, body):
    # Khung bước chân giữa: hai tay gần thân nhất.
    best, best_t = 9, 0
    for t in np.linspace(0, clip_length(anims, "walk"), 25, endpoint=False):
        pose = clip_pose(anims, body["rig"], "walk", t)
        swing = sum(abs(pose[f"mixamorig:{s}Hand"][2, 3] - pose["mixamorig:Hips"][2, 3]) for s in ("Left", "Right"))
        if swing < best:
            best, best_t = swing, t
    return float(best_t)


HOOD = dict(columns=26, rows=14, ease=.018, min=.118, face_lon=math.radians(62), face_mid=math.radians(-14),
            face_half=math.radians(38), brim=.05)


def fit_spec(pose, fit):
    joint = lambda n: pose[f"mixamorig:{n}"][:3, 3]
    neck, hips = joint("Neck"), joint("Hips")
    collar = neck[1] - .045
    common = dict(collar=collar, shoulder=joint("LeftArm")[1], neck=.105, window=math.radians(5),
                  centre=np.array((neck[0], hips[2] if fit == "walk" else neck[2] + .02)))
    if fit == "walk":
        def hem(th):  # dài quá gối ở trước/sau, ngắn ở hai cánh để bàn tay thò ra
            side = abs(math.sin(th)) ** 2.2
            return .47 - .04 * max(0, -math.cos(th)) * (1 - side) + side * .25
        return dict(common, columns=48, rows=17, hem=hem, ease=.03,
                    flare=lambda th: .10 + .16 * np.abs(np.sin(th)))
    def hem(th):  # giữa trước rủ qua tay lái xuống đầu xe, hai bên ngắn ngang yên, sau phủ yên
        front, back = max(0, math.cos(th)) ** 3, max(0, -math.cos(th)) ** 2
        return hips[1] - .02 - .30 * front - .10 * back
    return dict(common, columns=48, rows=18, hem=hem, ease=.035,
                flare=lambda th: .06 + .30 * np.abs(np.sin(th)) ** 2 + .18 * np.clip(-np.cos(th), 0, None) ** 2)


def build(bodies, anims, names, fit):
    """Áo một tư thế; xe trả thêm toạ độ rest của dáng xe máy làm morph RaisedHandlebar."""
    poses = [("walk", walk_time(anims, bodies[0]), None)] if fit == "walk" else \
        [("driving", 1.0, "bicycle"), ("driving", 1.0, "motorbike")]
    shapes = []
    for clip, t, vehicle in poses:
        cloud, cidx, cw, pose, clouds = author(bodies, anims, names, clip, t, "male_01", vehicle)
        spec = fit_spec(pose, fit)
        heads = {i for i, n in enumerate(names) if n in ("mixamorig:Head", "mixamorig:HeadTop_End", "mixamorig:Neck")}
        on_head = np.isin(cidx[:, 0], list(heads))
        head_mask = on_head & (cloud[:, 1] > spec["collar"] - .12)
        support = cloud[~on_head & (cloud[:, 1] < spec["collar"] + .25)]
        if vehicle:  # cụm tay lái và ốp đầu xe phía trước người lái, bỏ gương và phần dưới gấu
            bike = vehicle_points(vehicle)
            grip_top = max(pose[f"mixamorig:{s}Hand"][1, 3] for s in ("Left", "Right")) + .04
            keep = (bike[:, 1] < grip_top) & (bike[:, 1] > pose["mixamorig:Hips"][1, 3] - .25) & \
                (bike[:, 2] > pose["mixamorig:Hips"][2, 3] + .12) & (np.abs(bike[:, 0]) < .42)
            support = np.concatenate([support, bike[keep]])
        theta, cape_points = cape_shape(support, spec)
        ring = np.hypot(cape_points[:, 0, 0] - spec["centre"][0], cape_points[:, 0, 2] - spec["centre"][1]) + .006
        head = pose["mixamorig:Head"][:3, 3] + pose["mixamorig:Head"][:3, 1] * .055
        hood_points = hood_shape(cloud[head_mask], head, dict(HOOD, skirt=(spec["centre"], spec["collar"] - .012, theta, ring)))
        shapes.append((cloud, cidx, cw, pose, spec, cape_points, hood_points))
    cloud, cidx, cw, pose, spec, cape_points, hood_points = shapes[0]
    surface = Surface()
    cape(surface, cape_points, spec["centre"], split=fit == "walk")
    hood_start = len(surface.points)
    hood(surface, hood_points, HOOD)
    collar = spec["collar"]
    loose = lambda p: .55 * smoothstep(collar - .05, collar - .35, p[1]) + .1
    dense = transfer_weights(surface, cloud, cidx, cw, names,
                             dict(loose=loose, smooth=14 if fit == "walk" else 30, arm_cut=spec["shoulder"] - .1))
    for v in range(hood_start, len(surface.points)):  # đáy mũ nối cổ áo, không lắc rời theo đầu
        k = smoothstep(collar + .06, collar - .01, surface.points[v][1])
        if k > 0:
            dense[v] = 0
            dense[v, [names.index(f"mixamorig:{n}") for n in ("Head", "Neck", "Spine2")]] = (1 - k, k * .5, k * .5)
    targets = [(np.array(surface.points), pose)]
    if len(shapes) > 1:
        other = Surface()
        _, _, _, moto_pose, moto_spec, moto_cape, moto_hood = shapes[1]
        cape(other, moto_cape, moto_spec["centre"])
        hood(other, moto_hood, HOOD)
        targets.append((np.array(other.points), moto_pose))
    idx, w = fit_weights(dense, targets, surface, hood_start, names, anims, bodies, fit)
    rests = [unskin(points, idx, w, names, coat_mats(p, anims.ibm(), names)) for points, p in targets]
    return surface, rests[0], rests[1] if len(rests) > 1 else None, idx, w, hood_start


def make_object(name, surface, rest, faces, idx, w, names, rig, material, lifted=None):
    used = sorted({v for f in faces for v in f})
    remap = {v: k for k, v in enumerate(used)}
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([Vector(p) for p in to_blender(rest[used])], [], [tuple(remap[v] for v in f) for f in faces])
    mesh.update()
    for polygon in mesh.polygons:
        polygon.use_smooth = True
    colors = mesh.color_attributes.new(name="Color", type="FLOAT_COLOR", domain="POINT")
    for k, v in enumerate(used):
        colors.data[k].color = (*surface.colors[v], 1)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.parent = rig
    obj.data.materials.append(material)
    groups = {}
    for k, v in enumerate(used):
        for j, weight in zip(idx[v], w[v]):
            if weight > 0:
                groups.setdefault(names[j], obj.vertex_groups.new(name=names[j])).add([k], float(weight), "REPLACE")
    obj.modifiers.new("Armature", "ARMATURE").object = rig
    if lifted is not None:
        obj.shape_key_add(name="Basis")
        key = obj.shape_key_add(name="RaisedHandlebar")
        key.value = 0
        for k, v in enumerate(used):
            key.data[k].co = Vector(to_blender(lifted[v:v + 1])[0])
    mesh.calc_loop_triangles()
    return obj


def main():
    anims = Gltf(MODELS / "characters/anims.glb")
    names = anims.joints()
    bodies = load_bodies(names)
    built = {fit: build(bodies, anims, names, fit) for fit in ("walk", "ride")}

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(MODELS / "characters/anims.glb"))
    rig = next(o for o in bpy.context.scene.objects if o.type == "ARMATURE")
    for o in [o for o in bpy.context.scene.objects if o.type == "MESH"]:
        bpy.data.objects.remove(o)
    rig.animation_data_clear()
    for bone in rig.pose.bones:
        bone.matrix_basis.identity()
    for action in list(bpy.data.actions):
        bpy.data.actions.remove(action)
    material = bpy.data.materials.new("MAT_RaincoatVinyl")
    material.use_nodes = True
    material.use_backface_culling = False
    bsdf = next(n for n in material.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Roughness"].default_value = .42
    tint = material.node_tree.nodes.new("ShaderNodeVertexColor")
    tint.layer_name = "Color"
    material.node_tree.links.new(tint.outputs["Color"], bsdf.inputs["Base Color"])

    objects, triangles = [], {}
    for fit, title in (("walk", "RaincoatWalk"), ("ride", "RaincoatRide")):
        surface, rest, lifted, idx, w, hood_start = built[fit]
        cape_faces = [f for f in surface.faces if max(f) < hood_start]
        hood_faces = [f for f in surface.faces if min(f) >= hood_start]
        coat = make_object(title, surface, rest, cape_faces, idx, w, names, rig, material, lifted)
        cap = make_object(title + "Hood", surface, rest, hood_faces, idx, w, names, rig, material)
        objects += [coat, cap]
        triangles[fit] = sum(len(o.data.loop_triangles) for o in (coat, cap))
        assert triangles[fit] <= TRIANGLE_BUDGET, (fit, triangles[fit])

    bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "design/raincoats.blend"), compress=True)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in (rig, *objects):
        obj.select_set(True)
    destination = MODELS / "outfits/raincoats.glb"
    bpy.ops.export_scene.gltf(filepath=str(destination), use_selection=True, export_yup=True,
                              export_animations=False, export_format="GLB", export_morph_normal=False)
    print(f"RAINCOATS {destination.name}: {triangles} triangles")


if __name__ == "__main__":
    main()
