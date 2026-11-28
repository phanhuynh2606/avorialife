"""Build the 57B Đinh Tiên Hoàng theatre in Blender 5.3. Metres, street toward -Y.

Street references:
https://cn.nhandan.vn/megastory/henei/images/muaroi.jpg
https://static.vinwonders.com/2022/12/thang-long-water-puppet-theater-02.jpg
https://ameblo.jp/nekonyan190721/entry-12938001117.html
"""

import json
import math
import runpy
import struct
from collections import defaultdict
from pathlib import Path
from tempfile import TemporaryDirectory

import bpy
import numpy as np
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
DESIGN = ROOT / "design/landmarks"
NAME = "mua_roi_thang_long"
GLB = ROOT / "apps/web/public/models/city" / f"{NAME}.glb"
FONT = Path("C:/Windows/Fonts/arialbd.ttf")
VI = "NHÀ HÁT MÚA RỐI THĂNG LONG"
EN = "THANG LONG WATER PUPPET THEATRE"
STUCCO, IVORY, CLAY, STONE, GREEN, WOOD, GLASS, GLOW, RED, GOLD, CONCRETE, ART = (
    "Cream stucco", "Ivory masonry", "Terracotta bronze", "Granite", "Enamel green",
    "Dark wood and iron", "Smoky glass", "Warm opal glazing", "Crimson lacquer",
    "Brushed brass", "Roof concrete and zinc", "Water puppetry artwork",
)
VIEWS = [
    ((28, -57, 23), (0, -2, 8.1), 43),
    ((-8, -36, 6.5), (-.2, -14, 3.55), 36),
    ((-40, -46, 24), (0, -2, 8.2), 42),
    ((35, 44, 42), (0, 0, 7.3), 36),
]
# Reuse the repository's Blender 5.3 packing and Eevee inspection setup.
PIPELINE = runpy.run_path(str(ROOT / "scripts/build-bac-bo-phu.py"))


def make_materials(folder):
    make_material = PIPELINE["material"]
    texture = PIPELINE["texture"]
    axis = np.arange(256, dtype=np.float32) / 256
    u, v = np.meshgrid(axis, axis)
    rng = np.random.default_rng(574)
    grain = rng.normal(0, .36, u.shape).clip(-1.4, 1.4)
    mottling = sum(np.sin(math.tau * (a*u+b*v) + rng.uniform(0, math.tau)) / 6
                   for a, b in [(1, 2), (4, -3), (7, 5), (14, -3), (17, 14), (29, 6)])
    streak = np.sin(math.tau * (29*u + mottling*.25)) * mottling
    chips = np.maximum(grain + mottling - .28, 0)
    specs = [
        (STUCCO, "ead9b5", .79, 0, mottling*.084+grain*.038+streak*.027, grain*.13+mottling*.23, None),
        (IVORY, "ede2cc", .66, 0, mottling*.067+grain*.03, grain*.10+mottling*.14, None),
        (CLAY, "88492b", .54, .19, mottling*.12+streak*.049, grain*.09+mottling*.17, None),
        (STONE, "777477", .72, 0, mottling*.18+grain*.24-chips*.25, grain*.29-chips*.42, None),
        (GREEN, "27886c", .43, .19, mottling*.13+streak*.09, None, None),
        (WOOD, "392923", .52, .08, mottling*.18+streak*.13, None, None),
        (GLASS, "34414a", .19, .25, mottling*.095+np.cos(math.tau*v)*.055, None, ((.07,.086,.09), .13)),
        (GLOW, "f9c579", .29, 0, mottling*.15, None, ((1,.51,.16), .55)),
        (RED, "8d211f", .41, .14, mottling*.20+streak*.09, None, None),
        (GOLD, "e3b863", .36, .64, mottling*.14+np.sin(math.tau*90*v)*.04, None, ((.74,.41,.12), .16)),
        (CONCRETE, "8d8b79", .88, .09, mottling*.25+grain*.10-streak*.06, grain*.20+mottling*.36, None),
        (ART, "d9aa6c", .47, 0, None, None, ((1,.67,.34), .18)),
    ]
    result = {}
    for name, color, rough, metal, patina, relief, emit in specs:
        rgb = np.array([int(color[i:i+2], 16)/255 for i in (0, 2, 4)])
        mat, shader = make_material(name, ((rgb+.055)/1.055)**2.4, rough, metal)
        result[name] = mat
        tree = mat.node_tree

        def sample(role, pixels, data=False):
            node = tree.nodes.new("ShaderNodeTexImage")
            node.label = role
            node.image = texture(f"{name} - {role}", pixels, folder, data)
            return node.outputs["Color"]

        albedo = puppet_art() if name == ART else rgb * (1+patina[:, :, None])
        albedo_output = sample("Albedo", albedo)
        tree.links.new(albedo_output, shader.inputs["Base Color"])
        if emit:
            shader.inputs["Emission Color"].default_value = (*emit[0], 1)
            shader.inputs["Emission Strength"].default_value = emit[1]
            if name == ART:
                tree.links.new(albedo_output, shader.inputs["Emission Color"])
        if relief is None:
            continue
        dx = (np.roll(relief, 1, 1)-np.roll(relief, -1, 1))*.42
        dy = (np.roll(relief, 1, 0)-np.roll(relief, -1, 0))*.42
        normal = np.stack([dx, dy, np.ones_like(dx)], -1)
        normal /= np.linalg.norm(normal, axis=-1, keepdims=True)
        node = tree.nodes.new("ShaderNodeNormalMap")
        tree.links.new(sample("Normal", normal*.5+.5, True), node.inputs["Color"])
        tree.links.new(node.outputs["Normal"], shader.inputs["Normal"])
        orm = np.stack([np.ones_like(u), rough+mottling*.13, np.full_like(u, metal)], -1)
        channels = tree.nodes.new("ShaderNodeSeparateColor")
        tree.links.new(sample("Roughness and metallic", orm, True), channels.inputs["Color"])
        tree.links.new(channels.outputs["Green"], shader.inputs["Roughness"])
        tree.links.new(channels.outputs["Blue"], shader.inputs["Metallic"])
    return result


def puppet_art():
    """Paint an original panorama of a water puppet performance."""
    u, v = np.meshgrid(np.linspace(0, 1, 1024), np.linspace(0, 1, 512))
    paper = np.zeros((*u.shape, 3), dtype=np.float32)

    def paint(mask, color):
        paper[mask] = [int(color[i:i+2], 16)/255 for i in (0, 2, 4)]

    def ellipse(x, y, w, h, color):
        paint(((u-x)/w)**2 + ((v-y)/h)**2 <= 1, color)

    def polygon(points, color):
        inside = np.zeros(u.shape, dtype=bool)
        for (x, y), (a, b) in zip(points, points[1:]+points[:1]):
            if y != b:
                inside ^= ((v>y) != (v>b)) & (u < x+(a-x)*(v-y)/(b-y))
        paint(inside, color)

    paint(u >= 0, "cd9c56")
    ellipse(.50, .70, .104, .205, "f1cb77")
    for row, (height, color) in enumerate([(.46,"786e58"), (.33,"437a7d"), (.19,"204f63"), (.09,"183c54")]):
        wave = height + .045*np.sin(u*math.tau*(2+row) + row)
        paint(v < wave, color)
        paint(abs(v-wave-.012) < .0028, "eac68a")
    for x, y, scale, robe in [(.14,.24,1,"a92e23"), (.29,.22,.85,"bb5229"), (.47,.23,1.12,"a52324"),
                               (.65,.24,.91,"243e67"), (.84,.20,1.04,"a52d22")]:
        def shape(points, fill):
            polygon([(x+a*scale,y+b*scale) for a,b in points], fill)

        ellipse(x, y, .079*scale, .037, "153e50")
        shape([(-.052,0),(.055,0),(.044,.175),(.017,.31),(-.019,.32),(-.044,.16)], "492c30")
        shape([(-.047,.02),(.048,.02),(.034,.18),(.015,.30),(-.016,.30),(-.037,.15)], robe)
        shape([(-.014,.285),(.026,.16),(.020,.13),(-.024,.255)], "f1ce76")
        shape([(-.025,.275),(-.082,.19),(-.068,.151),(-.019,.222)], robe)
        shape([(.022,.274),(.074,.217),(.065,.179),(.025,.22)], robe)
        ellipse(x, y+.36*scale, .025*scale, .075*scale, "59332a")
        ellipse(x, y+.36*scale, .019*scale, .060*scale, "efc084")
        shape([(-.031,.408),(.031,.406),(.022,.446),(0,.488),(-.021,.443)], "322c36")
        ellipse(x-.007*scale, y+.369*scale, .003, .008, "52322a")
        ellipse(x+.007*scale, y+.369*scale, .003, .008, "52322a")
        for stripe in [.048,.069,.09]:
            shape([(-.038,stripe),(.038,stripe),(.037,stripe+.008),(-.037,stripe+.008)], "e5b575")
    for i in range(13):
        ellipse(.04+i*.076, .106+(i%3)*.023, .026, .004, "d6ab75")
    paint((v < .022) | (v > .978), "632b27")
    paint((abs(v-.030)<.006) | (abs(v-.970)<.006), "f0ce88")
    return paper * (1 + .026*np.sin(u*130+v*16) + .023*np.cos(v*260-u*9))[:, :, None]


class Theatre:
    def __init__(self):
        self.parts = defaultdict(lambda: ([], []))
        self.font = bpy.data.fonts.load(str(FONT))

    def add(self, mat, verts, faces, uv=None, smooth=False):
        points, polygons = self.parts[mat]
        start = len(points)
        points.extend(verts)
        polygons.extend(([start+i for i in face], [uv[i] for i in face] if uv else None, smooth) for face in faces)

    def prism(self, mat, outline, bottom, top):
        count = len(outline)
        points = [(x,y,z) for z in (bottom,top) for x,y in outline]
        faces = [tuple(reversed(range(count))), tuple(range(count,count*2))]
        faces += [(i,(i+1)%count,(i+1)%count+count,i+count) for i in range(count)]
        self.add(mat, points, faces)

    def box(self, mat, x, y, z, w, d, h, angle=0):
        c, s = math.cos(angle), math.sin(angle)
        outline = [(x+c*a-s*b,y+s*a+c*b) for a,b in [(-w/2,-d/2),(w/2,-d/2),(w/2,d/2),(-w/2,d/2)]]
        self.prism(mat, outline, z-h/2, z+h/2)

    def lathe(self, mat, x, y, profile, sides=16):
        points = [(x+r*math.cos(i*math.tau/sides), y+r*math.sin(i*math.tau/sides), z)
                  for z,r in profile for i in range(sides)]
        faces = [(j*sides+i,j*sides+(i+1)%sides,(j+1)*sides+(i+1)%sides,(j+1)*sides+i)
                 for j in range(len(profile)-1) for i in range(sides)]
        faces.extend([tuple(reversed(range(sides))), tuple(range(len(points)-sides,len(points)))])
        self.add(mat, points, faces, smooth=True)

    def text(self, label, x, y, z, width, mat=GOLD):
        curve = bpy.data.curves.new(label, "FONT")
        curve.body, curve.font = label, self.font
        curve.align_x, curve.align_y = "CENTER", "CENTER"
        curve.resolution_u, curve.extrude = 4, .034
        curve.bevel_depth, curve.bevel_resolution = (.006 if width > 7 else 0), 0
        obj = bpy.data.objects.new(label, curve)
        bpy.context.scene.collection.objects.link(obj)
        bpy.context.view_layer.update()
        scale = width / obj.dimensions.x
        mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        self.add(mat, [(x+v.co.x*scale,y-v.co.z,z+v.co.y*scale) for v in mesh.vertices],
                 [tuple(p.vertices) for p in mesh.polygons])
        bpy.data.meshes.remove(mesh)
        bpy.data.objects.remove(obj, do_unlink=True)
        bpy.data.curves.remove(curve)

    def picture(self, x0, x1, y0, y1, z0, z1, u0=0, u1=1, v0=0, v1=1):
        self.add(ART, [(x0,y0,z0),(x1,y1,z0),(x1,y1,z1),(x0,y0,z1)],
                 [(0,1,2,3)], [(u0,v0),(u1,v0),(u1,v1),(u0,v1)])

    def meshes(self, mats):
        for name, (verts, polys) in self.parts.items():
            mesh = bpy.data.meshes.new(name)
            mesh.from_pydata(verts, [], [face for face, _, _ in polys])
            assert not mesh.validate(), name
            mesh.update()
            layer = mesh.uv_layers.new(name="Surface UV")
            for poly, (_, uv, smooth) in zip(mesh.polygons, polys):
                poly.use_smooth = smooth
                if uv is None:
                    axis = max(range(3), key=lambda i: abs(poly.normal[i]))
                    a,b = ((1,2),(0,2),(0,1))[axis]
                    sign = (1 if poly.normal[axis] >= 0 else -1) * (-1 if axis == 1 else 1)
                    uv = [(sign*verts[i][a]/3, verts[i][b]/3) for i in poly.vertices]
                for index, coords in zip(poly.loop_indices, uv):
                    layer.data[index].uv = coords
            mesh.materials.append(mats[name])
            obj = bpy.data.objects.new(name, mesh)
            bpy.context.scene.collection.objects.link(obj)
            obj.select_set(True)


def front(g):
    b = g.box
    # The bow is resolved as built masonry and glazing facets rather than a square facade.
    xs = np.linspace(-4.75, 9.26, 13)
    ys = -14.31 - 1.01*np.sin(np.linspace(0, math.pi, len(xs)))
    g.prism(CONCRETE, [*zip(xs,ys), (9.26,-11.4),(-4.75,-11.4)], 15.98,16.26)
    b(STUCCO,9.03,-12.91,8.28,.57,3.08,15.64)
    for i, (left,right) in enumerate(zip(xs,xs[1:])):
        fy, gy = ys[i:i+2]
        x,y = (left+right)/2,(fy+gy)/2
        angle = math.atan2(gy-fy,right-left)
        width = math.hypot(right-left,gy-fy)

        def panel(mat, z, d, w, h, offset=0, shift=0):
            b(mat,x+math.sin(angle)*offset+math.cos(angle)*shift,
              y-math.cos(angle)*offset+math.sin(angle)*shift,z,w,d,h,angle)

        panel(WOOD,2.23,.16,width,3.25,-.79)
        panel(GLOW,3.54,.08,width-.12,.16,-.70)
        panel(GLASS,1.85,.055,width-.15,2.86,-.67)
        panel(RED,2.25,.16,.12,3.28,-.61,-width/2)
        panel(GOLD,2.10,.05,.032,2.53,-.51,-width/2+.071)
        panel(CLAY,2.10,.14,width-.13,.09,-.60)
        panel(GOLD,1.77,.12,.038,.44,-.55,.23)
        panel(CLAY,4.86,.22,width+.024,1.02,.015)
        g.picture(left,right,fy-.132,gy-.132,4.42,5.37,i/12,(i+1)/12)
        for z in (4.40,5.40,8.17,11.70,15.04,16.07):
            panel(CLAY,z,.22,width+.042,.145,.07)
            panel(IVORY,z+.083,.16,width+.046,.047,.105)
        panel(STUCCO,8.37,.50,width+.02,.50,-.105)
        panel(STUCCO,11.69,.50,width+.02,.40,-.105)
        for base, top in [(5.53,7.85),(8.87,11.36),(12.03,14.78)]:
            panel(STUCCO,base-.16,.55,width+.03,.32,-.11)
            panel(STUCCO,top+.20,.53,width+.03,.40,-.11)
            if base > 8 and i in (0,5,6,11):
                panel(STUCCO,(base+top)/2,.58,width+.028,top-base,-.10)
                panel(CLAY,(base+top)/2,.18,.19,top-base+.38,.24)
                continue
            panel(GLASS,(base+top)/2,.093,width+.02,top-base,-.20)
            panel(WOOD,(base+top)/2,.16,.067,top-base,-.10,-width/2)
            panel(IVORY,(base+top)/2,.14,.092,top-base,.04,-width/2)
            panel(GLOW,top-.20,.048,width-.17,.067,-.135)
            for z in (base+.90,base+1.58):
                panel(WOOD,z,.095,width,.055,-.07)
                if base > 8:
                    panel(IVORY,z,.12,width+.015,.071,.03)
            panel(IVORY,base,.38,width+.04,.115,.11)
        panel(STUCCO,15.57,.46,width+.025,.91,-.08)
        panel(CLAY,16.43,.48,width+.04,.52,.02)
        panel(IVORY,16.72,.50,width+.04,.102,.034)

    b(CLAY,-4.252,-14.77,10.70,.97,.19,9.74)
    for i, crop in enumerate((.068,.39,.61,.77)):
        z = 6.02+i*2.35
        g.picture(-4.65,-3.85,-14.875,-14.875,z,z+2.22,crop,crop+.144,.036,.968)
    for x in (-1.15, 5.08):
        b(CLAY,x,-15.32,11.87,3.65,.94,.15)
        for j in range(17):
            b(WOOD,x-1.66+j*.2075,-15.73,12.23,.045,.052,.58)
        for z in (12.00,12.51):
            b(WOOD,x,-15.73,z,3.46,.10,.065)
    for w,d,h in [(17.8,3.04,.16),(17.4,2.50,.32),(17.0,1.98,.48)]:
        b(STONE,0,-15.14,h/2,w,d,h)
        b(IVORY,0,-15.14-d/2+.013,h-.035,w,.039,.053)
    b(CLAY,0,-16.68,4.37,17.50,2.68,.39)
    b(RED,0,-18.003,4.38,17.50,.102,.32)
    for z in (4.24,4.57):
        b(GOLD,0,-18.055,z,17.57,.07,.066)
    for i in range(14):
        x = -7.84 + i*1.205
        g.lathe(GOLD,x,-17.34,[(4.12,.16),(4.19,.19)])
        g.lathe(GLOW,x,-17.34,[(4.109,.127),(4.126,.127)])
        if i in (3,4):
            continue
        y = -17.76
        b(GOLD,x,y,4.04,.019,.019,.27)
        g.lathe(RED,x,y,[(3.47,.101),(3.50,.141),(3.55,.208),(3.65,.25),
                         (3.76,.25),(3.87,.183),(3.94,.1)],24)
        for z in (3.46,3.95):
            g.lathe(GOLD,x,y,[(z-.025,.106),(z+.025,.106)])
        b(RED,x,y,3.35,.04,.036,.22)
    b(CLAY,-3.35,-16.25,2.13,2.16,.79,3.18)
    b(WOOD,-3.35,-16.66,2.49,1.96,.09,1.44)
    b(GLASS,-3.35,-16.72,2.48,1.72,.047,1.04)
    b(GLOW,-3.35,-16.77,2.88,1.57,.019,.08)
    b(GOLD,-3.35,-16.80,1.93,1.87,.24,.09)
    g.text("TICKETS", -3.35,-16.69,3.36,1.45)
    g.text("57B", -3.35,-16.71,1.32,.52)
    for x,u in [(-8.10,.02),(7.85,.72)]:
        b(WOOD,x,-15.55,2.23,1.24,.34,2.57)
        b(GOLD,x,-15.73,2.24,1.12,.038,2.41)
        g.picture(x-.515,x+.515,-15.756,-15.756,1.10,3.38,u,u+.26)
    b(STUCCO,1.86,-14.60,17.04,13.47,.75,.86)
    b(STUCCO,1.86,-14.62,17.53,10.18,.66,.26)
    b(CLAY,1.86,-14.72,17.68,10.28,.69,.091)
    b(CLAY,1.86,-15.13,17.10,13.06,.74,1.48)
    b(RED,1.86,-15.53,17.10,12.96,.17,1.40)
    for z in (16.39,17.81):
        b(GOLD,1.86,-15.62,z,13.06,.084,.083)
    for x in (-4.62,8.34):
        b(GOLD,x,-15.62,17.10,.07,.084,1.44)
    g.text(VI, 1.86,-15.645,17.36,12.11)
    g.text(EN, 1.86,-15.645,16.79,10.16)


def tower(g):
    b = g.box
    x,y = -7.02,-13.10
    b(STUCCO,x,y,10.59,4.16,3.88,12.44)
    b(WOOD,x,-13.28,2.40,4.00,.20,3.88)
    for dx in (-1.72,1.72):
        g.lathe(RED,x+dx,-15.13,[(.46,.25),(.55,.25),(.61,.18),(3.91,.18),(3.99,.242),(4.31,.242)])
    for dx in (-.98,0,.98):
        b(GLASS,x+dx,-14.03,2.23,.88,.08,3.38)
        b(RED,x+dx-.46,-14.1,2.20,.095,.14,3.47)
        b(GOLD,x+dx+.32,-14.13,1.92,.041,.08,.48)
    b(GLOW,x,-14.0,3.82,3.2,.14,.12)
    b(WOOD,x,-15.13,10.53,2.77,.25,11.76)
    b(GLASS,x,-15.27,10.54,1.36,.11,11.49)
    for s in (-1,1):
        bx = x+s*1.03
        b(GREEN,bx,-15.27,10.54,.59,.16,11.77)
        for i in range(64):
            b(GREEN,bx,-15.38,4.78+i*.181,.59,.19,.080)
        b(IVORY,x+s*1.65,-15.19,10.47,.23,.43,11.66)
    for i in range(8):
        z = 5.43+i*1.38
        b(GOLD,x,-15.37,z,1.30,.26,.035)
        b(GLOW,x,-15.34,z+1.27,1.04,.096,.045)
        px = x + (-.11 if i % 2 else .11)
        g.lathe(IVORY,px,-15.42,[(z+.04,.16),(z+.18,.14),(z+.48,.079),(z+.57,.136),(z+.69,.112),
                                 (z+.72,.045),(z+.78,.108),(z+.91,.105),(z+.96,.049)],12)
        b(CLAY,px,-15.42,z+.49,.34,.095,.09)
    # Pierced-looking breeze-block cheeks frame the tower's display spine.
    for n in range(31):
        for j in range(4):
            sy, sz = -14.53+j*.49, 5.12+n*.344
            b(WOOD,-9.112,sy,sz,.035,.285,.188)
            b(IVORY,-9.159,sy,sz-.087,.13,.297,.039)
            b(IVORY,-9.153,sy+.118,sz,.135,.046,.183)
    b(CLAY,x,-16.03,4.20,4.72,2.06,1.37)
    b(CLAY,x,-17.12,4.85,4.71,.14,.84)
    b(GOLD,x,-17.20,5.27,4.70,.072,.067)
    g.text(VI,x,-17.21,5.04,4.36)
    g.text(EN,x,-17.21,4.83,3.71)
    for z, w, d, h in [(16.24,4.82,4.36,.22),(16.50,4.90,4.46,.36),(18.60,4.98,4.56,.30),(18.79,5.02,4.61,.11)]:
        b(IVORY,x,y,z,w,d,h)
    b(GLASS,x,y,17.58,3.99,3.74,1.74)
    for i in range(5):
        for s in (-1,1):
            b(WOOD,x+(i-2)*.80,y+s*1.89,17.60,.055,.095,1.72)
            b(WOOD,x+s*2.02,y+(i-2)*.73,17.60,.095,.055,1.72)
    for dx in (-1.9,1.9):
        for dy in (-1.73,1.73):
            b(IVORY,x+dx,y+dy,17.60,.26,.26,1.78)
    g.add(RED, [
        (x-2.28,y-2.02,18.82),(x+2.28,y-2.02,18.82),(x+2.28,y+2.02,18.82),(x-2.28,y+2.02,18.82),
        (x-.60,y,19.68),(x+.60,y,19.68),
    ], [(0,1,5,4),(1,2,5),(2,3,4,5),(3,0,4)])


def sides_and_roof(g):
    b = g.box
    b(STONE,0,.25,.23,19.14,30.84-.50,.46)
    b(STUCCO,0,1.885,8.28,18.60,26.85,15.64)
    b(CONCRETE,0,1.87,16.16,18.65,27.03,.28)
    for s in (-1,1):
        x = s*9.29
        for z in (.56,4.73,8.25,11.83,15.42,16.51):
            b(CLAY,x,1.70,z,.52,27.26,.19)
            b(IVORY,x,1.70,z+.13,.55,27.29,.078)
        for pos in (-10,-6.6,-3.2,.2,3.6,7,10.4,13.8):
            b(STUCCO,s*9.35,pos-1.25,8.53,.34,.35,15.48)
            for z in (2.61,6.63,10.09,13.71):
                if z < 4 and pos not in (-10, .2, 13.8):
                    continue
                b(CLAY,s*9.34,pos,z,.16,1.91,2.02)
                b(WOOD,s*9.43,pos,z,.044,1.69,1.79)
                b(GLASS,s*9.46,pos,z,.035,1.57,1.69)
                b(GLOW,s*9.486,pos,z+.66,.012,1.39,.059)
                for offset in (-.50,0,.50):
                    b(WOOD,s*9.505,pos+offset,z,.056,.053,1.76)
                for q in (-.31,.39):
                    b(WOOD,s*9.51,pos,z+q,.062,1.66,.052)
                b(IVORY,s*9.51,pos,z-.97,.179,2.06,.111)
        b(STUCCO,s*9.155,1.75,16.57,.25,27.11,.73)
        b(CONCRETE,s*9.154,1.75,16.94,.41,27.15,.10)
    b(STUCCO,0,15.25,16.55,18.66,.30,.75)
    b(CONCRETE,0,15.36,16.93,18.80,.24,.10)
    for x in (-7.55,-3.78,0,3.78,7.55):
        b(STUCCO,x-1.38,15.36,8.29,.35,.22,15.02)
        for z in (6.63,10.09,13.71):
            b(CLAY,x,15.36,z,2.1,.15,1.86)
            b(GLASS,x,15.453,z,1.91,.052,1.63)
            for a in (-.64,0,.64):
                b(WOOD,x+a,15.470,z,.06,.058,1.74)
            b(IVORY,x,15.42,z-.91,2.21,.16,.11)
        b(WOOD,x,15.33,2.22,1.81,.22,2.99)
        b(CLAY,x,15.451,2.22,1.58,.055,2.74)
    for z in (4.73,8.25,11.83,15.42):
        b(CLAY,0,15.36,z,18.82,.25,.17)
    b(STUCCO,.14,-2.49,17.27,8.35,9.68,1.99)
    b(CONCRETE,.14,-2.49,18.29,8.61,9.94,.19)
    for x in (-3.39,-1.13,1.13,3.39):
        b(WOOD,x,2.37,17.21,1.48,.13,.91)
        for i in range(8):
            b(CONCRETE,x,2.46,16.86+i*.092,1.40,.092,.026)
    for x,y in [(-4.3,7),(-1.44,7),(1.42,7),(4.28,7),(4.28,10.0)]:
        b(CONCRETE,x,y,16.45,2.08,1.38,.31)
        b(IVORY,x,y,16.92,1.89,1.25,.68)
        b(WOOD,x,y,17.269,.86,.86,.034)
        for j in range(12):
            b(CONCRETE,x-.40+j*.073,y,17.296,.027,.86,.028)
        b(WOOD,x,y-.642,16.90,1.38,.056,.43)
        for j in range(15):
            b(CONCRETE,x-.63+j*.09,y-.684,16.90,.032,.04,.43)
    for y in np.arange(-10,15,2.0):
        b(STONE,0,y,16.307,17.74,.026,.028)


def verify_glb():
    raw = GLB.read_bytes()
    magic, version, length, size, chunk = struct.unpack_from("<4sIII4s", raw)
    assert (magic,version,length,chunk) == (b"glTF",2,len(raw),b"JSON")
    gltf = json.loads(raw[20:20+size])
    primitives = [p for mesh in gltf["meshes"] for p in mesh["primitives"]]
    accessors = gltf["accessors"]
    triangles = sum(accessors[p["indices"]]["count"]//3 for p in primitives)
    bounds = [accessors[p["attributes"]["POSITION"]] for p in primitives]
    low, high = np.min([p["min"] for p in bounds],0), np.max([p["max"] for p in bounds],0)
    assert all(not ({"matrix","translation","rotation","scale"} & n.keys()) for n in gltf["nodes"])
    assert len(gltf["meshes"]) == len(primitives) <= 15 and triangles <= 100_000
    assert np.allclose(low, [-9.57,0,-15.47], atol=.04)
    assert np.allclose(high, [9.57,19.68,18.13], atol=.08)
    assert max(abs(low[0]), high[0]) <= 9.6 and low[2] >= -15.50001
    extensions = set(gltf["extensionsUsed"])
    assert {"EXT_meshopt_compression","EXT_texture_webp"} <= extensions
    assert "KHR_draco_mesh_compression" not in extensions
    assert all(i["mimeType"] == "image/webp" for i in gltf["images"])
    print(f"{len(raw):,} bytes, {triangles:,} triangles, {len(primitives)} meshes/draws, "
          f"{len(gltf['images'])} WebP images, bounds {low.tolist()} to {high.tolist()}", flush=True)


def render_sheet(scene, camera, folder):
    bpy.ops.mesh.primitive_plane_add(size=3600, location=(0,0,-.025))
    ground = bpy.context.object
    ground.name = "Inspection ground"
    ground.data.materials.append(PIPELINE["material"]("Inspection slate", (.13,.158,.18), .92)[0])
    width, height = scene.render.resolution_x, scene.render.resolution_y
    pixels = np.empty((height*2, width*2, 4), dtype=np.float32)
    for i, composition in enumerate(VIEWS):
        PIPELINE["view"](camera, composition)
        scene.render.filepath = str(folder/f"view-{i}.png")
        bpy.ops.render.render(write_still=True)
        image = bpy.data.images.load(scene.render.filepath)
        tile = np.empty((height,width,4), dtype=np.float32)
        image.pixels.foreach_get(tile.ravel())
        row, col = (1-i//2)*height, (i%2)*width
        pixels[row:row+height,col:col+width] = tile
        bpy.data.images.remove(image)
    pixels[height-2:height+2,:,:3] = .065
    pixels[:,width-2:width+2,:3] = .065
    sheet = bpy.data.images.new("Four-angle inspection", width=width*2, height=height*2, alpha=False)
    sheet.pixels.foreach_set(pixels.ravel())
    sheet.filepath_raw = str(DESIGN/f"{NAME}_preview.png")
    sheet.file_format = "PNG"
    sheet.save()
    bpy.data.images.remove(sheet)
    ground_mesh = ground.data
    bpy.data.objects.remove(ground, do_unlink=True)
    bpy.data.meshes.remove(ground_mesh)
    PIPELINE["view"](camera, VIEWS[0])
    scene.render.filepath = f"//{NAME}_render.png"


def main():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    DESIGN.mkdir(parents=True, exist_ok=True)
    GLB.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(prefix="mua-roi-") as temp:
        folder = Path(temp)
        mats = make_materials(folder)
        g = Theatre()
        front(g)
        tower(g)
        sides_and_roof(g)
        g.meshes(mats)
        camera, rig = PIPELINE["studio"](scene)
        for name, loc, aim, energy, width, height in [
            ("Marquee wash", (0,-19.1,5.25),(0,-16.0,3.1),1480,15.5,2.1),
            ("Ticket window", (-3.35,-17.0,2.80),(-3.35,-15.0,2.33),190,1.8,.46),
        ]:
            light = bpy.data.lights.new(name,"AREA")
            light.energy, light.color, light.shape, light.size, light.size_y = energy,(1,.69,.42),"RECTANGLE",width,height
            obj = bpy.data.objects.new(name,light)
            rig.objects.link(obj)
            obj.location = loc
            obj.rotation_euler = (Vector(aim)-obj.location).to_track_quat("-Z","Y").to_euler()
        bpy.ops.export_scene.gltf(
            filepath=str(GLB), use_selection=True, export_format="GLB", export_yup=True,
            export_texcoords=True, export_normals=True, export_materials="EXPORT",
            export_image_format="WEBP", export_image_quality=78,
            export_meshopt_compression_enable=True, export_meshopt_extension="EXT_meshopt_compression",
            export_draco_mesh_compression_enable=False,
        )
        verify_glb()
        render_sheet(scene,camera,folder)
        bpy.data.orphans_purge(do_recursive=True)
        textures = [node.image for mat in mats.values() for node in mat.node_tree.nodes if node.type == "TEX_IMAGE"]
        assert all(image.packed_file and image.packed_file.size for image in textures)
        bpy.context.preferences.filepaths.save_version = 0
        bpy.ops.wm.save_as_mainfile(filepath=str(DESIGN/f"{NAME}.blend"))


if __name__ == "__main__":
    main()
