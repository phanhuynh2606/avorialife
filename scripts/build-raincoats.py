"""python scripts/build-raincoats.py — dựng theo bind pose của hai thân tủ đồ, Y lên, Z trước."""

import json
from math import cos, sin, pi
from pathlib import Path
import struct
import subprocess
import tempfile

import numpy as np

models = Path("apps/web/public/models")
target = models / "outfits/raincoats.glb"
doc = dict(
    asset={"version": "2.0"},
    scene=0,
    scenes=[{"nodes": []}],
    nodes=[],
    meshes=[],
    skins=[],
    accessors=[],
    bufferViews=[],
    materials=[
        dict(
            name="Nylon", doubleSided=True, pbrMetallicRoughness=dict(metallicFactor=0, roughnessFactor=0.39)
        )
    ],
)
blob = bytearray()
teal, trim, dark, pearl = (6, 111, 125), (104, 224, 199), (3, 62, 82), (241, 235, 189)
names = ["Hips", "Spine", "Spine1", "Spine2", "Head"] + [
    side + bone for side in ("Left", "Right") for bone in ("Arm", "ForeArm", "Hand", "Leg", "Foot")
]


def add(values, kind="VEC3", dtype="<f4", bounds=False):
    a = np.asarray(values, dtype=dtype)
    n = len(doc["bufferViews"])
    doc["bufferViews"].append(
        dict(buffer=0, byteOffset=len(blob), byteLength=a.nbytes, target=34963 if kind == "SCALAR" else 34962)
    )
    blob.extend(a.tobytes())
    blob.extend(bytes(-len(blob) % 4))
    acc = dict(
        bufferView=n, count=len(a), type=kind, componentType={"<f4": 5126, "u1": 5121, "<u2": 5123}[dtype]
    )
    if bounds:
        acc.update(min=a.min(0).tolist(), max=a.max(0).tolist())
    doc["accessors"].append(acc)
    return n


def rig(sex):
    raw = (models / "characters/wardrobe" / sex / "base.glb").read_bytes()
    end = 20 + int.from_bytes(raw[12:16], "little")
    g = json.loads(raw[20:end])
    skin = g["skins"][0]
    a = g["accessors"][skin["inverseBindMatrices"]]
    offset = g["bufferViews"][a["bufferView"]]["byteOffset"] + end + 8
    matrices = np.frombuffer(raw, "<f4", count=16 * a["count"], offset=offset).reshape(-1, 16)
    order = [g["nodes"][i]["name"].split(":")[-1] for i in skin["joints"]]
    bind = matrices[[order.index(n) for n in names]]
    ibm = add(bind, "MAT4")
    del doc["bufferViews"][ibm]["target"]
    doc["skins"].append(dict(joints=list(range(len(names))), inverseBindMatrices=ibm))
    return {n: np.linalg.inv(m.reshape(4, 4).T)[:3, 3] for n, m in zip(names, bind)}


class Cloth:
    def __init__(self):
        self.points, self.colors, self.bones, self.weights, self.faces, self.moves = [], [], [], [], [], []

    def vertex(self, p, color, joint, move=(0, 0, 0)):
        self.points.append(p)
        self.colors.append((*color, 255))
        a, b, w = (joint, joint, 0) if isinstance(joint, str) else joint
        self.bones.append([names.index(a), names.index(b), 0, 0])
        u = round(w * 255)
        self.weights.append([255 - u, u, 0, 0])
        self.moves.append(move)
        return len(self.points) - 1

    def strip(self, rows, closed=True, reverse=False):
        for a, b in zip(rows, rows[1:]):
            for j in range(len(a) if closed else len(a) - 1):
                k = (j + 1) % len(a)
                for f in [(a[j], a[k], b[k]), (a[j], b[k], b[j])]:
                    self.faces.append(f[::-1] if reverse else f)

    def export(self, name, walk=False):
        p = np.round(self.points, 5)
        faces = np.array(self.faces)
        a, b, c = p[faces].transpose(1, 0, 2)
        normal = np.zeros_like(p)
        for i in range(3):
            np.add.at(normal, faces[:, i], np.cross(b - a, c - a))
        normal /= np.maximum(1e-12, np.linalg.norm(normal, axis=1)[:, None])
        attrs = dict(
            POSITION=add(p, bounds=True),
            NORMAL=add(normal),
            COLOR_0=add(self.colors, "VEC4", "u1"),
            JOINTS_0=add(self.bones, "VEC4", "u1"),
            WEIGHTS_0=add(self.weights, "VEC4", "u1"),
        )
        for key in ("COLOR_0", "WEIGHTS_0"):
            doc["accessors"][attrs[key]]["normalized"] = True
        prim = dict(attributes=attrs, material=0, indices=add(faces.flatten(), "SCALAR", "<u2"))
        if walk:
            v = np.array(self.moves)
            prim["targets"] = [
                dict(POSITION=add(np.where((v[:, 2:] * sign) > 0, v, 0), bounds=True)) for sign in (1, -1)
            ]
        doc["nodes"].append(dict(name=name, skin=len(doc["skins"]) - 1, mesh=len(doc["meshes"])))
        doc["meshes"].append(dict(name=name, primitives=[prim]))
        print(name, len(faces))
        return len(faces)


def hood(j):
    s = Cloth()
    origin = j["Head"]
    # Viền chạy từ gáy qua hai má, vành nhô ra phía trên chân tóc.
    rows = []
    for y, x, z, gap in [
        (-0.078, 0.126, 0.136, 0.0),
        (-0.024, 0.169, 0.168, 0.36),
        (0.045, 0.212, 0.231, 0.8),
        (0.146, 0.218, 0.238, 0.96),
        (0.239, 0.21, 0.228, 0.91),
        (0.294, 0.196, 0.221, 0.71),
        (0.335, 0.166, 0.21, 0),
        (0.366, 0.13, 0.145, 0),
        (0.393, 0.077, 0.08, 0),
        (0.401, 0.003, 0.003, 0),
    ]:
        row = []
        for i in range(33):
            a = gap + (2 * pi - 2 * gap) * i / 32
            row.append(
                s.vertex(origin + [x * sin(a), y, 0.009 + z * cos(a)], trim if i in (0, 32) else teal, "Head")
            )
        rows.append(row)
    s.strip(rows, False)
    brim = []
    for u in (0, 0.75, 1):
        brim.append(
            [
                s.vertex(
                    origin
                    + [
                        0.159 * t,
                        0.334 - 0.049 * t * t - 0.012 * u,
                        0.145 - 0.085 * t * t + u * (0.139 - 0.055 * t * t),
                    ],
                    teal if u < 1 else trim,
                    "Head",
                )
                for t in np.linspace(-1, 1, 21)
            ]
        )
    s.strip(brim, False, True)
    return s


def sleeves(s, j):
    for sign, side in [(1, "Left"), (-1, "Right")]:
        arm, fore, hand = [side + n for n in ("Arm", "ForeArm", "Hand")]
        rows = []
        for t, r in [
            (-0.24, 0.022),
            (-0.15, 0.076),
            (0, 0.094),
            (0.19, 0.095),
            (0.35, 0.096),
            (0.53, 0.093),
            (0.71, 0.09),
            (0.93, 0.084),
            (1.09, 0.081),
            (1.32, 0.075),
            (1.65, 0.068),
            (1.76, 0.068),
            (1.8, 0.069),
            (1.91, 0.058),
            (2.02, 0.059),
            (2.04, 0.045),
        ]:
            a, b, k = (arm, fore, t) if t < 1 else (fore, hand, t - 1)
            p = j[a] + (j[b] - j[a]) * k
            u = j[hand] - j[arm]
            u /= np.linalg.norm(u)
            v = np.cross(u, [0, 0, 1])
            v /= np.linalg.norm(v)
            w = np.cross(u, v)
            joint = (
                ("Spine2", arm, max(0.12, min(1, 0.68 + t * 1.8)))
                if t < 0.5
                else (arm, fore, min(1, max(0, (t - 0.68) * 1.65)))
            )
            row = []
            for i in range(18):
                angle = 2 * pi * i / 18
                radial = r + 0.003 * sin(6 * angle + t * 3)
                row.append(
                    s.vertex(
                        p + radial * (v * cos(angle) + w * sin(angle)),
                        trim if 1.75 < t < 1.81 else dark if t > 1.9 else teal,
                        joint,
                    )
                )
            rows.append(row)
        s.strip(rows)


def coat(j, ride, female):
    s = Cloth()
    sleeves(s, j)
    chest = j["Spine2"][1]
    # Tà đi bộ nở riêng phía trước và sau theo độ vung gối, không kéo nửa còn lại qua chân.
    levels = [
        (0.475, 0.276, 0.214),
        (0.487, 0.275, 0.212),
        (0.499, 0.274, 0.212),
        (0.522, 0.277, 0.216),
        (0.605, 0.273, 0.208),
        (0.72, 0.25, 0.198),
        (0.82, 0.222, 0.174),
        (0.906, 0.211, 0.162),
    ]
    if ride:
        levels = [
            (0.54, 0.36, 0.33),
            (0.555, 0.358, 0.33),
            (0.568, 0.357, 0.328),
            (0.68, 0.35, 0.307),
            (0.81, 0.335, 0.274),
            (0.93, 0.312, 0.22),
            (1.01, 0.269, 0.19),
        ]
    levels += [
        (1.047, 0.208, 0.166),
        (chest - 0.035, 0.214, 0.181),
        (chest + 0.017, 0.237, 0.175),
        (chest + 0.064, 0.232, 0.164),
        (j["Head"][1] - 0.052, 0.201, 0.151),
        (j["Head"][1] - 0.045, 0.144, 0.136),
        (j["Head"][1] - 0.026, 0.114, 0.118),
        (j["Head"][1] - 0.009, 0.076, 0.082),
        (j["Head"][1], 0.042, 0.046),
    ]
    rows = []
    for h, (y, rx, rz) in enumerate(levels):
        row = []
        if female and y > 1.04:
            rx *= 0.94
        joint = "Hips"
        for a, b in zip(names[:3], names[1:4]):
            if y >= j[a][1]:
                joint = (a, b, min(1, (y - j[a][1]) / (j[b][1] - j[a][1])))
        center = np.interp(y, [j[n][1] for n in names[:5]], [j[n][2] for n in names[:5]]) + 0.012
        if h >= len(levels) - 3:
            joint = ("Spine2", "Head", [0.4, 0.72, 1][h - len(levels) + 3])
        for i in range(40):
            a = (i + 0.5) * pi / 20 if i not in (0, 39) else (0.079 if i == 0 else -0.079)
            fold = (0.011 + 0.019 * max(0, 1 - y)) * sin(10 * a + 1.5 * y) * sin(3 * a)
            x = (rx + fold) * sin(a)
            z = (rz + fold) * cos(a)
            height = y
            # Vai dốc dần ra tay, nếu các vòng nằm ngang thì ngực thành cái thùng vuông.
            drop = {5: 0.046, 6: 0.04, 7: 0.02, 4: 0.004}.get(len(levels) - h, 0)
            height -= drop * sin(a) ** 2
            if y < 1.04:
                z *= 1 + 0.42 * sin(a) ** 2
                if ride:
                    front = max(0, cos(a) * 1.5)
                    f = min(1, front) * min(1, (1.05 - y) * 5)
                    z += f * (0.365 if y < 0.83 else 0.243 if y < 0.95 else 0.095)
                    height += f * (0.288 if y < 0.7 else 0.23 if y < 0.83 else 0.095)
                    if y < 0.7:
                        height -= (0.69 - y) * f
                    height -= 0.11 * f * sin(a) ** 2
                    z -= 0.12 * f * sin(a) ** 2
            move = (0, 0, 0)
            if not ride and y < 0.92:
                factor = min(1, (0.92 - y) * 2.65) * min(1, abs(cos(a)) * 2.5)
                move = (
                    0,
                    0.084 * factor if z > 0 else 0.157 * factor,
                    (0.355 if z > 0 else 0.392) * factor * np.sign(cos(a)),
                )
            color = (
                trim
                if h == 1 or h == len(levels) - 1
                else dark if i in (0, 39) or h == 0 else teal
            )
            row.append(s.vertex((x, height, center + z), color, joint, move))
        rows.append(row)
        if h in (len(levels) - 10, len(levels) - 9, len(levels) - 8, len(levels) - 6, len(levels) - 4) and (
            not ride or y >= 1.04
        ):
            button = []
            for depth, radius in [(0, 0.011), (0.009, 0.011), (0.012, 0.003)]:
                button.append(
                    [
                        s.vertex((radius * cos(a), y + radius * sin(a), center + rz + depth), pearl, joint)
                        for a in np.arange(8) * pi / 4
                    ]
                )
            s.strip(button)
    s.strip(rows)
    return s


for n in names:
    doc["nodes"].append(dict(name="mixamorig:" + n))
for sex, suffix in [("nam", ""), ("nu", "Nu")]:
    j = rig(sex)
    cap = hood(j).export("RaincoatHood" + suffix)
    for ride in (False, True):
        count = coat(j, ride, sex == "nu").export(
            ("RaincoatRide" if ride else "RaincoatWalk") + suffix, not ride
        )
        assert count + cap < 6000
doc["scenes"][0]["nodes"] = list(range(len(doc["nodes"])))
doc["buffers"] = [dict(byteLength=len(blob))]
header = json.dumps(doc, separators=(",", ":")).encode()
header += b" " * (-len(header) % 4)
with tempfile.TemporaryDirectory() as tmp:
    path = Path(tmp) / "coat.glb"
    path.write_bytes(
        struct.pack("<4sIII4s", b"glTF", 2, 28 + len(header) + len(blob), len(header), b"JSON")
        + header
        + struct.pack("<I4s", len(blob), b"BIN\0")
        + blob
    )
    packed = Path(tmp) / "packed.glb"
    subprocess.run(["node", "scripts/city-glb-meshopt.mjs", "encode", path, packed], check=True)
    print(packed.stat().st_size)
    assert packed.stat().st_size < 250000
    target.write_bytes(packed.read_bytes())
