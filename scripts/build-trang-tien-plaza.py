"""Build the plaza with Blender 5.3 in background mode. Dimensions are in metres."""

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
GLB = ROOT / "apps/web/public/models/city/trang_tien_plaza.glb"
MODEL = GLB.stem
ROT_Y = -35.8
STONE, TRIM, GRANITE, SLATE, COPPER, DISPLAY, GLASS, IRON, BRASS = (
    "cream_limestone", "carved_limestone", "granite_plinth", "mansard_slate",
    "patina_copper", "showroom_glass", "upper_glass", "wrought_iron",
    "gilded_brass",
)


def texture(name, pixels, data=False):
    h, w = pixels.shape[:2]
    img = bpy.data.images.new(name, width=w, height=h, alpha=False)
    img.colorspace_settings.name = "Non-Color" if data else "sRGB"
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[:, :, :3] = np.clip(pixels, 0, 1)
    img.pixels.foreach_set(rgba.ravel())
    img.pack()
    return img


def material(name, color, rough, metal=0):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Roughness"].default_value = rough
    shader.inputs["Metallic"].default_value = metal
    return mat, shader


def make_materials():
    axis = np.arange(256, dtype=np.float32) / 256
    u, v = np.meshgrid(axis, axis)
    tau = math.tau
    rng = np.random.default_rng(535)
    grain = rng.normal(0, 1, u.shape).clip(-2, 2)
    cloud = sum(np.sin(tau * (i * u + j * v) + rng.uniform(0, tau)) / 5
                for i, j in [(1, 2), (3, -2), (-7, 4), (10, 9), (17, -12)])
    streak = np.sin(tau * 9 * u + cloud * .65) * np.sin(tau * v)

    def seams(cols, rows, width):
        x = (u * cols + (np.floor(v * rows) % 2) * .5) % 1
        y = v * rows % 1
        return np.clip(1 - np.minimum.reduce([x, 1-x, y, 1-y]) / width, 0, 1)

    ashlar = seams(2, 4, .031)
    granite = seams(2, 3, .025)
    tile = seams(8, 12, .055)
    copper = np.exp(-((u * 8 + .5) % 1 - .5) ** 2 / .0009)
    result = {}

    def surfaces(name, rgb, rough, metal, color_field, relief=None, emit=None):
        mat, shader = material(name, rgb, rough, metal)
        result[name] = mat
        tree = mat.node_tree

        def sample(suffix, pixels, data=False):
            node = tree.nodes.new("ShaderNodeTexImage")
            node.label = suffix
            node.image = texture(name + " " + suffix, pixels, data)
            node.location = (-640, -230 * sum(n.type == "TEX_IMAGE" for n in tree.nodes))
            return node.outputs["Color"]

        tree.links.new(sample("color", np.asarray(rgb) * color_field[:, :, None]),
                       shader.inputs["Base Color"])
        if relief is not None:
            dx = (np.roll(relief, -1, 1) - np.roll(relief, 1, 1)) * .5
            dy = (np.roll(relief, -1, 0) - np.roll(relief, 1, 0)) * .5
            normal = np.stack([-dx, -dy, np.ones_like(dx)], -1)
            normal /= np.linalg.norm(normal, axis=-1, keepdims=True)
            node = tree.nodes.new("ShaderNodeNormalMap")
            node.location = (-270, -330)
            node.inputs["Strength"].default_value = .65
            tree.links.new(sample("normal", normal * .5 + .5, True), node.inputs["Color"])
            tree.links.new(node.outputs["Normal"], shader.inputs["Normal"])
            orm = np.stack([np.ones_like(u), rough + cloud * .055, np.full_like(u, metal)], -1)
            packed = sample("roughness and metallic", orm, True)
            separate = tree.nodes.new("ShaderNodeSeparateColor")
            separate.location = (-270, -560)
            tree.links.new(packed, separate.inputs["Color"])
            tree.links.new(separate.outputs["Green"], shader.inputs["Roughness"])
            tree.links.new(separate.outputs["Blue"], shader.inputs["Metallic"])
        if emit is not None:
            tree.links.new(sample("showcase lights", emit), shader.inputs["Emission Color"])
            shader.inputs["Emission Strength"].default_value = .48

    surfaces(STONE, (.86, .77, .64), .77, 0,
             1 + cloud*.045 + streak*.016 + grain*.007 - ashlar*.105,
             cloud*.25 + grain*.035 - ashlar*.40)
    surfaces(GRANITE, (.31, .30, .285), .70, .04,
             1 + grain*.14 + cloud*.14 - granite*.39,
             grain*.11 - granite*.39)
    surfaces(SLATE, (.205, .245, .29), .72, .12,
             1 + cloud*.23 + grain*.02 - tile*.33 - (v*12 % 1)*.14,
             cloud*.3 - tile*.33 + (v*12 % 1)*.17)
    surfaces(COPPER, (.255, .49, .405), .51, .65,
             1 + cloud*.47 + streak*.10 + grain*.021 - copper*.10,
             cloud*.5 + grain*.05 + copper*.13)

    # Painted silhouettes behind the window tint and restrained display lighting.
    def glow(x, y, sx, sy):
        return np.exp(-(((u-x+.5) % 1-.5)/sx)**2 - (((v-y+.5) % 1-.5)/sy)**2)

    display = sum(glow(x, .7, .11, .28) for x in (.17, .5, .83))
    lino = (np.cos(tau * v * 4) > .975) * .12
    silhouette = sum(glow(x, .35, .07, .16) for x in (.17, .5, .83))
    emit = np.asarray([.88, .58, .27]) * (.045 + display * .52 + lino - silhouette*.08)[:, :, None]
    surfaces(DISPLAY, (.29, .216, .14), .105, .18,
             .43 + display*1.15 + lino - silhouette*.19, emit=emit)
    surfaces(GLASS, (.135, .193, .218), .12, .27,
             .83 + .26 * np.cos(tau * 3 * u)**8 + .13 * np.sin(tau * (u + v)) + cloud*.10)
    surfaces(IRON, (.10, .112, .12), .42, .85, 1 + cloud*.18 + grain*.035)
    surfaces(BRASS, (.76, .51, .20), .26, .92, 1 + .065 * np.sin(tau * 97 * v) + grain*.02)
    result[TRIM] = material(TRIM, (.69, .58, .43), .76)[0]
    return result


class Geometry:
    """Collect static surfaces in one mesh per material."""

    def __init__(self):
        self.parts = defaultdict(lambda: ([], []))

    def add(self, mat, points, faces, uv=None, smooth=False):
        # Two halves keep the high-volume carved stone batch on 16-bit indices.
        if mat == TRIM and points[0][0] > 0:
            mat = TRIM + " east"
        verts, polys = self.parts[mat]
        start = len(verts)
        verts.extend(points)
        for face in faces:
            polys.append(([start+i for i in face], [uv[i] for i in face] if uv else None, smooth))

    def meshes(self, materials):
        meshes = []
        for name, (verts, faces) in self.parts.items():
            mesh = bpy.data.meshes.new(name)
            mesh.from_pydata(verts, [], [face for face, _, _ in faces])
            assert not mesh.validate(), name
            mesh.update()
            texture_uv = None if name.startswith(TRIM) else mesh.uv_layers.new(name="Material UVs")
            repeat = {STONE: 3.65, GRANITE: 3.9, SLATE: 4.8, COPPER: 5.0}.get(name, 1.0)
            for poly, (_, explicit_uv, smooth) in zip(mesh.polygons, faces):
                poly.use_smooth = smooth
                if texture_uv is None:
                    continue
                if explicit_uv is None:
                    axis = max(range(3), key=lambda i: abs(poly.normal[i]))
                    axes = ((1, 2), (0, 2), (0, 1))[axis]
                    explicit_uv = [tuple(verts[i][a] for a in axes) for i in poly.vertices]
                for loop, (u, v) in zip(poly.loop_indices, explicit_uv):
                    texture_uv.data[loop].uv = (u / repeat, v / repeat)
            mesh.materials.append(materials[TRIM if name.startswith(TRIM) else name])
            obj = bpy.data.objects.new(name, mesh)
            bpy.context.scene.collection.objects.link(obj)
            meshes.append(obj)
        return meshes


G = Geometry()


def flat(x, y, tx=1, ty=0):
    return lambda u, d, z: (x + tx*u + ty*d, y + ty*u - tx*d, z)


def radial(angle, radius, curved=False):
    x, y = radius * math.sin(angle), ROT_Y - radius * math.cos(angle)
    if curved:
        return lambda u, d, z: ((radius+d)*math.sin(angle+u/radius),
                                ROT_Y-(radius+d)*math.cos(angle+u/radius), z)
    return flat(x, y, math.cos(angle), math.sin(angle))


def face(g, mat, outline, depth, uv=None):
    G.add(mat, [g(u, depth, z) for u, z in outline], [tuple(range(len(outline)))], uv)


def prism(g, mat, outline, back, front):
    n = len(outline)
    points = [g(u, d, z) for d in (front, back) for u, z in outline]
    faces = [tuple(range(n)), tuple(reversed(range(n, n*2)))]
    faces.extend((i, i+n, (i+1)%n+n, (i+1)%n) for i in range(n))
    G.add(mat, points, faces)


def rect(left, right, bottom, top):
    return [(left, bottom), (right, bottom), (right, top), (left, top)]


def box(g, mat, u, z, w, h, back, front):
    prism(g, mat, rect(u-w/2, u+w/2, z, z+h), back, front)


def molding(g, u, z, w, h, back, front):
    # The course is set into the backing masonry, which hides its back face.
    outline = rect(u-w/2, u+w/2, z, z+h)
    points = [g(x, d, y) for d in (front, back) for x,y in outline]
    G.add(TRIM, points, [(0,1,2,3), (0,4,5,1), (1,5,6,2), (2,6,7,3), (3,7,4,0)])


def arch(radius, spring, rise=None, segments=8):
    rise = radius if rise is None else rise
    return [(radius * math.cos(i*math.pi/segments), spring + rise * math.sin(i*math.pi/segments))
            for i in range(segments+1)]


def band(g, mat, inner, outer, back, front, relief=True):
    n = len(inner)
    points = [g(u, d, z) for d in (front, back) for row in (inner, outer) for u, z in row]
    faces = []
    for i in range(n-1):
        faces.append((i, i+n, i+n+1, i+1))
        if relief:
            faces.extend([(i+1, i+1+2*n, i+2*n, i), (i+n, i+3*n, i+1+3*n, i+n+1)])
    G.add(mat, points, faces)


def tube(g, mat, path, radius, sides=5):
    path = [Vector(g(*p)) for p in path]
    points = []
    for i, p in enumerate(path):
        tangent = (path[min(i+1, len(path)-1)] - path[max(0, i-1)]).normalized()
        ref = Vector((0, 0, 1)) if abs(tangent.z) < .91 else Vector((0, 1, 0))
        a = tangent.cross(ref).normalized()
        b = tangent.cross(a)
        points.extend(tuple(p + radius*(math.cos(j*math.tau/sides)*a +
                                       math.sin(j*math.tau/sides)*b)) for j in range(sides))
    faces = [(i*sides+j, i*sides+(j+1)%sides, (i+1)*sides+(j+1)%sides, (i+1)*sides+j)
             for i in range(len(path)-1) for j in range(sides)]
    G.add(mat, points, faces, smooth=True)


def lathe(g, mat, u, d, profile, steps=12, span=math.tau, radius_uv=None, angle_offset=0):
    """Revolve a bottom-to-top profile in the horizontal plane."""
    center = g(u, d, 0)
    points, uv = [], []
    lengths = [0]
    for (r0, z0), (r1, z1) in zip(profile, profile[1:]):
        lengths.append(lengths[-1] + math.hypot(r1-r0, z1-z0))
    for (r, z), v in zip(profile, lengths):
        for i in range(steps+1):
            a = span*i/steps
            angle = a - span/2 + angle_offset
            points.append((center[0]+r*math.sin(angle), center[1]-r*math.cos(angle), z))
            uv.append((a*(r if radius_uv is None else radius_uv), v))
    n = steps+1
    faces = [(j*n+i, j*n+i+1, (j+1)*n+i+1, (j+1)*n+i)
             for j in range(len(profile)-1) for i in range(steps)]
    G.add(mat, points, faces, uv, smooth=True)


def window(g, width, bottom, spring, rise=0, shop=False, d=0):
    r = width/2
    opening = [(r, bottom), *arch(r, spring, rise), (-r, bottom)] if rise else rect(-r, r, bottom, spring)
    uv = [((x/r+1)/2, (z-bottom)/(spring+rise-bottom)) for x, z in opening]
    face(g, DISPLAY if shop else GLASS, opening, d-.34, uv)
    for i, (x, z) in enumerate(opening):
        x2, z2 = opening[(i+1) % len(opening)]
        G.add(IRON, [g(x, d, z), g(x2, d, z2), g(x2, d-.37, z2), g(x, d-.37, z)], [(0, 1, 2, 3)])
    def bar(x, z, w, h):
        face(g, IRON, rect(x-w/2, x+w/2, z, z+h), d-.29)

    limits = (-r, r) if not shop else (-r, -r/3, r/3, r)
    for x in limits:
        bar(x, bottom, .064, spring-bottom)
    bar(0, spring-(.033 if rise else .42), width, .065)
    if not rise:
        bar(0, bottom, .064, spring-bottom)
    else:
        for x in (-r/2, 0, r/2):
            bar(x, spring+.032, .052, rise*math.sqrt(1-(x/r)**2)-.056)
        band(g, IRON, arch(r-.065, spring, rise-.052), arch(r, spring, rise), d-.345, d-.29, False)
    bar(0, bottom-.055, width, .055)


def trim_window(g, width, bottom, spring, rise=0):
    r = width/2
    for x in (-r-.095, r+.095):
        if rise:
            molding(g, x, bottom-.04, .19, spring-bottom+.04, -.018, .087)
        else:
            face(g, TRIM, rect(x-.095, x+.095, bottom-.04, spring+.016), .012)
    molding(g, 0, bottom-.13, width+.52, .15, -.02, .22)
    if rise:
        band(g, TRIM, arch(r, spring, rise), arch(r+.23, spring, rise+.23), -.03, .085)
        band(g, TRIM, arch(r+.13, spring, rise+.13), arch(r+.225, spring, rise+.225), .085, .14, False)
        prism(g, TRIM, [(-.115, spring+rise+.035), (.115, spring+rise+.035),
                       (.17, spring+rise+.32), (-.17, spring+rise+.32)], .055, .19)
    else:
        molding(g, 0, spring, width+.38, .18, -.018, .10)


def pilaster(g, u, bottom, top, width=.28, depth=.19, detailed=True):
    molding(g, u, bottom, width*1.32, .26, -.09, depth+.075)
    molding(g, u, top-.25, width*1.32, .25, -.09, depth+.09)
    # One continuous fluted cross-section supplies the flute valleys and arrises.
    divisions = 6 if detailed else 4
    n = divisions + 1
    points = [g(u+width*(i/divisions-.5), depth-(.029 if i%2 else 0), z)
              for z in (bottom+.24, top-.24) for i in range(n)]
    G.add(TRIM, points, [(i,i+1,i+n+1,i+n) for i in range(divisions)])
    for side in (-1, 1):
        x = u+side*width/2
        pts = [g(x, d, z) for z in (bottom+.24, top-.24) for d in (-.10, depth)]
        G.add(TRIM, pts, [(0, 1, 3, 2) if side == -1 else (1, 0, 2, 3)])


def juliet(g, width, z):
    r = width/2

    def depth(x):
        return .41 + .12*(1-(x/r)**2)

    xs = np.linspace(-r, r, 4)
    box(g, TRIM, 0, z-.125, width+.24, .13, -.09, .55)
    for h in (.07, .58):
        tube(g, IRON, [(-r, .03, z+h), *[(x, depth(x), z+h) for x in xs],
                       (r, .03, z+h)], .031, 3)
    for i, x in enumerate(np.linspace(-r, r, 5)):
        s = (1 if i % 2 else -1)
        path = [(x, z+.067), (x+s*.080, z+.225), (x-s*.051, z+.40), (x, z+.58)]
        pts = [g(u+dx, depth(x), h) for u,h in path for dx in (-.022,.022)]
        G.add(IRON, pts, [(j,j+1,j+3,j+2) for j in (0,2,4)])


def bay_wall(g, pitch, bottom, top, width, sill, spring, rise=0):
    r = width/2
    face(g, STONE, rect(-pitch/2, pitch/2, bottom, sill), 0)
    face(g, STONE, rect(-pitch/2, -r, sill, top), 0)
    face(g, STONE, rect(r, pitch/2, sill, top), 0)
    if rise:
        edge = arch(r, spring, rise)
        for (x, z), (x2, z2) in zip(edge, edge[1:]):
            face(g, STONE, [(x2, z2), (x, z), (x, top), (x2, top)], 0)
    else:
        face(g, STONE, rect(-r, r, spring, top), 0)


def arcade(g, pitch, entrance=False, service=False, portal=False):
    w = 3.75 if entrance else min(pitch-.67, 2.72 if service else 3.05)
    sill, spring, rise = (1.04, 4.48, 1.44) if entrance else (1.39, 3.69, w*.42)
    bay_wall(g, pitch, sill if entrance else 1.30, 6.20 if entrance else 5.58, w, sill, spring, rise)
    window(g, w, sill, spring, rise, shop=True)
    trim_window(g, w, sill, spring, rise)
    if entrance:
        for i in range(7):
            box(g, GRANITE, 0, i*.15, w+1.23-i*.075, .15, -.47, .33-i*.099)
    if entrance or portal:
        for x in (-.14, .14):
            box(g, BRASS, x, sill+.88, .056, .49, -.26, -.20)


def upper(g, pitch, index, lower, upper_z, balcony, detailed=True):
    width = min(1.77, pitch*.47)
    z, spring = lower+.51, upper_z-.84
    bay_wall(g, pitch, lower, upper_z, width, z, spring)
    window(g, width, z, spring)
    trim_window(g, width, z, spring)
    for x in (-pitch*.4, pitch*.4):
        pilaster(g, x, lower+.11, upper_z-.15, min(pitch*.106, .36), detailed=detailed)
    if index % 2:
        band(g, TRIM, arch(width/2+.07, spring+.22, .27, 6),
             arch(width/2+.20, spring+.22, .39, 6), -.01, .145 if detailed else .024, detailed)
    else:
        radius = width/2+.25
        band(g, TRIM, [(radius-.18, spring+.225), (0, spring+.50), (-radius+.18, spring+.225)],
             [(radius, spring+.20), (0, spring+.65), (-radius, spring+.20)],
             -.015, .15 if detailed else .024, detailed)
    if balcony:
        juliet(g, width+.26, z+.045)


def baluster(g, x, d, z, scale=1):
    section = [(.088,0), (.052,.13), (.083,.28), (.054,.45), (.083,.55)]
    lathe(g, TRIM, x, d, [(r*scale, z+h) for r,h in section], 5)


def dormer(g, oculus=False):
    z = 21.04
    if oculus:
        disc(g, -.036, z+.66, .54, .58, SLATE, GLASS)
        return
    # Slate cheeks run back to the roof behind the window recess.
    for x in (-.76, .76):
        box(g, SLATE, x, z, .26, 1.39, -1.13, -.035)
    window(g, 1.21, z+.12, z+1.09, .34)
    trim_window(g, 1.21, z+.12, z+1.09, .34)
    for x in (-.77, .77):
        pilaster(g, x, z, z+1.33, .21, .17)
    prism(g, SLATE, [(-.88,z+1.37), (.88,z+1.37), (0,z+1.94)], -.91, -.022)
    band(g, TRIM, [(.795,z+1.38), (0,z+1.81), (-.795,z+1.38)],
         [(.94,z+1.39), (0,z+1.99), (-.94,z+1.39)], -.075, .18)


def disc(g, d, z, rx, rz, rim=TRIM, pane=GLASS):
    inner = [(rx*math.cos(i*math.tau/12), z+rz*math.sin(i*math.tau/12)) for i in range(13)]
    outer = [((rx+.12)*math.cos(i*math.tau/12), z+(rz+.12)*math.sin(i*math.tau/12)) for i in range(13)]
    prism(g, pane, inner[:-1], d-.17, d+.02)
    band(g, rim, inner, outer, d-.09, d+.125)


def building():
    # The footprint is the outer edge of the battered granite and main cornice.
    levels = [5.58, 9.00, 12.52, 16.04, 19.58]
    for s in (-1, 1):
        regular_side(flat(s*16.76, 0, 0, s), 75.02, 15, levels)
        regular_side(flat(0, s*37.44, -s, 0), 33.52, 7, levels, front=s == -1)
    roof()
    rotunda(levels)


def regular_side(g, length, count, levels, front=False):
    span = length/count
    box(g, GRANITE, 0, 0, length, .19, -.18, .49)
    box(g, GRANITE, 0, .19, length, .98, -.17, .31)
    box(g, GRANITE, 0, 1.17, length, .16, -.17, .42)
    box(g, IRON, 0, 1.30, length, .075, -.16, .14)
    for k,z in enumerate(levels):
        for offset,h,d in [(0,.124,.27), (.124,.058,.37)]:
            box(g, TRIM, 0, z+offset, length, h, -.09, d)
        if k == 0:
            box(g, TRIM, 0, z+.18, length, .17, -.09, .31)
    for z,h,d in [(19.64,.20,.25), (19.84,.25,.57), (20.09,.11,.69)]:
        box(g, TRIM, 0, z, length+.08, h, -.08, min(d,.56) if length < 40 else d)
    box(g, TRIM, 0, 20.20, length, .16, -.19, .42)
    box(g, TRIM, 0, 20.99, length, .15, -.19, .43)
    for i in range(count):
        x = (i-(count-1)/2)*span
        if front and abs(x) < 6:
            # The end walls stay behind the curved rotunda facade.
            continue
        local = flat(*g(x, 0, 0)[:2], *(np.subtract(g(x+1,0,0), g(x,0,0))[:2]))
        arcade(local, span, service=length < 40 and not front, portal=length > 40 and i in (4,10))
        for k in range(4):
            upper(local, span, i+k, levels[k], levels[k+1], k == 0 or (k == 1 and i%2 == 0), k < 2)
        for px in np.linspace(-span*.42, span*.42, 6):
            outline = rect(px-.06, px+.06, 19.67, 19.82)
            dentil_depth = .55 if length < 40 else .58
            pts = [local(u,d,z) for d in (dentil_depth,.20) for u,z in outline]
            G.add(TRIM, pts, [(0,1,2,3), (0,4,5,1), (1,5,6,2), (3,7,4,0)])
        box(local, TRIM, -span/2+.10, 20.30, .32, .65, -.12, .33)
        for px in np.linspace(-span*.35, span*.38, 4):
            baluster(local, px, .12, 20.35)
        box(local, TRIM, 0, 20.89, span, .105, -.15, .35)
        dg = flat(*local(0, -.55, 0)[:2], *np.subtract(local(1,0,0), local(0,0,0))[:2])
        dormer(dg, oculus=i%5 == 2)
    # Portal stairs are inset into the facade zone to preserve map clearance.
    if length > 40:
        for i in range(6):
            for x in (-length*.2, length*.2):
                box(g, GRANITE, x, i*.229, 3.33, .229, -.13, .70-i*.075)


def roof():
    # The hidden core backs the reveals and ties the facade wings together.
    box(flat(0,0), STONE, 0, 0, 31.9, 20.2, -36.5, 36.5)
    for x in (-17.14, 17.14):
        for y in (-37.56, 37.56):
            box(flat(x,y), TRIM, 0, 0, .72, .20, -.44, .44)
            box(flat(x,y), STONE, 0, .20, .72, 19.43, -.44, .44)
            box(flat(x,y), TRIM, 0, 19.63, .72, .57, -.44, .44)
            box(flat(x,y), TRIM, 0, 20.20, .68, .94, -.37, .37)
            lathe(flat(x,y), TRIM, 0, 0, [(r,21.14+h) for r,h in
                  [(.24,0),(.24,.10),(.092,.16),(.19,.36),(.18,.46),(.055,.56),(.015,.65)]])
    profile = [(16.52,37.06,20.20), (16.38,36.92,20.58), (15.83,36.37,21.58),
               (15.22,35.76,22.64), (14.22,34.76,23.51), (13.75,34.29,23.73)]
    for sign in (-1, 1):
        for east in (True,False):
            path = [(a,b,z) if east else (b,a,z) for a,b,z in profile]
            g = flat(0,0,0,sign) if east else flat(0,0,-sign,0)
            for (a,b,z),(a2,b2,z2) in zip(path,path[1:]):
                length = math.hypot(a2-a,z2-z)
                G.add(SLATE, [g(-b,a,z),g(b,a,z),g(b2,a2,z2),g(-b2,a2,z2)],
                      [(0,1,2,3)], [(-b,z), (b,z), (b2,z+length), (-b2,z+length)])
            for x in np.arange(-path[-1][1]+.3, path[-1][1]-.2, .87):
                tube(g, IRON, [(x,a+.024,z+.024) for a,_,z in path], .027, 4)
    box(flat(0,0), SLATE, 0, 23.50, 27.50, .30, -34.29, 34.29)
    box(flat(0,0), IRON, 0, 23.68, 27.56, .09, -34.32, 34.32)


def rotunda(levels):
    g = flat(0, ROT_Y)
    # The drum merges into the front wings. Below the cornice only the street
    # sector is modelled, so the rectangle never occludes its window reveals.
    box(flat(0,-37.37), STONE, 0, 1.30, 15.0, 18.9, -.40, 0)
    sector = math.radians(154)
    base = [(7.02,0),(7.02,.13),(6.96,.19),(6.81,.24),(6.81,1.16),(6.92,1.19),(6.92,1.30)]
    for s in (-1, 1):
        lathe(g, GRANITE, 0, 0, base, 26, sector/2-.33, 6.92, s*(sector/4+.165))
    for z in levels:
        lathe(g, TRIM, 0, 0, [(6.93,z), (7.10,z+.035), (7.10,z+.14), (6.96,z+.19)],
              60, sector, 7.0)
    angles = (-.98, -.49, 0, .49, .98)
    for i, angle in enumerate(angles):
        local = radial(angle, 6.94 if angle else 6.88, curved=bool(angle))
        pitch = 3.40 if angle else 3.80
        shop = radial(angle, 6.94, curved=bool(angle))
        if angle:
            arcade(shop, pitch)
        else:
            entrance = radial(0, 6.80)
            arcade(entrance, 5.2, entrance=True)
            marquise(entrance)
        for k in range(4):
            if angle or k > 0:
                upper(local, pitch, i+k, levels[k], levels[k+1], False)
            else:
                box(local, STONE, 0, levels[k], 4.32, levels[k+1]-levels[k], -.42, -.04)
        for side in (-1, 1):
            x = side*pitch*.447
            column = radial(angle+x/6.94, 6.96)
            lathe(column, TRIM, 0, .02, [(.23, 1.32), (.23, 1.46), (.172,1.53),
                  (.16,1.64), (.153,4.94), (.18,5.09), (.235,5.16), (.235,5.29)], 10)
    # The planar name plaque stays 5 cm behind the existing Three.js letters.
    sign = flat(0, -42.90)
    def clipped_plate(w, low, high, cut):
        x = w/2
        return [(-x+cut,low),(x-cut,low),(x,low+cut),(x,high-cut),
                (x-cut,high),(-x+cut,high),(-x,high-cut),(-x,low+cut)]

    prism(sign, TRIM, clipped_plate(7.74,6.16,7.14,.13), -1.55, -.095)
    prism(sign, IRON, clipped_plate(7.55,6.20,7.10,.10), -.12, -.026)
    prism(sign, BRASS, clipped_plate(7.42,6.24,7.06,.085), -.039, 0)

    lathe(g, TRIM, 0, 0, [(6.9,19.62),(7.04,19.67),(7.04,19.83),
                          (7.15,19.89),(7.15,20.10),(7.19,20.12),(7.19,20.23),
                          (6.94,20.33)], 84, radius_uv=7.0)
    for i in range(33):
        a = -sector/2 + sector*i/32
        box(radial(a, 7.045), TRIM, 0, 19.69, .125, .135, -.035, .080)
    for z, radius in [(20.34, 6.92), (21.06, 6.88)]:
        lathe(g, TRIM, 0, 0, [(radius-.16,z),(radius,z),(radius,z+.12),
                              (radius-.16,z+.12)], 56, sector, 6.8)
    for i in range(31):
        a = -sector/2 + sector*i/30
        local = radial(a, 6.84)
        if i%10 == 0:
            box(local, TRIM, 0, 20.40, .31, .72, -.20, .075)
        else:
            baluster(local, 0, -.013, 20.48)

    lathe(g, STONE, 0, 0, [(5.66,20.15),(5.66,22.74),(5.57,22.89)],
          80, radius_uv=5.65)
    lathe(g, TRIM, 0, 0, [(5.68,21.36),(5.75,21.41),(5.75,21.52),(5.66,21.56),
                          (5.66,22.62),(5.81,22.65),(5.81,22.84),(5.71,22.92)],
          80, radius_uv=5.72)
    for i in range(12):
        a = i*math.tau/12
        local = radial(a, 5.67)
        disc(local, 0, 22.06, .54, .34)
        pilaster(local, 1.14, 21.53, 22.65, .21, .09)
    dome_profile = [(5.72,22.86),(5.76,23.09),(5.71,23.47),(5.55,24.03),(5.26,24.73),
                    (4.83,25.44),(4.25,26.11),(3.58,26.70),(2.85,27.18),
                    (2.14,27.54),(1.53,27.82),(1.12,28.00),(.92,28.13)]
    lathe(g, COPPER, 0, 0, dome_profile, 96, radius_uv=5.6)
    for i in range(16):
        local = radial(i*math.tau/16, 0)
        tube(local, COPPER, [(0,r+.041,z+.026) for r,z in dome_profile], .067, 6)
    for i in range(8):
        local = radial((i+.5)*math.tau/8, 5.54)
        disc(local, 0, 24.01, .41, .39, COPPER, IRON)
        for z in (23.84, 23.96, 24.08, 24.20):
            box(local, COPPER, 0, z, .62 if z in (23.84,24.20) else .76, .031, .018, .065)
    lantern(g)


def marquise(g):
    # The bow runs behind the sign plane and leaves the entrance and footpath clear.
    us = np.linspace(-2.63, 2.63, 13)
    front = [(x, .21-.18*(x/2.63)**2, 3.68-.09*(x/2.63)**2) for x in us]
    back = [(x, -.48, 4.02) for x in us]
    points = [g(*p) for p in front + back]
    n = len(us)
    G.add(GLASS, points, [(i,i+1,n+i+1,n+i) for i in range(n-1)])
    tube(g, IRON, front, .061, 6)
    for i in range(0, n, 2):
        x, d, z = front[i]
        tube(g, IRON, [back[i],(x, -.18, z+.20),front[i]], .039)
        if i in (0, n-1):
            tube(g, IRON, [(x,-.48,z-.63),(x,-.23,z-.50),(x,d-.09,z-.20),
                           front[i]], .046)


def lantern(g):
    lathe(g, TRIM, 0, 0, [(1.14, 27.97),(1.16,28.16),(1.0,28.25),
                          (.98,28.42),(.82,28.47)], 32)
    lathe(g, GLASS, 0, 0, [(.62,28.40),(.62,29.85)], 24)
    for i in range(8):
        local = radial(i*math.tau/8, .82)
        lathe(local, TRIM, 0, 0, [(.114,28.39),(.122,28.49),(.083,28.59),
                                 (.073,29.66),(.103,29.78),(.131,29.85)], 8)
    lathe(g, TRIM, 0, 0, [(.88,29.77),(1.02,29.80),(1.02,29.94),(.90,30.06)], 32)
    lathe(g, COPPER, 0, 0, [(.89,30.04),(.86,30.17),(.77,30.31),(.61,30.44),
                            (.43,30.55),(.26,30.65),(.14,30.79)], 32)
    lathe(g, BRASS, 0, 0, [(.14,30.76),(.18,30.83),(.11,30.95),(.14,31.02),
                           (.28,31.12),(.31,31.26),(.26,31.41),(.125,31.51),
                           (.074,31.55),(.076,31.72),(.105,31.78),(.061,31.85),
                           (.012,32.49),(.002,32.50)], 20)


def studio(scene):
    collection = bpy.data.collections.new("Inspection studio")
    scene.collection.children.link(collection)
    world = bpy.data.worlds.new("Hanoi daylight")
    world.use_nodes = True
    world.node_tree.nodes.get("Background").inputs[0].default_value = (.64,.72,.83,1)
    world.node_tree.nodes.get("Background").inputs[1].default_value = .54
    scene.world = world
    ground_mesh = bpy.data.meshes.new("Backdrop")
    ground_mesh.from_pydata([(-200,-200,-.03),(200,-200,-.03),(200,200,-.03),(-200,200,-.03)],
                            [], [(0,1,2,3)])
    ground_mesh.materials.append(material("Backdrop matte", (.185,.208,.229), .94)[0])
    collection.objects.link(bpy.data.objects.new("Backdrop", ground_mesh))

    def sun(name, location, strength, rgb, angle):
        light = bpy.data.lights.new(name, type="SUN")
        light.energy = strength
        light.angle = math.radians(angle)
        light.color = rgb
        obj = bpy.data.objects.new(name, light)
        obj.rotation_euler = Vector(location).to_track_quat("Z", "Y").to_euler()
        collection.objects.link(obj)

    sun("Warm key", (38,-60,59), 2.63, (1,.92,.79), 9)
    sun("Street bounce", (-45,-20,36), .79, (.76,.86,1), 22)
    sun("Roof sheen", (-12,42,36), 1.19, (.83,.91,1), 14)
    camera = bpy.data.cameras.new("Inspection camera")
    obj = bpy.data.objects.new(camera.name, camera)
    collection.objects.link(obj)
    scene.camera = obj
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 12
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 4
    scene.render.resolution_x = 864
    scene.render.resolution_y = 540
    scene.render.image_settings.color_mode = "RGB"
    scene.view_settings.view_transform = "AgX"
    return obj


VIEWS = [
    ((66,-101,36), (0,-8,13), 43),
    ((11,-63,7.0), (0,-40.6,5.7), 36),
    ((-85,-65,29), (0,-5,11), 41),
    ((54,78,66), (0,0,8), 31),
]


def set_view(cam, view):
    loc, target, lens = view
    cam.location = loc
    cam.rotation_euler = (Vector(target)-cam.location).to_track_quat("-Z", "Y").to_euler()
    cam.data.lens = lens
    cam.data.clip_end = 480


def render_sheet(scene, cam):
    tiles = []
    width, height = scene.render.resolution_x, scene.render.resolution_y
    with TemporaryDirectory(prefix="trang-tien-preview-") as tmp:
        for index, view in enumerate(VIEWS):
            set_view(cam, view)
            scene.render.filepath = str(Path(tmp) / f"{index}.png")
            bpy.ops.render.render(write_still=True)
            img = bpy.data.images.load(scene.render.filepath)
            pixels = np.empty(width*height*4, dtype=np.float32)
            img.pixels.foreach_get(pixels)
            tiles.append(pixels.reshape(height,width,4))
            bpy.data.images.remove(img)
    top, bottom = np.hstack(tiles[:2]), np.hstack(tiles[2:])
    sheet = bpy.data.images.new("Inspection sheet", width=width*2, height=height*2, alpha=False)
    sheet.pixels.foreach_set(np.vstack([bottom,top]).ravel())
    sheet.filepath_raw = str(DESIGN / f"{MODEL}_preview.png")
    sheet.file_format = "PNG"
    sheet.save()


def read_glb():
    raw = GLB.read_bytes()
    length = struct.unpack_from("<I", raw, 12)[0]
    return json.loads(raw[20:20+length]), raw[28+length:]


def quantize_glb():
    """Use standard quantized attributes without requiring a geometry decoder."""
    doc, binary = read_glb()
    views, accessors = doc["bufferViews"], doc["accessors"]
    data = [binary[v.get("byteOffset", 0):v.get("byteOffset", 0)+v["byteLength"]] for v in views]
    step = 1 / 512
    dimensions = {"SCALAR": 1, "VEC2": 2, "VEC3": 3}
    formats = {5126: "<f4", 5123: "<u2", 5125: "<u4"}

    def read(a):
        assert not a.get("byteOffset") and not views[a["bufferView"]].get("byteStride")
        return np.frombuffer(data[a["bufferView"]], formats[a["componentType"]]).reshape(-1, dimensions[a["type"]])

    def replace(a, values, kind, stride=None, normalized=False):
        index = a["bufferView"]
        data[index] = values.tobytes()
        views[index]["byteLength"] = len(data[index])
        if stride:
            views[index]["byteStride"] = stride
        a.update(count=len(values), componentType=kind)
        if normalized:
            a["normalized"] = True
        for key, fn in [("min", np.min), ("max", np.max)]:
            if key in a:
                a[key] = fn(values[:, :dimensions[a["type"]]], axis=0).tolist()

    for mesh in doc["meshes"]:
        for primitive in mesh["primitives"]:
            attrs = primitive["attributes"]
            pos, normal = (accessors[attrs[name]] for name in ("POSITION", "NORMAL"))
            points = np.rint(read(pos)/step)
            assert np.max(np.abs(points)) < 32767
            points = points.astype("<i2")
            normals = np.rint(read(normal)*127).clip(-127,127).astype("i1")
            uv = accessors[attrs["TEXCOORD_0"]] if "TEXCOORD_0" in attrs else None
            coords = read(uv) if uv else None
            if uv:
                uv_extent = max(float(np.max(np.abs(coords))), 1)
                coords = np.rint(coords * (32767 / uv_extent)).clip(-32767,32767).astype("<i2")
                mat = doc["materials"][primitive["material"]]
                pbr = mat["pbrMetallicRoughness"]
                for name, value in list(mat.items()) + list(pbr.items()):
                    if name.endswith("Texture"):
                        assert "extensions" not in value
                        value["extensions"] = {"KHR_texture_transform": {"scale": [uv_extent]*2}}
            key = np.column_stack([points, normals] if coords is None else [points, normals, coords])
            _, keep, remap = np.unique(key, axis=0, return_index=True, return_inverse=True)
            replace(pos, np.pad(points[keep], ((0,0),(0,1))), 5122, 8, True)
            replace(normal, np.pad(normals[keep], ((0,0),(0,1))), 5120, 4, True)
            if uv:
                replace(uv, coords[keep], 5122, normalized=True)
            indices = accessors[primitive["indices"]]
            triangles = read(indices).reshape(-1, 3)
            corners = points[triangles].astype(np.int64)
            area = np.cross(corners[:,1]-corners[:,0], corners[:,2]-corners[:,0])
            indices_values = remap[triangles[np.any(area, axis=1)]].reshape(-1, 1)
            small = len(keep) < 65536
            replace(indices, indices_values.astype("<u2" if small else "<u4"), 5123 if small else 5125)

    for node in doc["nodes"]:
        assert "mesh" in node and not any(k in node for k in ("matrix","scale","translation","rotation"))
        node["scale"] = [step*32767]*3
    for key in ("extensionsUsed", "extensionsRequired"):
        doc.setdefault(key, []).extend(["KHR_mesh_quantization", "KHR_texture_transform"])
    for img in doc["images"]:
        index = img["bufferView"]
        blob = data[index]
        # Blender tags its opaque sRGB WebPs. glTF uses implicit sRGB for color maps.
        if blob[12:16] == b"VP8X" and blob[20] == 0x20 and blob[30:34] == b"ICCP":
            profile_length = struct.unpack_from("<I", blob, 34)[0]
            payload = blob[38 + profile_length + profile_length % 2:]
            if payload[:4] == b"VP8 ":
                data[index] = struct.pack("<4sI4s", b"RIFF", len(payload)+4, b"WEBP") + payload
                views[index]["byteLength"] = len(data[index])
    buffer = bytearray()
    for view, blob in zip(views, data):
        view["byteOffset"] = len(buffer)
        buffer.extend(blob)
        buffer.extend(b"\0" * (-len(buffer) % 4))
    doc["buffers"][0]["byteLength"] = len(buffer)
    contents = json.dumps(doc, separators=(",", ":")).encode()
    contents += b" " * (-len(contents) % 4)
    with GLB.open("wb") as out:
        out.write(struct.pack("<4sIII4s", b"glTF", 2, 28+len(contents)+len(buffer), len(contents), b"JSON"))
        out.write(contents)
        out.write(struct.pack("<I4s", len(buffer), b"BIN\0"))
        out.write(buffer)


def inspect_glb():
    doc, _ = read_glb()
    primitives = [primitive for mesh in doc["meshes"] for primitive in mesh["primitives"]]
    accessors = doc["accessors"]
    positions = [accessors[p["attributes"]["POSITION"]] for p in primitives]
    scales = np.array([doc["nodes"][i]["scale"] for i in range(len(positions))]) / 32767
    low = np.min(np.array([a["min"] for a in positions])*scales, axis=0)
    high = np.max(np.array([a["max"] for a in positions])*scales, axis=0)
    tris = sum(accessors[p["indices"]]["count"]//3 for p in primitives)
    size = GLB.stat().st_size
    print(f"PLAZA bytes={size} meshes={len(doc['meshes'])} draws={len(primitives)} "
          f"triangles={tris} glTF min={low} max={high}", flush=True)
    assert np.allclose(low, [-17.50,0,-38.0], atol=.02), low
    assert np.allclose(high, [17.50,32.50,42.99], atol=.02), high
    assert "KHR_draco_mesh_compression" not in doc.get("extensionsUsed", [])
    assert len(primitives) <= 10 and tris <= 120_000
    assert size <= 2_500_000, f"GLB exceeds budget by {size-2_500_000:,} bytes"


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 0
    DESIGN.mkdir(parents=True, exist_ok=True)
    GLB.parent.mkdir(parents=True, exist_ok=True)
    materials = make_materials()
    building()
    objects = G.meshes(materials)
    for obj in objects:
        obj.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=str(GLB), use_selection=True, export_format="GLB", export_yup=True,
        export_texcoords=True, export_normals=True, export_materials="EXPORT",
        export_image_format="WEBP", export_image_quality=78,
        export_meshopt_compression_enable=True,
        export_meshopt_extension="EXT_meshopt_compression",
        export_draco_mesh_compression_enable=False,
    )
    scene = bpy.context.scene
    cam = studio(scene)
    set_view(cam, VIEWS[0])
    bpy.ops.wm.save_as_mainfile(filepath=str(DESIGN / f"{MODEL}.blend"))
    render_sheet(scene, cam)


if __name__ == "__main__":
    main()
