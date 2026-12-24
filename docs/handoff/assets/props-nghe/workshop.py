import bpy, bmesh, random, sys
from math import sin, cos, tau, pi
from mathutils import Vector, Euler
from pathlib import Path

out = Path(sys.argv[-1])
bpy.ops.wm.read_factory_settings(use_empty=True)
random.seed(47)
rand = random.uniform
cream, gold, clay, dark, wood, mint, steel = "fff2d0", "efae48", "b34e30", "886046", "c89459", "28796b", "9eb5bc"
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
        if alpha == 0.999:
            m.node_tree.links.new(attr.outputs[1], bs.inputs["Alpha"])
        else:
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
        col.data[i].color_srgb = c if len(c) == 4 else (*c, 1)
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
        light = 0.76 + 0.30 * (y - lo) / h + 0.035 * sin(25 * x + 3 * z)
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


def save(name):
    assert not V
    bpy.ops.wm.save_as_mainfile(filepath=str(out / (name + ".blend")))
    bpy.ops.export_scene.gltf(
        filepath=str(out / (name + ".glb")), export_format="GLB", export_vertex_color="MATERIAL"
    )


def window(y=1.48):
    box(0, 1.5, -2.1, 14, 6, 0.14, "fff1cb")
    for i in range(-18, 19):
        box(i * 0.24, 0.5, -2, 0.236, 1.1, 0.08, random.choice(["d5ad7f", "e4b989", "dfb385"]))
    box(0, 1.07, -1.92, 10, 0.068, 0.12, wood)
    box(0, y, -1.93, 1.53, 1.36, 0.064, "fffad6")
    for sign in (-1,1):
        pipe([(sign*.68,y-.64,-1.88),(sign*.58,y+.12,-1.88),(sign*.33,y+.51,-1.88)],[.04,.024,.011],"c4a573")
        for i in range(15):
            x=sign*(.17+.037*i)
            ball(x,y+.51+.09*sin(19*x),-1.86,.135,random.choice(["d2df84","e5e995","b9da81"]),.89,.21,n=10)
        for i in range(16):
            x=sign*(.024+.044*i)
            ball(x,y-.49+.09*cos(9*x),-1.86,.15,random.choice(["b7cd74","b0cf7d","d0df8b"]),1.28,.19,n=10)
    for x in [-0.78, -0.43, 0, 0.43, 0.78]:
        box(x, y, -1.795, 0.043 if abs(x) < 0.77 else 0.092, 1.48, 0.068, wood)
    for h in [-0.69, 0, 0.69]:
        box(0, y + h, -1.792, 1.62, 0.055, 0.085, wood)
    box(0, y - 0.71, -1.735, 1.8, 0.074, 0.24, wood)
    for x in [-2.46, 2.46]:
        box(x, 1.32, -1.91, 0.126, 3, 0.12, wood)


def plant(x, y, z, r):
    pot(x, y, z, [(0, r * 0.7), (0.3 * r, r * 0.91), (1.21 * r, r), (1.31 * r, r * 0.94)], cream, 20)
    rim(x, y + 1.2 * r, z, r, 0.064 * r, mint, 20)
    for i in range(18):
        a = i * 2.4
        length = rand(0.29, 1.12)
        ball(
            x + r * length * cos(a),
            y + r * (3 - length),
            z + r * length * sin(a),
            r * rand(0.31, 0.44),
            random.choice(["82af52", "acc95c", "61945a"]),
            2.3,
            0.41,
            (0, -a, -length),
            8,
        )


def mat(x, y, z, r, depth=1):
    # Fade the baked contact patch into the countertop at the perimeter.
    start = len(V)
    pot(x, y, z, [(0, r), (0.0001, r * 0.72), (0.00018, r * 0.43), (0.0002, r * 0.1)], "ffffff", 24, depth=depth)
    for i in range(start, len(V)):
        a = [0, 0.12, 0.26, 0.38][(i - start) // 24]
        C[i] = (0.22, 0.12, 0.06, a)
