"""Blender -b --factory-startup --python-exit-code 1 -P scripts/check-car-doors.py -- car.glb [...]"""
import sys
from math import radians
from pathlib import Path

import bpy
from mathutils import Matrix, Vector, geometry
from mathutils.bvhtree import BVHTree

ANGLES = range(0, 61, 2)
BODY_NAMES = {"Body", "Object_2", "Cube_0", "Wheel_H_Car Color_0",
              "SUV Body_Body_0", "SUV Body_Glass_0", "SUV Body_Optics_0"}
HINGE = 0.030
TOL = 0.00005


class Mesh:
    def __init__(self, objects, angle=0):
        self.pivot = objects[0].matrix_world.translation
        self.points = []
        self.faces = []
        for obj in objects:
            matrix = obj.matrix_world @ Matrix.Rotation(radians(angle), 4, "Z")
            offset = len(self.points)
            self.points.extend(matrix @ v.co for v in obj.data.vertices)
            self.faces.extend(tuple(offset + i for i in t.vertices) for t in obj.data.loop_triangles)
        self.tris = [tuple(self.points[i] for i in f) for f in self.faces]
        self.tree = BVHTree.FromPolygons(self.points, self.faces, all_triangles=True)


def edges(tri):
    return zip(tri, tri[1:] + tri[:1])


def contacts(door, other):
    for i, j in door.tree.overlap(other.tree):
        a, b = door.tris[i], other.tris[j]
        if (geometry.closest_point_on_tri(door.pivot, *a) - door.pivot).length > HINGE:
            yield j
            continue
        for tri, target in ((a, b), (b, a)):
            for p, q in edges(tri):
                hit = geometry.intersect_ray_tri(*target, q - p, p)
                if hit is not None and (hit - q).dot(q - p) <= 1e-8 and (hit - door.pivot).length > HINGE:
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


def penetration(door, shell, indices, best):
    # Estimate shell depth inside the door by ray parity, as in check-sedan-doors.py.
    bounds = [(min(axis), max(axis)) for axis in zip(*door.points)]
    stack = [
        t for i, t in enumerate(shell.tris)
        if i in indices or all(lo <= x <= hi for x, (lo, hi) in zip(t[0], bounds))
    ]
    while stack:
        tri = stack.pop()
        p = sum(tri, Vector()) / 3
        radius = max((v - p).length for v in tri)
        d = door.tree.find_nearest(p)[3]
        if d + radius <= best + TOL or (p - door.pivot).length + radius <= HINGE:
            continue
        if d > radius or d > best:
            inside = sum(odd_hits(door.tree, p, ray) and odd_hits(door.tree, p, -ray)
                         for ray in RAYS) >= 2
            if inside and d > best and (p - door.pivot).length > HINGE:
                best = d
            if not inside and radius - d <= best + TOL:
                continue
        if radius > TOL / 2:
            a, b, c = max((tri, tri[1:] + tri[:1], tri[2:] + tri[:2]),
                          key=lambda t: (t[0] - t[1]).length_squared)
            m = (a + b) / 2
            stack.extend(((a, m, c), (m, b, c)))
    return best


def gap(door, shell):
    if door.tree.overlap(shell.tree):
        return 0
    distance = min(target.tree.find_nearest(v)[3]
                   for source, target in ((door, shell), (shell, door)) for v in source.points)
    # Expand the BVH by the vertex-face bound to include closer edge pairs.
    near = BVHTree.FromPolygons(door.points, door.faces, all_triangles=True, epsilon=distance)
    for i, j in near.overlap(shell.tree):
        for a, b in edges(door.tris[i]):
            for c, d in edges(shell.tris[j]):
                pair = geometry.intersect_line_line(a, b, c, d)
                if pair:
                    p, q = pair
                    if (p - a).dot(p - b) <= 0 and (q - c).dot(q - d) <= 0:
                        distance = min(distance, (p - q).length)
    return distance


def sweep(path, shell, side, sign, angles):
    obj = bpy.data.objects["door_" + side]
    closed = Mesh([obj])
    tip = max(range(len(closed.points)), key=lambda i: closed.points[i].y)
    assert closed.pivot.x * sign < 0, obj.name
    first, peak, depth = "-", "-", 0
    for angle in reversed(angles):
        door = Mesh([obj], sign * angle) if angle else closed
        if angle:
            assert (door.points[tip].x - closed.points[tip].x) * sign < 0, obj.name
        hits = set(contacts(door, shell))
        if hits:
            first = angle
            d = penetration(door, shell, hits, depth)
            if d > depth:
                peak, depth = angle, d
    print(f"| {path.stem} | {side} | {angles[0]}-{angles[-1]} | {first} | {peak} | "
          f"{depth*1000:.2f} | {gap(closed, shell)*1000:.3f} | {len(closed.tris)} | {len(shell.tris)} |",
          flush=True)


if "--" not in sys.argv or sys.argv[-1] == "--":
    raise ValueError(__doc__)
print("| car | side | deg | first | peak | depth_mm | gap_mm | door_tri | body_tri |")
for arg in sys.argv[sys.argv.index("--") + 1:]:
    path = Path(arg).resolve(strict=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(path))
    bodies = [obj for obj in bpy.context.scene.objects if obj.name in BODY_NAMES]
    if not bodies:
        raise ValueError(f"No body mesh in {path}")
    shell = Mesh(bodies)
    sweep(path, shell, "driver", -1, ANGLES)
    sweep(path, shell, "passenger", 1, ANGLES)
    if "door_rear_driver" in bpy.data.objects:
        sweep(path, shell, "rear_driver", -1, ANGLES)
        sweep(path, shell, "rear_passenger", 1, ANGLES)
    if path.stem == "classic":
        sweep(path, shell, "driver", -1, [*range(62, 85, 2), 85])
