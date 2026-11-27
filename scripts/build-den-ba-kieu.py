"""Build the Đền Bà Kiệu city landmark with Blender 5.3, in metres.

Run: blender -b --factory-startup --python-exit-code 1 --python scripts/build-den-ba-kieu.py
The game footprint combines the lakeside Tam Quan and the Đại Bái across the street.
References: https://myhanoi.vn/vi/denbakieu
https://www.vietnamplus.vn/photo-muc-so-thi-kien-truc-doc-dao-cua-den-tho-mau-lieu-hanh-post610286.vnp
"""

import json
import math
import runpy
import struct
from pathlib import Path
from tempfile import TemporaryDirectory

import bmesh
import bpy
import numpy as np
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
DESIGN = ROOT / "design/landmarks"
GLB = ROOT / "apps/web/public/models/city/den_ba_kieu.glb"
NOISE = runpy.run_path(str(ROOT / "scripts/build-nha-bat-giac.py"))
VIEWS = [
    ((13, -20, 11), (0, -.1, 3.4), 18.6),
    ((4.5, -14, 5.9), (0, -3.0, 3.85), 14.1),
    ((-18, -7, 8.5), (0, .05, 3.22), 17.9),
    ((12, 16, 18), (0, .05, 2.85), 18.9),
]


def packed_image(name, samples, color, folder):
    height, width = samples.shape[:2]
    image = bpy.data.images.new(name, width=width, height=height, alpha=False)
    image.colorspace_settings.name = "sRGB" if color else "Non-Color"
    rgba = np.ones((height, width, 4), np.float32)
    rgba[:, :, :3] = np.clip(samples, 0, 1)
    image.pixels.foreach_set(rgba.ravel())
    path = folder / f"{name}.png"
    image.filepath_raw = str(path)
    image.file_format = "PNG"
    image.save()
    image.pack()
    assert image.packed_file and image.packed_file.size
    image.filepath = f"//{name}.png"
    path.unlink()
    return image


def material(name, color, roughness, metallic=0, emission=0):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1)
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*color, 1)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Emission Color"].default_value = (*color, 1)
    bsdf.inputs["Emission Strength"].default_value = emission
    return mat, bsdf


def materials(folder):
    mats = {}
    size = 512
    v, u = np.indices((size, size), dtype=np.float32) / size
    textures = [
        ("Bluestone", (.43, .43, .405), .81),
        ("Lime plaster", (.68, .62, .505), .87),
        ("Bát Tràng paving", (.54, .302, .207), .88),
        ("Mossy fired clay", (.385, .184, .100), .87),
        ("Ironwood", (.273, .123, .074), .62),
        ("Vermilion lacquer", (.43, .113, .068), .45),
    ]
    for seed, (name, color, roughness) in enumerate(textures, 30):
        grain = NOISE["fbm"](size, [(17, .5), (58, .3), (169, .2)], seed)
        stains = NOISE["fbm"](size, [(4, .58), (9, .28), (29, .14)], seed + 140)
        specks = np.random.default_rng(seed).random((size, size), dtype=np.float32)
        base = np.array(color)[None, None, :] * (
            .78 + .24 * stains + .19 * grain + .12 * specks
        )[:, :, None]
        height = .16 * grain + .07 * specks
        if name == "Bát Tràng paving":
            x, y = (u * 4) % 1, (v * 4) % 1
            edge = np.minimum.reduce([x, 1-x, y, 1-y]) + .009 * (grain - .5)
            joints = np.clip((edge - .009) / .026, 0, 1)
            tiles = np.random.default_rng(7).uniform(.79, 1.18, (4, 4))
            base *= tiles[(v * 4).astype(int), (u * 4).astype(int), None]
            base = base * joints[:, :, None] + np.array([.235, .177, .133]) * (1-joints[:, :, None])
            height += .31 * joints
        if name == "Mossy fired clay":
            moss = np.clip((stains + .24 * (grain-.5) - .475) * 3.8, 0, .87)
            lichen = np.clip((grain * .9 + .1 * specks - .59) * 5, 0, .5) * moss
            base = base * (1-moss[:, :, None]) + np.array([.204, .213, .114]) * moss[:, :, None]
            base += np.array([.21, .22, .10]) * lichen[:, :, None]
        if name in ("Ironwood", "Vermilion lacquer"):
            fiber = NOISE["tileable_noise"](size, 85, seed)[:, (np.arange(size) // 4) % size]
            fiber = .55 * fiber + .45 * np.cos(math.tau * (76*u + grain*.38))
            base *= (.97 + .12 * fiber)[:, :, None]
            height += .13 * fiber
        mat, bsdf = material(name, color, roughness)
        links, nodes = mat.node_tree.links, mat.node_tree.nodes
        rough = np.clip(roughness + .21 * (grain - .5), .1, .98)
        for finish, samples in [
            ("base", base),
            ("roughness", np.repeat(rough[:, :, None], 3, axis=2)),
            ("normal", NOISE["height_to_normal"](height, 1.8)),
        ]:
            tex = nodes.new("ShaderNodeTexImage")
            tex.image = packed_image(f"{name} {finish}", samples, finish == "base", folder)
            if finish == "normal":
                normal = nodes.new("ShaderNodeNormalMap")
                normal.inputs["Strength"].default_value = .55
                links.new(tex.outputs["Color"], normal.inputs["Color"])
                links.new(normal.outputs["Normal"], bsdf.inputs["Normal"])
            else:
                links.new(tex.outputs["Color"], bsdf.inputs["Base Color" if finish == "base" else "Roughness"])
        mats[name] = mat
    for name, color, rough, metal, emit in [
        ("Aged gilt", (.52, .29, .076), .49, .55, 0),
        ("Blackened bronze", (.058, .048, .033), .48, .66, 0),
        ("Celadon ceramic", (.101, .226, .158), .38, 0, 0),
        ("Red silk lantern", (.59, .042, .017), .63, 0, 1.4),
        ("Sanctuary amber", (.91, .35, .058), .67, 0, 1.7),
    ]:
        mats[name] = material(name, color, rough, metal, emit)[0]
    return mats


class Mesh:
    """Collect each material in world space for one glTF primitive."""

    def __init__(self):
        self.bm = bmesh.new()

    def form(self, points, faces, smooth=False):
        verts = [self.bm.verts.new(co) for co in points]
        for face in faces:
            self.bm.faces.new([verts[i] for i in face]).smooth = smooth

    def prism(self, contour, depth, axis=1):
        n = len(contour)
        points = [tuple(p[i] + (offset if i == axis else 0) for i in range(3))
                  for offset in (-depth/2,depth/2) for p in contour]
        self.form(points, [
            tuple(range(n-1, -1, -1)), tuple(range(n, 2*n)),
            *((i, (i+1) % n, (i+1) % n+n, i+n) for i in range(n)),
        ])

    def box(self, x, y, bottom, width, depth, height):
        l, r = x-width/2, x+width/2
        self.prism([(l,y,bottom), (r,y,bottom), (r,y,bottom+height), (l,y,bottom+height)], depth)

    def rings(self, rings, cap=True, smooth=True):
        n = len(rings[0])
        faces = [(i*n+j, i*n+(j+1)%n, (i+1)*n+(j+1)%n, (i+1)*n+j)
                 for i in range(len(rings)-1) for j in range(n)]
        if cap:
            faces.extend([tuple(range(n-1, -1, -1)), tuple(range((len(rings)-1)*n, len(rings)*n))])
        self.form([p for ring in rings for p in ring], faces, smooth)

    def lathe(self, x, y, profile, sides=16, rib=0):
        angles = [math.tau*i/sides for i in range(sides)]
        self.rings([[(x+r*math.cos(a)*(1+rib*(i%2)), y+r*math.sin(a)*(1+rib*(i%2)), z)
                     for i, a in enumerate(angles)] for z, r in profile])

    def sweep(self, points, radius, sides=7):
        coords = [Vector(p) for p in points]
        rings = []
        for i, p in enumerate(coords):
            along = (coords[min(len(coords)-1, i+1)] - coords[max(0, i-1)]).normalized()
            reference = Vector((0, 1, 0)) if abs(along.y) < .88 else Vector((0, 0, 1))
            right = along.cross(reference).normalized()
            up = along.cross(right)
            r = radius[i] if isinstance(radius, list) else radius
            rings.append([p + r*(math.cos(a)*right + math.sin(a)*up)
                          for a in (math.tau*j/sides for j in range(sides))])
        self.rings(rings, smooth=sides > 4)

    def finish(self, mat, collection, scale):
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        uv = self.bm.loops.layers.uv.new("UVMap")
        for face in self.bm.faces:
            x, y, z = map(abs, face.normal)
            if mat.name == "Mossy fired clay" or z >= max(x, y):
                axes = (0, 1)
            else:
                axes = (1 if x >= y else 0, 2)
            for loop in face.loops:
                loop[uv].uv = tuple(loop.vert.co[i]*scale for i in axes)
        data = bpy.data.meshes.new(mat.name)
        self.bm.to_mesh(data)
        self.bm.free()
        data.materials.append(mat)
        obj = bpy.data.objects.new(mat.name, data)
        collection.objects.link(obj)
        obj.select_set(True)


def cartouche(mesh, x, y, z, w, h, radius=.021):
    corner = .11 * min(w, h)
    offsets = [
        (-w/2+corner,-h/2), (w/2-corner,-h/2), (w/2,-h/2+corner),
        (w/2,h/2-corner), (w/2-corner,h/2), (-w/2+corner,h/2),
        (-w/2,h/2-corner), (-w/2,-h/2+corner),
    ]
    mesh.prism([(x+dx, y, z+dz) for dx, dz in offsets], radius)


def cloud(mesh, x, y, z, w, h, radius):
    curve = [(0,0),(.20,.37),(.39,.46),(.50,.19),(.35,.135),(.37,.29),(.61,.41),(.80,.19),(1,.24)]
    mesh.sweep([(x+w*a, y, z+h*b) for a, b in curve], radius, 5)


# Plaque strokes are laid out right to left, as on a traditional hoành phi.
GLYPHS = {
    "天": [[(.24,.18),(.76,.18)],[(.11,.43),(.88,.43)],[(.52,.19),(.49,.52),(.37,.72),(.12,.89)],[(.49,.51),(.63,.73),(.89,.9)]],
    "仙": [[(.33,.13),(.25,.31),(.10,.47)],[(.23,.34),(.23,.9)],[(.61,.15),(.61,.79)],[(.40,.41),(.4,.82),(.84,.82),(.85,.39)]],
    "殿": [[(.09,.2),(.48,.2),(.47,.37),(.13,.37),(.11,.63),(.05,.86)],[(.15,.52),(.49,.52)],[(.25,.4),(.24,.64)],[(.39,.4),(.39,.64)],[(.12,.65),(.49,.65)],[(.24,.71),(.15,.86)],[(.39,.72),(.48,.85)],[(.59,.15),(.77,.15),(.77,.35),(.92,.35)],[(.59,.16),(.57,.33),(.49,.42)],[(.53,.5),(.87,.5),(.77,.68),(.54,.88)],[(.57,.55),(.7,.72),(.94,.87)]],
    "聖": [[(.08,.16),(.47,.16)],[(.16,.16),(.16,.53)],[(.38,.16),(.38,.59)],[(.16,.28),(.38,.28)],[(.16,.4),(.38,.4)],[(.07,.53),(.47,.48)],[(.53,.19),(.88,.19),(.88,.47),(.53,.47),(.53,.19)],[(.26,.63),(.73,.58)],[(.48,.61),(.48,.88)],[(.23,.74),(.75,.74)],[(.12,.89),(.9,.89)]],
    "母": [[(.29,.14),(.75,.14),(.67,.83),(.58,.91),(.49,.86)],[(.29,.14),(.22,.70),(.89,.70)],[(.09,.42),(.92,.42)],[(.43,.24),(.50,.33)],[(.41,.51),(.48,.60)]],
}


def glyph(mesh, char, x, y, z, scale):
    for stroke in GLYPHS[char]:
        mesh.sweep([(x+scale*(a-.5),y,z+scale*(.5-b)) for a,b in stroke],scale*.027,5)


def plaque(wood, red, gold, x, y, z, width, height):
    cartouche(wood, x, y, z, width+.11, height+.10, .115)
    cartouche(gold, x, y-.059, z, width, height, .014)
    cartouche(red, x, y-.074, z, width-.062, height-.062, .018)
    for i, char in enumerate("殿仙天"):
        glyph(gold,char,x+(i-1)*width*.247,y-.092,z,height*.72)


def roof(meshes, cx, cy, half_x, half_y, eave, ridge, ridge_x, lift, ornaments=True):
    clay, wood, stone = (meshes[name] for name in ("Mossy fired clay", "Ironwood", "Lime plaster"))
    corners = [(-half_x,-half_y),(half_x,-half_y),(half_x,half_y),(-half_x,half_y)]
    top = [-ridge_x, ridge_x, ridge_x, -ridge_x]

    def point(side, s, t, dz=0):
        start, end = corners[side], corners[(side+1)%4]
        edge_x = (1-s)*start[0] + s*end[0]
        edge_y = (1-s)*start[1] + s*end[1]
        peak_x = (1-s)*top[side] + s*top[(side+1)%4]
        flare = lift*abs(2*s-1)**6*(1-t)**5
        return (cx+(1-t)*edge_x+t*peak_x, cy+(1-t)*edge_y, eave+(ridge-eave)*t**1.46+flare+dz)

    rng = np.random.default_rng(41)
    for side in range(4):
        edge_length = 2*(half_y if side % 2 else half_x)
        n = max(9, round(edge_length/.26))
        courses = max(5, round(half_y/.238))
        skin_cols, skin_rows = max(8,n//2), max(4,courses//2)
        skin = [point(side,i/skin_cols,j/skin_rows*.999,-.036)
                for j in range(skin_rows+1) for i in range(skin_cols+1)]
        clay.form(skin, [(j*(skin_cols+1)+i,j*(skin_cols+1)+i+1,
                          (j+1)*(skin_cols+1)+i+1,(j+1)*(skin_cols+1)+i)
                         for j in range(skin_rows) for i in range(skin_cols)])
        for row in range(courses):
            t = row / courses
            top_width = 0 if side % 2 else 2*ridge_x
            columns = max(2, round(((1-t)*edge_length+t*top_width)/.242))
            edges = [0, *((i + (.48 if row % 2 else 0))/columns for i in range(1, columns)), 1]
            for a, b in zip(edges, edges[1:]):
                tilt = rng.uniform(-.017, .024)
                span = b-a
                # The scalloped lower lip overlaps the next course downslope.
                shape = [(0,.008),(.5,.071),(1,.008)]
                lower = [point(side, a+span*f, max(0, t-(.30*(1-abs(2*f-1)))/courses), h+tilt)
                         for f,h in shape]
                upper = [point(side, a+span*f, min(.998, (row+1.10)/courses), h*.45+tilt)
                         for f,h in shape]
                if row == 0:
                    skirt = [(x,y,z-.044) for x,y,z in lower]
                    clay.form(lower+upper+skirt, [(0,1,4,3),(1,2,5,4),(6,7,1,0),(7,8,2,1)], True)
                else:
                    clay.form(lower+upper, [(0,1,4,3),(1,2,5,4)], True)

        segments = max(8, n//3)
        fascia = [point(side, i/segments, 0, -.114) for i in range(segments+1)]
        wood.sweep(fascia, .086, 6)
        wood.sweep([(x,y,z-.079) for x,y,z in fascia], .044, 5)
        for i in range(1, n):
            s = i/n
            wood.sweep([point(side, s, 0, -.194),point(side, s, .14, -.197)], .058, 4)
        steps = 12 if ornaments else 5
        hip = [point(side, 0, 1-i/steps, .058) for i in range(steps+1)]
        stone.sweep(hip, [.09+.046*i/steps for i in range(steps+1)], 6)
        if ornaments:
            stone.sweep([(x,y,z+.09) for x,y,z in hip], .048, 5)
        if ornaments:
            x, y, z = hip[-1]
            dx, dy = math.copysign(1,x-cx), math.copysign(1,y-cy)
            horn = [(x+dx*a, y+dy*a*.52, z+b) for a,b in
                    [(0,0),(.115,.043),(.23,.125),(.32,.24),(.36,.38),(.34,.53),(.27,.64)]]
            stone.sweep(horn, [.145,.138,.124,.102,.072,.047,.016], 9)
            meshes["Celadon ceramic"].sweep([(a,b,c+.094) for a,b,c in horn[1:]],
                                           [.052,.05,.042,.037,.027,.012], 7)

    cap = [(cx+ridge_x*i/6, cy, ridge+.10+.11*(abs(i)/6)**4) for i in range(-6,7)]
    stone.sweep(cap, .13, 7)
    stone.sweep([(x,y,z+.10) for x,y,z in cap], .066, 6)
    if not ornaments:
        return
    jade = meshes["Celadon ceramic"]
    gold = meshes["Aged gilt"]
    scale = min(1, half_x/4.8)
    jade.lathe(0, cy, [(ridge+a*scale,b*scale) for a,b in
                       [(.17,.24),(.25,.26),(.32,.17),(.54,.25),(.60,.28),(.66,.11),(.78,.08)]])
    gold.lathe(0, cy, [(ridge+.72*scale,.103*scale),(ridge+.84*scale,.127*scale),(ridge+.99*scale,.019)])
    for sign in (-1,1):
        coords = [(sign*x*scale,cy,ridge+z*scale) for x,z in
                  [(2.01,.24),(1.96,.52),(1.75,.66),(1.51,.46),(1.28,.32),
                   (1.03,.41),(.86,.68),(.64,.72),(.48,.57),(.39,.54)]]
        jade.sweep(coords, [scale*r for r in [.025,.056,.069,.082,.11,.13,.124,.125,.09,.05]], 10)
        for x,z in [(1.72,.55),(1.43,.36),(1.16,.35),(.91,.56),(.68,.70)]:
            stone.sweep([(sign*(x+.20)*scale,cy,ridge+(z+.04)*scale),
                         (sign*x*scale,cy,ridge+(z+.13)*scale),
                         (sign*(x-.09)*scale,cy,ridge+(z+.26)*scale)],
                        [.074*scale,.062*scale,.012], 6)
        for facing in (-1,1):
            gold.lathe(sign*.57*scale, cy+facing*.103*scale, [(ridge+.65*scale,.038*scale),
                                                             (ridge+.70*scale,.032*scale)], 9)


def courtyard(meshes):
    stone = meshes["Bluestone"]
    plaster = meshes["Lime plaster"]
    brick = meshes["Bát Tràng paving"]
    tile = meshes["Mossy fired clay"]
    stone.box(0,.424,0,3.10,13.152,.20)
    brick.box(0,.26,.20,3.10,13.14,.105)
    for x in (-1,1):
        stone.box(x*3.775,.20,0,4.45,13.60,.20)
        brick.box(x*3.69,.20,.20,4.28,13.26,.105)
        stone.box(x*3.675,-6.50,.20,4.25,.20,.112)
    for x in (-5.90,5.90):
        stone.box(x,.20,.2,.20,13.60,.112)
    stone.box(0,6.90,.2,11.60,.20,.112)
    for x in (-5.77,5.77):
        brick.box(x,.42,.304,.27,12.9,.19)
        plaster.box(x,.42,.493,.255,12.9,.21)
        tile.box(x,.42,.698,.36,12.9,.088)
        for y in (-6,-2,2.08,6.70):
            stone.box(x,y,.306,.43,.49,.525)
            tile.box(x,y,.829,.45,.56,.068)
    brick.box(0,6.78,.304,11.4,.25,.33)
    plaster.box(0,6.78,.633,11.4,.25,.13)
    tile.box(0,6.78,.762,11.5,.35,.075)
    for x in (-5.22,5.22):
        plaster.box(x,-5.74,.303,1.04,.34,.64)
        tile.box(x,-5.74,.941,1.12,.45,.084)
    stone.box(0,-6.393,0,3.08,.414,.102)
    stone.box(0,-6.313,.102,3.08,.414,.103)
    stone.box(0,-6.225,.205,3.08,.392,.107)


def arch(mesh, x, y, base, spring, radius, height, depth):
    """Extrude spandrels around the clear arch opening."""
    segments = 18
    points = [(x+radius*math.cos(a), y, spring+height*math.sin(a))
              for a in (math.pi*i/segments for i in range(segments+1))]
    top = spring+height+.235
    mesh.prism(points+[(x-radius,y,top),(x+radius,y,top)], depth)
    for edge in (-1,1):
        mesh.box(x+edge*(radius+.105),y,base,.21,depth,top-base)
    return points


def lotus(mesh, x, y, bottom):
    mesh.lathe(x,y,[(bottom,.21),(bottom+.07,.23),(bottom+.13,.14),(bottom+.22,.196),
                    (bottom+.33,.164),(bottom+.47,.071),(bottom+.52,.017)], 16, .10)


def gate(meshes):
    stone, plaster, wood, red, gilt, bronze = (meshes[name] for name in
        ("Bluestone","Lime plaster","Ironwood","Vermilion lacquer","Aged gilt","Blackened bronze"))
    y = -5.72
    for x in (-4.54,-1.54,1.54,4.54):
        inner = abs(x) < 2
        pillar_top = 4.60 if inner else 3.67
        stone.box(x,y,.305,.67,.71,.125)
        stone.box(x,y,.430,.58,.62,.15)
        plaster.box(x,y,.58,.47,.48,pillar_top-.58)
        cartouche(stone,x,y-.244,2.10,.335,2.42,.031)
        cartouche(plaster,x,y-.265,2.10,.251,2.25,.019)
        for z in (1.05,1.35,2.91,3.19):
            cloud(stone,x-.105,y-.281,z,.21,.17,.013)
        for i,char in enumerate("天仙聖母"):
            glyph(wood,char,x,y-.276,2.63-i*.30,.188)
        for z,w,h in [(pillar_top-.66,.52,.064),(pillar_top-.22,.55,.11),
                      (pillar_top-.11,.64,.110),(pillar_top,.54,.094),(pillar_top+.094,.39,.12)]:
            stone.box(x,y,z,w,w,h)
        if not inner:
            lotus(plaster,x,y,pillar_top+.214)
        else:
            lotus(stone,x,y-.46,pillar_top-.41)
    for x, radius, spring, height in [(0,1.19,2.63,1.05),(-3.04,1.16,2.10,.64),(3.04,1.16,2.10,.64)]:
        opening = arch(plaster,x,y,.308,spring,radius,height,.47)
        stone.sweep([(a,b-.247,c+.039) for a,b,c in opening],.049,8)
        stone.sweep([(a,b+.247,c+.039) for a,b,c in opening],.049,8)
        for side in (-1,1):
            stone.box(x+side*(radius+.041),y-.247,.308,.083,.061,spring-.263)
        if x:
            for i in range(-6,7):
                spread = i*.17
                top = spring+height*math.sqrt(1-(spread/radius)**2)-.04
                bronze.box(x+spread,y+.037,.32,.040,.067,top-.32)
            for z in (.53,1.16,1.80):
                wood.box(x,y-.005,z,2.25,.13,.092)
            for side in (-1,1):
                red.box(x+side*.57,y,.32,1.10,.11,.79)
                cartouche(gilt,x+side*.57,y-.066,.715,.84,.54,.015)
                cartouche(red,x+side*.57,y-.076,.715,.80,.50,.018)
            wood.box(x,y,2.959,2.95,.56,.169)
            roof(meshes,x,y,1.51,.68,3.12,3.62,.94,.13,False)
        else:
            wood.box(x,y,3.91,2.97,.55,.64)
            plaque(wood,red,gilt,0,y-.31,4.18,1.84,.43)
            roof(meshes,0,y+.08,1.98,.69,4.57,5.49,1.16,.27)


def lattice(meshes, base, outward, radius):
    stone = meshes["Bluestone"]
    bronze = meshes["Blackened bronze"]
    ex, ey = outward
    x,y,z = base

    def point(u, v, w=0):
        return (x-ey*u+ex*w,y+ex*u+ey*w,z+v)

    ring = [point(radius*math.cos(a),radius*math.sin(a),.018)
            for a in (math.tau*i/24 for i in range(25))]
    stone.sweep(ring,.057,6)
    r = radius*.75
    # Squared longevity motif set inside a circular masonry opening.
    for stroke in [
        [(-.69,.76),(.69,.76)],[(0,.76),(0,.23)],[(-.9,.39),(.9,.39)],
        [(-.89,.06),(.89,.06)],[(.53,.06),(.53,-.77),(.34,-.88)],
        [(-.60,-.12),(-.60,-.63),(-.15,-.63),(-.15,-.12),(-.60,-.12)],
        [(-.94,-.38),(-.60,-.38)],[(-.15,-.38),(.94,-.38)],
    ]:
        bronze.sweep([point(a*r,b*r) for a,b in stroke],.021,5)


def window_wall(meshes, x, y, z, half_width, half_height, radius, outward):
    ex, ey = outward
    plaster = meshes["Lime plaster"]
    angles = sorted({*(math.tau*i/24 for i in range(24)), *(
        math.atan2(v*half_height,u*half_width)%math.tau for u in (-1,1) for v in (-1,1)
    )})
    rings = [[],[],[],[]]
    for angle in angles:
        u,v = math.cos(angle),math.sin(angle)
        limit = min(half_width/max(abs(u),1e-8),half_height/max(abs(v),1e-8))
        for ring, size, offset in zip(rings,(limit,radius,radius,limit),(0,0,-.22,-.22)):
            ring.append((x-ey*u*size+ex*offset,y+ex*u*size+ey*offset,z+v*size))
    plaster.rings(rings+[rings[0]],cap=False,smooth=False)
    lattice(meshes,(x,y,z),outward,radius)


def lantern(meshes, x, y, z):
    gilt, silk, bronze = (meshes[name] for name in ("Aged gilt","Red silk lantern","Blackened bronze"))
    silk.lathe(x,y,[(z,.107),(z+.08,.176),(z+.20,.223),(z+.33,.224),
                    (z+.47,.174),(z+.54,.11)],24,.052)
    for h, r in [(0,.122),(.53,.127)]:
        gilt.lathe(x,y,[(z+h-.019,r),(z+h+.021,r)],16)
    bronze.sweep([(x,y,z+.54),(x,y,z+.85)],.014,6)
    gilt.sweep([(x,y,z-.02),(x,y,z-.21),(x+.046,y,z-.28)],[.014,.025,.015],7)


def doors(meshes, x, y, width, center):
    wood, red, gilt = (meshes[name] for name in ("Ironwood","Vermilion lacquer","Aged gilt"))
    pitch = width/4
    for i in range(4):
        if center and i == 2:
            continue
        px = x + (i-1.5)*pitch
        red.box(px,y,1.00,pitch-.025,.14,1.54)
        for z,h in [(1.30,.22),(1.93,.88)]:
            cartouche(gilt,px,y-.079,z,pitch*.75,h,.025)
            cartouche(wood,px,y-.094,z,pitch*.75-.047,h-.047,.020)
        for side in (-1,1):
            wood.box(px+side*(pitch/2-.04),y,2.48,.058,.13,1.21)
        for bar in range(-4,5):
            mat = gilt if bar % 2 else wood
            mat.box(px+bar*pitch*.092,y,2.56,.019,.062,1.04)
        for z in (2.53,3.02,3.59):
            red.box(px,y,z,pitch-.023,.145,.062)
        gilt.sweep([(px-.12,y-.104,2.22),(px-.12,y-.14,2.19),(px-.12,y-.10,2.15)],.014,6)


def hall(meshes):
    stone, plaster, wood, red, gilt, amber, bronze = (meshes[name] for name in
        ("Bluestone","Lime plaster","Ironwood","Vermilion lacquer","Aged gilt","Sanctuary amber","Blackened bronze"))
    stone.box(0,2.56,.305,10.25,6.19,.531)
    stone.box(0,2.56,.82,10.36,6.31,.129)
    plaster.box(0,2.56,.407,10.29,6.22,.09)
    for index in range(3):
        stone.box(0,-1.35+index*.31,.305+index*.214,6.78,1.61-index*.31,.215)
    for dx in (-3.62,3.62):
        stone.box(dx,-.91,.306,.46,1.73,.176)
        stone.prism([(dx,y,z) for y,z in [(-1.68,.47),(-.14,.47),(-.14,1.04),
                    (-.61,.92),(-1.16,.66),(-1.47,.52)]],.24,axis=0)
        stone.sweep([(dx,-1.73,.49),(dx,-1.46,.52),(dx,-1.17,.67),
                     (dx,-.69,.92),(dx,-.34,1.05),(dx,-.13,1.08)],
                    [.139,.16,.145,.135,.128,.104], 9)
        cloud(plaster,dx-.195,-1.69,.45,.38,.36,.022)
    for x in (-4.65,-1.57,1.57,4.65):
        for y in (-.23,1.21,5.16):
            stone.box(x,y,.949,.53,.53,.104)
            stone.lathe(x,y,[(1.05,.255),(1.11,.267),(1.16,.215),(1.27,.214)],12)
            red.lathe(x,y,[(1.265,.184),(1.62,.183),(3.37,.158),(4.20,.166)],16)
            wood.box(x,y,4.16,.46,.52,.15)
            for j in range(3):
                wood.box(x,y,4.31+j*.100,.68+j*.335,.43+j*.078,.10)
                if y < 2:
                    cloud(gilt,x-(.28+j*.12),y-.224-j*.037,4.335+j*.098,.56+j*.24,.10,.015)
    for y in (-.23,1.21,5.16):
        wood.box(0,y,4.08,10.08,.27,.22)
        red.box(0,y,4.40,10.20,.27,.178)
    for x in (-4.65,-1.57,1.57,4.65):
        wood.box(x,2.47,4.37,.198,5.78,.22)
    for x in (-3.12,0,3.12):
        for z,h in [(3.70,.229),(3.96,.082)]:
            red.box(x,1.28,z,2.78,.16,h)
        for j in range(5):
            cloud(gilt,x-1.32+j*.537,1.19,3.76,.50,.208,.017)
        doors(meshes,x,1.29,2.78,x == 0)
        lantern(meshes,x,-.73,3.19)
    plaque(wood,red,gilt,0,-.395,3.94,1.91,.46)
    for x in (-4.91,4.91):
        window_wall(meshes,x,3.40,2.65,2.18,1.70,.43,(math.copysign(1,x),0))
        stone.box(x,3.40,.95,.255,4.42,.186)
        plaster.box(x,3.40,4.33,.28,4.42,.18)
        wood.box(x,2.48,4.50,.20,5.74,.25)
        for y in (1.242,5.558):
            plaster.box(x,y,1.08,.31,.22,3.36)
    for x in (-3.26,0,3.26):
        window_wall(meshes,x,5.58,2.65,1.63,1.70,.39,(0,1))
        plaster.box(x,5.58,.95,3.26,.23,.185)
        plaster.box(x,5.58,4.33,3.26,.28,.18)
    wood.box(0,4.72,1.05,8.97,.21,3.45)
    for x in (-3.10,0,3.10):
        red.box(x,4.08,1.00,2.02,.64,.69)
        gilt.box(x,4.08,1.67,2.10,.69,.081)
        for dx in (-.52,0,.52):
            gilt.lathe(x+dx,4.06,[(1.75,.10),(1.86,.061),(1.96,.085)],12)
            amber.lathe(x+dx,4.06,[(1.96,.060),(2.18,.050),(2.22,.012)],12)
        for dx in (-.64,.64):
            amber.box(x+dx,4.55,2.13,.19,.09,.74)
        plaque(wood,red,gilt,x,4.57,3.22,1.52,.41)
    # Low bronze hương đỉnh in the forecourt, clear of the main stair.
    bronze.lathe(0,-2.92,[(.306,.29),(.37,.31),(.43,.18),(.58,.21),(.67,.34),
                         (.80,.41),(.91,.36),(.96,.44),(.99,.43)],20)
    for sign in (-1,1):
        bronze.sweep([(sign*.34,-2.92,.78),(sign*.49,-2.92,.83),(sign*.53,-2.92,.97),
                       (sign*.45,-2.92,1.03)],.043,8)
    roof(meshes,0,2.68,5.50,3.77,4.72,6.95,3.42,.53)


def rig(scene):
    world = scene.world
    world.node_tree.nodes.clear()
    nodes, links = world.node_tree.nodes, world.node_tree.links
    output = nodes.new("ShaderNodeOutputWorld")
    bg = nodes.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = .32
    sky = nodes.new("ShaderNodeTexSky")
    sky.sky_type = "MULTIPLE_SCATTERING"
    sky.sun_disc = False
    sky.sun_elevation = math.radians(38)
    links.new(sky.outputs["Color"], bg.inputs["Color"])
    links.new(bg.outputs["Background"], output.inputs["Surface"])
    collection = bpy.data.collections.new("Inspection lighting")
    scene.collection.children.link(collection)
    for name, direction, energy, color, angle in [
        ("Sun",(-.61,.84,-1),2.85,(1,.87,.70),5),
        ("SkyFill",(.65,-.42,-1),.62,(.77,.87,1),20),
    ]:
        light = bpy.data.lights.new(name,"SUN")
        light.energy, light.color, light.angle = energy, color, math.radians(angle)
        obj = bpy.data.objects.new(name,light)
        collection.objects.link(obj)
        obj.rotation_euler = Vector(direction).to_track_quat("-Z","Y").to_euler()
    for x in (-3.12,0,3.12):
        light = bpy.data.lights.new("Sanctuary inspection fill", "POINT")
        light.energy, light.color, light.shadow_soft_size = 61, (1,.46,.17), .43
        obj = bpy.data.objects.new(light.name, light)
        obj.location = (x,3.4,2.54)
        collection.objects.link(obj)
    camera = bpy.data.objects.new("Inspection camera",bpy.data.cameras.new("Inspection camera"))
    collection.objects.link(camera)
    camera.data.type = "ORTHO"
    scene.camera = camera
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x, scene.render.resolution_y = 960, 720
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.view_settings.view_transform = "AgX"
    return camera


def view(camera, position, subject, scale):
    camera.location = position
    camera.rotation_euler = (Vector(subject)-camera.location).to_track_quat("-Z","Y").to_euler()
    camera.data.ortho_scale = scale


def render_sheet(scene, camera, folder):
    bpy.ops.mesh.primitive_plane_add(size=200, location=(0,0,-.012))
    ground = bpy.context.object
    ground.data.materials.append(material("Inspection backdrop",(.103,.122,.137),.92)[0])
    width, height = scene.render.resolution_x, scene.render.resolution_y
    grid = np.empty((2*height,2*width,4), dtype=np.float32)
    for i, angle in enumerate(VIEWS):
        view(camera,*angle)
        scene.render.filepath = str(folder/f"view-{i}.png")
        bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(scene.render.filepath)
        pixels = np.empty((height,width,4), dtype=np.float32)
        img.pixels.foreach_get(pixels.ravel())
        row,col = (1-i//2)*height, (i%2)*width
        grid[row:row+height,col:col+width] = pixels
        bpy.data.images.remove(img)
    grid[height-2:height+2,:,:3] = .09
    grid[:,width-2:width+2,:3] = .09
    sheet = bpy.data.images.new("Inspection sheet", width=2*width,height=2*height,alpha=False)
    sheet.pixels.foreach_set(grid.ravel())
    sheet.filepath_raw = str(DESIGN/"den_ba_kieu_preview.png")
    sheet.file_format = "PNG"
    sheet.save()
    bpy.data.images.remove(sheet)
    mesh = ground.data
    bpy.data.objects.remove(ground,do_unlink=True)
    bpy.data.meshes.remove(mesh)
    view(camera,*VIEWS[0])
    scene.render.filepath = "//den_ba_kieu_render.png"


def verify_glb():
    raw = GLB.read_bytes()
    magic, version, length, size, chunk = struct.unpack_from("<4sIII4s",raw)
    assert (magic,version,length,chunk) == (b"glTF",2,len(raw),b"JSON")
    gltf = json.loads(raw[20:20+size])
    primitives = [p for mesh in gltf["meshes"] for p in mesh["primitives"]]
    assert all(not ({"matrix","translation","rotation","scale"} & n.keys()) for n in gltf["nodes"])
    accessors = gltf["accessors"]
    indices = [accessors[p["indices"]]["count"] for p in primitives]
    triangles = sum(indices)//3
    bounds = [accessors[p["attributes"]["POSITION"]] for p in primitives]
    low, high = np.min([p["min"] for p in bounds],0), np.max([p["max"] for p in bounds],0)
    assert len(gltf["meshes"]) == len(primitives) <= 15 and triangles <= 100_000
    assert all(p.get("mode",4) == 4 and i%3 == 0 for p,i in zip(primitives,indices))
    assert np.allclose(low,[-6,0,-7],atol=.001)
    assert np.allclose(high[[0,2]],[6,6.6],atol=.001) and 7.2 <= high[1] <= 8.2
    extensions = set(gltf["extensionsUsed"])
    assert {"EXT_meshopt_compression","EXT_texture_webp"} <= extensions
    assert "KHR_draco_mesh_compression" not in extensions
    assert all(i["mimeType"] == "image/webp" for i in gltf["images"])
    print(f"{len(raw):,} bytes, {triangles:,} triangles, {len(primitives)} meshes/draws, "
          f"{len(gltf['images'])} WebP images, bounds {low.tolist()} to {high.tolist()}",flush=True)


def main():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    DESIGN.mkdir(parents=True,exist_ok=True)
    GLB.parent.mkdir(parents=True,exist_ok=True)
    with TemporaryDirectory(prefix="den-ba-kieu-") as temp:
        folder = Path(temp)
        mats = materials(folder)
        meshes = {name: Mesh() for name in mats}
        courtyard(meshes)
        gate(meshes)
        hall(meshes)
        collection = bpy.data.collections.new("Đền Bà Kiệu")
        scene.collection.children.link(collection)
        scales = {"Bát Tràng paving": .625, "Mossy fired clay": .247, "Ironwood": .53,
                  "Vermilion lacquer": .57, "Bluestone": .61, "Lime plaster": .36}
        for name,mesh in meshes.items():
            mesh.finish(mats[name], collection, scales.get(name,1))
        bpy.ops.export_scene.gltf(
            filepath=str(GLB),use_selection=True,export_format="GLB",export_yup=True,
            export_texcoords=True,export_normals=True,export_materials="EXPORT",
            export_image_format="WEBP",export_image_quality=78,
            export_meshopt_compression_enable=True,export_meshopt_extension="EXT_meshopt_compression",
            export_draco_mesh_compression_enable=False,
        )
        verify_glb()
        camera = rig(scene)
        render_sheet(scene,camera,folder)
        bpy.data.orphans_purge(do_recursive=True)
        bpy.context.preferences.filepaths.save_version = 0
        bpy.ops.wm.save_as_mainfile(filepath=str(DESIGN/"den_ba_kieu.blend"))


if __name__ == "__main__":
    main()
