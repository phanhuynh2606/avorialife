"""Build Bắc Bộ Phủ in Blender 5.3. Dimensions are in metres; street is -Y."""

import json
import math
import struct
from collections import defaultdict
from pathlib import Path
from tempfile import TemporaryDirectory

import bpy
import numpy as np
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
DESIGN = ROOT / "design/landmarks"
GLB = ROOT / "apps/web/public/models/city/bac_bo_phu.glb"
OCHRE, IVORY, STONE, SLATE, GREEN, GLASS, LOBBY, IRON, BRONZE, GLOBE, CANOPY = (
    "Ochre plaster", "Ivory limestone", "Rusticated limestone", "Blue-grey slate",
    "Green painted joinery", "Reflective glazing", "Warm entrance glazing",
    "Wrought iron", "Patinated bronze", "Opal glass globes", "Amber canopy glazing",
)
FLAG = "Vietnamese flag"
REPEAT = {OCHRE: 3.2, IVORY: 2.7, STONE: 2.7, SLATE: 3.6, GREEN: 1.3}
FENCE_Y = -13.6


def material(name, color, roughness, metallic=0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.diffuse_color = (*color, 1)
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metallic
    return mat, shader


def texture(name, pixels, folder, data=False):
    height, width, _ = pixels.shape
    img = bpy.data.images.new(name, width=width, height=height, alpha=False)
    img.colorspace_settings.name = "Non-Color" if data else "sRGB"
    rgba = np.ones((height, width, 4), dtype=np.float32)
    rgba[:, :, :3] = np.clip(pixels, 0, 1)
    img.pixels.foreach_set(rgba.ravel())
    file = folder / f"{name}.png"
    img.filepath_raw = str(file)
    img.file_format = "PNG"
    img.save()
    img.pack()
    assert img.packed_file and img.packed_file.size > 0, name
    img.filepath = f"//{file.name}"
    file.unlink()
    return img


def materials(folder):
    axis = np.arange(512, dtype=np.float32) / 512
    u, v = np.meshgrid(axis, axis)
    rng = np.random.default_rng(1919)
    grain = rng.normal(0, .55, u.shape).clip(-2, 2)
    patina = sum(np.sin(math.tau * (a*u+b*v) + rng.uniform(0, math.tau)) / 6
                 for a, b in [(1, 2), (-3, 1), (6, 3), (9, -5), (17, 7), (21, -12)])
    streak = np.sin(math.tau * 11*u + patina) * np.sin(math.tau * 2*v)
    lx = (u*8 + (np.floor(v*14) % 2)*.5) % 1
    ly = v*14 % 1
    slate_joint = np.maximum(np.exp(-ly*32), np.exp(-np.minimum(lx, 1-lx)*60)*.56)
    stone_pits = np.maximum(grain + patina - .48, 0)
    specs = (
        (OCHRE, "#e2b64b", .82, 0, 1+patina*.11+streak*.024+grain*.021, grain*.08+patina*.45, None),
        (IVORY, "#f4eee0", .73, 0, 1+patina*.095+streak*.021+grain*.027, grain*.10+patina*.36, None),
        (STONE, "#a99b87", .86, 0, 1+patina*.23+grain*.06-stone_pits*.135, patina*.60-stone_pits*.9, None),
        (SLATE, "#384450", .49, .19, 1+patina*.17+grain*.026-slate_joint*.35, grain*.09-slate_joint*.9, None),
        (GREEN, "#24493e", .57, 0, 1+patina*.15+streak*.085+grain*.025, streak*.25+grain*.095, None),
        (GLASS, "#23353c", .16, .24, 1+patina*.35+np.cos(math.tau*(u+v))*.18, None, None),
        (LOBBY, "#58442b", .19, .14, 1+patina*.30+streak*.08, None, ((.42, .21, .07), .22)),
        (IRON, "#292f30", .46, .77, 1+patina*.20+grain*.045, grain*.13, None),
        (BRONZE, "#9b7140", .35, .79, 1+patina*.21+np.sin(math.tau*91*v)*.071, grain*.09, None),
        (GLOBE, "#f4e2b3", .35, 0, 1+patina*.07, None, ((1, .72, .36), .8)),
        (CANOPY, "#746749", .31, .28, 1+patina*.19+grain*.12, None, None),
    )
    result = {}
    for name, srgb, rough, metal, field, relief, emit in specs:
        rgb = np.array([int(srgb[i:i+2], 16)/255 for i in (1, 3, 5)])
        linear = ((rgb + .055) / 1.055)**2.4
        mat, shader = material(name, linear, rough, metal)
        result[name] = mat
        tree = mat.node_tree

        def sample(role, pixels, row, data=False):
            node = tree.nodes.new("ShaderNodeTexImage")
            node.label = role
            node.location = (-720, row)
            node.image = texture(f"{name} - {role}", pixels, folder, data)
            return node.outputs["Color"]

        tree.links.new(sample("Albedo", rgb*field[:, :, None], 280), shader.inputs["Base Color"])
        if emit:
            shader.inputs["Emission Color"].default_value = (*emit[0], 1)
            shader.inputs["Emission Strength"].default_value = emit[1]
        if relief is None:
            continue
        h = relief[::2, ::2]
        dx = np.roll(h, 1, 1) - np.roll(h, -1, 1)
        dy = np.roll(h, 1, 0) - np.roll(h, -1, 0)
        normal = np.stack([dx, dy, np.ones_like(h)], -1)
        normal /= np.linalg.norm(normal, axis=-1, keepdims=True)
        node = tree.nodes.new("ShaderNodeNormalMap")
        node.inputs["Strength"].default_value = .54
        node.location = (-270, -310)
        tree.links.new(sample("Normal", normal*.5+.5, -360, True), node.inputs["Color"])
        tree.links.new(node.outputs["Normal"], shader.inputs["Normal"])
        orm = np.stack([np.ones_like(h), rough+patina[::2, ::2]*.12, np.full_like(h, metal)], -1)
        separate = tree.nodes.new("ShaderNodeSeparateColor")
        separate.location = (-270, 30)
        tree.links.new(sample("Roughness and metallic", orm, -40, True), separate.inputs["Color"])
        tree.links.new(separate.outputs["Green"], shader.inputs["Roughness"])
        tree.links.new(separate.outputs["Blue"], shader.inputs["Metallic"])
    points = [(.5+math.cos(a)*r/3, .5+math.sin(a)*r/2)
              for i in range(10) for a,r in [(math.pi/2+i*math.pi/5,.60 if i%2 == 0 else .229)]]
    star = np.zeros(u.shape, dtype=bool)
    for (x0,y0),(x1,y1) in zip(points, points[1:]+points[:1]):
        if abs(y1-y0) > 1e-6:
            star ^= ((v>y0) != (v>y1)) & (u < x0+(x1-x0)*(v-y0)/(y1-y0))
    flag_pixels = np.where(star[:, :, None], [.99,.82,.12], [.78,.062,.075])
    flag, shader = material(FLAG, (.58,.008,.01), .82)
    tex = flag.node_tree.nodes.new("ShaderNodeTexImage")
    tex.image = texture(FLAG, flag_pixels*(1+patina*.09)[:, :, None], folder)
    flag.node_tree.links.new(tex.outputs["Color"], shader.inputs["Base Color"])
    result[FLAG] = flag
    return result


class Geometry:
    """Build each material in one origin-aligned mesh for one runtime draw call."""

    def __init__(self):
        self.parts = defaultdict(lambda: ([], []))

    def add(self, mat, points, faces, smooth=False, uv=None):
        verts, polys = self.parts[mat]
        start = len(verts)
        verts.extend(points)
        for face in faces:
            polys.append(([start+i for i in face], smooth, [uv[i] for i in face] if uv else None))

    def meshes(self, mats):
        objects = []
        for name, (verts, polys) in self.parts.items():
            mesh = bpy.data.meshes.new(name)
            mesh.from_pydata(verts, [], [face for face, _, _ in polys])
            assert not mesh.validate(), name
            mesh.update()
            uv = mesh.uv_layers.new(name="Metre UVs")
            repeat = REPEAT.get(name, 1.8)
            for poly, (_, smooth, coords) in zip(mesh.polygons, polys):
                poly.use_smooth = smooth
                if coords is None:
                    axis = max(range(3), key=lambda i: abs(poly.normal[i]))
                    a, b = ((1, 2), (0, 2), (0, 1))[axis]
                    sign = (1 if poly.normal[axis] > 0 else -1) * (1 if axis != 1 else -1)
                    coords = [(sign*verts[i][a], verts[i][b]) for i in poly.vertices]
                for loop, (u, v) in zip(poly.loop_indices, coords):
                    uv.data[loop].uv = (u/repeat, v/repeat)
            mesh.materials.append(mats[name])
            obj = bpy.data.objects.new(name, mesh)
            bpy.context.scene.collection.objects.link(obj)
            objects.append(obj)
        return objects


G = Geometry()


def frame(x, y, tx=1, ty=0):
    return lambda u, d, z: (x + tx*u + ty*d, y + ty*u - tx*d, z)


WORLD = frame(0, 0)


def rect(left, right, bottom, top):
    return [(left, bottom), (right, bottom), (right, top), (left, top)]


def face(g, mat, outline, depth):
    G.add(mat, [g(u, depth, z) for u, z in outline], [tuple(range(len(outline)))])


def prism(g, mat, outline, back, front):
    n = len(outline)
    points = [g(u, d, z) for d in (front, back) for u, z in outline]
    faces = [tuple(range(n)), tuple(reversed(range(n, n*2)))]
    faces.extend((i, i+n, (i+1)%n+n, (i+1)%n) for i in range(n))
    G.add(mat, points, faces)


def box(g, mat, left, right, bottom, top, back, front):
    prism(g, mat, rect(left, right, bottom, top), back, front)


def courses(g, mat, left, right, profile, back=-.10):
    section = [(back, profile[0][0]), *((d, z) for z, d in profile), (back, profile[-1][0])]
    n = len(section)
    points = [g(u, d, z) for u in (left, right) for d, z in section]
    faces = [tuple(range(n)), tuple(reversed(range(n, 2*n)))]
    faces.extend((i, i+n, (i+1)%n+n, (i+1)%n) for i in range(n))
    G.add(mat, points, faces)


def arc(x, spring, radius, rise, steps=12):
    return [(x+radius*math.cos(i*math.pi/steps), spring+rise*math.sin(i*math.pi/steps))
            for i in range(steps+1)]


def sweep(g, mat, path, radius, sides=5):
    points = []
    path = [Vector(g(*p)) for p in path]
    for i, p in enumerate(path):
        tangent = (path[min(i+1, len(path)-1)] - path[max(i-1, 0)]).normalized()
        ref = Vector((0, 0, 1)) if abs(tangent.z) < .93 else Vector((0, 1, 0))
        a = tangent.cross(ref).normalized()
        b = tangent.cross(a)
        points.extend(tuple(p + radius*(math.cos(j*math.tau/sides)*a +
                                       math.sin(j*math.tau/sides)*b)) for j in range(sides))
    faces = [(i*sides+j, i*sides+(j+1)%sides, (i+1)*sides+(j+1)%sides, (i+1)*sides+j)
             for i in range(len(path)-1) for j in range(sides)]
    G.add(mat, points, faces, smooth=True)


def lathe(g, mat, x, d, z, profile, sides=8):
    center = g(x, d, z)
    points = [(center[0]+r*math.cos(a*math.tau/sides),
               center[1]+r*math.sin(a*math.tau/sides), z+h)
              for h, r in profile for a in range(sides)]
    faces = [(i*sides+j, i*sides+(j+1)%sides, (i+1)*sides+(j+1)%sides, (i+1)*sides+j)
             for i in range(len(profile)-1) for j in range(sides)]
    G.add(mat, points, faces, smooth=True)


def oval(g, mat, x, d, z, rx, rz, border, pane=None, steps=16, bevel=True):
    rings = [[(x+rx*k*math.cos(a*math.tau/steps), z+rz*k*math.sin(a*math.tau/steps))
              for a in range(steps)] for k in (1-border, 1)]
    points = [g(u, depth, h) for depth in ((d, d-.07) if bevel else (d,)) for ring in rings for u, h in ring]
    faces = []
    for i in range(steps):
        j = (i+1)%steps
        faces.append((i, steps+i, steps+j, j))
        if bevel:
            faces.extend([(i, j, 2*steps+j, 2*steps+i), (steps+j, steps+i, 3*steps+i, 3*steps+j)])
    G.add(mat, points, faces)
    if pane:
        face(g, pane, rings[0], d-.046)


def architrave(g, x, bottom, spring, width, rise, d, scale=1):
    rows = [arc(x, spring, width/2+w*scale, rise+w*scale, 10) for w in (0,.035,.17,.193)]
    points = [g(u, depth, z) for row, depth in zip(rows, (d-.085,d+.054,d+.054,d-.081)) for u,z in row]
    G.add(IVORY, points, [(i+11*j,i+11*(j+1),i+11*(j+1)+1,i+11*j+1)
                          for j in range(3) for i in range(10)])
    for side in (-1, 1):
        edge = x+side*(width/2+.066*scale)
        box(g, IVORY, edge-.086*scale, edge+.086*scale, bottom-.05, spring+.013, d-.11, d+.055)
    top = spring+rise
    prism(g, IVORY, [(x-.105*scale, top-.115*scale), (x+.105*scale, top-.115*scale),
                     (x+.17*scale, top+.23*scale), (x-.17*scale, top+.23*scale)], d-.06, d+.12)


def opening(g, x, width, bottom, spring, rise, base, top, masonry, grate=False, entrance=False):
    left, right = x-width/2, x+width/2
    if bottom > base:
        face(g, masonry, rect(left, right, base, bottom), 0)
    head = arc(x, spring, width/2, rise) if rise else [(right, spring), (left, spring)]
    for (a, za), (b, zb) in zip(head, head[1:]):
        face(g, masonry, [(b, zb), (a, za), (a, top), (b, top)], 0)
    face(g, GREEN, [(right, bottom), *head, (left, bottom)], -.16)
    for a, b in ((left, right), (right, left)):
        flip = 1 if b > a else -1
        G.add(masonry, [g(a, d, z) for d, z in [(0, bottom), (0, spring), (-.21, spring), (-.21, bottom)]],
              [(0, 1, 2, 3) if flip == -1 else (3, 2, 1, 0)])
    for (a, za), (b, zb) in zip(head, head[1:]):
        G.add(masonry, [g(a, 0, za), g(b, 0, zb), g(b, -.21, zb), g(a, -.21, za)], [(0, 1, 2, 3)])
    glazing = LOBBY if entrance else GLASS
    if grate:
        face(g, IRON, [(right-.043, bottom+.045), *arc(x, spring, width/2-.043, rise-.038),
                       (left+.043, bottom+.045)], -.15)
        for u in np.linspace(left+.1, right-.1, 6):
            face(g, IRON, rect(u-.016, u+.016, bottom+.034, spring+.046), -.045)
        for z in (bottom+.14, spring-.055):
            box(g, IRON, left+.04, right-.04, z, z+.032, -.13, -.03)
    else:
        inset = .063
        glass_head = (arc(x, spring-.018, width/2-inset, rise-.044) if rise else
                      [(right-inset, spring-inset), (left+inset, spring-inset)])
        face(g, glazing, [(right-inset, bottom+inset), *glass_head, (left+inset, bottom+inset)], -.143)
        for j in (-1, 0, 1):
            u = x+j*width*.235
            wb = .038 if j == 0 else .018
            face(g, GREEN, rect(u-wb, u+wb, bottom+.03, spring-.04), -.09)
        for j in range(1, 5):
            z = bottom+(spring-bottom)*j/5
            face(g, GREEN, rect(left+.045, right-.045, z-.018, z+.019), -.083)
        if rise:
            face(g, GREEN, rect(left+.03, right-.03, spring-.04, spring+.036), -.086)
            for j in (-1, 0, 1):
                u = x+j*width*.24
                z = spring+(rise-.064)*math.sqrt(1-(2*(u-x)/width)**2)
                face(g, GREEN, rect(u-.018, u+.018, spring, z), -.093)


def shutter(g, x, bottom, top, side):
    hinge = g(x, .045, 0)
    along = Vector(g(1, 0, 0))-Vector(g(0, 0, 0))
    outward = Vector(g(0, 1, 0))-Vector(g(0, 0, 0))
    tangent = along*.91+outward*(side*.4146)
    h = frame(hinge[0], hinge[1], tangent.x, tangent.y)
    left, right = sorted((0, side*.39))
    box(h, GREEN, left, right, bottom, top, -.03, .032)
    for u in (left+.025, right-.025):
        face(h, GREEN, rect(u-.025,u+.025,bottom,top), .073)
    for z in np.arange(bottom+.075, top-.055, .085):
        outline = [(left+.049,.072,z),(right-.049,.072,z),
                   (right-.049,.038,z+.054),(left+.049,.038,z+.054)]
        G.add(GREEN, [h(*p) for p in outline], [(0,1,2,3)])
    for z in (bottom, (top+bottom)/2, top-.054):
        face(h, GREEN, rect(left,right,z,z+.054), .079)


def baluster(g, x, d, z, height=.67, width=.105):
    profile = [(0,.82),(.34,1),(.72,.5),(1,.84)]
    lathe(g, IVORY, x, d, z, [(t*height, r*width) for t, r in profile], 4)


def balcony(g, x, z, width, out):
    left, right = x-width/2, x+width/2
    courses(g, IVORY, left, right,
            [(z-.18, out-.10), (z-.11, out), (z-.045, out+.033), (z+.065, out+.033)])
    for edge in (left+.10, right-.10):
        box(g, IVORY, edge-.085, edge+.085, z+.04, z+.61, -.06, out+.02)
    for x in np.linspace(left+.28, right-.28, max(3, int(width/.41))):
        baluster(g, x, out-.115, z+.065, .47, .076)
    courses(g, IVORY, left, right,
            [(z+.52, out), (z+.57, out+.052), (z+.635, out+.052)], out-.23)


def pediment(g, x, z, half, rise, d, field):
    left, right = x-half, x+half
    prism(g, field, [(left, z), (right, z), (x, z+rise)], -.19, d-.13)
    courses(g, IVORY, left-.09, right+.09,
            [(z-.13, d-.11), (z-.05, d+.015), (z+.025, d+.015)])
    for a, b in ((left-.14, x), (x, right+.14)):
        za, zb = (z, z+rise) if a < x else (z+rise, z)
        prism(g, IVORY, [(a, za-.025), (b, zb-.025), (b, zb+.175), (a, za+.175)], d-.20, d+.02)
        prism(g, IVORY, [(a, za+.15), (b, zb+.15), (b, zb+.24), (a, za+.24)], d-.16, d+.10)


def ornament(g, x, z, rx, rz, d):
    oval(g, IVORY, x, d, z, rx, rz, .24, IVORY, 18)
    for side in (-1, 1):
        scroll = [(x+side*(rx+.07+i*.035)*math.cos(a), d+.015, z+rz*.73+i*.035*math.sin(a))
                  for i, a in enumerate(np.linspace(-.72, .57, 5))]
        sweep(g, IVORY, scroll, .034, 5)
        path = [(x+side*(rx+.055)-side*rx*.28*math.sin(t), d-.012,
                 z+rz*math.cos(t)) for t in np.linspace(.30, 2.60, 9)]
        sweep(g, IVORY, path, .046, 5)
    prism(g, IVORY, [(x-.11, z-rz+.07), (x-.19, z-rz-.08), (x, z-rz-.23),
                     (x+.19, z-rz-.08), (x+.11, z-rz+.07)], d-.11, d+.045)


def window_bay(g, x, entrance=False, formal=False):
    w = 3.05 if entrance else 1.37
    opening(g, x, w, 2.17 if not entrance else 1.80, 4.45 if not entrance else 4.59,
            .64 if not entrance else .85, 1.80, 5.62, OCHRE, entrance=entrance)
    architrave(g, x, 2.17 if not entrance else 1.8, 4.45 if not entrance else 4.59,
               w, .64 if not entrance else .85, .085, 1.3 if entrance else .91)
    if not entrance:
        balcony(g, x, 1.92, 1.72, .26)
    w = 2.26 if entrance else 1.40
    opening(g, x, w, 6.14, 9.25 if entrance else 8.96, 0, 5.62, 10.16, OCHRE, entrance=entrance)
    for side in (-1, 1):
        edge = x+side*(w/2+.082)
        box(g, IVORY, edge-.063, edge+.063, 6.10, 9.29 if entrance else 9.02, -.035, .069)
        if not entrance:
            shutter(g, x+side*(w/2+.11), 6.23, 8.78, side)
    if entrance or formal:
        pediment(g, x, 9.34 if entrance else 9.13, w/2+.23, .32, .15, OCHRE)
    else:
        courses(g, IVORY, x-w/2-.19, x+w/2+.19, [(8.96,.075),(9.06,.15),(9.16,.16),(9.21,.091)])
        box(g, IVORY, x-.097, x+.097, 8.91, 9.25, .05, .201)
    if not entrance:
        balcony(g, x, 6.01, 1.95, .40)
        box(g, IVORY, x-.8, x+.8, 5.44, 5.79, -.02, .068)
        for offset in (-.49, 0, .49):
            oval(g, OCHRE, x+offset, .101, 5.62, .178, .12, .20, IVORY, 8, bevel=False)


def pilaster(g, x, d=.10, base=1.8, top=10.02, width=.38):
    box(g, IVORY, x-width/2, x+width/2, base+.19, top-.38, d-.15, d+.07)
    for z, w, h in ((base, width+.16, .20), (base+.21, width+.06, .12),
                    (top-.40, width+.05, .09), (top-.20, width+.22, .14),
                    (top-.06, width+.26, .09)):
        box(g, IVORY, x-w/2, x+w/2, z, z+h, d-.16, d+.14)
    for s in (-1, 1):
        oval(g, IVORY, x+s*width*.39, d+.18, top-.26, .08, .074, .36, IVORY, 8, bevel=False)


def elevation(g, half, centers, front=False, pavilion=False):
    lower_openings = [(x, .75) for x in centers if not (front and x == 0)]
    # Deep shadow lines between projecting basement courses.
    box(g, STONE, -half, half, 0, .22, -.24, .015)
    sections = list(zip([-half, *(x+w/2 for x,w in lower_openings)],
                        [*(x-w/2 for x,w in lower_openings), half]))
    for a, b in sections:
        face(g, STONE, rect(a,b,.21,1.61), -.057)
        for z in (.23, .57, .91, 1.25):
            courses(g, STONE, a,b, [(z,.009),(z+.316,.009)], -.058)
    for x, width in lower_openings:
        opening(g, x, width, .29, 1.17, .25, .22, 1.61, STONE, grate=True)
        architrave(g, x, .27, 1.17, width, .25, .014, .60)
    courses(g, IVORY, -half, half, [(1.58,.025),(1.64,.065),(1.69,.12),(1.80,.16),(1.86,.10)])
    lower, upper = -half, -half
    for x in centers:
        door = front and x == 0
        low_half, high_half = (1.525, 1.13) if door else (.685, .70)
        face(g, OCHRE, rect(lower, x-low_half, 1.8, 5.62), 0)
        face(g, OCHRE, rect(upper, x-high_half, 5.62, 10.16), 0)
        window_bay(g, x, door, pavilion)
        lower, upper = x+low_half, x+high_half
    face(g, OCHRE, rect(lower, half, 1.8, 5.62), 0)
    face(g, OCHRE, rect(upper, half, 5.62, 10.16), 0)
    for x in (-half+.22, half-.22):
        pilaster(g, x)
        for z in np.arange(2.18, 9.7, .72):
            face(g, IVORY, rect(x-.245,x+.245,z,z+.51), .067)
    courses(g, IVORY, -half, half, [(5.34,.048),(5.39,.13),(5.46,.13),(5.49,.052)])
    courses(g, IVORY, -half, half,
            [(9.71,.02),(9.77,.13),(9.87,.13),(9.92,.08),(10.24,.08),
             (10.3,.15),(10.38,.23),(10.48,.29),(10.62,.29),(10.67,.18),(10.8,.18)])
    for x in np.arange(-half+.23, half-.14, .52):
        box(g, IVORY, x-.102, x+.102, 10.09, 10.30, .068, .215)
    if front:
        for a, b in zip(centers, centers[1:]):
            ornament(g, (a+b)/2, 8.42, .20, .48, .068)


def building():
    sections = [(-21, -14.5, 10, [-18.7, -15.9]),
                (-14.5, -6.45, 9.68, [-12.75, -10.15, -7.63]),
                (-6.45, 6.45, 10, [-4.53, 0, 4.53]),
                (6.45, 14.5, 9.68, [7.63, 10.15, 12.75]),
                (14.5, 21, 10, [15.9, 18.7])]
    for direction in (1, -1):
        for i, (a,b,d,centers) in enumerate(sections):
            mid = (a+b)/2
            g = frame(direction*mid, -direction*d, direction)
            elevation(g, (b-a)/2, [x-mid for x in centers],
                      front=direction == 1 and i == 2, pavilion=i in (0, 4))
            if direction == 1 and i != 2:
                for x, nxt in zip(centers, centers[1:]):
                    ornament(g, (x+nxt)/2-mid, 8.28, .215, .46, .066)
            if i < len(sections)-1:
                next_d = sections[i+1][2]
                turn = frame(direction*b, -direction*(d+next_d)/2, 0, direction*(1 if d>next_d else -1))
                box(turn, OCHRE, -.16, .16, 1.8, 10.62, -.048, .02)
                box(turn, STONE, -.16, .16, 0, 1.8, -.048, .03)
    for side in (-1, 1):
        elevation(frame(side*21, 0, 0, side), 10, [-7.38, -4.46, -1.54, 1.54, 4.46, 7.38])
    # Underfloor cap and roof deck close the four masonry elevations.
    box(WORLD, STONE, -20.97, 20.97, 0, .13, -9.95, 9.95)
    box(WORLD, OCHRE, -20.95, 20.95, 10.58, 10.8, -9.67, 9.67)


def rail_roof(g, left, right):
    courses(g, IVORY, left, right, [(10.78,.06),(10.84,.13),(10.93,.135)])
    courses(g, IVORY, left, right, [(11.37,.10),(11.43,.162),(11.52,.16)], -.13)
    for x in np.arange(left+.19, right, .61):
        baluster(g, x, .012, 10.91, .48, .093)
    count = max(2, round((right-left)/4.9)+1)
    for x in np.linspace(left+.16, right-.16, count):
        box(g, IVORY, x-.14, x+.14, 10.87, 11.56, -.13, .146)
        box(g, IVORY, x-.18, x+.18, 11.52, 11.63, -.18, .175)


def hip(x, y, levels, seam_step=.88):
    rings = [[(x+a*w, y+b*d, z) for a,b in [(-1,-1),(1,-1),(1,1),(-1,1)]] for w,d,z in levels]
    for low, high in zip(rings, rings[1:]):
        for j in range(4):
            k = (j+1)%4
            points = [low[j], low[k], high[k], high[j]]
            width = math.dist(low[j], low[k])
            slope = math.dist(low[j], high[j])
            uv = [(0,0),(width,0),(width,slope),(0,slope)]
            G.add(SLATE, points, [(0,1,2,3)], uv=uv)
            if low == rings[0]:
                for s in np.linspace(0, 1, max(3, round(width/seam_step)), endpoint=False):
                    a = Vector(low[j]).lerp(Vector(low[k]), s)
                    b = Vector(high[j]).lerp(Vector(high[k]), s)
                    sweep(WORLD, SLATE, [(a.x,-a.y,a.z+.038),(b.x,-b.y,b.z+.038)], .041, 5)
    G.add(SLATE, rings[-1], [(0,1,2,3)])
    for low, high in zip(rings, rings[1:]):
        for a, b in zip(low, high):
            sweep(WORLD, SLATE, [(a[0],-a[1],a[2]+.066),(b[0],-b[1],b[2]+.066)], .081, 6)


def dormer(g, x, z, width, ocular=False):
    if ocular:
        oval(g, IVORY, x, .23, z+.69, width*.55, .58, .26, GLASS)
        oval(g, IVORY, x, .17, z+.69, width*.61, .69, .11)
        box(g, GREEN, x-.025, x+.025, z+.26, z+1.12, .18, .23)
        return
    w = width/2
    prism(g, SLATE, [(x-w-.12,z),(x+w+.12,z),(x+w+.12,z+1.02),(x,z+1.70),(x-w-.12,z+1.02)], -1.35, .14)
    prism(g, GLASS, [(x+w,z+.12), *arc(x,z+.86,w,.35), (x-w,z+.12)], .148, .169)
    architrave(g, x, z+.10, z+.86, width, .35, .22, .71)
    box(g, GREEN, x-.033, x+.033, z+.13, z+1.15, .168, .202)
    box(g, GREEN, x-w,x+w,z+.78,z+.827,.168,.205)
    courses(g, IVORY, x-w-.16, x+w+.16, [(z,.17),(z+.10,.294),(z+.18,.29)])
    pediment(g, x, z+1.18, w+.15, .37, .28, IVORY)


def roof():
    hip(0, 0, [(20.7, 9.78, 10.78), (19.6, 8.18, 13.24), (17.8, 5.9, 14.02)])
    hip(0, -.10, [(7.1, 5.8, 12.53), (5.98, 4.58, 15.72),
                 (5.48, 4.05, 16.42), (5.2, 3.57, 16.51)], .72)
    for x in (-5.22, 5.22):
        for y in (-3.65, 3.46):
            lathe(WORLD, BRONZE, x, -y, 16.47,
                  [(0,.16),(.09,.16),(.15,.09),(.27,.065),(.44,.041),(.52,.007)], 9)
    for y in (-3.67, 3.47):
        sweep(WORLD, BRONZE, [(-5.16,-y,16.48),(5.16,-y,16.48)], .09, 7)
        for x in np.arange(-4.94, 5, .32):
            lathe(WORLD, BRONZE, x, -y, 16.49, [(0,.043),(.13,.058),(.23,.009)], 5)
    for d in (-1, 1):
        g = frame(0, -d*9.83, d)
        for a,b in ((-21,-6.55),(6.55,21)):
            rail_roof(g, a,b)
        for x in (-20.55, -7.15, 7.15, 20.55):
            lathe(g, IVORY, x, .01, 11.54, [(0,.18),(.10,.16),(.15,.12),(.29,.22),
                                           (.42,.20),(.50,.15),(.55,.23),(.61,.20),(.64,.028)], 10)
        for x in (-17.6, -12.42, -8.74, 8.74, 12.42, 17.6):
            dormer(frame(d*x, -d*8.99, d), 0, 11.46, .94, ocular=abs(x)==12.42)
        dormer(frame(0, -d*4.92, d), 0, 14.02, 1.34)
    for d in (-1, 1):
        rail_roof(frame(d*20.98, 0, 0, d), -9.82, 9.82)


def stair_wings(g):
    box(g, STONE, -3.96, 3.96, 0, 1.8, -.08, 1.70)
    for i in range(9):
        far = 3.40-i*.19
        z = .20*(i+1)
        width = 3.78-i*.05
        box(g, STONE, -width, width, 0, z, far-.193, far)
        box(g, IVORY, -width-.02, width+.02, z-.038, z, far-.194, far+.009 if i else far)
    for s in (-1, 1):
        # Stair treads follow the sweep of the carriage approaches in plan.
        def edge(t, outer):
            return s*(3.80+8.30*t), 1.63+1.56*math.sin(t*math.pi/2) - (0 if outer else 1.29)

        for i in range(12):
            t0, t1 = i/12, (i+1)/12
            z = 1.8*(1-t0)
            ring = [edge(t0, True), edge(t1, True), edge(t1, False), edge(t0, False)]
            if s < 0:
                ring.reverse()
            points = [g(x, d, h) for h in (z, 0) for x, d in ring]
            G.add(STONE, points, [(0,1,2,3),(1,0,4,5),(2,1,5,6),(3,2,6,7),(0,3,7,4)])
        for outer in (True, False):
            line = [(x,d,1.80*(1-t)) for t in np.linspace(0,1,20) for x,d in [edge(t,outer)]]
            for t in np.linspace(.02,.98,20):
                x,d = edge(t,outer)
                baluster(g,x,d,1.80*(1-t), .65,.093)
            for dz, radius in ((.079,.075),(.655,.089),(.724,.052)):
                sweep(g, IVORY, [(x,d,z+dz) for x,d,z in line], radius, 7)
        for t in (0, .52, 1):
            x,d = edge(t, True)
            level = 1.80*(1-t)
            box(g, IVORY, x-.17,x+.17,level,level+.83,d-.16,d+.16)
            box(g, IVORY, x-.20,x+.20,level+.76,level+.87,d-.20,d+.20)
    for s in (-1, 1):
        points = [(s*(3.75-.39*t), 3.34-1.63*t, .17+1.63*t) for t in np.linspace(0, 1, 17)]
        for x,d,z in points[::2]:
            baluster(g, x,d,z,.68,.085)
        sweep(g, IVORY, [(x,d,z+.68) for x,d,z in points], .083, 7)


def canopy(g):
    # The historic Art Nouveau marquise has three fan-shaped, ribbed lobes.
    lobes = [(0, 2.23, 3.17, 4.82, .75),
             (-2.87, 1.08, 2.57, 4.74, .42), (2.87, 1.08, 2.57, 4.74, .42)]
    for x, width, length, eave, rise in lobes:
        count = 16
        angles = np.linspace(0, math.pi, count+1)
        rim = [(x+width*math.cos(a), .10+(length-.10)*math.sin(a), eave)
               for a in angles]
        ridge = (x, .72, eave+rise)
        G.add(CANOPY, [g(*ridge), *(g(*p) for p in rim)],
              [(0,i+2,i+1) for i in range(count)])
        sweep(g, GREEN, rim, .080, 7)
        sweep(g, BRONZE, [(u,d,z+.073) for u,d,z in rim], .024, 5)
        for i,p in enumerate(rim):
            sweep(g, IRON, [ridge, p], .021, 5)
            if i % 2:
                u,d,z = p
                lathe(g, BRONZE, u,d,z, [(0,.035),(.09,.039),(.16,.007)], 6)
    for x in (-2.05, 2.05):
        lathe(g, GREEN, x,2.21,1.8,
              [(0,.20),(.14,.20),(.21,.12),(.42,.10),(2.65,.074),(2.73,.13),(3.02,.11)], 12)
        for s in (-1, 1):
            scroll = [(x+s*(.25+.019*i)*math.cos(a),2.21,4.40+(.25+.019*i)*math.sin(a))
                      for i,a in enumerate(np.linspace(0,math.tau*1.04,15))]
            sweep(g, GREEN, scroll, .027)
        sweep(g, GREEN, [(x,2.21,4.36),(x,1.65,4.74),(x,.2,4.86)], .057, 7)


def portico():
    g = frame(0,-10)
    stair_wings(g)
    for x in (-2.96,-2.34,2.34,2.96):
        box(g, IVORY, x-.275,x+.275,1.80,2.11,.26,.82)
        lathe(g, IVORY, x,.54,2.06,
              [(0,.25),(.09,.243),(.15,.184),(.22,.202),(3.21,.16),
               (3.25,.204),(3.31,.204),(3.38,.223),(3.49,.223)], 20)
        for a in np.linspace(0, math.tau, 12, endpoint=False):
            sweep(g, IVORY, [(x+.195*math.cos(a),.54+.195*math.sin(a),2.31),
                             (x+.158*math.cos(a),.54+.158*math.sin(a),5.26)], .014)
        for s in (-1, 1):
            oval(g, IVORY, x+s*.109,.75,5.42,.09,.091,.42,IVORY,12)
        box(g, IVORY, x-.25,x+.25,5.53,5.68,.30,.813)
    box(g, IVORY, -3.33,3.33,5.67,5.92,-.03,.93)
    balcony(g,0,5.99,6.66,.87)
    for x in (-3.30,3.30):
        pilaster(g,x,.26,6.0,10.01,.38)
    pediment(g,0,10.58,5.76,1.94,.53,OCHRE)
    ornament(g,0,11.42,.43,.55,.51)
    for s in (-1, 1):
        for i in range(9):
            x = s*(.54+i*.50)
            z = 10.56+1.94*(1-abs(x)/5.76)
            box(g, IVORY, x-.10,x+.10,z-.11,z+.012,.25,.48)
        path = [(s*(.46+i*.105),.405,11.30-.26*math.sin(math.pi*i/13)) for i in range(14)]
        sweep(g, IVORY, path,.064,7)
        for i in range(1,12):
            x,d,z = path[i]
            lathe(g, IVORY, x,d,z-.07,[(0,.016),(.055,.063),(.11,.012)],6)
    canopy(g)
    lathe(g, IRON, 0,.39,12.63,[(0,.046),(2.7,.031)],8)
    lathe(g, BRONZE, 0,.39,15.30,[(0,.034),(.044,.062),(.11,.01)],8)
    # The flag sits below the mansard crest and clear of the parapet.
    n = 24
    points, uv = [], []
    for v in (0, .5, 1):
        for u in np.linspace(0, 1, n+1):
            wave = math.sin(math.tau*(1.28*u+.13*v))*.22*u
            points.append(g(2.30*u, .39+wave, 13.68+1.52*v-.12*u+.58*wave))
            uv.append((1.8*u, 1.8*v))
    faces = [(i,j,j+n+1,i+n+1) for row in range(2) for k in range(n)
             for i,j in [(row*(n+1)+k,row*(n+1)+k+1)]]
    G.add(FLAG, points, faces, smooth=True, uv=uv)


def globe(g, x, d, z, r):
    lathe(g, GLOBE, x,d,z, [(-r*math.cos(a), max(.001,r*math.sin(a)))
                           for a in np.linspace(0,math.pi,10)], 14)


def fence():
    g = frame(0,FENCE_Y)
    piers = [-21.71,-17.27,-12.84,-8.41,-4.12,4.12,8.41,12.84,17.27,21.71]
    for index,x in enumerate(piers):
        space = .225
        box(g, STONE,x-.29,x+.29,0,.23,-.29,.29)
        for z in np.arange(.24,1.86,.29):
            box(g, STONE,x-space,x+space,z,z+.269,-space,space)
        box(g, IVORY,x-.257,x+.257,1.85,2.03,-.257,.257)
        box(g, IVORY,x-.285,x+.285,2.03,2.13,-.285,.285)
        box(g, STONE,x-.17,x+.17,2.13,2.30,-.17,.17)
        oval(g, IVORY,x,.243,1.40,.114,.18,.27,STONE,16)
        if index in (0,2,4,5,7,9):
            lathe(g, IRON,x,0,2.30,[(0,.108),(.08,.12),(.16,.056),(.30,.052),(.36,.093)],10)
            globe(g,x,0,2.77,.133)
    for i,(a,b) in enumerate(zip(piers,piers[1:])):
        a,b = a+.22,b-.22
        gate = i == 4
        if not gate:
            for z in (.0,.19,.38,.57):
                box(g, STONE,a,b,z,z+.176,-.145,.145)
            box(g, IVORY,a,b,.69,.75,-.19,.19)
        bottom = .15 if gate else .76

        def crest(x):
            return (2.12+.65*math.sin(math.pi*x/7.8)**2) if gate else 1.91

        for h in (.15,.37):
            box(g, IRON,a,b,bottom+h,bottom+h+.045,-.027,.027)
        samples = np.linspace(a,b,26) if gate else (a,b)
        for dz in (.10,.24):
            sweep(g, IRON,[(x,0,crest(x)-dz) for x in samples], .028, 6)
        for j,x in enumerate(np.linspace(a+.10,b-.10,round((b-a)/.23)+1)):
            t = crest(x)
            box(g, IRON,x-.019,x+.019,bottom+.023,t-.051,-.018,.018)
            lathe(g, BRONZE if gate else IRON,x,0,t-.09,
                  [(0,.022),(.046,.049),(.17,.006)],4)
            if j%(3 if gate else 9) == 0:
                for s in (-1,1):
                    path = [(x+s*(.025+.006*k)*math.cos(theta),.008,
                             t-.41+(.034+.008*k)*math.sin(theta))
                            for k,theta in enumerate(np.linspace(0,math.tau*.98,7))]
                    sweep(g, IRON,path,.013,4)
        if gate:
            for x in (-.076,.076):
                box(g, IRON,x-.042,x+.042,.09,2.29,-.038,.038)
            for x in (-1.81,1.81):
                oval(g, IRON,x,.045,1.20,.43,.51,.095,steps=22)
                oval(g, BRONZE,x,.056,1.20,.23,.28,.13,steps=16)


VIEWS = [
    ((35, -61, 27), (0, -1.9, 7.1), 46),
    ((.3, -34, 9.25), (0, -9.7, 7.05), 30),
    ((-49, -51, 22), (0, -1.4, 6.7), 46),
    ((31, 44, 38), (0, -.4, 5.8), 32),
]


def view(camera, composition):
    loc, target, lens = composition
    camera.location = loc
    camera.rotation_euler = (Vector(target)-camera.location).to_track_quat("-Z", "Y").to_euler()
    camera.data.lens = lens


def studio(scene):
    world = bpy.data.worlds.new("Hanoi afternoon")
    world.use_nodes = True
    sky = world.node_tree.nodes.new("ShaderNodeTexSky")
    sky.sky_type = "MULTIPLE_SCATTERING"
    sky.sun_disc = False
    sky.sun_elevation = math.radians(47)
    sky.sun_rotation = math.radians(-43)
    back = world.node_tree.nodes.get("Background")
    world.node_tree.links.new(sky.outputs["Color"], back.inputs["Color"])
    back.inputs["Strength"].default_value = .18
    scene.world = world
    studio_collection = bpy.data.collections.new("Inspection rig")
    scene.collection.children.link(studio_collection)
    for name, direction, energy, color, angle in [
        ("Sun", (-36,-41,36), 2.65, (1,.90,.74), 7),
        ("SkyFill", (43,-18,44), .55, (.84,.91,1), 22),
        ("Garden bounce", (2,34,26), 1.72, (.94,.96,1), 19),
    ]:
        light = bpy.data.lights.new(name, "SUN")
        light.energy, light.color, light.angle = energy, color, math.radians(angle)
        obj = bpy.data.objects.new(name, light)
        obj.rotation_euler = Vector(direction).to_track_quat("Z","Y").to_euler()
        studio_collection.objects.link(obj)
    camera = bpy.data.objects.new("Inspection camera", bpy.data.cameras.new("Inspection camera"))
    studio_collection.objects.link(camera)
    camera.data.clip_end = 2700
    scene.camera = camera
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x, scene.render.resolution_y = 960, 600
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.view_settings.view_transform = "AgX"
    view(camera, VIEWS[0])
    return camera, studio_collection


def render_sheet(scene, camera, studio_collection, folder):
    mesh = bpy.data.meshes.new("Preview-only court")
    mesh.from_pydata([(-1800,-1800,-.025),(1800,-1800,-.025),(1800,1800,-.025),(-1800,1800,-.025)],
                    [], [(0,1,2,3)])
    ground, _ = material("Preview-only court", (.12,.142,.151), .94)
    mesh.materials.append(ground)
    obj = bpy.data.objects.new("Preview-only court", mesh)
    studio_collection.objects.link(obj)
    width, height = scene.render.resolution_x, scene.render.resolution_y
    tiles = []
    for index, composition in enumerate(VIEWS):
        view(camera, composition)
        scene.render.filepath = str(folder / f"view-{index}.png")
        bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(scene.render.filepath)
        pixels = np.empty((height, width, 4), dtype=np.float32)
        img.pixels.foreach_get(pixels.ravel())
        tiles.append(pixels)
        bpy.data.images.remove(img)
    top, bottom = np.hstack(tiles[:2]), np.hstack(tiles[2:])
    # Thin charcoal rules mark the image boundaries without covering the architecture.
    sheet_pixels = np.vstack((bottom, top))
    sheet_pixels[height-2:height+2, :, :3] = .075
    sheet_pixels[:, width-2:width+2, :3] = .075
    sheet = bpy.data.images.new("Inspection sheet", width=width*2, height=height*2, alpha=False)
    sheet.pixels.foreach_set(sheet_pixels.ravel())
    sheet.filepath_raw = str(DESIGN / "bac_bo_phu_preview.png")
    sheet.file_format = "PNG"
    sheet.save()
    bpy.data.images.remove(sheet)
    bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.meshes.remove(mesh)
    bpy.data.materials.remove(ground)
    scene.render.filepath = "//bac_bo_phu_render.png"
    view(camera, VIEWS[0])


def verify_glb():
    raw = GLB.read_bytes()
    magic, version, length, json_length, chunk = struct.unpack_from("<4sIII4s", raw)
    assert (magic, version, length, chunk) == (b"glTF", 2, len(raw), b"JSON")
    gltf = json.loads(raw[20:20+json_length])
    primitives = [p for mesh in gltf["meshes"] for p in mesh["primitives"]]
    accessors = gltf["accessors"]
    triangles = sum(accessors[p["indices"]]["count"]//3 for p in primitives)
    positions = [accessors[p["attributes"]["POSITION"]] for p in primitives]
    low = np.min([p["min"] for p in positions], 0)
    high = np.max([p["max"] for p in positions], 0)
    assert all(not ({"matrix", "scale", "rotation", "translation"} & n.keys()) for n in gltf["nodes"])
    print(f"GLB: {len(raw):,} bytes, {triangles:,} triangles, {len(primitives)} draws, "
          f"{len(gltf['images'])} WebP images, bounds {low.tolist()} to {high.tolist()}", flush=True)
    assert len(gltf["meshes"]) == len(primitives) <= 15 and triangles <= 100_000
    assert np.allclose(low, [-22,0,-10.5], atol=.24) and np.allclose(high, [22,17,13.9], atol=.24)
    assert abs(low[1]) < 1e-6 and high[2] < 14.2
    extensions = set(gltf["extensionsUsed"])
    assert {"EXT_meshopt_compression","EXT_texture_webp"} <= extensions
    assert "KHR_draco_mesh_compression" not in extensions
    assert all(image["mimeType"] == "image/webp" for image in gltf["images"])


def main():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    DESIGN.mkdir(parents=True, exist_ok=True)
    GLB.parent.mkdir(parents=True, exist_ok=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    with TemporaryDirectory(prefix="bac-bo-phu-") as temp:
        folder = Path(temp)
        mats = materials(folder)
        building()
        roof()
        portico()
        fence()
        model = G.meshes(mats)
        camera, studio_collection = studio(scene)
        for obj in model:
            obj.select_set(True)
        bpy.context.view_layer.objects.active = model[0]
        bpy.ops.export_scene.gltf(
            filepath=str(GLB), use_selection=True, export_format="GLB", export_yup=True,
            export_texcoords=True, export_normals=True, export_materials="EXPORT",
            export_image_format="WEBP", export_image_quality=78,
            export_meshopt_compression_enable=True, export_meshopt_extension="EXT_meshopt_compression",
            export_draco_mesh_compression_enable=False,
        )
        verify_glb()
        render_sheet(scene, camera, studio_collection, folder)
        bpy.context.preferences.filepaths.save_version = 0
        bpy.ops.wm.save_as_mainfile(filepath=str(DESIGN / "bac_bo_phu.blend"))


if __name__ == "__main__":
    main()
