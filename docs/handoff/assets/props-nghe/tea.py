# Blender 5.3 -b -t 2 -P tea.py -- <scratch directory>
# From repository root: gltfpack -i <scratch>/tea.glb -o apps/web/public/models/props/pha_che/tea.glb -kn -noq -cc
import bpy, bmesh, random, sys
from math import sin, cos, tau, pi
from mathutils import Vector, Euler
from pathlib import Path

out = Path(sys.argv[-1])
bpy.ops.wm.read_factory_settings(use_empty=True)
random.seed(47)
rand = random.uniform
cream, gold, clay, dark, wood, mint, steel = "fff2d0", "efae48", "b34e30", "522c28", "99502c", "28796b", "9eb5bc"
V, F, C = [], [], []
materials = {}


def finish(name, alpha=1, metal=0):
    key = alpha, metal
    if key not in materials:
        m = bpy.data.materials.new(str(key))
        m.use_nodes = True
        bs = m.node_tree.nodes.get("Principled BSDF")
        attr = m.node_tree.nodes.new("ShaderNodeVertexColor")
        attr.layer_name = "Tint"
        m.node_tree.links.new(attr.outputs[0], bs.inputs["Base Color"])
        bs.inputs["Metallic"].default_value = metal
        bs.inputs["Roughness"].default_value = 0.26 if metal or alpha < 1 else 0.53
        bs.inputs["Alpha"].default_value = alpha
        if alpha < 1:
            m.surface_render_method = "BLENDED"
        materials[key] = m
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([(x, -z, y) for x, y, z in V], [], F)
    mesh.update()
    assert not mesh.validate()
    col = mesh.color_attributes.new(name="Tint", type="BYTE_COLOR", domain="POINT")
    for i, c in enumerate(C):
        col.data[i].color_srgb = (*c, 1)
    for p in mesh.polygons:
        p.use_smooth = name in ("glass", "drink", "milk", "base") or (
            p.area < 0.004 and name not in ("floating", "bucketIce", "pudding")
        )
    ob = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(ob)
    mesh.materials.append(materials[key])
    V.clear()
    F.clear()
    C.clear()


def add(points, faces, c, rot=(0, 0, 0), pos=(0, 0, 0)):
    base = len(V)
    pts = [Euler(rot).to_matrix() @ Vector(p) + Vector(pos) for p in points]
    lo = min(p.y for p in pts)
    h = max(p.y for p in pts) - lo or 1
    rgb = bytes.fromhex(c)
    for x, y, z in pts:
        light = 0.71 + 0.34 * (y - lo) / h + 0.035 * sin(25 * x + 3 * z)
        if c == steel:
            light += 0.16 * cos(58 * x + 4 * z)
        C.append(tuple(min(1, v * light / 255) for v in rgb))
        V.append((x, y, z))
    F.extend([base + i for i in face] for face in faces)


def box(x, y, z, w, h, d, c, r=0.008, rot=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co = Vector((v.co.x * w, v.co.y * h, v.co.z * d))
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(r, min(w, h, d) * 0.45), segments=2, affect="EDGES")
    bm.verts.index_update()
    add([v.co for v in bm.verts], [[v.index for v in f.verts] for f in bm.faces], c, rot, (x, y, z))
    bm.free()


def skin(rows, c, rot=(0, 0, 0), pos=(0, 0, 0), cap=True):
    n = len(rows[0])
    faces = []
    for j in range(len(rows) - 1):
        for i in range(n):
            a = j * n + i
            b = j * n + (i + 1) % n
            faces.append([a, a + n, b + n, b])
    if cap:
        faces.extend([range(n), range(n * len(rows) - 1, n * (len(rows) - 1) - 1, -1)])
    add([v for row in rows for v in row], faces, c, rot, pos)


def pot(x, y, z, profile, c, n=32, rot=(0, 0, 0), depth=1, cap=True):
    skin(
        [[(r * cos(i * tau / n), h, r * sin(i * tau / n) * depth) for i in range(n)] for h, r in profile],
        c,
        rot,
        (x, y, z),
        cap,
    )


def ball(x, y, z, r, c, h=1, d=1, rot=(0, 0, 0), n=12):
    pot(x, y, z, [(h * r * sin(i * 0.49), r * cos(i * 0.49)) for i in range(-3, 4)], c, n, rot, d)


def rim(x, y, z, r, t, c, n=32):
    pot(x, y, z, [(t * sin(i * pi / 4), r + t * cos(i * pi / 4)) for i in range(9)], c, n, cap=False)


def pipe(points, r, c, n=8):
    pts = list(map(Vector, points))
    rows = []
    axis = Vector((0, 0, 1))
    for i, p in enumerate(pts):
        along = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        if abs(axis.dot(along)) > 0.98:
            axis = along.orthogonal()
        u = axis.cross(along).normalized()
        axis = along.cross(u)
        radius = r[i] if isinstance(r, list) else r
        rows.append([p + radius * (u * cos(j * tau / n) + axis * sin(j * tau / n)) for j in range(n)])
    skin(rows, c)


def flower(x, y, z, r):
    for i in range(5):
        a = tau * i / 5
        ball(x + r * cos(a), y + r * sin(a), z, r * 0.49, cream, 1.4, 0.38, (0, 0, a - pi / 2), 8)
    ball(x, y, z + 0.002, r * 0.5, gold, n=8)


for sign, c, name in [(1, clay, "base"), (-1, steel, "milk")]:
    tea = sign == 1
    profile = (
        [
            (0, 0.083),
            (0.012, 0.092),
            (0.025, 0.09),
            (0.045, 0.124),
            (0.09, 0.148),
            (0.13, 0.15),
            (0.17, 0.137),
            (0.2, 0.11),
            (0.215, 0.083),
        ]
        if tea
        else [(0, 0.09), (0.015, 0.11), (0.04, 0.114), (0.21, 0.105), (0.24, 0.085), (0.254, 0.08), (0.27, 0.08)]
    )
    pot(0, 0, 0, profile, c, 48)
    y = profile[-1][0]
    for h, r in [(0.017, 0.09 if tea else 0.11), (y, 0.085), (y + 0.014, 0.081)]:
        rim(0, h, 0, r, 0.005, gold)
    pot(0, y, 0, [(0, 0.084), (0.016, 0.088), (0.035, 0.065), (0.046, 0.019)], c)
    ball(0, y + 0.052, 0, 0.026, dark, 0.72)
    rim(0, y + 0.042, 0, 0.019, 0.004, gold)
    pipe(
        [(-sign * (0.098 + 0.105 * sin(i * pi / 14)), 0.133 + 0.091 * cos(i * pi / 14), 0) for i in range(15)],
        0.018,
        dark,
        12,
    )
    for i in range(7):
        a = pi * (i + 4) / 14
        ball(
            -sign * (0.098 + 0.105 * sin(a)),
            0.133 + 0.091 * cos(a),
            0,
            0.019,
            gold,
            0.43,
            1,
            (0, 0, -sign * (a - pi / 2)),
        )
    path = [
        (sign * x, h + (0 if tea else 0.034), 0)
        for x, h in [
            (0.08, 0.098),
            (0.142, 0.12),
            (0.16, 0.144),
            (0.175, 0.194),
            (0.198, 0.22),
            (0.215, 0.23),
            (0.215, 0.236),
        ]
    ]
    pipe(path, [0.055, 0.043, 0.033, 0.023, 0.019, 0.021, 0.023], c, 16)
    rim(*path[-1], 0.02, 0.004, gold, 20)
    pot(*path[-1], [(0, 0.016), (0.001, 0.016)], dark, 16)
    if tea:
        rim(0, 0.174, 0, 0.135, 0.003, gold)
        flower(0, 0.113, 0.15, 0.021)
        for s in [-1, 1]:
            flower(0.063 * s, 0.12, 0.136, 0.012)
    else:
        rim(0, 0.206, 0, 0.105, 0.007, mint)
        rim(0, 0.055, 0, 0.114, 0.006, mint)
        ball(0, 0.13, 0.111, 0.044, mint, 1.2, 0.11)
        flower(0, 0.13, 0.117, 0.016)
    finish(name, 1, 0 if tea else 0.32)


def ice(scale):
    for i in range(7):
        a = i * 1.047
        x, z = (0.058 * cos(a), 0.058 * sin(a)) if i < 6 else (0, 0)
        box(
            x * scale,
            (0.044 if i == 6 else rand(-0.009, 0.009)) * scale,
            z * scale,
            0.058 * scale,
            0.056 * scale,
            0.059 * scale,
            "a0ecff",
            0.005,
            (rand(-0.4, 0.5), a, 0.27),
        )


for name, c in [("sugar", "fff3cf"), ("ice", steel), ("pearls", mint), ("pudding", "df7340")]:
    pot(
        0,
        0,
        0,
        [
            (0, 0.077),
            (0.011, 0.084),
            (0.025, 0.081),
            (0.044, 0.098),
            (0.107, 0.104),
            (0.13, 0.098),
            (0.138, 0.103),
            (0.14, 0.092),
            (0.11, 0.088),
        ],
        c,
    )
    for h, r in [(0.024, 0.083), (0.115, 0.103), (0.14, 0.101)]:
        rim(0, h, 0, r, 0.004, gold if name != "ice" else cream)
    if name == "ice":
        pipe(
            [
                (0.104 * cos(i * pi / 16), 0.09 + 0.095 * sin(i * pi / 16), -0.065 * sin(i * pi / 16))
                for i in range(17)
            ],
            0.006,
            steel,
        )
        pot(0, 0.111, 0, [(0, 0.091), (0.022, 0.089)], "53aace")
    else:
        flower(0, 0.073, 0.101, 0.014)
        pipe([(0.034, 0.118, -0.03), (0.087, 0.212, -0.075)], 0.007, gold)
        ball(0.087, 0.212, -0.075, 0.011, gold, 1.4)
        # Tilted lid behind the open jar
        pot(
            0,
            0.127,
            -0.09,
            [(0, 0.092), (0.012, 0.099), (0.029, 0.073), (0.033, 0.025), (0.051, 0.019)],
            wood,
            24,
            (-1.16, 0, 0),
        )
        if name == "sugar":
            ball(0, 0.116, 0, 0.088, "ffffff", 0.62)
        elif name == "pearls":
            ball(0, 0.125, 0, 0.09, "391728", 0.4)
            for i in range(25):
                r = 0.077 * (i / 25) ** 0.5
                ball(
                    r * cos(i * 2.4),
                    0.165 - 0.35 * r,
                    r * sin(i * 2.4),
                    0.017,
                    random.choice(["4a1b24", "2f1820", "63332a"]),
                    n=8,
                )
        else:
            for i in range(7):
                a = i * 1.047
                box(
                    0.052 * cos(a) if i else 0,
                    0.15 if i else 0.17,
                    0.052 * sin(a) if i else 0,
                    0.05,
                    0.054,
                    0.049,
                    "ffca46",
                    0.009,
                    (0.12, a, 0.21),
                )
    finish(name, 1, 0.22 if name == "ice" else 0)
for i in range(16):
    a = i * tau / 16
    ball(0.094 * cos(a), 0.027 + 0.01 * (i % 2), 0.094 * sin(a), 0.019, "3a1825", n=10)
finish("boba")
for i in range(10):
    a = i * tau / 10
    box(0.086 * cos(a), 0.036, 0.086 * sin(a), 0.052, 0.05, 0.041, "ffd050", 0.008, (0.12, -a, 0.18))
finish("custard")
ice(1)
finish("bucketIce", 0.74)
ice(0.98)
finish("floating", 0.66)
pot(0, 0, 0, [(0, 0.11), (0.014, 0.116), (0.461, 0.125), (0.465, 0.119), (0.019, 0.109)], "c5f5ff", 48)
finish("glass", 0.19)
for h, r in [(0.006, 0.111), (0.021, 0.112), (0.464, 0.122)]:
    rim(0, h, 0, r, 0.004, "eeffff", 48)
for a, h, b in [(0.52, 0.29, 0.11), (0.68, 0.123, 0.31), (2.65, 0.17, 0.25), (2.71, 0.055, 0.17)]:
    pipe([((0.116 + 0.02 * y) * cos(a), y, (0.116 + 0.02 * y) * sin(a)) for y in (b, b + h)], 0.003, "ffffff")
finish("shine", 0.74)
for i in range(26):
    a = rand(0, tau)
    ball(0.099 * cos(a), 0, 0.099 * sin(a), rand(0.004, 0.012), cream, 0.65, n=7)
finish("foam")
pot(0, 0, 0, [(0, 0.108), (0.012, 0.108), (0.97, 0.114), (0.998, 0.115), (1, 0.108)], "ffffff", 48)
finish("drink")
# Travertine and walnut
box(0, 0.425, 0.42, 5.6, 0.89, 1.46, wood, 0.04)
box(0, 0.895, 0.42, 5.65, 0.09, 1.49, "f2ce9e", 0.025)
box(0, 0.85, 1.16, 5.61, 0.013, 0.014, gold)
for i in range(135):
    x, z = rand(-2.3, 2.3), rand(-0.3, 1.14)
    ball(x, 0.9401, z, rand(0.002, 0.009), random.choice(["dab489", "ffe6bf"]), 0.027, rand(0.31, 1), n=5)
box(0, 1.5, -2.1, 9, 5, 0.14, "ffc888")
for i in range(-15, 16):
    box(i * 0.234, 0.61, -2, 0.23, 1.27, 0.08, random.choice([wood, "9c5532", "b8693d"]))
for h in [0.97, 1.28, 2.48]:
    box(0, h, -1.91, 8, 0.07, 0.12, dark)
for x in [-2.3, -0.68, 0.68, 2.3]:
    box(x, 1.49, -1.88, 0.096, 3, 0.16, wood)
box(0, 1.72, -1.95, 1.22, 0.74, 0.08, mint)
for i in range(7):
    box(0, 1.42 + 0.096 * i, -1.89, 1.16, 0.052, 0.048, "7cbb92")
for x in [-1.5, 1.5]:
    for y in [0.86, 1.35, 1.84]:
        box(x, y, -1.69, 1.61, 0.068, 0.48, wood, 0.024)
        box(x, y + 0.018, -1.446, 1.59, 0.013, 0.014, gold)
# espresso machine
box(-1.23, 1.127, -1.63, 0.62, 0.45, 0.33, "267568", 0.055)
box(-1.23, 1.08, -1.45, 0.54, 0.29, 0.15, dark, 0.025)
for y in [0.92, 1.267]:
    box(-1.23, y, -1.38, 0.64, 0.086, 0.28, steel, 0.025)
for x in [-1.39, -1.07]:
    pot(x, 1.152, -1.326, [(0, 0.02), (0.036, 0.028), (0.047, 0.067), (0.081, 0.069)], steel)
    pipe([(x, 1.2, -1.307), (x + 0.12, 1.2, -1.174)], 0.019, dark)
    ball(x, 1.27, -1.237, 0.025, gold)
    pot(x, 0.964, -1.326, [(0, 0.044), (0.01, 0.049), (0.102, 0.066), (0.105, 0.056), (0.074, 0.049)], cream, 16)
    rim(x, 1.064, -1.326, 0.063, 0.005, mint, 16)
    pipe(
        [(x + 0.05 + 0.042 * sin(i * pi / 9), 1.018 + 0.032 * cos(i * pi / 9), -1.326) for i in range(10)],
        0.008,
        cream,
    )
box(1.38, 1.49, -1.321, 1.021, 0.83, 0.069, wood, 0.028)
box(1.38, 1.49, -1.278, 0.943, 0.75, 0.03, "224c43")
font = bpy.data.fonts.load("C:/Windows/Fonts/ariali.ttf")
for i, label in enumerate(["Cà phê", "Trà đào", "Trà sữa", "Matcha"]):
    y = 1.29 + i * 0.132
    ball(1.064, y, -1.253, 0.034, [cream, gold, "fc9174", "99bf55"][i], 1, 0.27)
    bpy.ops.object.text_add()
    text = bpy.context.object
    text.data.body = label
    text.data.font = font
    text.data.size = 0.117
    text.data.resolution_u = 3
    bpy.ops.object.convert(target="MESH")
    add(
        [v.co for v in text.data.vertices],
        [[*p.vertices] for p in text.data.polygons],
        cream,
        pos=(1.142, y - 0.028, -1.254),
    )
    bpy.data.objects.remove(text, do_unlink=True)
# mats, shaker, measure
for s in [-1, 1]:
    box(1.32 * s, 0.949, 0.48, 0.985, 0.016, 1.17, "527f70", 0.008)
    for x in [0.865, 0.89, 1.752]:
        box(x * s, 0.958, 0.48, 0.009, 0.002, 1.14, cream)
for x, h, r in [(-1.13, 0.39, 0.106), (-1.39, 0.3, 0.087), (-0.988, 0.17, 0.058)]:
    pot(
        x,
        0.961,
        0.38,
        [
            (0, r * 0.7),
            (0.018, r * 0.78),
            (0.68 * h, r),
            (0.72 * h, r * 1.03),
            (0.82 * h, r * 0.68),
            (0.89 * h, r * 0.45),
            (h, r * 0.48),
        ],
        steel,
    )
    for y in [0.68, 0.9]:
        rim(x, 0.961 + y * h, 0.38, r * (1 if y < 0.8 else 0.48), 0.006, gold)
pot(-0.99, 0.961, 0.708, [(0, 0.055), (0.101, 0.022), (0.201, 0.072), (0.201, 0.065), (0.162, 0.047)], gold)
for x, z, r in [(0, 0.3, 0.195), (-0.42, 0.2, 0.169), (0.42, 0.2, 0.145)]:
    pot(x, 0.941, z, [(0, r), (0.012, r * 0.99)], dark)
    rim(x, 0.953, z, r * 0.91, 0.003, gold)
finish("room")
# Tea service for the one-tool shift
box(0.05, 0.955, 0.798, 0.858, 0.028, 0.318, wood, 0.038, (0, -0.08, 0))
for i in range(13):
    x = -0.33 + i * 0.063
    box(x, 0.974, 0.797 - x * 0.08, 0.053, 0.012, 0.271, "bd753c", 0.006, (0, -0.08, 0))
for x in [-0.215, 0.003, 0.221]:
    z = 0.805 - x * 0.08
    pot(x, 0.98, z, [(0, 0.066), (0.01, 0.09), (0.021, 0.096)], mint)
    pot(x, 1, z, [(0, 0.048), (0.012, 0.052), (0.065, 0.078), (0.084, 0.079), (0.085, 0.073), (0.066, 0.065)], cream)
    rim(x, 1.076, z, 0.078, 0.004, mint, 20)
    pot(x, 1.064, z, [(0, 0.067), (0.006, 0.068)], "c47122", 20)
for i in range(6):
    a = i * 2.4
    x, z = 0.414 + 0.081 * cos(a), 0.209 + 0.071 * sin(a)
    ball(x, 1.008, z, 0.057, "97b637" if i % 2 else "ffa127")
    ball(x + 0.018, 1.065, z, 0.017, "469442", 1.9, 0.5, (0.14, 0.22, -0.73))
finish("teaTray")


# Layered contact shadows
def shadow(x, y, z, r):
    for i in range(10):
        pot(
            x - 0.004 * i,
            y + i * 0.00009,
            z - 0.003 * i,
            [(0, r * (1 + i * 0.05)), (0.00005, r * (1 + i * 0.05))],
            "482222",
            16,
            depth=0.87,
        )


for x, z, r in [(0, 0.3, 0.18), (-0.42, 0.2, 0.164), (0.42, 0.2, 0.132)]:
    shadow(x, 0.941, z, r)
finish("contact", 0.057)
shadow(0, 0.001, 0, 0.086)
finish("jarShadow", 0.055)
for x, z, r in [
    (-1.13, 0.38, 0.102),
    (-1.39, 0.38, 0.092),
    (-0.988, 0.38, 0.067),
    (-0.99, 0.708, 0.058),
    (1.13, 0.32, 0.17),
    (-1.53, 0.75, 0.16),
    (1.499, 0.693, 0.13),
    (-1.63, 0.021, 0.12),
]:
    shadow(x, 0.959, z, r)
finish("sideShade", 0.06)

for s in [-1, 1]:
    for i in range(6):
        x = s * (0.854 + 0.24 * i + rand(-0.017, 0.017))
        h = rand(0.23, 0.382)
        c = random.choice([mint, clay, "699c55", "ba7326"])
        pot(x, 1.388, -1.656, [(0, 0.078), (0.02, 0.086), (0.65 * h, 0.088), (0.79 * h, 0.036), (h, 0.033)], c, 16)
        rim(x, 1.388 + h, -1.656, 0.035, 0.009, gold, 12)
        pot(x, 1.46, -1.656, [(0, 0.09), (0.085, 0.09)], cream, 16)
        ball(x, 1.5, -1.566, 0.024, c, 1.25, 0.25, n=8)
    # wicker pendant
    x = s * 1.64
    pipe([(x, 1.98, -0.56), (x, 3.25, -0.56)], 0.009, dark)
    ball(x, 1.86, -0.56, 0.117, "fff9bf")
    for i in range(22):
        a = i * tau / 22
        pipe(
            [
                (x + r * cos(a), y, -0.56 + r * sin(a))
                for y, r in [(2.11, 0.042), (2.042, 0.151), (1.97, 0.207), (1.84, 0.233)]
            ],
            0.009,
            "ffb444",
            6,
        )
    for i in range(6):
        rim(x, 1.838 + 0.02 * i, -0.56, 0.232 - 0.003 * i, 0.008, gold, 24)
    # trailing vines
    for j in range(5):
        x = s * rand(1.92, 2.34)
        for i in range(random.randint(6, 13)):
            ball(
                x + 0.045 * sin(i * 2),
                2.33 - 0.089 * i,
                -1.21 + 0.051 * j,
                0.063,
                random.choice(["50883c", "90b942", "b1cc56"]),
                1.5,
                0.49,
                (0.22, 0.2, (-1) ** i * 0.64),
                8,
            )
for x, z in [(1.13, 0.32), (-1.53, 0.75)]:
    pot(x, 0.963, z, [(0, 0.112), (0.016, 0.115), (0.077, 0.184), (0.106, 0.193)], wood)
    for i in range(5):
        rim(x, 0.99 + i * 0.02, z, 0.137 + 0.013 * i, 0.009, gold)
    for i in range(11):
        a = i * 2.4
        r = 0.13 * (i / 11) ** 0.5
        xx, yy, zz = x + r * cos(a), 1.164 - r * 0.78, z + r * sin(a)
        ball(xx, yy, zz, 0.063, random.choice(["ff9722", "ffc233", "d64927"]), 1.06)
        ball(xx + 0.018, yy + 0.062, zz, 0.019, "6f9835", 1.75, 0.43, (0, 0.3, -0.86), 8)
for x, z in [(1.499, 0.693), (-1.63, 0.021)]:
    pot(x, 0.963, z, [(0, 0.102), (0.05, 0.135), (0.197, 0.159), (0.21, 0.14)], cream)
    for y in [1.013, 1.148]:
        rim(x, y, z, 0.148, 0.009, mint)
    for i in range(22):
        a = i * 2.4
        r = rand(0.036, 0.203)
        ball(
            x + r * cos(a),
            1.446 - r,
            z + r * sin(a),
            rand(0.043, 0.08),
            random.choice(["699434", "96bc38", "377341"]),
            2.24,
            0.5,
            (0, -a, -r * 5),
            8,
        )
finish("extras")
pot(0, 0, 0, [(0, 0.058), (0.016, 0.067), (0.11, 0.083), (0.116, 0.078), (0.107, 0.072), (0.046, 0.057)], cream, 20)
rim(0, 0.109, 0, 0.08, 0.005, mint, 20)
pipe([(0.067 + 0.051 * sin(i * pi / 9), 0.065 + 0.038 * cos(i * pi / 9), 0) for i in range(10)], 0.01, mint)
finish("mug")
bpy.ops.wm.save_as_mainfile(filepath=str(out / "tea.blend"))
bpy.ops.export_scene.gltf(filepath=str(out / "tea.glb"), export_format="GLB", export_vertex_color="MATERIAL")
