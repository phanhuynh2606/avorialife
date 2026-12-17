from hashlib import sha256
from math import radians
from pathlib import Path

import bpy
from mathutils import Matrix, Vector, geometry
from mathutils.bvhtree import BVHTree

MODEL = Path(__file__).resolve().parents[1] / "apps/web/public/models/vehicles/lab/sedan-four.glb"
ANGLES = range(0, 69, 2)
HINGE = 0.030
TOL = 0.00005


class Mesh:
    def __init__(self, obj, angle=0):
        self.pivot = obj.matrix_world.translation
        sign = -1 if obj.name.endswith("driver") else 1
        matrix = obj.matrix_world @ Matrix.Rotation(radians(sign * angle), 4, "Z")
        self.points = [matrix @ v.co for v in obj.data.vertices]
        faces = [tuple(t.vertices) for t in obj.data.loop_triangles]
        self.tris = [tuple(self.points[i] for i in f) for f in faces]
        self.tree = BVHTree.FromPolygons(self.points, faces, all_triangles=True)


def edges(tri):
    return zip(tri, tri[1:] + tri[:1])


def contacts(door, other, pivots):
    for i, j in door.tree.overlap(other.tree):
        a, b = door.tris[i], other.tris[j]
        if all((geometry.closest_point_on_tri(h, *a) - h).length > HINGE for h in pivots):
            yield j
            continue
        for tri, target in ((a, b), (b, a)):
            for p, q in edges(tri):
                hit = geometry.intersect_ray_tri(*target, q - p, p)
                if hit is not None and (hit - q).dot(q - p) <= 1e-8 and all(
                    (hit - h).length > HINGE for h in pivots
                ):
                    yield j
                    break


def odd_hits(tree, point, direction):
    odd = False
    while True:
        hit = tree.ray_cast(point, direction)[0]
        if hit is None:
            return odd
        odd = not odd
        point = hit + direction * 0.00001


RAYS = [Vector(v).normalized() for v in ((1, .13, .21), (-1, .23, -.17), (.25, 1, .37))]


def penetration(door, shell, indices):
    # Thân hở nên đo phần thân nằm trong cửa, chia đôi cạnh dài nhất đến khi sai số đủ nhỏ.
    bounds = [(min(axis), max(axis)) for axis in zip(*door.points)]
    stack = [
        t for i, t in enumerate(shell.tris)
        if i in indices or all(lo <= x <= hi for x, (lo, hi) in zip(t[0], bounds))
    ]
    best, where = 0, None
    while stack:
        tri = stack.pop()
        p = sum(tri, Vector()) / 3
        radius = max((v - p).length for v in tri)
        d = door.tree.find_nearest(p)[3]
        if d + radius <= best + TOL or (p - door.pivot).length + radius <= HINGE:
            continue
        if d > radius or d > best:
            inside = sum(odd_hits(door.tree, p, ray) for ray in RAYS) >= 2
            if inside and d > best and (p - door.pivot).length > HINGE:
                best, where = d, p
            if not inside and radius - d <= best + TOL:
                continue
        if radius > TOL / 2:
            a, b, c = max((tri, tri[1:] + tri[:1], tri[2:] + tri[:2]),
                          key=lambda t: (t[0] - t[1]).length_squared)
            m = (a + b) / 2
            stack.extend(((a, m, c), (m, b, c)))
    return best, where


def gap(door, shell):
    # Dải mép dưới Sedan EV nằm dưới 0,31 m. Kiểm tra cả đỉnh–mặt và cạnh–cạnh.
    bottom = [t for t in door.tris if max(v.z for v in t) < .31]
    sill = [t for t in shell.tris if min(v.z for v in t) < .31]
    lower = BVHTree.FromPolygons(
        [v for t in bottom for v in t],
        [(i, i + 1, i + 2) for i in range(0, len(bottom) * 3, 3)], all_triangles=True
    )
    if lower.overlap(shell.tree):
        return 0
    distance = min(shell.tree.find_nearest(v)[3] for t in bottom for v in t)
    distance = min(distance, min(lower.find_nearest(v)[3] for t in sill for v in t))
    for t in bottom:
        for s in sill:
            for a, b in edges(t):
                for c, d in edges(s):
                    pair = geometry.intersect_line_line(a, b, c, d)
                    if pair:
                        p, q = pair
                        if (p - a).dot(p - b) <= 0 and (q - c).dot(q - d) <= 0:
                            distance = min(distance, (p - q).length)
    return distance


def sweep(name, shell):
    poses = {a: Mesh(bpy.data.objects[name], a) for a in ANGLES}
    closed = poses[0]
    tip = max(range(len(closed.points)), key=lambda i: closed.points[i].y)
    assert all((poses[a].points[tip].x - closed.points[tip].x) * closed.pivot.x > 0
               for a in ANGLES if a), name
    angles = []
    peak, depth, location = "-", 0, "-"
    for a, door in poses.items():
        hits = set(contacts(door, shell, [door.pivot]))
        if hits:
            angles.append(a)
            d, p = penetration(door, shell, hits)
            if d > depth:
                peak, depth = a, d
                location = f"({p.x:.5f},{p.z:.5f},{-p.y:.5f})"
    first = angles[0] if angles else "-"
    print(f"{name:20} {first!s:>5} {peak!s:>5} {depth*1000:8.2f} {gap(closed, shell)*1000:8.3f} {location} {span(angles)}")
    return poses


def span(angles):
    if not angles:
        return "-"
    if angles == list(range(angles[0], angles[-1] + 1, ANGLES.step)):
        return f"{angles[0]}..{angles[-1]}"
    return str(angles)


bpy.ops.wm.read_factory_settings(use_empty=True)
digest = sha256(MODEL.read_bytes()).hexdigest()
bpy.ops.import_scene.gltf(filepath=str(MODEL))
body = Mesh(bpy.data.objects["Object_2"])
print("sedan-four.glb SHA256", digest)
print(f"0..68 deg / 2 deg | pivot {HINGE*1000:g} mm | depth tol {TOL*1000:g} mm | gap at 0 deg")
print("door                 first  peak depth_mm   gap_mm three.js (x,y,z) m          shell_deg")
for side in ("driver", "passenger"):
    front = sweep("door_" + side, body)
    rear = sweep("door_rear_" + side, body)
    for label, pairs in (
        ("front/0", ((a, 0) for a in ANGLES)),
        ("0/rear", ((0, a) for a in ANGLES)),
        ("front=rear", ((a, a) for a in ANGLES)),
    ):
        pivots = [front[0].pivot, rear[0].pivot]
        angles = [max(a, b) for a, b in pairs
                  if next(contacts(front[a], rear[b], pivots), None) is not None]
        print(side, label, "contact deg", span(angles))
assert digest == sha256(MODEL.read_bytes()).hexdigest()
