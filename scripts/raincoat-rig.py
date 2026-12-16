"""Đọc glTF, giải IK và mô phỏng các tư thế của PresetAvatar cho hai script áo mưa."""

import json
import math
import re
import struct
import subprocess
from pathlib import Path

import bpy
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
MODELS = ROOT / "apps/web/public/models"
MESHOPT = Path(__file__).with_name("city-glb-meshopt.mjs")
BODIES = [
    "characters/male_01.glb",
    "characters/male_02.glb",
    "characters/female_01.glb",
    "characters/female_02.glb",
    "outfits/male_01_aodai.glb",
    "outfits/female_01_aodai.glb",
]
# Giống PresetAvatar: bỏ kênh ngón tay và offset bàn chân của clip dùng chung.
DROPPED = re.compile(r"Hand(Thumb|Index|Middle|Ring|Pinky)|(Toe_End|ToeBase|Foot)\.(translation|scale)$")
COMPONENTS = {"SCALAR": 1, "VEC3": 3, "VEC4": 4, "MAT4": 16}
PLAYER_SCALE = 1.6 / 1.7
# Tay nắm và chỗ ngồi theo toạ độ xe (vehicles.tsx GRIPS, VEHICLE_RIDER), quy về toạ độ model chưa co.
GRIPS = {
    "bicycle": ((0.185, 0.831, 0.115), (-0.02, -0.14)),
    "ebike": ((0.277, 0.978, 0.293), (-0.10, -0.16)),
    "motorbike": ((0.36, 1.076, 0.21), (-0.02, -0.17)),
}
# Ngả thân như RiderRig khi lái xe hai bánh (radian quanh trục X cục bộ).
LEAN = {"Spine": 0.25, "Spine1": 0.22, "Spine2": 0.18, "Head": -0.34}


class Gltf:
    def __init__(self, path):
        data = Path(path).read_bytes()
        size = struct.unpack_from("<I", data, 12)[0]
        self.json = json.loads(data[20 : 20 + size])
        self.bin = data[28 + size :]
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
            at = self.view(
                sp["indices"]["bufferView"],
                sp["indices"].get("byteOffset", 0),
                sp["indices"]["componentType"],
                sp["count"],
            ).astype(int)
            values = self.view(
                sp["values"]["bufferView"], sp["values"].get("byteOffset", 0), acc["componentType"], sp["count"] * n
            )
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
        return {
            i: [
                np.array(n.get(k, d), float)
                for k, d in (("translation", (0, 0, 0)), ("rotation", (0, 0, 0, 1)), ("scale", (1, 1, 1)))
            ]
            for i, n in enumerate(self.nodes)
        }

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
    m[:3, :3] = (
        np.array(
            [
                [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
            ]
        )
        * s
    )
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
    return np.array(
        (
            aw * bx + ax * bw + ay * bz - az * by,
            aw * by - ax * bz + ay * bw + az * bx,
            aw * bz + ax * by - ay * bx + az * bw,
            aw * bw - ax * bx - ay * by - az * bz,
        )
    )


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
    lat = min(max(np.linalg.norm(span), 0.01), (lab + lbc) * 0.96)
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
        bodies.append(
            {"name": Path(rel).stem, "rig": rig, "ibm": rig.ibm(), "co": co, "idx": idx, "w": w, "faces": faces}
        )
    return bodies


def posed(body, pose, names):
    return skin(body["co"], body["idx"], body["w"], names, {n: pose[n] @ body["ibm"][n] for n in names})


def coat_mats(pose, anims_ibm, names):
    # Áo dùng nghịch đảo bind của chính nó (rig anims) nên bám xương preset theo vị trí tương đối.
    return {n: pose[n] @ anims_ibm[n] for n in names}


def meshopt(operation, source, target):
    subprocess.run(["node", str(MESHOPT), operation, str(source), str(target)], check=True)
