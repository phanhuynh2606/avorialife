"""Blender 5.3: blender -b -t 8 --python-exit-code 1 -P scripts/build-tiem-xe-chu-bay.py.

The model uses the Hanoi service-building convention: metres, ground centre
origin, street toward Blender -Y. Set CHU_BAY_FONT to a Vietnamese bold sans
font if Arial Bold is unavailable, and CHU_BAY_PYTHON to a Python with Pillow.
"""

import math
import os
from pathlib import Path
import random
import subprocess
import tempfile

import bmesh
import bpy
from mathutils import Matrix, Vector
import numpy as np


ROOT = Path(__file__).resolve().parents[1]
DESTINATION = ROOT / "apps/web/public/models/city/npc_tiem_xe_dap.glb"
WIDTH, DEPTH = 5.4251728083, 12.45
FRONT = -DEPTH / 2
PAVEMENT = 0.20
SIZE = 1024
FONT = Path(os.environ.get("CHU_BAY_FONT", "C:/Windows/Fonts/arialbd.ttf"))

# Hand-authored paint palette: sRGB paint, roughness, metalness, brush variation, warm bounce.
PALETTE = {
    "plaster": ("dca568", .86, 0, .15, 0),
    "ochre": ("bf8247", .89, 0, .16, 0),
    "cream": ("f0d7a5", .83, 0, .10, 0),
    "cast": ("c7aa83", .87, 0, .17, 0),
    "brick": ("a66147", .91, 0, .19, 0),
    "sill": ("865d4c", .81, 0, .16, 0),
    "tile": ("b8a795", .78, 0, .14, .07),
    "tile_alt": ("c7b5a3", .76, 0, .14, .07),
    "teal": ("42988c", .72, .08, .18, 0),
    "teal_edge": ("568879", .68, .07, .13, 0),
    "sign": ("213e41", .58, .10, .14, .10),
    "iron": ("3e4a4a", .67, .38, .15, 0),
    "silver": ("b8b4a5", .55, .43, .13, .08),
    "rust": ("924e37", .87, .12, .24, 0),
    "red": ("dd785d", .73, 0, .12, 0),
    "fabric_red": ("305657", .95, 0, .15, 0),
    "fabric_cream": ("f5dfac", .95, 0, .10, 0),
    "yellow": ("c69c65", .61, 0, .11, .05),
    "wood": ("89604b", .82, 0, .18, .13),
    "shopwall": ("d3a36b", .82, 0, .22, .27),
    "pegboard": ("a16e4a", .90, 0, .16, .15),
    "shadow": ("4d5247", .84, 0, .15, .07),
    "rubber": ("34332e", .92, 0, .15, .13),
    "paper": ("e3c990", .90, 0, .12, .12),
    "blue": ("528699", .55, .05, .12, .11),
    "water": ("6a9ba1", .27, .02, .07, 0),
    "leaf": ("7e9c50", .79, 0, .18, 0),
    "leaf_light": ("acb96a", .79, 0, .18, 0),
    "leaf_dark": ("59734a", .86, 0, .16, 0),
    "bulb": ("ffe2a2", .45, 0, .03, 1),
    "ink": ("ffe2a2", .66, 0, 0, 0),
}


def linear(value):
    return value / 12.92 if value <= .04045 else ((value + .055) / 1.055) ** 2.4


def rgb(hex_color):
    return tuple(linear(int(hex_color[i:i + 2], 16) / 255) for i in (0, 2, 4))


class Model:
    def __init__(self):
        self.parts = {key: bmesh.new() for key in PALETTE}

    def box(self, key, at, size, tilt=0):
        transform = Matrix.Translation(at) @ Matrix.Rotation(tilt, 4, "X") @ Matrix.Diagonal((*size, 1))
        bmesh.ops.create_cube(self.parts[key], size=1, matrix=transform)

    def tube(self, key, a, b, radius, segments=8, end_radius=None):
        a, b = Vector(a), Vector(b)
        direction = b - a
        transform = Matrix.Translation((a + b) / 2) @ direction.to_track_quat("Z", "Y").to_matrix().to_4x4()
        bmesh.ops.create_cone(self.parts[key], cap_ends=True, cap_tris=False, segments=segments,
                              radius1=radius, radius2=radius if end_radius is None else end_radius,
                              depth=direction.length, matrix=transform)

    def face(self, key, points):
        bm = self.parts[key]
        bm.faces.new([bm.verts.new(p) for p in points])

    def ring(self, key, at, radius, tube, angle=0, segments=20):
        bm = self.parts[key]
        yaw = Matrix.Rotation(angle, 3, "Z")
        centre = Vector(at)
        rows = []
        for step in range(segments):
            u = math.tau * step / segments
            row = []
            for side in range(6):
                v = math.tau * side / 6
                r = radius + tube * math.cos(v)
                row.append(bm.verts.new(centre + yaw @ Vector((r * math.cos(u), tube * math.sin(v), r * math.sin(u)))))
            rows.append(row)
        for i in range(segments):
            for j in range(6):
                k = (j + 1) % 6
                bm.faces.new((rows[i - 1][j], rows[i][j], rows[i][k], rows[i - 1][k])).smooth = True

    def lettering(self, text, x, y, z, width, height):
        curve = bpy.data.curves.new(text, "FONT")
        curve.font = bpy.data.fonts.load(str(FONT), check_existing=True)
        curve.body, curve.align_x, curve.align_y = text, "CENTER", "CENTER"
        curve.resolution_u = 4
        obj = bpy.data.objects.new(text, curve)
        bpy.context.collection.objects.link(obj)
        mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        left, bottom = (min(v.co[i] for v in mesh.vertices) for i in (0, 1))
        right, top = (max(v.co[i] for v in mesh.vertices) for i in (0, 1))
        scale = min(width / (right - left), height / (top - bottom))
        for vert in mesh.vertices:
            u, v, _ = vert.co
            vert.co = (x + (u - (left + right) / 2) * scale, y, z + (v - (bottom + top) / 2) * scale)
        self.parts["ink"].from_mesh(mesh)
        bpy.data.objects.remove(obj, do_unlink=True)
        bpy.data.meshes.remove(mesh)

    def mesh(self, name, keys):
        obj = bpy.data.objects.new(name, bpy.data.meshes.new(name))
        bpy.context.collection.objects.link(obj)
        combined = bmesh.new()
        for key in keys:
            source = self.parts[key]
            if not source.faces:
                continue
            bmesh.ops.recalc_face_normals(source, faces=list(source.faces))
            material_index = len(obj.data.materials)
            obj.data.materials.append(paint(key))
            vertices = {v: combined.verts.new(v.co) for v in source.verts}
            for face in source.faces:
                final = combined.faces.new([vertices[v] for v in face.verts])
                final.material_index, final.smooth = material_index, face.smooth
            source.free()
        combined.to_mesh(obj.data)
        combined.free()
        return obj


def plant(model, x, y, z, size, seed):
    rng = random.Random(seed)
    model.tube("brick", (x, y, z), (x, y, z + .24 * size), .15 * size, 12, .21 * size)
    model.tube("sill", (x, y, z + .23 * size), (x, y, z + .25 * size), .21 * size, 12)
    root = Vector((x, y, z + .24 * size))
    for i in range(14):
        angle = i * 2.4
        axis = Vector((math.cos(angle), math.sin(angle), 0))
        side = Vector((-axis.y, axis.x, 0))
        reach = rng.uniform(.18, .43) * size
        tip = root + axis * reach + Vector((0, 0, rng.uniform(.16, .56) * size))
        middle = root.lerp(tip, .54) + Vector((0, 0, .10 * size))
        ridge = middle + Vector((0, 0, .05 * size))
        left, right = middle - side * .09 * size, middle + side * .09 * size
        key = ("leaf_light", "leaf", "leaf_dark")[i % 3]
        model.face(key, (root, left, tip, ridge))
        model.face("leaf", (root, ridge, tip, right))


def upper_floors(m):
    box = m.box
    box("plaster", (0, FRONT + .14, 5.16), (WIDTH, .28, 4.18))
    for z in (3.96, 5.53, 7.26):
        box("cast", (0, FRONT + .03, z), (WIDTH, .40, .12))
        box("cream", (0, FRONT - .02, z + .075), (WIDTH, .43, .045))
    for x in (-2.48, 2.48):
        box("ochre", (x, FRONT - .025, 5.33), (.18, .12, 3.84))
        box("cream", (x, FRONT - .096, 5.33), (.055, .045, 3.83))
    for level, z_floor in enumerate((4.04, 5.61)):
        balcony = .72 if level == 0 else .39
        edge = FRONT - balcony
        # Keep the balcony and awning left of the utility pole (x=2.00, out=.52).
        left, right = (-2.30 if level == 0 else -2.09), 1.73
        centre, w = (left + right) / 2, right - left
        box("cast", (centre, (edge + FRONT) / 2, z_floor), (w, balcony + .11, .14))
        box("cream", (centre, edge - .05, z_floor - .026), (w + .06, .08, .075))
        for z in (z_floor + .22, z_floor + .98):
            box("iron", (centre, edge, z), (w, .045, .043))
            for x in (left, right):
                box("iron", (x, (edge + FRONT) / 2, z), (.048, balcony, .043))
        for i in range(23):
            x = left + i * w / 22
            box("iron", (x, edge, z_floor + .58), (.033 if i % 4 else .057, .039, .83))
            if i % 4 == 2:
                m.ring("iron", (x, edge, z_floor + .61), .104, .012, segments=12)
        for x in (left, right):
            for t in (.28, .57, .83):
                box("iron", (x, edge + balcony * t, z_floor + .58), (.037, .037, .83))
        for x in (-1.64, 0, 1.64):
            z = z_floor + .76
            box("cream", (x, FRONT - .035, z), (1.20, .14, 1.42))
            box("shadow", (x, FRONT - .114, z), (1.03, .045, 1.27))
            box("teal", (x, FRONT - .149, z), (.94, .053, 1.21))
            for side in (-1, 1):
                for row in range(14):
                    box("teal_edge" if row % 4 == 0 else "teal", (x + side * .239, FRONT - .187, z - .53 + row * .081),
                        (.422, .058, .055), tilt=-.32)
                box("iron", (x + side * .075, FRONT - .227, z - .08), (.025, .038, .128))
            for dx in (-.46, 0, .46):
                box("teal_edge", (x + dx, FRONT - .199, z), (.044, .052, 1.23))
            box("cast", (x, FRONT - .125, z + .74), (1.33, .23, .082))
        plant(m, left + .34, edge + .20, z_floor + .07, 1.05, 9 + level)
        plant(m, right - .33, edge + .20, z_floor + .07, 1.20, 21 + level)
    box("cast", (0, 0, 7.325), (WIDTH, DEPTH, .15))
    for x in (-WIDTH / 2 + .105, WIDTH / 2 - .105):
        box("ochre", (x, 0, 3.64), (.21, DEPTH, 7.28))
    box("plaster", (0, DEPTH / 2 - .12, 3.64), (WIDTH - .40, .24, 7.28))
    box("sill", (0, -.17, 7.19), (WIDTH - .38, DEPTH - .43, .11))


def workshop(m):
    box = m.box
    box("brick", (0, FRONT + 1.17, .10), (WIDTH - .06, 2.40, .20))
    for row in range(5):
        for col in range(11):
            box(("tile", "tile_alt", "tile")[(row * 7 + col * 3 + col // 2) % 3],
                ((col - 5) * .478, FRONT + .21 + row * .47, .205), (.468, .461, .016))
    box("shopwall", (0, FRONT + 2.56, 1.77), (5.06, .20, 3.15))
    box("shopwall", (0, FRONT + 1.27, 3.14), (5.06, 2.58, .17))
    box("wood", (0, FRONT + 2.43, .34), (5.04, .09, .20))
    for x in (-2.48, 2.48):
        box("cream", (x, FRONT - .032, 1.71), (.45, .31, 3.23))
        for i in range(5):
            box("brick" if i % 2 else "sill", (x, FRONT - .199, .28 + i * .143), (.445, .026, .134))
        box("iron", (x * .9, FRONT + .04, 1.70), (.073, .092, 3.0))
    box("silver", (0, FRONT + .10, 2.58), (4.54, .13, 1.20))
    for row in range(19):
        z = 2.00 + row * .064
        box("iron" if row == 0 else "silver", (0, FRONT + .017, z), (4.54, .04, .024 if row else .075))
    lamp_y = FRONT + 1.88
    for x in (-1.15, 1.25):
        m.tube("iron", (x, lamp_y, 3.04), (x, lamp_y, 2.17), .018)
        m.tube("iron", (x, lamp_y, 2.19), (x, lamp_y, 2.075), .065, 14, .176)
        m.tube("bulb", (x, lamp_y, 2.061), (x, lamp_y, 2.085), .143, 14)

    # Leave the central approach open; the shelf and bench sit over the existing side fixtures.
    sx, sy = -1.68, FRONT + 1.90
    for x in (sx - .67, sx + .67):
        for y in (sy - .28, sy + .28):
            box("iron", (x, y, 1.32), (.06, .06, 2.23))
    for row, z in enumerate((.54, 1.06, 1.55, 2.12)):
        box("wood", (sx, sy, z), (1.41, .64, .069))
        for j in range(5):
            x = sx + (j - 2) * .24
            if (row + j) % 3 == 0:
                m.tube("blue", (x, sy - .18, z + .045), (x, sy - .18, z + .24), .067)
                m.tube("paper", (x, sy - .18, z + .23), (x, sy - .18, z + .27), .038)
            else:
                key = ("rust", "paper", "blue", "yellow")[(j + row) % 4]
                box(key, (x, sy - .14, z + .135), (.19, .29, .19))
                box("paper", (x, sy - .29, z + .14), (.107, .012, .045))
    bx, by = 1.53, FRONT + 1.55
    box("wood", (bx, by, 1.05), (1.52, .68, .105))
    for dx in (-.66, .66):
        for dy in (-.26, .26):
            box("iron", (bx + dx, by + dy, .63), (.071, .071, .78))
    box("red", (bx + .52, by - .12, 1.18), (.30, .26, .16))
    box("silver", (bx + .52, by - .12, 1.274), (.31, .27, .035))
    box("pegboard", (bx, FRONT + 2.42, 1.53), (1.67, .07, .79))
    for i in range(6):
        x = bx - .58 + i * .21
        m.tube("silver", (x, FRONT + 2.36, 1.39), (x + .07, FRONT + 2.36, 1.70 - .048 * (i % 3)), .025)
        box("red" if i % 2 else "yellow", (x, FRONT + 2.34, 1.35), (.068, .05, .11))
    for x, z, radius in ((-.68, 1.36, .25), (-.03, 1.29, .29), (.55, 1.41, .24)):
        m.ring("rubber", (x, FRONT + 2.37, z), radius, .043)
        m.ring("iron", (x, FRONT + 2.326, z), radius, .011)
        m.tube("silver", (x, FRONT + 2.38, z + radius - .05), (x, FRONT + 2.38, z + radius + .12), .014)
    for x in (-.46, -.12, .18):
        m.tube("silver", (x, FRONT + 2.32, .44), (x + .18, FRONT + 2.32, .91), .027)


def sign_and_awning(m):
    y = FRONT
    m.box("cream", (0, y - .13, 3.55), (5.15, .25, .77))
    m.box("sign", (0, y - .273, 3.55), (5.01, .077, .66))
    for z in (3.248, 3.852):
        m.box("yellow", (0, y - .317, z), (4.95, .012, .019))
    for x in (-2.45, 2.45):
        m.box("yellow", (x, y - .317, 3.55), (.021, .012, .61))
    m.lettering("CỬA HÀNG XE CHÚ BẢY", -.22, y - .321, 3.663, 4.05, .31)
    m.lettering("XE ĐẠP · SỬA XE", -.22, y - .321, 3.374, 2.80, .135)
    for x in (-1.99, 1.55):
        m.box("yellow", (x, y - .319, 3.378), (.58, .013, .015))
    for x in (-2.43, 1.66):
        m.tube("iron", (x, y - .055, 2.65), (x, y - .89, 2.91), .029)
    profile = ((y - .06, 3.16), (y - .36, 3.15), (y - .66, 3.073), (y - .95, 2.96))
    for i in range(13):
        key = "fabric_red" if i % 2 == 0 else "fabric_cream"
        a = -2.54 + i * 4.27 / 13
        b = -2.54 + (i + 1) * 4.27 / 13
        for (y0, z0), (y1, z1) in zip(profile, profile[1:]):
            m.face(key, ((a, y0, z0), (a, y1, z1), (b, y1, z1), (b, y0, z0)))
        for j in range(6):
            x0, x1 = a + (b - a) * j / 6, a + (b - a) * (j + 1) / 6
            z0 = 2.846 - .044 * math.sin(math.pi * j / 6)
            z1 = 2.846 - .044 * math.sin(math.pi * (j + 1) / 6)
            m.face(key, ((x0, y - .95, 2.96), (x0, y - .955, z0),
                         (x1, y - .955, z1), (x1, y - .95, 2.96)))


def bicycle(m, x, y, angle, key, size):
    yaw = Matrix.Rotation(angle, 3, "Z")
    origin = Vector((x, y, PAVEMENT + .092))
    def at(a, b, z, offset=0):
        return origin + yaw @ Vector((a * size, (b + offset) * size, z * size))

    rear, front = (-.52, 0, .31), (.52, 0, .31)
    pedal, seat, stem, head = (0, 0, .34), (-.22, 0, .78), (.31, 0, .80), (.41, 0, .54)
    for hub in (rear, front):
        m.ring("rubber", at(*hub), .264 * size, .045 * size, angle, 24)
        m.ring("silver", at(*hub), .225 * size, .018 * size, angle, 24)
        m.tube("silver", at(*hub, offset=-.055), at(*hub, offset=.055), .037 * size)
        for i in range(8):
            t = math.tau * i / 8
            m.tube("silver", at(*hub, offset=(-1) ** i * .031),
                   at(hub[0] + .244 * math.cos(t), 0, hub[2] + .244 * math.sin(t)), .012 * size, 4)
    for a, b in ((rear, pedal), (rear, seat), (pedal, seat), (pedal, head), (head, stem), (seat, stem), (head, front)):
        m.tube(key, at(*a), at(*b), .034 * size)
    m.tube("silver", at(*stem), at(.28, 0, .96), .022 * size)
    m.tube("iron", at(.29, -.21, .96), at(.29, .21, .96), .018 * size)
    m.tube("rubber", at(.29, -.26, .96), at(.29, -.14, .96), .030 * size)
    m.tube("rubber", at(.29, .14, .96), at(.29, .26, .96), .030 * size)
    m.tube("rubber", at(-.35, 0, .81), at(-.13, 0, .81), .062 * size)
    m.tube("iron", at(*pedal), at(.12, .13, .27), .022 * size)
    m.tube("iron", at(-.16, 0, .36), at(-.26, .17, .016), .013 * size)
    m.tube("iron", at(.31, 0, .79), at(.41, 0, .79), .057 * size)
    m.tube("bulb", at(.41, 0, .79), at(.43, 0, .79), .044 * size)
    for d in (-.07, 0, .07):
        m.tube("silver", at(-.66, d, .67), at(-.29, d, .67), .013 * size)
    if key == "teal":
        for u in (.37, .46, .55):
            m.tube("wood", at(u, -.14, .73), at(u, .14, .73), .016 * size)
            for v in (-.15, .15):
                m.tube("wood", at(u, v, .73), at(u + .03, v, .91), .012 * size)
        for h in (.78, .84, .91):
            for v in (-.15, .15):
                m.tube("wood", at(.37, v, h), at(.58, v, h), .013 * size)


def pavement_props(m):
    # The first 1.5 m are shop display space. The remaining metre of the
    # 2.5 m sidewalk stays clear, as does the central POI at x=0, out=1.22 m.
    for x, out, angle, key, scale in (
        (-1.63, .76, 1.17, "blue", .88),
        (1.18, .79, 1.26, "teal", .88),
        (1.96, .79, 1.26, "red", .88),
    ):
        # Keep the raised displays inside the existing fixtures and clear of the entrance.
        m.box("sign", (x, FRONT - out, PAVEMENT + .04), (.66, 1.5, .08))
        m.box("yellow", (x, FRONT - out, PAVEMENT + .086), (.67, 1.51, .012))
        m.box("bulb", (x, FRONT - out, 2.78), (.52, .132, .05))
        bicycle(m, x, FRONT - out, angle, key, scale)
    x, y = -2.27, FRONT - .94
    m.box("red", (x, y, .59), (.35, .33, .061))
    for dx in (-.128, .128):
        for dy in (-.119, .119):
            m.tube("red", (x + dx * 1.19, y + dy * 1.19, PAVEMENT), (x + dx, y + dy, .58), .033, 6, .045)
    x, y = -2.31, FRONT - .36
    m.box("iron", (x, y, .225), (.33, .16, .045))
    m.tube("red", (x, y, .25), (x, y, .72), .045)
    m.tube("silver", (x, y, .71), (x, y, 1.02), .014)
    m.tube("iron", (x - .125, y, 1.02), (x + .125, y, 1.02), .026)
    hose = [(x, y, .27), (x + .13, y - .12, .26), (x + .27, y - .18, .29), (x + .39, y - .12, .36)]
    for a, b in zip(hose, hose[1:]):
        m.tube("rubber", a, b, .012)
    x, y = -1.11, FRONT - 1.10
    m.tube("blue", (x, y, .21), (x, y, .33), .20, 20, .25)
    m.tube("water", (x, y, .326), (x, y, .333), .22, 20)
    for i in range(20):
        a, b = math.tau * i / 20, math.tau * (i + 1) / 20
        m.tube("silver", (x + .25 * math.cos(a), y + .25 * math.sin(a), .337),
               (x + .25 * math.cos(b), y + .25 * math.sin(b), .337), .012, 5)


def paint(key):
    hex_color, rough, metal, wear, warm = PALETTE[key]
    color = rgb(hex_color)
    material = bpy.data.materials.new("MAT_ChuBay_SignInk" if key == "ink" else f"Paint_{key}")
    material.use_nodes = True
    tree = material.node_tree
    bsdf = tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if key == "ink":
        return material
    tex = tree.nodes.new("ShaderNodeTexCoord")
    stretch = tree.nodes.new("ShaderNodeVectorMath")
    stretch.operation = "MULTIPLY"
    stretch.inputs[1].default_value = (1.8, 1.8, .51)
    tree.links.new(tex.outputs["Object"], stretch.inputs[0])
    grain = tree.nodes.new("ShaderNodeTexNoise")
    grain.inputs["Scale"].default_value = 8 if key.startswith("fabric") else 3.5
    grain.inputs["Detail"].default_value = 3
    tree.links.new(stretch.outputs[0], grain.inputs["Vector"])
    brush = tree.nodes.new("ShaderNodeValToRGB")
    brush.color_ramp.elements[0].position = .22
    brush.color_ramp.elements[0].color = (*(c * (1 - wear) for c in color), 1)
    brush.color_ramp.elements[1].position = .79
    brush.color_ramp.elements[1].color = (*(c + (1 - c) * wear * .15 for c in color), 1)
    tree.links.new(grain.outputs["Fac"], brush.inputs[0])
    tree.links.new(brush.outputs["Color"], bsdf.inputs["Base Color"])
    emit = tree.nodes.new("ShaderNodeEmission")
    emit.name = "Bake"
    tree.links.new(brush.outputs["Color"], emit.inputs["Color"])
    tree.links.new(emit.outputs[0], tree.nodes.get("Material Output").inputs["Surface"])
    material["packed_channels"] = (rough, metal, warm)
    return material


def image(name, data=False):
    img = bpy.data.images.new(name, SIZE, SIZE, alpha=False, float_buffer=True)
    img.colorspace_settings.name = "Non-Color" if data else "sRGB"
    return img


def pixels(img):
    data = np.empty(SIZE * SIZE * 4, dtype=np.float32)
    img.pixels.foreach_get(data)
    return data.reshape(SIZE, SIZE, 4)


def packed(name, values, temp, data=False):
    img = image(name, data)
    img.pixels.foreach_set(np.ascontiguousarray(values).ravel())
    img.filepath_raw, img.file_format = str(temp / f"{name}.png"), "PNG"
    img.save()
    img.pack()
    return img


def bake(obj, temp):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=.003)
    bpy.ops.object.mode_set(mode="OBJECT")
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 16
    scene.cycles.seed = 37
    scene.render.bake.margin = 3

    def pass_to(img):
        for mat in obj.data.materials:
            nodes = mat.node_tree.nodes
            target = nodes.get("Target") or nodes.new("ShaderNodeTexImage")
            target.name, target.image = "Target", img
            nodes.active = target
        bpy.ops.object.bake(type="EMIT")
        return pixels(img)

    albedo = pass_to(image("T_ChuBay_source"))
    for mat in obj.data.materials:
        tree = mat.node_tree
        emit = tree.nodes["Bake"]
        tree.links.remove(emit.inputs["Color"].links[0])
        emit.inputs["Color"].default_value = (*mat["packed_channels"], 1)
    channels = pass_to(image("T_ChuBay_channels", True))
    for mat in obj.data.materials:
        tree = mat.node_tree
        ao = tree.nodes.new("ShaderNodeAmbientOcclusion")
        ao.samples = 16
        ao.inputs["Distance"].default_value = .62
        tree.links.new(ao.outputs["AO"], tree.nodes["Bake"].inputs["Color"])
    occlusion = pass_to(image("T_ChuBay_AO", True))[:, :, 0]

    orm = np.ones_like(albedo)
    orm[:, :, 0] = .42 + .58 * occlusion
    orm[:, :, 1:3] = channels[:, :, :2]
    warm = np.ones_like(albedo)
    warm[:, :, :3] = albedo[:, :, :3] * channels[:, :, 2:3] * np.array([1.0, .64, .34], dtype=np.float32)
    material = bpy.data.materials.new("MAT_ChuBay_Atlas")
    material.use_nodes = True
    tree = material.node_tree
    bsdf = tree.nodes.get("Principled BSDF")

    def texture(img):
        node = tree.nodes.new("ShaderNodeTexImage")
        node.image = img
        return node.outputs["Color"]

    tree.links.new(texture(packed("T_ChuBay_BaseColor", albedo, temp)), bsdf.inputs["Base Color"])
    tree.links.new(texture(packed("T_ChuBay_WarmInterior", warm, temp)), bsdf.inputs["Emission Color"])
    bsdf.inputs["Emission Strength"].default_value = 1.25
    data = texture(packed("T_ChuBay_ORM", orm, temp, True))
    separate = tree.nodes.new("ShaderNodeSeparateColor")
    tree.links.new(data, separate.inputs["Color"])
    tree.links.new(separate.outputs["Green"], bsdf.inputs["Roughness"])
    tree.links.new(separate.outputs["Blue"], bsdf.inputs["Metallic"])
    settings = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
    settings.interface.new_socket(name="Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    occlusion_node = tree.nodes.new("ShaderNodeGroup")
    occlusion_node.node_tree = settings
    tree.links.new(separate.outputs["Red"], occlusion_node.inputs["Occlusion"])
    obj.data.materials.clear()
    obj.data.materials.append(material)
    for face in obj.data.polygons:
        face.material_index = 0


def main():
    if not FONT.is_file():
        raise FileNotFoundError(f"Set CHU_BAY_FONT to a font with Vietnamese glyphs: {FONT}")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    model = Model()
    upper_floors(model)
    workshop(model)
    sign_and_awning(model)
    pavement_props(model)
    shell = model.mesh("SM_ChuBay_Shop", (key for key in PALETTE if key != "ink"))
    letters = model.mesh("SM_ChuBay_SignLetters", ("ink",))
    meshes = (shell, letters)
    triangles = 0
    for obj in meshes:
        assert not obj.data.validate(), f"Invalid geometry: {obj.name}"
        obj.data.calc_loop_triangles()
        triangles += len(obj.data.loop_triangles)
    assert triangles <= 25_000, triangles
    assert abs(shell.dimensions.x - WIDTH) < .001, shell.dimensions.x
    assert abs(shell.dimensions.z - 7.40) < .001, shell.dimensions.z
    with tempfile.TemporaryDirectory(prefix=".chu-bay-", dir=DESTINATION.parent) as folder:
        temp = Path(folder)
        glb = temp / DESTINATION.name
        bake(shell, temp)
        assert sum(len(obj.data.materials) for obj in meshes) <= 4
        letters.select_set(True)
        bpy.ops.export_scene.gltf(filepath=str(glb), export_format="GLB", use_selection=True,
                                  export_yup=True, export_meshopt_compression_enable=True)
        subprocess.run([os.environ.get("CHU_BAY_PYTHON", "python"), str(ROOT / "scripts/compress-glb-ktx2.py"),
                        "--deterministic", str(glb)], check=True)
        glb.replace(DESTINATION)
    print(f"{DESTINATION.name}: {triangles} tris, 2 materials, {SIZE}px atlases, {DESTINATION.stat().st_size} bytes")


if __name__ == "__main__":
    main()
