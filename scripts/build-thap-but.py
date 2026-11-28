"""Build Tháp Bút and Đài Nghiên with Blender 5.3, in metres.

blender -b --factory-startup --python-exit-code 1 --python scripts/build-thap-but.py
"""
import json
import math
import random
import struct
import tempfile
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

ROOT = Path(__file__).resolve().parent.parent
BLEND = ROOT.parent / "model_game/hoan-kiem-landmarks/thap_but.blend"
PREVIEW = ROOT / "design/landmarks/thap_but_preview.png"
GLB = ROOT / "apps/web/public/models/city/thap_but.glb"
GATE_X = 8.5
TEXTURE_SIZE = 256
TAU = math.tau
RNG = random.Random(1865)


def stone_noise(period, seed):
    grid = np.random.default_rng(seed).random((period, period))
    t = np.arange(TEXTURE_SIZE) * period / TEXTURE_SIZE
    a = t.astype(int)
    b = (a + 1) % period
    f = t - a
    f = f * f * (3 - 2 * f)
    low = grid[np.ix_(a, a)] * (1 - f) + grid[np.ix_(a, b)] * f
    high = grid[np.ix_(b, a)] * (1 - f) + grid[np.ix_(b, b)] * f
    return low * (1 - f[:, None]) + high * f[:, None]


def packed_image(name, rgb, colorspace, temp):
    img = bpy.data.images.new(name, TEXTURE_SIZE, TEXTURE_SIZE, alpha=False)
    img.colorspace_settings.name = colorspace
    pixels = np.ones((TEXTURE_SIZE, TEXTURE_SIZE, 4), dtype=np.float32)
    pixels[:, :, :3] = np.clip(rgb, 0, 1)
    path = temp / (name + ".png")
    img.filepath_raw = str(path)
    img.file_format = "PNG"
    img.pixels.foreach_set(pixels.ravel())
    img.save()
    img.pack()
    img.colorspace_settings.name = colorspace
    assert img.packed_file is not None and img.packed_file.size > 0, name
    img.filepath_raw = "//" + path.name
    path.unlink()
    return img


def material(name, color, roughness=0.84, metallic=0):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1)
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metallic
    return mat, shader


def make_materials(temp):
    clouds = stone_noise(5, 61)
    mottling = stone_noise(17, 73)
    grit = stone_noise(89, 8)
    damp = stone_noise(8, 19)
    patina = np.clip((clouds * 0.7 + mottling * 0.3 - 0.52) * 2.7, 0, 0.6)
    pitting = np.clip((grit - 0.63) * 2.8, 0, 1)
    height = 0.34 * mottling + 0.26 * grit - 0.17 * pitting
    dx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 2.5
    dy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 2.5
    normal = np.stack((-dx, -dy, np.ones_like(dx)), axis=-1)
    normal /= np.linalg.norm(normal, axis=-1, keepdims=True)
    nmap = packed_image("Stone microtexture", normal * 0.5 + 0.5, "Non-Color", temp)
    rough = 0.78 + patina * 0.12 + grit * 0.095
    rmap = packed_image("Stone roughness", rough[:, :, None], "Non-Color", temp)

    def pbr(name, rgb, normal_strength):
        mat, shader = material(name, tuple(rgb.mean(axis=(0, 1)) ** 2.2))
        tree = mat.node_tree
        for image, socket in ((packed_image(name, rgb, "sRGB", temp), "Base Color"),
                              (rmap, "Roughness"), (nmap, "Normal")):
            tex = tree.nodes.new("ShaderNodeTexImage")
            tex.image = image
            output = tex.outputs["Color"]
            if socket == "Normal":
                node = tree.nodes.new("ShaderNodeNormalMap")
                node.inputs["Strength"].default_value = normal_strength
                tree.links.new(output, node.inputs["Color"])
                output = node.outputs["Normal"]
            tree.links.new(output, shader.inputs[socket])
        return mat

    flecks = (mottling - 0.5) * 0.14 + (grit - 0.5) * 0.10 - pitting * 0.045
    weather = np.clip((damp - 0.59) * 2.2, 0, 0.48)
    mats = {}
    for key, name, palette, strength in (
        ("stone", "Weathered honey limestone", (0.60, 0.55, 0.45), 0.42),
        ("trim", "Dressed sandstone", (0.69, 0.61, 0.47), 0.34),
        ("rock", "Fractured grey limestone", (0.46, 0.45, 0.39), 0.66),
        ("slab", "Grey-green inkstone", (0.47, 0.50, 0.45), 0.5),
        ("moss", "Moss and lichen", (0.35, 0.44, 0.18), 0.72),
    ):
        rgb = np.asarray(palette) + flecks[:, :, None]
        rgb -= patina[:, :, None] * np.array((0.16, 0.14, 0.11))
        rgb = rgb * (1 - weather[:, :, None]) + np.array((0.34, 0.38, 0.20)) * weather[:, :, None]
        mats[key] = pbr(name, rgb, strength)
    mats["leaf"], _ = material("Fern fronds", (0.096, 0.16, 0.023))
    mats["letter"], _ = material("Lettering · umber mineral pigment", (0.135, 0.079, 0.030))
    mats["ink"], _ = material("Ink and incised stone", (0.045, 0.050, 0.042), 0.71)
    mats["metal"], _ = material("Patinated bronze housings", (0.075, 0.061, 0.033), 0.55, 0.68)
    mats["lamp"], shader = material("Warm heritage uplights", (0.85, 0.41, 0.12), 0.31)
    shader.inputs["Emission Color"].default_value = (1.0, 0.48, 0.14, 1)
    shader.inputs["Emission Strength"].default_value = 1.4
    return mats


class MeshBatch:
    """One indexed mesh per material, with continuous metre-scale UVs on each face."""

    def __init__(self):
        self.vertices = []
        self.faces = []
        self.smooth = []
        self.uvs = []

    def add(self, vertices, faces, smooth=False, uvs=None):
        start = len(self.vertices)
        self.vertices.extend(vertices)
        self.faces.extend(tuple(start + i for i in f) for f in faces)
        self.smooth.extend([smooth] * len(faces))
        self.uvs.extend(uvs if uvs is not None else [None] * len(vertices))

    def finish(self, material_data, collection):
        mesh = bpy.data.meshes.new(material_data.name)
        mesh.from_pydata(self.vertices, [], self.faces)
        mesh.update()
        uv = mesh.uv_layers.new(name="Surface UV")
        for poly, smooth in zip(mesh.polygons, self.smooth, strict=True):
            poly.use_smooth = smooth
            axis = max(range(3), key=lambda i: abs(poly.normal[i]))
            u, v = ((1, 2), (0, 2), (0, 1))[axis]
            sign = 1 if poly.normal[axis] >= 0 else -1
            for loop in poly.loop_indices:
                i = mesh.loops[loop].vertex_index
                if self.uvs[i] is not None:
                    uv.data[loop].uv = self.uvs[i]
                    continue
                point = mesh.vertices[i].co
                orientation = -sign if axis == 1 else sign
                uv.data[loop].uv = (point[u] * 0.69 * orientation + axis * 0.231, point[v] * 0.69)
        obj = bpy.data.objects.new(material_data.name, mesh)
        collection.objects.link(obj)
        mesh.materials.append(material_data)
        return obj


def bridge(lower, upper):
    return [(lower[i], lower[(i + 1) % len(lower)], upper[(i + 1) % len(lower)], upper[i])
            for i in range(len(lower))]


def shell(batch, rings, smooth=False, caps=True, uvs=None):
    n = len(rings[0])
    indices = [tuple(range(i * n, (i + 1) * n)) for i in range(len(rings))]
    faces = [f for low, high in zip(indices, indices[1:]) for f in bridge(low, high)]
    if caps:
        faces.extend((indices[0][::-1], indices[-1]))
    batch.add([p for ring in rings for p in ring], faces, smooth, uvs)


def molding(batch, x, y, profile, depth=1, chamfer=0.038):
    rings = []
    for z, width in profile:
        a, b = width / 2, width * depth / 2
        c = min(chamfer, a * 0.25, b * 0.25)
        corners = [(-a + c, -b), (a - c, -b), (a, -b + c), (a, b - c),
                   (a - c, b), (-a + c, b), (-a, b - c), (-a, -b + c)]
        rings.append([(x + u, y + v, z) for u, v in corners])
    shell(batch, rings)


def block(batch, x, y, z, w, d, h):
    bevel = min(w, d, h) * 0.14
    molding(batch, x, y, [(z, w - bevel * 2), (z + bevel, w),
                          (z + h - bevel, w), (z + h, w - bevel * 2)], d / w, min(0.05, bevel))


def lathe(batch, center, profile, sides=32, flutes=0):
    x, y = center
    rings = []
    for z, radius, twist in profile:
        ring = []
        for i in range(sides):
            a = TAU * i / sides
            r = radius * (1 - 0.14 * (0.5 + 0.5 * math.cos(flutes * a + twist))) if flutes else radius
            ring.append((x + r * math.cos(a), y + r * math.sin(a), z))
        rings.append(ring)
    shell(batch, rings, smooth=True)


def ellipsoid(batch, center, radii, sides=14, rows=8, shape=None, transform=None):
    cx, cy, cz = center
    rings = []
    for j in range(rows + 1):
        phi = -math.pi / 2 + (math.pi - 0.0002) * j / rows + 0.0001
        ring = []
        for i in range(sides):
            a = TAU * i / sides
            p = (math.cos(a) * math.cos(phi), math.sin(a) * math.cos(phi), math.sin(phi))
            factor = shape(p) if shape else 1
            pos = (cx + p[0] * radii[0] * factor, cy + p[1] * radii[1] * factor,
                   cz + p[2] * radii[2] * factor)
            ring.append(transform(*pos) if transform else pos)
        rings.append(ring)
    shell(batch, rings, smooth=True)


def strand(batch, points, radius):
    rings = []
    for i, point in enumerate(map(Vector, points)):
        tangent = (Vector(points[min(i + 1, len(points) - 1)]) - Vector(points[max(i - 1, 0)])).normalized()
        side = tangent.cross(Vector((0, 0, 1))).normalized()
        if side.length < 0.01:
            side = Vector((1, 0, 0))
        up = tangent.cross(side)
        r = radius * (0.42 if i in (0, len(points) - 1) else 1)
        rings.append([tuple(point + r * (math.cos(TAU * k / 6) * side + math.sin(TAU * k / 6) * up))
                      for k in range(6)])
    shell(batch, rings, smooth=True)


def fern(batch, x, y, z, scale):
    for i in range(7):
        a = TAU * i / 7 + RNG.uniform(-0.35, 0.35)
        reach = scale * RNG.uniform(0.64, 1.08)
        u, v = math.cos(a), math.sin(a)
        vertices = []
        for j in range(5):
            t = j / 4
            r = reach * t ** 1.6
            lift = reach * (1.65 * t - 0.79 * t * t)
            width = reach * (math.sin(math.pi * t) * 0.15 + 0.003)
            for side in (-1, 0, 1):
                vertices.append((x + r * u - side * width * v, y + r * v + side * width * u,
                                 z + lift - abs(side) * width * 0.35))
        batch.add(vertices, [(j * 3 + i, (j + 1) * 3 + i, (j + 1) * 3 + i + 1, j * 3 + i + 1)
                             for i in range(2) for j in range(4)], True)


def moss_patch(batch, x, y, z, w, d, height):
    outline = []
    for k in range(9):
        a = TAU * k / 9
        r = RNG.uniform(0.72, 1.14)
        outline.append((x + w * r * math.cos(a), y + d * r * math.sin(a), z))
    batch.add(outline + [(x, y, z + height)], [(k, (k + 1) % 9, 9) for k in range(9)], True)


def mound(batches):
    for layer, count, radius, height, size in ((0, 18, 2.16, 0.64, 0.72), (1, 11, 1.62, 0.96, 0.76),
                                               (2, 6, 0.86, 1.07, 0.69)):
        for i in range(count):
            a = TAU * (i + layer * 0.38) / count + RNG.uniform(-0.13, 0.13)
            r = radius * RNG.uniform(0.91, 1.08)
            x, y = r * math.cos(a), r * math.sin(a)
            w, d = size * RNG.uniform(0.74, 1.18), size * RNG.uniform(0.73, 1.18)
            z = height * RNG.uniform(0.82, 1.10)
            bottom = 0 if layer == 0 else RNG.uniform(0.18, 0.27)
            n = RNG.choice((6, 7, 8))
            corners = [RNG.uniform(0.76, 1.23) for _ in range(n)]
            angles = [a + TAU * k / n + RNG.uniform(-0.12, 0.12) for k in range(n)]
            rings = []
            for h, scale, shift in ((bottom, 0.75, 0), (bottom + (z - bottom) * 0.37, 1, 0),
                                     (z - 0.12, 0.76, -0.09), (z, 0.47, -0.15)):
                rings.append([(x + w * scale * rr * math.cos(t) + shift * math.cos(a),
                               y + d * scale * rr * math.sin(t) + shift * math.sin(a),
                               h + (RNG.uniform(-0.045, 0.045) if h > bottom else 0))
                              for t, rr in zip(angles, corners, strict=True)])
            shell(batches["rock"], rings)
            if RNG.random() < 0.78:
                cap = [(u, v, h + 0.018) for u, v, h in rings[-1]]
                shoulder = [(u * 0.44 + p * 0.56, v * 0.44 + q * 0.56, h * 0.44 + t * 0.56 + 0.018)
                            for (u, v, h), (p, q, t) in zip(rings[-1], rings[-2], strict=True)]
                batches["moss"].add(shoulder + cap, bridge(tuple(range(n)), tuple(range(n, n * 2))) +
                                    [tuple(range(n, n * 2))], True)
            if layer < 2 and RNG.random() < 0.61:
                fern(batches["leaf"], x - 0.10 * math.cos(a), y - 0.10 * math.sin(a), z - 0.022,
                     RNG.uniform(0.22, 0.44))


def relief(batch, font, glyph, center, width, rotation):
    curve = bpy.data.curves.new(glyph, "FONT")
    curve.font = font
    curve.body = glyph
    curve.resolution_u = 2
    obj = bpy.data.objects.new(glyph, curve)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.update()
    mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    assert len(mesh.vertices) > 12, glyph
    lo, hi = [tuple(fn(v.co[i] for v in mesh.vertices) for i in (0, 1)) for fn in (min, max)]
    scale = width / max(hi[0] - lo[0], hi[1] - lo[1])
    mid = tuple((a + b) / 2 for a, b in zip(lo, hi, strict=True))
    x, y, z = center
    right = Vector((math.cos(rotation), math.sin(rotation), 0))
    normal = Vector((math.sin(rotation), -math.cos(rotation), 0))
    vertices = [tuple(Vector((x, y, z)) + right * ((v.co.x - mid[0]) * scale) +
                      Vector((0, 0, (v.co.y - mid[1]) * scale))) for v in mesh.vertices]
    # Keep the glyph outlines as raised stone inlay without extruding triangulation edges.
    mesh.calc_loop_triangles()
    faces = []
    edge_use = {}
    canonical = {}
    indices = []
    for pos in vertices:
        key = tuple(round(c, 6) for c in pos)
        indices.append(canonical.setdefault(key, len(canonical)))
    for t in mesh.loop_triangles:
        face = tuple(indices[i] for i in t.vertices)
        if len(set(face)) < 3:
            continue
        faces.append(face)
        for a, b in zip(face, face[1:] + face[:1], strict=True):
            key = (min(a, b), max(a, b))
            edge_use[key] = None if key in edge_use else (a, b)
    vertices = list(canonical)
    n = len(vertices)
    faces.extend((b, a, a + n, b + n) for edge in edge_use.values() if edge for a, b in (edge,))
    verts = [tuple(Vector(v) + normal * 0.020) for v in vertices]
    batch.add(verts + vertices, faces)
    bpy.data.meshes.remove(mesh)
    bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.curves.remove(curve)


def tower(b, font):
    mound(b)
    molding(b["rock"], 0, 0, [(0.87, 2.68), (0.94, 2.78), (1.04, 2.78), (1.09, 2.66)])
    molding(b["trim"], 0, 0, [(1.07, 2.62), (1.12, 2.66), (1.27, 2.57), (1.32, 2.39)])
    z = 1.30
    for tier, (w, height) in enumerate(zip((2.20, 1.98, 1.75, 1.48, 1.20), (2.03, 1.82, 1.66, 1.52, 1.41), strict=True)):
        top = w * 0.92
        for face in range(4):
            angle = face * math.pi / 2
            n = Vector((math.sin(angle), -math.cos(angle), 0))
            u = Vector((math.cos(angle), math.sin(angle), 0))

            def outline(z0, z1, w0, w1, inset=0):
                return [tuple(u * a + n * ((w + (top - w) * t) / 2 - inset) +
                              Vector((0, 0, z + height * t)))
                        for a, t in ((-w0, z0), (w0, z0), (w1, z1), (-w1, z1))]

            outer = outline(0, 1, w / 2, top / 2)
            surround = outline(0.19, 0.83, w * 0.349, w * 0.327, -0.018)
            lip = outline(0.232, 0.793, w * 0.316, w * 0.298, -0.026)
            cavity = outline(0.26, 0.765, w * 0.289, w * 0.272, 0.050)
            b["stone"].add(outer + surround, bridge((0, 1, 2, 3), (4, 5, 6, 7)))
            b["trim"].add(surround + lip + cavity, bridge((0, 1, 2, 3), (4, 5, 6, 7)) +
                          bridge((4, 5, 6, 7), (8, 9, 10, 11)))
            b["stone"].add(cavity, [(0, 1, 2, 3)])
            depth = (w + (top - w) * 0.511) / 2 - 0.053
            c = n * depth + Vector((0, 0, z + height * 0.511))
            if face == 0 and 1 <= tier <= 3:
                relief(b["letter"], font, "天青寫"[tier - 1], c, min(w * 0.46, height * 0.41), angle)
            else:
                for mirror in (-1, 1):
                    points = []
                    for k in range(13):
                        t = k / 12
                        a = 0.45 + t * math.pi * 1.61
                        r = w * (0.112 - 0.083 * t)
                        points.append(tuple(c + u * (mirror * (w * 0.087 + math.cos(a) * r)) +
                                            n * 0.017 + Vector((0, 0, mirror * math.sin(a) * r))))
                    strand(b["trim"], points, w * 0.019)
        z += height
        molding(b["stone"], 0, 0, [(z - 0.018, top), (z + 0.042, w + 0.19),
                                             (z + 0.087, w + 0.31)])
        molding(b["trim"], 0, 0, [(z + 0.064, w + 0.29), (z + 0.105, w + 0.44),
                                (z + 0.195, w + 0.42), (z + 0.224, w + 0.36)])
        for i in range(11 - tier):
            a = RNG.uniform(-w * 0.48, w * 0.48)
            side = RNG.randrange(4)
            edge = (w + 0.36) / 2
            x, y = ((a, -edge + 0.067), (edge - 0.067, a), (a, edge - 0.067), (-edge + 0.067, a))[side]
            moss_patch(b["moss"], x, y, z + 0.226, 0.09, 0.062, RNG.uniform(0.013, 0.035))
        z += 0.224
    molding(b["stone"], 0, 0, [(z, 0.95), (z + 0.04, 0.90), (10.98, 0.74), (11.01, 0.64)])
    lathe(b["trim"], (0, 0), [(10.98, 0.325, 0), (11.04, 0.375, 0), (11.10, 0.389, 0),
                             (11.18, 0.353, 0), (11.22, 0.30, 0)])
    tip = []
    for i in range(27):
        t = i / 26
        radius = 0.29 * (1 - t) ** 1.8 + 0.55 * math.sin(math.pi * t ** 0.83) * (1 - t) ** 0.6
        tip.append((11.20 + 2.20 * t, max(0.004, radius), t * 2.6))
    lathe(b["stone"], (0, 0), tip, 64, 8)


def toad(b, cy, angle):
    def local(u, v, z):
        return GATE_X - u * math.cos(angle) + v * math.sin(angle), cy - u * math.sin(angle) - v * math.cos(angle), z
    for center, radii in (((0.0, 0, 4.91), (0.60, 0.59, 0.43)),
                          ((0.38, 0, 4.96), (0.36, 0.49, 0.29)),
                          ((0.48, 0, 4.82), (0.25, 0.38, 0.18))):
        ellipsoid(b["stone"], center, radii, 18, 8, transform=local)
    for side in (-1, 1):
        for center, radii in (((-0.02, side * 0.43, 4.78), (0.40, 0.21, 0.23)),
                              ((0.36, side * 0.35, 4.73), (0.20, 0.135, 0.17)),
                              ((0.52, side * 0.36, 4.63), (0.18, 0.17, 0.077)),
                              ((0.43, side * 0.30, 5.12), (0.22, 0.20, 0.16))):
            ellipsoid(b["stone"], center, radii, 12, 7, transform=local)
        ellipsoid(b["trim"], (0.605, side * 0.32, 5.133), (0.070, 0.128, 0.083), 12, 6, transform=local)
        ellipsoid(b["ink"], (0.665, side * 0.32, 5.14), (0.016, 0.072, 0.026), 10, 5, transform=local)
        ellipsoid(b["ink"], (0.689, side * 0.103, 5.016), (0.018, 0.026, 0.020), 9, 5, transform=local)
        for toe in range(3):
            ellipsoid(b["trim"], (0.636 - toe * 0.013, side * (0.245 + toe * 0.080), 4.593),
                      (0.092, 0.044, 0.045), 9, 5, transform=local)
        for k in range(6):
            u, v = RNG.uniform(-0.40, -0.085), RNG.uniform(0.25, 0.43)
            surface = 4.91 + 0.43 * math.sqrt(1 - (u / 0.60) ** 2 - (v / 0.59) ** 2)
            r = RNG.uniform(0.025, 0.054)
            ellipsoid(b["trim"], (u, side * v, surface), (r, r, r * 0.47), 6, 3, transform=local)
    lip = [(0.735 - 0.25 * t * t, t * 0.43, 4.90 + 0.084 * t * t)
           for t in np.linspace(-1, 1, 15)]
    strand(b["ink"], [local(*p) for p in lip], 0.019)
    strand(b["trim"], [local(u - 0.006, v, z + 0.031) for u, v, z in lip], 0.024)


def inkstone(b):
    # Ring correspondence builds a continuous depression with its dark floor below the shoulder.
    n = 64
    well_y = 0.52
    rings = []
    for kind, radius, z in (("outer", 0.67, 5.21), ("outer", 0.91, 5.35), ("outer", 1, 5.60),
                            ("outer", 0.99, 5.78), ("outer", 0.91, 5.89), ("well", 1.17, 5.91),
                            ("well", 1.02, 5.87), ("well", 0.95, 5.78), ("well", 0.77, 5.62),
                            ("well", 0.51, 5.57), ("well", 0.07, 5.56)):
        ring = []
        for i in range(n):
            a = TAU * i / n
            c, s = math.cos(a), math.sin(a)
            if kind == "outer":
                peach = 1 + 0.06 * c + 0.043 * math.sin(3 * a) + 0.019 * math.cos(7 * a)
                lobes = 2.19 * c + 0.20 * max(c, 0) ** 9 + 0.33 * max(-c, 0) ** 15
                y = well_y * (1 - radius) + radius * lobes * peach
                x = radius * 0.99 * s * peach * (0.96 - 0.14 * c)
                h = z + (0.043 * c + 0.032 * math.sin(4 * a)) * radius
            else:
                x, y, h = 0.51 * radius * s, well_y + 0.78 * radius * c, z
            ring.append((GATE_X + x, y, h))
        rings.append(ring[::-1])
    # Lay the curved profile flat so stone grain stays continuous across the shoulder.
    seam = (2.68, 2.43, 2.16, 1.96, 1.78, 0.96, 0.83, 0.72)
    uvs = [(0.53 * r * math.sin(a), r * math.cos(a)) for r in seam
           for a in (TAU * i / n for i in reversed(range(n)))]
    shell(b["slab"], rings[:8], True, False, uvs)
    b["slab"].add(rings[0], [tuple(range(n - 1, -1, -1))])
    shell(b["ink"], rings[7:], True, False)
    b["ink"].add(rings[-1], [tuple(range(n))], True)


def gate(b, font):
    front = GATE_X - 0.704
    for side in (-1, 1):
        y = side * 2.1
        block(b["rock"], GATE_X, y, 0, 1.53, 1.20, 0.24)
        block(b["trim"], GATE_X, y, 0.19, 1.43, 1.14, 0.22)
        block(b["stone"], GATE_X, y, 0.38, 1.37, 1.04, 2.81)
        block(b["trim"], GATE_X, y, 2.91, 1.46, 1.12, 0.22)
        for x, rotation, couplets in (
                (front, -math.pi / 2, ("潑島墨痕湖水滿", "擎天筆勢石峰高")),
                (2 * GATE_X - front, math.pi / 2, ("濠梁信樂子非魚", "夜月或過仙是鶴"))):
            block(b["trim"], x, y, 0.59, 0.128, 0.83, 2.25)
            block(b["rock"], x + (0.065 if x > GATE_X else -0.065), y, 0.70, 0.045, 0.63, 2.03)
            for i, glyph in enumerate(couplets[side == 1]):
                relief(b["letter"], font, glyph, (x + (0.088 if x > GATE_X else -0.088), y, 2.56 - i * 0.274),
                       0.222, rotation)
        for k in range(3):
            fern(b["leaf"], GATE_X + RNG.uniform(-0.69, 0.69), side * RNG.uniform(2.58, 2.72),
                 0.018, RNG.uniform(0.18, 0.28))

    for i in range(17):
        a = math.pi * (i + 0.027) / 17
        c = math.pi * (i + 0.973) / 17
        ring = [(1.53 * math.cos(t), 3.03 + 1.04 * math.sin(t)) for t in (a, (a + c) / 2, c)]
        outer = [(2.10 * math.cos(t), 4.20) for t in (c, (a + c) / 2, a)]
        shell(b["trim" if i % 4 == 0 else "stone"], [
            [(GATE_X + x, y, z) for y, z in reversed(ring + outer)] for x in (-0.695, 0.695)])
    intrados = [(1.55 * math.cos(i * math.pi / 34), 3.03 + 1.054 * math.sin(i * math.pi / 34))
                for i in range(35)]
    spandrel = intrados + [(-1.56, 4.19), (1.56, 4.19)]
    shell(b["rock"], [[(GATE_X + x, y, z) for y, z in reversed(spandrel)] for x in (-0.53, 0.53)])
    block(b["rock"], GATE_X, 0, 4.12, 1.53, 4.56, 0.18)
    block(b["trim"], GATE_X, 0, 4.25, 1.72, 4.93, 0.24)
    block(b["stone"], GATE_X, 0, 4.46, 1.58, 4.66, 0.11)
    for y in (-2.09, 2.09):
        for x in (GATE_X - 0.83, GATE_X + 0.83):
            block(b["trim"], x, y, 4.16, 0.13, 0.46, 0.43)
            block(b["stone"], x + math.copysign(0.07, x - GATE_X), y, 4.23, 0.05, 0.31, 0.30)
    for i in (-1, 0, 1):
        toad(b, 1.40 * i, -0.20 * i)
    inkstone(b)
    for i in range(10):
        x = GATE_X + RNG.choice((-1, 1)) * RNG.uniform(0.69, 0.76)
        moss_patch(b["moss"], x, RNG.uniform(-2.1, 2.1), 4.576, 0.075, 0.16, 0.025)


def fixtures(b):
    for x, y, z in ((-1.65, -1.33, 0.79), (1.61, -1.40, 0.72),
                    (GATE_X - 0.86, -2.19, 0.0), (GATE_X - 0.86, 2.18, 0.0)):
        lathe(b["metal"], (x, y), [(z, 0.083, 0), (z + 0.03, 0.143, 0), (z + 0.10, 0.124, 0)], 12)
        lathe(b["lamp"], (x, y), [(z + 0.095, 0.101, 0), (z + 0.106, 0.102, 0)], 12)

def studio_preview(scene, temp):
    studio = bpy.data.collections.new("Preview studio")
    scene.collection.children.link(studio)
    bpy.ops.mesh.primitive_plane_add(size=180, location=(0, 0, -0.008))
    plane = bpy.context.object
    scene.collection.objects.unlink(plane)
    studio.objects.link(plane)
    plane.name = "Preview floor"
    plane.data.materials.append(material("Studio warm slate", (0.134, 0.155, 0.154), 0.91)[0])

    world = bpy.data.worlds.new("Studio sky")
    world.node_tree.nodes.get("Background").inputs[0].default_value = (0.65, 0.76, 0.93, 1)
    world.node_tree.nodes.get("Background").inputs[1].default_value = 0.31
    scene.world = world

    for name, position, power, color, angle in (
        ("Warm afternoon key", (-10, -12, 21), 2.35, (1.0, 0.88, 0.75), 0.115),
        ("Cool open-sky fill", (6, 13, 14), 1.02, (0.73, 0.85, 1.0), 0.34),
    ):
        data = bpy.data.lights.new(name, "SUN")
        data.energy, data.color, data.angle = power, color, angle
        obj = bpy.data.objects.new(name, data)
        studio.objects.link(obj)
        obj.rotation_euler = Vector((-position[0], -position[1], -position[2])).to_track_quat("-Z", "Y").to_euler()

    cam = bpy.data.objects.new("Review camera", bpy.data.cameras.new("Review camera"))
    cam.data.type = "ORTHO"
    studio.objects.link(cam)
    scene.camera = cam
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 24
    scene.cycles.use_denoising = True
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 8
    scene.render.resolution_x = 876
    scene.render.resolution_y = 752
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.exposure = 0.29

    views = (
        ("Approach", (-7, -27, 12.9), (3.25, 0, 6.60), 17.4),
        ("Gate approach", (4.62, -2.23, 4.99), (8.49, 0, 3.02), 8.3),
        ("Reverse", (16.2, 25.2, 12.7), (3.42, 0, 6.40), 17.9),
        ("Inkslab above", (4.34, 1.59, 7.92), (8.45, 0, 4.79), 5.9),
    )
    tiles = []
    for name, pos, target, scale in views:
        cam.location = pos
        cam.data.ortho_scale = scale
        cam.rotation_euler = (Vector(target) - cam.location).to_track_quat("-Z", "Y").to_euler()
        path = temp / (name + ".png")
        scene.render.filepath = str(path)
        bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(str(path))
        w, h = img.size
        pixels = np.empty(w * h * 4, dtype=np.float32)
        img.pixels.foreach_get(pixels)
        tiles.append(pixels.reshape(h, w, 4))
        bpy.data.images.remove(img)

    gutter = 5
    grid = np.empty((2 * h + gutter, 2 * w + gutter, 4), dtype=np.float32)
    grid[:] = (0.12, 0.14, 0.14, 1)
    grid[h + gutter:, :w], grid[h + gutter:, w + gutter:] = tiles[:2]
    grid[:h, :w], grid[:h, w + gutter:] = tiles[2:]
    out = bpy.data.images.new("Review contact sheet", grid.shape[1], grid.shape[0], alpha=False)
    out.pixels.foreach_set(grid.ravel())
    out.filepath_raw = str(PREVIEW)
    out.file_format = "PNG"
    out.save()
    bpy.data.images.remove(out)
    _, pos, target, cam.data.ortho_scale = views[0]
    cam.location = pos
    cam.rotation_euler = (Vector(target) - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = "//"


def verify_passage(objects):
    def blocked(dx, z):
        return any(obj.ray_cast(Vector((GATE_X + dx, -1.7, z)), Vector((0, 1, 0)), distance=3.4)[0]
                   for obj in objects)

    assert all(not blocked(dx, z) for dx in (-1.47, 0, 1.47) for z in (0.08, 1.75, 2.96))
    assert not blocked(0, 4.02)
    assert blocked(-2.1, 1.75) and blocked(2.1, 1.75) and blocked(0, 4.30)


def verify_glb(path):
    with path.open("rb") as file:
        assert file.read(4) == b"glTF"
        file.seek(12)
        size, kind = struct.unpack("<I4s", file.read(8))
        assert kind == b"JSON"
        doc = json.loads(file.read(size))
        _binary_size, kind = struct.unpack("<I4s", file.read(8))
        assert kind == b"BIN\0"
        binary_start = file.tell()
        for img in doc["images"]:
            assert img["mimeType"] == "image/webp", img
            view = doc["bufferViews"][img["bufferView"]]
            file.seek(binary_start + view.get("byteOffset", 0))
            header = file.read(30)
            assert header[:4] == b"RIFF" and header[8:12] == b"WEBP"
            if header[12:16] == b"VP8X":
                dimensions = tuple(1 + int.from_bytes(header[i:i + 3], "little") for i in (24, 27))
            elif header[12:16] == b"VP8L":
                bits = int.from_bytes(header[21:25], "little")
                dimensions = (1 + (bits & 0x3FFF), 1 + ((bits >> 14) & 0x3FFF))
            else:
                assert header[12:16] == b"VP8 " and header[23:26] == b"\x9d\x01\x2a"
                dimensions = tuple(i & 0x3FFF for i in struct.unpack("<HH", header[26:30]))
            assert dimensions == (TEXTURE_SIZE, TEXTURE_SIZE), dimensions
    used = doc["extensionsUsed"]
    assert "EXT_meshopt_compression" in used and "EXT_texture_webp" in used
    assert "KHR_draco_mesh_compression" not in used
    assert any(max(mat.get("emissiveFactor", [0])) > 0 for mat in doc["materials"])
    assert all(not any(key in n for key in ("matrix", "translation", "rotation", "scale")) for n in doc["nodes"])
    meshes = doc["meshes"]
    primitives = [p for mesh in meshes for p in mesh["primitives"]]
    accessors = doc["accessors"]
    assert all(p.get("mode", 4) == 4 for p in primitives)
    assert all("EXT_meshopt_compression" in doc["bufferViews"][a["bufferView"]].get("extensions", {})
               for a in accessors)
    triangles = sum(accessors[p["indices"]]["count"] // 3 for p in primitives)
    position = [accessors[p["attributes"]["POSITION"]] for p in primitives]
    low = tuple(round(min(a["min"][i] for a in position), 3) for i in range(3))
    high = tuple(round(max(a["max"][i] for a in position), 3) for i in range(3))
    # Count actual attribute storage plus decoded RGBA8 textures with a complete mip chain.
    component_size = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4}
    lanes = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}
    mesh_bytes = sum(a["count"] * component_size[a["componentType"]] * lanes[a["type"]] for a in accessors)
    texture_bytes = len(doc["textures"]) * sum((TEXTURE_SIZE >> i) ** 2 * 4 for i in range(9))
    assert 0 < len(meshes) <= 12 and 0 < triangles <= 45000
    assert low[1] == 0 and high[1] == 13.4 and 11.0 < high[0] < 12.0
    assert mesh_bytes + texture_bytes <= 8_000_000
    print(f"THAP_BUT: {len(meshes)} meshes, {triangles:,} triangles, {len(doc['images'])} WebP images",
          f"bounds {low} to {high} m, {mesh_bytes + texture_bytes:,} GPU bytes, {path.stat().st_size:,} GLB bytes",
          sep="\n", flush=True)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 0
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1
    asset = bpy.data.collections.new("Tháp Bút · Đài Nghiên")
    scene.collection.children.link(asset)
    for path in (BLEND, GLB, PREVIEW):
        path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="thap-but-") as folder:
        temp = Path(folder)
        mats = make_materials(temp)
        b = {key: MeshBatch() for key in mats}
        font = bpy.data.fonts.load("C:/Windows/Fonts/msjhbd.ttc")
        tower(b, font)
        gate(b, font)
        fixtures(b)
        bpy.data.fonts.remove(font)
        # Xoay cụm cổng Đài Nghiên +90° quanh (GATE_X, 0) để 2 trụ nằm dọc trục X (khớp THAP_BUT_OBSTACLES & lối đi cầu Thê Húc theo trục Z)
        for batch in b.values():
            for i, (vx, vy, vz) in enumerate(batch.vertices):
                if vx > 4.0:
                    batch.vertices[i] = (GATE_X - vy, vx - GATE_X, vz)
        objects = [batch.finish(mats[key], asset) for key, batch in b.items()]
        bpy.context.view_layer.update()
        verify_passage(objects)
        for obj in objects:
            obj.select_set(True)
        for image in bpy.data.images:
            if image.size[:] == (TEXTURE_SIZE, TEXTURE_SIZE):
                assert image.packed_file is not None, image.name
        bpy.ops.export_scene.gltf(
            filepath=str(GLB), use_selection=True, export_format="GLB", export_yup=True,
            export_apply=True, export_meshopt_compression_enable=True,
            export_meshopt_extension="EXT_meshopt_compression", export_draco_mesh_compression_enable=False,
            export_image_format="WEBP", export_image_quality=78,
        )
        verify_glb(GLB)
        studio_preview(scene, temp)
        bpy.ops.wm.save_as_mainfile(filepath=str(BLEND), compress=True)


if __name__ == "__main__":
    main()


