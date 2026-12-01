"""Build the island gate at the end of Cầu Thê Húc, with +Z facing the bridge in glTF.

Heritage record and reference photos
https://dsvh.gov.vn/di-tich-lich-su-va-danh-lam-thang-canh-ho-hoan-kiem-va-den-ngoc-son-2978
https://nongnghiepmoitruong.vn/tri-thuc-nong-dan/dac-nguyet-lau-hay-dai-nguyet-lau-d335803.html
"""

import argparse
import json
import math
import struct
import sys
from collections import defaultdict
from pathlib import Path

import bpy
from mathutils import Vector


OUTPUT = Path(__file__).resolve().parents[1] / "apps/web/public/models/city/dac_nguyet_lau.glb"
TAU = math.tau
PALETTE = {
    "stone": (0.35, 0.39, 0.40),
    "carved stone": (0.60, 0.64, 0.62),
    "dark stone": (0.19, 0.22, 0.21),
    "tile": (0.27, 0.16, 0.11),
    "worn tile": (0.39, 0.25, 0.17),
    "wood": (0.15, 0.080, 0.049),
    "ceramic": (0.25, 0.52, 0.53),
    "blue glaze": (0.071, 0.27, 0.42),
    "jade glaze": (0.10, 0.34, 0.24),
    "gilt": (0.81, 0.53, 0.18),
    "lacquer": (0.49, 0.069, 0.053),
    "ink": (0.046, 0.044, 0.040),
}
parts = defaultdict(lambda: ([], []))


def add(material, points, faces):
    vertices, polygons = parts[material]
    start = len(vertices)
    vertices.extend((x, -depth, height) for x, depth, height in points)
    polygons.extend(tuple(start + i for i in face) for face in faces)


def solid(material, profile, back, front):
    count = len(profile)
    layers = [(x, depth, z) for depth in (front, back) for x, z in profile]
    sides = [(i, i + count, (i + 1) % count + count, (i + 1) % count) for i in range(count)]
    add(material, layers, [tuple(range(count)), tuple(reversed(range(count, 2 * count))), *sides])


def block(material, x0, x1, z0, z1, back, front):
    solid(material, [(x0, z0), (x1, z0), (x1, z1), (x0, z1)], back, front)


def oval(material, x, z, rx, rz, depth, segments=16):
    profile = [(x + rx * math.cos(a), z + rz * math.sin(a))
               for a in (TAU * i / segments for i in range(segments))]
    solid(material, profile, depth - .014, depth)


def stroke(material, points, radius, sides=5):
    vertices = []
    for i, p in enumerate(points):
        tangent = (Vector(points[min(i + 1, len(points) - 1)]) - Vector(points[max(i - 1, 0)])).normalized()
        axis = Vector((0, 1, 0))
        if abs(tangent.dot(axis)) > .94:
            axis = Vector((0, 0, 1))
        cross = tangent.cross(axis).normalized()
        other = tangent.cross(cross)
        for k in range(sides):
            a = TAU * k / sides
            vertices.append(Vector(p) + radius * (math.cos(a) * cross + math.sin(a) * other))
    faces = [(i * sides + k, i * sides + (k + 1) % sides,
              (i + 1) * sides + (k + 1) % sides, (i + 1) * sides + k)
             for i in range(len(points) - 1) for k in range(sides)]
    add(material, vertices, faces)


def scroll(material, x, depth, z, radius, outward, width=.046):
    points = []
    for i in range(15):
        t = i / 14
        a = -1.07 + t * TAU * 1.12
        r = radius * (1 - .83 * t)
        points.append((x + outward * r * math.cos(a), depth, z + r * math.sin(a)))
    stroke(material, points, width, sides=4)


def roof(center, half_width, half_depth, eave, rise, upturn, curved_tips=True):
    corners = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
    ridge = half_width * .57

    def point(side, u, t):
        a, b = corners[side], corners[(side + 1) % 4]
        x = a[0] + (b[0] - a[0]) * u
        depth = a[1] + (b[1] - a[1]) * u
        tip = min(abs(x), abs(depth)) ** 4
        return (center + x * (half_width * (1 - t) + ridge * t),
                depth * (half_depth * (1 - t) + .11 * t),
                eave + rise * t ** 1.36 + tip * upturn * (1 - t) ** 2)

    bays, rows = (18, 9) if curved_tips else (10, 5)
    for side in range(4):
        for j in range(rows):
            for i in range(bays):
                a, b = i / bays, (i + 1) / bays
                c, d = j / rows, (j + 1) / rows
                tile = "worn tile" if (i * 7 + j * 11 + side * 3) % 9 < 2 else "tile"
                add(tile, [point(side, a, c), point(side, a, d),
                           point(side, b, d), point(side, b, c)], [(0, 1, 2, 3)])
        outer = [point(side, i / bays, 0) for i in range(bays + 1)]
        for a, b in zip(outer, outer[1:]):
            for material, top, bottom in [("carved stone", .025, -.045), ("wood", -.045, -.15)]:
                add(material, [(x, depth, z + height) for (x, depth, z), height in
                               ((a, top), (b, top), (b, bottom), (a, bottom))], [(0, 1, 2, 3)])
    stroke("carved stone", [(center - ridge, 0, eave + rise),
                            (center + ridge, 0, eave + rise)], .076)
    if curved_tips:
        for x, depth in corners:
            scroll("carved stone", center + x * (half_width - .22), depth * (half_depth - .06),
                   eave + upturn + .27, .29, x, .065)
        for sign in (-1, 1):
            scroll("carved stone", center + sign * ridge * .84, 0,
                   eave + rise + .11, .20, sign, .06)


def gate_body():
    half, top, spring, rise = 1.17, 3.56, 2.24, .48
    for left, right in [(-2.56, -half), (half, 2.56)]:
        block("stone", left, right, 0, top, -1.02, 1.02)
    arch = [(half * math.cos(math.pi * i / 24), spring + rise * math.sin(math.pi * i / 24))
            for i in range(25)]
    for (x0, z0), (x1, z1) in zip(arch, arch[1:]):
        solid("stone", [(x1, z1), (x0, z0), (x0, top), (x1, top)], -1.02, 1.02)
    for side in (-1, 1):
        depth = side * 1.03
        stroke("dark stone", [(half, depth, .04), *[(x, depth, z) for x, z in arch],
                              (-half, depth, .04)], .046)
        stroke("gilt", [(-1.28, depth, .07), (-1.28, depth, 2.84),
                        (1.28, depth, 2.84), (1.28, depth, .07)], .015)
    for z, height, projection in [(3.05, .07, .06), (3.17, .11, .16), (3.54, .12, .22)]:
        block("carved stone", -2.69, 2.69, z, z + height, -1.05 - projection, 1.05 + projection)
    for x in (-1.64, -.82, 0, .82, 1.64):
        oval("carved stone", x, 3.41, .25, .10, 1.096, segments=8)
        oval("dark stone", x, 3.41, .17, .058, 1.108, segments=8)
        block("carved stone", x - .08, x + .08, 3.39, 3.43, 1.106, 1.126)
    for side in (-1, 1):
        x = side * 2.48
        block("stone", x - .33, x + .33, .11, 4.99, .73, 1.39)
        for z, width, height in [(0, .90, .17), (.17, .80, .14), (.37, .71, .10),
                                 (2.77, .77, .12), (3.53, .91, .16), (4.81, .89, .13),
                                 (4.94, .68, .13), (5.07, .53, .13)]:
            block("carved stone", x - width / 2, x + width / 2, z, z + height, .69, 1.45)
        for z in (.60, 2.64, 4.29):
            block("dark stone", x - .25, x + .25, z - .23, z + .23, 1.388, 1.414)
            block("ceramic", x - .18, x + .18, z - .16, z + .16, 1.411, 1.433)
            scroll("blue glaze", x, 1.44, z, .107, side, .022)
        oval("lacquer", x, 5.35, .25, .19, 1.18, segments=12)


def moon_wall():
    center, radius = 4.36, .57
    half_width, half_height = 1.92, .72
    corners = [math.atan2(z, x) % TAU for x in (-half_width, half_width)
               for z in (-half_height, half_height)]
    angles = sorted([TAU * i / 40 for i in range(40)] + corners)
    inner, outer = [], []
    for a in angles:
        x, z = math.cos(a), math.sin(a)
        scale = 1 / max(abs(x) / half_width, abs(z) / half_height)
        inner.append((x * radius, center + z * radius))
        outer.append((x * scale, center + z * scale))
    for i in range(len(angles)):
        j = (i + 1) % len(angles)
        solid("ceramic", [inner[i], outer[i], outer[j], inner[j]], -.72, .88)
    stroke("carved stone", [(x, .91, z) for x, z in inner + inner[:1]], .057, sides=6)
    for sign in (-1, 1):
        # Mirrored blue-and-gold dragon reliefs curve away from the circular aperture.
        line = [(sign * x, .94, z) for x, z in
                [(.77, 4.18), (.90, 4.32), (1.14, 4.40), (1.32, 4.63), (1.22, 4.84), (1.43, 4.95)]]
        stroke("blue glaze", line, .095)
        stroke("carved stone", [(x, d + .058, z + .066) for x, d, z in line], .025)
        oval("gilt", sign * .85, 4.24, .14, .11, 1.045, segments=12)
        oval("ink", sign * .825, 4.28, .025, .027, 1.053, segments=8)
        for i in range(5):
            x = .97 + i * .085
            z = 4.40 + i * .088
            stroke("blue glaze", [(sign * x, .97, z),
                                  (sign * (x + .10), .97, z + .125),
                                  (sign * (x + .09), .97, z + .19)], .026)
        for x, z, r in [(1.56, 4.07, .12), (1.14, 3.95, .11), (1.52, 4.80, .11)]:
            scroll("jade glaze", sign * x, .923, z, r, sign, .021)


def side_panel(side):
    x = side * 3.34
    block("stone", x - .86, x + .86, 0, 2.67, -.78, .89)
    block("dark stone", x - .70, x + .70, .29, 1.90, .88, .923)
    block("ceramic", x - .62, x + .62, .38, 1.80, .921, .944)
    for sign in (-1, 1):
        edge = x + sign * .74
        block("carved stone", edge - .11, edge + .11, .13, 2.55, .798, 1.01)
    for z, width in [(2.61, .91), (1.98, .84)]:
        roof(x, width, .70, z, .23, .095, curved_tips=False)
    for i in range(3):
        scroll("blue glaze", x - .42 + .38 * i, .975, .52, .12, 1, .026)
        scroll("carved stone", x - .40 + .40 * i, .972, 1.65, .12, -1, .018)
    if side < 0:
        oval("dark stone", x - .06, 1.07, .37, .23, .986)
        oval("jade glaze", x - .06, 1.10, .30, .19, 1.009)
        oval("jade glaze", x + .29, 1.01, .15, .080, 1.004, segments=10)
        for dx in (-.26, -.08, .10):
            stroke("gilt", [(x + dx, 1.018, 1.10), (x + dx + .08, 1.018, 1.23)], .015)
    else:
        oval("gilt", x, 1.05, .30, .16, .991)
        stroke("gilt", [(x + .15, .99, 1.05), (x + .27, .99, 1.29), (x + .14, .99, 1.37)], .07)
        for dx in (-.18, .08):
            stroke("gilt", [(x + dx, .99, 1.00), (x + dx - .05, .99, .80),
                            (x + dx + .04, .99, .70)], .032)
        scroll("jade glaze", x - .29, .98, 1.20, .16, -1, .045)


def lettering():
    font_dir = Path(r"C:\Windows\Fonts")
    font_path = font_dir / "simhei.ttf"
    if not font_path.exists():
        font_path = font_dir / "msyh.ttc"
    font = bpy.data.fonts.load(str(font_path))

    def label(words, x, z, depth, size, material):
        curve = bpy.data.curves.new("Painted characters", "FONT")
        curve.font = font
        curve.body, curve.align_x, curve.align_y = words, "CENTER", "CENTER"
        curve.size, curve.resolution_u = size, 3
        label = bpy.data.objects.new("Inscription", curve)
        bpy.context.scene.collection.objects.link(label)
        mesh = bpy.data.meshes.new_from_object(label.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        assert len(mesh.polygons), words
        add(material, [(x + v.co.x, depth, z + v.co.y) for v in mesh.vertices],
            [tuple(poly.vertices) for poly in mesh.polygons])
        bpy.data.objects.remove(label, do_unlink=True)
        bpy.data.meshes.remove(mesh)
        bpy.data.curves.remove(curve)

    block("lacquer", -.75, .75, 5.69, 6.18, .97, 1.10)
    label("樓 月 得", 0, 5.94, 1.113, .35, "gilt")
    for x, top, bottom, words, depth, size in [
        (-2.48, 2.38, .89, "塵境僊洲有路通", 1.431, .19),
        (2.48, 2.38, .89, "靈湖弱水隨緣渡", 1.431, .19),
        (-1.71, 4.98, 3.77, "宛在水中央", .932, .18),
        (1.71, 4.98, 3.77, "不厭湖上月", .932, .18),
    ]:
        block("carved stone", x - .135, x + .135, bottom, top, depth - .04, depth)
        for i, character in enumerate(words):
            label(character, x, top - (i + .5) * (top - bottom) / len(words), depth + .009, size, "ink")
    for x, words in [(-3.34, "書洛龜神"), (3.34, "圖河馬龍")]:
        block("carved stone", x - .51, x + .51, 2.27, 2.56, .88, .923)
        label(words, x, 2.42, .935, .21, "ink")


def export(output):
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    gate_body()
    moon_wall()
    for side in (-1, 1):
        side_panel(side)
    block("wood", -1.64, 1.64, 5.55, 6.14, -.72, .91)
    roof(0, 2.73, 2.36, 5.18, .91, .48)
    roof(0, 2.39, 1.90, 6.10, .66, .44)
    lettering()

    vertices, faces, colors = [], [], []
    for name, (part_vertices, part_faces) in parts.items():
        start = len(vertices)
        vertices.extend(part_vertices)
        faces.extend(tuple(start + i for i in face) for face in part_faces)
        colors.extend([(*PALETTE[name], 1)] * len(part_vertices))
    mesh = bpy.data.meshes.new("Đắc Nguyệt Lâu")
    mesh.from_pydata(vertices, [], faces)
    assert not mesh.validate()
    palette = mesh.color_attributes.new(name="Facade palette", type="BYTE_COLOR", domain="POINT")
    palette.data.foreach_set("color", [channel for color in colors for channel in color])
    material = bpy.data.materials.new("Painted masonry and roof")
    material.use_nodes = True
    nodes = material.node_tree.nodes
    shader = nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (1, 1, 1, 1)
    shader.inputs["Roughness"].default_value = .79
    vertex_colors = nodes.new("ShaderNodeVertexColor")
    vertex_colors.layer_name = palette.name
    material.node_tree.links.new(vertex_colors.outputs["Color"], shader.inputs["Base Color"])
    mesh.materials.append(material)
    obj = bpy.data.objects.new("Đắc Nguyệt Lâu", mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.select_set(True)

    scene = bpy.context.scene
    depsgraph = bpy.context.evaluated_depsgraph_get()
    for x, z, expect_solid in [(0, 1.65, False), (.72, 1.65, False),
                                (0, 4.36, False), (2.20, 1.65, True)]:
        hit, *_ = scene.ray_cast(depsgraph, (x, -6, z), (0, 1, 0), distance=12)
        assert hit == expect_solid, (x, z)
    result = bpy.ops.export_scene.gltf(
        filepath=str(output), export_format="GLB", use_selection=True,
        export_meshopt_compression_enable=True, export_meshopt_extension="EXT_meshopt_compression",
        export_draco_mesh_compression_enable=False,
    )
    assert "FINISHED" in result
    raw = output.read_bytes()
    size, = struct.unpack_from("<I", raw, 12)
    gltf = json.loads(raw[20:20 + size])
    primitives = [primitive for mesh in gltf["meshes"] for primitive in mesh["primitives"]]
    assert len(primitives) == 1 and "COLOR_0" in primitives[0]["attributes"]
    triangles = sum(gltf["accessors"][primitive["indices"]]["count"] // 3 for primitive in primitives)
    print(f"{output} | {triangles:,} triangles | {len(primitives)} primitives | {len(raw):,} bytes")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, default=OUTPUT)
    export(parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []).output)
