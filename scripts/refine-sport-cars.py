"""Blender 5.3 -b --factory-startup -P scripts/refine-sport-cars.py -- INPUT OUTPUT

INPUT holds sport.glb and supercar.glb after both split-car-driver-doors passes
(reference revision 40c8404e). Work in Blender world coordinates, nose at -Y.
"""
import sys
from math import cos, sin, pi
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

# Vertex colour, roughness, metallic. One packed strip keeps trim in one draw.
RUBBER = ("23252a", .87, 0)
TRIM = ("202532", .54, .12)
GLASS = ("374e63", .16, .33)
ALLOY = ("c0cbd5", .28, .64)
STEEL = ("616977", .4, .55)
BRAKE = ("e23014", .42, .18)
LED = ("edfbff", .17, .06)
RED = ("ff1826", .2, .07)
LENS = ("730c1c", .19, .2)
PALETTE = [RUBBER, TRIM, GLASS, ALLOY, STEEL, BRAKE, LED, RED, LENS]


def finishes(sport):
    paint = bpy.data.materials.new("Sport red" if sport else "Supercar orange")
    paint.use_nodes = True
    inputs = paint.node_tree.nodes.get("Principled BSDF").inputs
    inputs["Base Color"].default_value = (.71, .012, .021, 1) if sport else (1, .147, .006, 1)
    inputs["Roughness"].default_value, inputs["Metallic"].default_value = .27, .26
    trim = bpy.data.materials.new("Automotive trim")
    trim.use_nodes = True
    nodes, links = trim.node_tree.nodes, trim.node_tree.links
    strip = bpy.data.images.new("Surface", width=32, height=1, alpha=False)
    strip.colorspace_settings.name = "Non-Color"
    strip.pixels[:] = [v for _, rough, metal in PALETTE + [TRIM] * 7
                       for _ in range(2) for v in (1, rough, metal, 1)]
    strip.pack()
    tex = nodes.new("ShaderNodeTexImage")
    tex.image, tex.interpolation = strip, "Closest"
    rgb = nodes.new("ShaderNodeSeparateColor")
    links.new(tex.outputs[0], rgb.inputs[0])
    bsdf = nodes.get("Principled BSDF")
    for channel, name in [(1, "Roughness"), (2, "Metallic")]:
        links.new(rgb.outputs[channel], bsdf.inputs[name])
    return paint, trim


class Model:
    def __init__(self, obj):
        self.obj = obj
        self.inv = obj.matrix_world.inverted()
        self.points, self.faces, self.styles, self.normals = [], [], [], []

    def face(self, points, style, normals=None):
        start = len(self.points)
        self.points.extend(self.inv @ Vector(p) for p in points)
        self.faces.append(tuple(range(start, len(self.points))))
        self.styles.append(style)
        self.normals.extend(normals or [(0, 0, 0)] * len(points))

    def band(self, a, b, style, closed=True):
        for i in range(0 if closed else 1, len(a)):
            self.face([a[i-1], a[i], b[i], b[i-1]], style)

    def solid(self, a, b, style):
        self.band(a, b, style)
        self.face(a[::-1], style)
        self.face(b, style)

    def apply(self, materials):
        mesh = bpy.data.meshes.new(self.obj.name)
        indices = {}
        ids = [indices.setdefault(tuple(v), len(indices)) for v in self.points]
        mesh.from_pydata(list(indices), [], [tuple(ids[i] for i in face) for face in self.faces])
        for mat in materials:
            mesh.materials.append(mat)
        uv = mesh.uv_layers.new()
        colors = mesh.color_attributes.new(name="Color", type="BYTE_COLOR", domain="CORNER")
        for p, style in zip(mesh.polygons, self.styles):
            if not style:
                for i in p.loop_indices:
                    colors.data[i].color = (1, 1, 1, 1)
                continue
            p.material_index = 1
            finish, tint = style if len(style) == 2 else (style, style[0])
            u = (PALETTE.index(finish) + .5) / 16
            for i in p.loop_indices:
                uv.data[i].uv = (u, .5)
                rgb = bytes.fromhex(tint)
                if style == GLASS:
                    z = (self.obj.matrix_world @ self.points[i]).z
                    t = max(0, min(1, (z-.71)*2.7))
                    rgb = [c+t*d for c, d in zip((25, 36, 51), (58, 76, 85))]
                colors.data[i].color_srgb = (*[c / 255 for c in rgb], 1)
        mesh.normals_split_custom_set(self.normals)
        self.obj.data = mesh


def wheel(model, sport):
    obj = model.obj
    x, y, z = obj.matrix_world.translation
    side = 1 if x > 0 else -1
    vs = [obj.matrix_world @ v.co for v in obj.data.vertices]
    outer = max(side*v.x for v in vs)
    width = outer - min(side*v.x for v in vs)
    radius = (max(v.z for v in vs) - min(v.z for v in vs)) / 2

    def point(depth, r, angle):
        return (side*(outer-depth), y+radius*r*cos(angle), z+side*radius*r*sin(angle))

    def ring(depth, r, n=28):
        return [point(depth, r, 2*pi*i/n) for i in range(n)]

    # Rounded shoulders, recessed barrel, machined lip and rotor.
    profile = [(width, .73), (width, .91), (width-.026, 1), (.036, 1),
               (.009, .96), (0, .89), (.006, .76), (.003, .73),
               (.003, .68), (.048, .68), (.048, .58), (.042, .56)]
    for a, b, style in zip(profile, profile[1:],
                           [RUBBER]*6 + [STEEL, ALLOY, STEEL, TRIM, STEEL]):
        model.band(ring(*a), ring(*b), style)
    model.face(ring(width, .73)[::-1], TRIM)
    model.face(ring(.042, .56), (STEEL, "818a94"))
    count = 7 if sport else 5
    for i in range(count):
        a = 2*pi*i/count
        for direction in (-1, 1):
            fork = [( .13, 0), (.69, direction*.21-.045), (.69, direction*.21+.045)]
            def blade(depth):
                return [point(depth, r, a+t+.1*r) for r, t in fork]
            model.solid(blade(.032), blade(.006), ALLOY)
    model.solid(ring(.035, .226, 12), ring(.002, .226, 12), STEEL)
    model.face(ring(0, .125, 12), ALLOY)
    model.face([point(.037, r, a) for r, a in
                [(.35, -.42), (.6, -.37), (.6, .37), (.35, .42)]], BRAKE)
    return y, z, radius


def surface(sport, slot, rgb, pos):
    x, y, z = pos
    r, g, b = rgb
    if sport:
        if slot in (1, 2):
            return LENS
        if slot == 3:
            return TRIM
        if r > 185:
            return None
        glass = r < 55
    else:
        if r > 245 and g < 90:
            return LENS
        if r > 245 and 150 < g < 205:
            return None
        if y < -1.45 and z > .42:
            return TRIM
        glass = z > .72 and abs(x) < .81 and -1.4 < y < 1.55 and r > 60
    if glass:
        return GLASS
    if r > 100 or (abs(x) > .82 and .72 < z < .94 and -.8 < y < -.3):
        return STEEL
    if y > 1.1 and z > .79:
        return STEEL, "393f4b"
    return TRIM


def round_edges(obj):
    # Weld UV splits only on the fixed shell. Leave sill, jambs and hinges intact.
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=.00001)
    bm.normal_update()
    edges = [e for e in bm.edges if e.is_manifold and e.calc_length() > .07
             and .45 < e.calc_face_angle() < 2.3
             and all(abs((obj.matrix_world @ v.co).y) > 1.08 for v in e.verts)
             and all(f.material_index == 0 for f in e.link_faces)]
    bmesh.ops.bevel(bm, geom=edges, offset=.009, segments=2, affect='EDGES',
                    clamp_overlap=True)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()


def shell(model, sport):
    obj = model.obj
    mesh = obj.data
    image = next(n.image for n in obj.material_slots[0].material.node_tree.nodes
                 if n.type == "TEX_IMAGE" and n.image.colorspace_settings.name == "sRGB")
    w, h = image.size
    pixels = image.pixels[:]
    for p in mesh.polygons:
        verts = [obj.matrix_world @ mesh.vertices[i].co for i in p.vertices]
        if obj.material_slots[p.material_index].name.startswith("Cabin"):
            style = TRIM, "322e2c"
        else:
            uv = mesh.uv_layers.active.data
            u, v = sum((uv[i].uv for i in p.loop_indices), Vector((0, 0))) / len(verts)
            j = (int(u*w) % w + int(v*h) % h*w)*4
            rgb = [round(c**.4545*255) for c in pixels[j:j+3]]
            style = surface(sport, p.material_index, rgb, obj.matrix_world @ p.center)
        model.face(verts, style, [mesh.corner_normals[i].vector.copy() for i in p.loop_indices])


def details(model, sport, axles):
    obj = model.obj
    tree = BVHTree.FromPolygons([obj.matrix_world @ v.co for v in obj.data.vertices],
                                [p.vertices[:] for p in obj.data.polygons])

    def beam(a, b, width, height, style):
        a, b = Vector(a), Vector(b)
        u = (b-a).normalized().cross(Vector((0, 0, 1))).normalized()*width/2
        v = (b-a).normalized().cross(u).normalized()*height/2
        def end(c):
            return [c-u-v, c+u-v, c+u+v, c-u+v]
        model.solid(end(a), end(b), style)

    for s in (-1, 1):
        # Follow the slope of the original headlamp housing.
        def lens(x, y):
            p = tree.ray_cast((s*x, y, 2), (0, 0, -1))[0]
            return p + Vector((0, 0, .009))
        y = -1.977 if sport else -1.786
        for x in (.535, .642):
            c = lens(x, y)
            def circle(r, depth):
                return [c + Vector((r*cos(i*pi/8), r*sin(i*pi/8),
                                    depth+r*.46*sin(i*pi/8)-s*.18*r*cos(i*pi/8))) for i in range(16)]
            model.band(circle(.049, -.009), circle(.045, .008), STEEL)
            model.band(circle(.045, .008), circle(.033, .008), LED)
            model.band(circle(.033, .008), circle(.026, .004), GLASS)
            model.face(circle(.026, .004), (GLASS, "99c6eb"))
        a = lens(.455, -2.059) if sport else lens(.54, -1.93)
        b = lens(.68, -2.015) if sport else lens(.677, -1.857)
        beam(a, b, .022, .014, LED)
        beam(b, lens(.706, -1.86 if sport else -1.64), .021, .014, LED)
        if sport:
            for x, depth in [(.515, 1.967), (.632, 1.955)]:
                def tail(r, d):
                    return [(s*x+r*cos(i*pi/8), d, .543-r*sin(i*pi/8)) for i in range(16)]
                model.band(tail(.052, depth-.027), tail(.049, depth), LENS)
                model.band(tail(.049, depth), tail(.032, depth), RED)
                model.face(tail(.032, depth), LENS)
        else:
            for z in (.707, .743):
                beam((s*.47, 2.139-(z-.707)*.48, z), (s*.763, 2.046-(z-.707)*.48, z+.011), .024, .018, RED)
        for z in (.215, .255, .295):
            if sport:
                beam((0, -2.184, z), (s*.48, -2.107, z), .019, .012, STEEL)
            else:
                beam((s*.29, -2.192, z), (s*.64, -2.024, z), .026, .014, STEEL)
        # Carbon end plates follow the leading and trailing corners of the wing.
        def plate(offset):
            outline = ([(.74, 1.78, .85), (.765, 1.99, .849), (.765, 2, .91), (.74, 1.82, .889)]
                       if sport else [(.861, 1.89, .954), (.80, 2.09, .968),
                                      (.80, 2.09, 1.034), (.861, 1.89, 1.006)])
            return [(s*(x+offset), y, z) for x, y, z in outline][::s]
        model.solid(plate(-.011), plate(.004), TRIM)
        # Supercar arches are bevelled on the actual shell.
        if not sport:
            continue
        for y, z, r in axles:
            def arch(dr, dx):
                result = []
                for i in range(21):
                    t = pi*i/20
                    py, pz = y+(r+dr)*cos(t), z+(r+dr)*sin(t)
                    p = tree.ray_cast((s*2, py, pz), (-s, 0, 0))[0]
                    result.append((s*(abs(p.x)+dx), py, pz) if p and s*p.x > .86 else None)
                return result
            a, b = arch(.043, .006), arch(.060, .003)
            for i in range(20):
                quad = [a[i], b[i], b[i+1], a[i+1]]
                if all(quad) and max(q[0] for q in quad)-min(q[0] for q in quad) < .035:
                    model.face(quad[::s], None)


def mirror(model, sport):
    s = 1 if model.obj.name == "door_driver" else -1
    x, y, z = (.895, -.46, .841) if sport else (.902, -.614, .791)
    def oval(r, depth):
        return [(s*x+.069*r*cos(i*pi/8), y+depth, z-.032*r*sin(i*pi/8)) for i in range(16)]
    model.band(oval(1, -.017), oval(.94, 0), TRIM)
    model.face(oval(.94, 0), (GLASS, "aac5d7"))


def build(source, output):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(source))
    sport = source.stem == "sport"
    materials = finishes(sport)
    axles = []
    scene = bpy.context.scene
    for obj in scene.objects:
        if obj.name.startswith("wheel_"):
            model = Model(obj)
            axle = wheel(model, sport)
            if obj.matrix_world.translation.x > 0:
                axles.append(axle)
            model.apply(materials)
    assert len(axles) == 2
    for name in ("door_driver", "door_passenger", "Wheel_H_Car Color_0" if sport else "Cube_0"):
        model = Model(scene.objects[name])
        if name == "Cube_0":
            round_edges(model.obj)
        shell(model, sport)
        if not name.startswith("door"):
            details(model, sport, axles)
        else:
            mirror(model, sport)
        model.apply(materials)
    triangles = sum(len(o.data.loop_triangles) for o in scene.objects if o.type == "MESH")
    assert triangles <= 11000, triangles
    bpy.ops.export_scene.gltf(filepath=str(output), export_format="GLB",
        export_vertex_color="ACTIVE", export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6, export_draco_position_quantization=16,
        export_draco_normal_quantization=12)


src, dst = map(Path, sys.argv[sys.argv.index("--")+1:])
assert src.resolve() != dst.resolve()
dst.mkdir(parents=True, exist_ok=True)
for filename in ("sport.glb", "supercar.glb"):
    build(src / filename, dst / filename)
