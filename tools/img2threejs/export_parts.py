"""Xuất ObjectSculptSpec (img2threejs) thành bảng khối cho game-client: [loại, ma trận 4x4 thế giới, màu].

Tái tạo đúng quy ước của generate_threejs_factory.py:
- pivot con: position + rotation Euler XYZ trong khung pivot cha, scale pivot = 1;
- lưới: hình đơn vị (box 1 m, sphere/ellipsoid r=0,5, cylinder r=0,5 h=1) nướng theo transform.scale;
- khối gắn (cylinder/cone/capsule có attachment): pivot đặt ở localStart, lưới là trụ dài |end-start|,
  bán kính baseRadius/endRadius, đặt ở trung điểm và quay trục +Y theo hướng start→end.
python export_parts.py <spec.json> <out.ts> <ExportName>
"""
import json
import math
import sys

spec_path, out_path, export_name = sys.argv[1:4]
spec = json.load(open(spec_path, encoding="utf-8"))
comps = {c["id"]: c for c in spec["componentTree"]}
recipe_rgb = lambda s: tuple(int(v) for v in s[s.index("(") + 1:s.index(")")].split(",")[:3])


def mat_mul(a, b):
    return [[sum(a[i][k] * b[k][j] for k in range(4)) for j in range(4)] for i in range(4)]


def trs(pos, rot):
    x, y, z = rot
    cx, sx, cy, sy, cz, sz = math.cos(x), math.sin(x), math.cos(y), math.sin(y), math.cos(z), math.sin(z)
    # Euler XYZ của THREE: R = Rx · Ry · Rz
    r = [[cy * cz, -cy * sz, sy],
         [cx * sz + sx * sy * cz, cx * cz - sx * sy * sz, -sx * cy],
         [sx * sz - cx * sy * cz, sx * cz + cx * sy * sz, cx * cy]]
    return [r[0] + [pos[0]], r[1] + [pos[1]], r[2] + [pos[2]], [0, 0, 0, 1]]


def scale(sx, sy, sz):
    return [[sx, 0, 0, 0], [0, sy, 0, 0], [0, 0, sz, 0], [0, 0, 0, 1]]


def quat_from_y(d):
    # ma trận quay đưa trục +Y về hướng d (như Quaternion.setFromUnitVectors)
    l = math.sqrt(sum(v * v for v in d)); d = [v / l for v in d]
    y = [0.0, 1.0, 0.0]
    c = sum(a * b for a, b in zip(y, d))
    if c < -0.999999:
        return [[1, 0, 0, 0], [0, -1, 0, 0], [0, 0, -1, 0], [0, 0, 0, 1]]
    v = [y[1] * d[2] - y[2] * d[1], y[2] * d[0] - y[0] * d[2], y[0] * d[1] - y[1] * d[0]]
    k = 1 / (1 + c)
    vx = [[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]]
    r = [[(1 if i == j else 0) + vx[i][j] + k * sum(vx[i][m] * vx[m][j] for m in range(3)) for j in range(3)] for i in range(3)]
    return [r[0] + [0], r[1] + [0], r[2] + [0], [0, 0, 0, 1]]


node_cache = {}


def node_world(cid):
    """Ma trận thế giới của pivot thành phần (đã gồm cha)."""
    if cid in node_cache:
        return node_cache[cid]
    c = comps[cid]
    t = c["transform"]
    att = c.get("attachment") if c["primitive"] in ("cylinder", "cone", "capsule") else None
    local = trs(att["localStart"] if att else t["position"], t.get("rotation", [0, 0, 0]))
    parent = c.get("parent")
    world = mat_mul(node_world(parent), local) if parent else local
    node_cache[cid] = world
    return world


rows = []
for cid, c in comps.items():
    prim = c["primitive"]
    sx, sy, sz = c["transform"]["scale"]
    att = c.get("attachment") if prim in ("cylinder", "cone", "capsule") else None
    if att:
        st, en = att["localStart"], att["localEnd"]
        d = [en[i] - st[i] for i in range(3)]
        length = math.sqrt(sum(v * v for v in d))
        mid = [v / 2 for v in d]
        m = mat_mul(trs(mid, [0, 0, 0]), quat_from_y(d))
        geo = {"kind": "cylinder", "r0": att.get("endRadius", sx / 2), "r1": att.get("baseRadius", sx / 2), "h": length}
        mesh = m
    else:
        kind = {"ellipsoid": "sphere"}.get(prim, prim)
        geo = {"kind": kind}
        mesh = scale(sx, sy, sz)
    w = mat_mul(node_world(cid), mesh)
    rgb = recipe_rgb(c["colorMaterialRecipe"]["dominantAlbedo"])
    rows.append({"id": cid, **geo, "m": [round(w[i][j], 5) for j in range(4) for i in range(4)], "c": "#%02x%02x%02x" % rgb})

with open(out_path, "w", encoding="utf-8") as f:
    f.write(f"// SINH TỰ ĐỘNG bởi export_parts.py từ ObjectSculptSpec img2threejs ({spec.get('targetName')}); đừng sửa tay — sửa spec rồi xuất lại.\n")
    f.write("// m = ma trận 4x4 thế giới (cột trước, như Matrix4.fromArray); c = màu albedo đo từ ảnh tham chiếu.\n")
    f.write(f"export const {export_name} = ")
    f.write(json.dumps(rows, ensure_ascii=False, separators=(",", ":")))
    f.write(" as const;\n")
print("exported", len(rows), "parts")
