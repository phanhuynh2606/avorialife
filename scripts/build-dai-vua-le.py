"""Build the Hoan Kiem King Lê memorial at the game's authored scale.

Run with Blender 5.3: blender -b --factory-startup --python scripts/build-dai-vua-le.py
Blender -Y faces the lake and becomes glTF +Z. Statue pose reference:
https://banqldtdthanoi.vn/di-tich-do-ban-quan-ly-truc-tiep/tuong-vua-le-ben-ho-hoan-kiem/
"""

import json
import struct
from math import atan2, cos, exp, pi, sin, sqrt, tau
from pathlib import Path
from tempfile import TemporaryDirectory

import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[1]
DESIGN = ROOT / "design/landmarks"
GLB = ROOT / "apps/web/public/models/city/dai_vua_le.glb"
FONT = "C:/Windows/Fonts/arialbd.ttf"


def packed_texture(name, rgb, directory, data=False):
    size = len(rgb)
    image = bpy.data.images.new(name, width=size, height=size, alpha=False)
    image.colorspace_settings.name = "Non-Color" if data else "sRGB"
    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[:, :, :3] = rgb.clip(0, 1)
    image.pixels.foreach_set(rgba.ravel())
    path = directory / f"{name}.png"
    # Blender 5.3 needs a real file before it can pack a generated pixel buffer.
    image.filepath_raw = str(path)
    image.file_format = "PNG"
    image.save()
    image.pack()
    path.unlink()
    image.filepath_raw = f"//{name}.png"
    return image


def material(name, color, roughness, metal=0, emission=0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metal
    if emission:
        shader.inputs["Emission Color"].default_value = (*color, 1)
        shader.inputs["Emission Strength"].default_value = emission
    return mat


def patinated_material(name, base, weather, roughness, metal, size, seed, directory):
    mat = material(name, base, roughness, metal)
    rng = np.random.default_rng(seed)
    clouds = np.zeros((size,size), dtype=np.float32)
    for frequency, amplitude in ((4,.14),(9,.10),(17,.077),(34,.057),(68,.048)):
        lattice = rng.random((frequency,frequency), dtype=np.float32) - .5
        position = np.arange(size, dtype=np.float32) * frequency/size
        lo = position.astype(int)
        hi = (lo+1) % frequency
        t = position-lo
        t = t*t*(3-2*t)
        bands = lattice[:,lo]*(1-t) + lattice[:,hi]*t
        clouds += amplitude*(bands[lo,:]*(1-t[:,None])+bands[hi,:]*t[:,None])
    grains = rng.random((size, size), dtype=np.float32) - .5
    patina = np.clip((clouds + .039)*(7.0 if metal else 4.3), 0, .85)[..., None]
    color = np.array(base)*(1-patina) + np.array(weather)*patina
    color = color * (1 + clouds[..., None]*.36 + grains[..., None]*.19)
    height = clouds*.20 + grains*.036
    slope_x = (np.roll(height, -1, 1) - np.roll(height, 1, 1))*2.6
    slope_y = (np.roll(height, -1, 0) - np.roll(height, 1, 0))*2.6
    normal = np.stack((-slope_x, -slope_y, np.ones_like(height)), axis=-1)
    normal = .5 + .5 * normal / np.linalg.norm(normal, axis=-1, keepdims=True)
    masks = np.stack((np.ones_like(clouds), roughness + clouds*.48 + grains*.09,
                      np.full_like(clouds, metal) - clouds*metal*.75), axis=-1)
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    shader = nodes.get("Principled BSDF")
    textures = []
    for suffix, pixels, is_data in (("Color", color, False), ("Normal", normal, True),
                                     ("Roughness Metallic", masks, True)):
        node = nodes.new("ShaderNodeTexImage")
        node.image = packed_texture(f"{name} {suffix}", pixels, directory, is_data)
        node.location = (-650, 300 - len(textures)*300)
        textures.append(node)
    color_tex, normal_tex, mask_tex = textures
    normal_node = nodes.new("ShaderNodeNormalMap")
    normal_node.location = (-290, 0)
    normal_node.inputs["Strength"].default_value = .55
    mask_node = nodes.new("ShaderNodeSeparateColor")
    mask_node.location = (-290, -260)
    links.new(color_tex.outputs["Color"], shader.inputs["Base Color"])
    links.new(normal_tex.outputs["Color"], normal_node.inputs["Color"])
    links.new(normal_node.outputs["Normal"], shader.inputs["Normal"])
    links.new(mask_tex.outputs["Color"], mask_node.inputs["Color"])
    links.new(mask_node.outputs["Green"], shader.inputs["Roughness"])
    links.new(mask_node.outputs["Blue"], shader.inputs["Metallic"])
    return mat


class Masonry:
    """Accumulate disconnected authored pieces in one mesh per material."""

    def __init__(self, materials):
        self.materials = materials
        self.meshes = {key: bmesh.new() for key in materials}

    def rings(self, key, rings, smooth=True):
        mesh = self.meshes[key]
        rows = [[mesh.verts.new(point) for point in ring] for ring in rings]
        for lower, upper in zip(rows, rows[1:]):
            for i in range(len(lower)):
                j = (i+1) % len(lower)
                mesh.faces.new((lower[i], lower[j], upper[j], upper[i])).smooth = smooth
        mesh.faces.new(rows[0][::-1])
        mesh.faces.new(rows[-1])

    def lathe(self, key, profile, sides=48, center=(0, 0), phase=0, shape=None, smooth=True):
        rings = []
        for z, rx, ry in profile:
            ring = []
            for i in range(sides):
                a = i*tau/sides + phase
                point = (center[0]+rx*cos(a), center[1]+ry*sin(a), z)
                ring.append(shape(a, point) if shape else point)
            rings.append(ring)
        self.rings(key, rings, smooth)

    def circular(self, key, profile, sides=48, center=(0, 0)):
        self.lathe(key, [(z, r, r) for z, r in profile], sides, center)

    def square(self, key, profile):
        self.lathe(key, [(z, width/sqrt(2), width/sqrt(2)) for z, width in profile],
                   4, phase=pi/4, smooth=False)

    def box(self, key, center, size, bevel=0, yaw=0):
        transform = Matrix.Translation(center) @ Matrix.Rotation(yaw, 4, 'Z')
        transform @= Matrix.Diagonal((*size, 1))
        mesh = self.meshes[key]
        new = bmesh.ops.create_cube(mesh, size=1, matrix=transform)["verts"]
        if bevel:
            edges = {edge for vert in new for edge in vert.link_edges}
            bmesh.ops.bevel(mesh, geom=list(edges), offset=bevel, segments=1, affect='EDGES', clamp_overlap=True)

    def oval(self, key, center, scale, sides=16, rows=10):
        mesh = self.meshes[key]
        transform = Matrix.Translation(center) @ Matrix.Diagonal((*scale, 1))
        for vert in bmesh.ops.create_uvsphere(mesh, u_segments=sides, v_segments=rows,
                                             radius=1, matrix=transform)["verts"]:
            for face in vert.link_faces:
                face.smooth = True

    def sweep(self, key, points, widths, sides=12, fold=0):
        path = [Vector(point) for point in points]
        rings = []
        for i, (point, (width, depth)) in enumerate(zip(path, widths, strict=True)):
            direction = (path[min(len(path)-1, i+1)] - path[max(0, i-1)]).normalized()
            reference = (0, 1, 0) if abs(direction.y) < .998 else (1, 0, 0)
            side = direction.cross(Vector(reference)).normalized()
            up = side.cross(direction)
            ring = []
            for j in range(sides):
                angle = j*tau/sides
                ripple = 1 + fold*cos(6*angle + i*.35)
                ring.append(point + ripple*(side*width*cos(angle) + up*depth*sin(angle)))
            rings.append(ring)
        self.rings(key, rings, sides > 4)

    def finish(self):
        objects = {}
        for key, mesh in self.meshes.items():
            bmesh.ops.recalc_face_normals(mesh, faces=list(mesh.faces))
            uv = mesh.loops.layers.uv.verify()
            scale = 1.2 if key in {"bronze", "relief"} else .67
            for face in mesh.faces:
                normal = face.normal
                axis = max(range(3), key=lambda i: abs(normal[i]))
                u, v = ((1, 2), (0, 2), (0, 1))[axis]
                for loop in face.loops:
                    loop[uv].uv = (loop.vert.co[u]*scale, loop.vert.co[v]*scale)
            data = bpy.data.meshes.new(self.materials[key].name)
            mesh.to_mesh(data)
            mesh.free()
            obj = bpy.data.objects.new(data.name, data)
            bpy.context.collection.objects.link(obj)
            obj.data.materials.append(self.materials[key])
            objects[key] = obj
        return objects


def platform(m):
    for bottom, top, radius in ((0, .45, 7), (.45, .9, 5.8), (.9, 1.4, 4.6)):
        m.lathe("granite", [(bottom, radius, radius), (bottom+.09, radius, radius),
                            (top-.08, radius-.07, radius-.07)], 8, phase=pi/8, smooth=False)
        m.lathe("limestone", [(top-.081, radius-.04, radius-.04), (top-.025, radius-.04, radius-.04),
                              (top, radius-.075, radius-.075)], 8, phase=pi/8, smooth=False)
        # Individual trapezoids leave thin radial joints and put green staining in the beds.
        inner = {7: 5.36, 5.8: 4.24, 4.6: .36}[radius]
        for side in range(8):
            a = (side+.5)*tau/8 + pi/8
            normal = Vector((cos(a), sin(a)))
            tangent = Vector((-sin(a), cos(a)))
            outer = (radius-.105)*cos(pi/8)
            for j in range(5):
                low, high = -.414+j*.1656, -.414+(j+1)*.1656
                corners = [normal*d + tangent*(d*t+offset) for d, t, offset in
                           ((inner, low, .009), (outer, low, .009),
                            (outer, high, -.009), (inner, high, -.009))]
                m.rings("pavers" if (j+side)%5 else "limestone",
                        [[(*p, z) for p in corners] for z in (top-.004, top+.009)], False)
    for sign in (-1, 1):
        for i in range(9):
            outer = 7.16-i*.333
            top = (i+1)*1.4/9
            m.box("granite", (0, sign*(outer-.43), top/2), (2.85, .86, top), .025)
            m.box("limestone", (0, sign*(outer-.44), top-.022), (2.98, .90, .052), .015)

    corners = [Vector((6.64*cos(pi/8+i*tau/8), 6.64*sin(pi/8+i*tau/8))) for i in range(8)]
    for point in corners:
        for z, d, h in ((.46,.53,.14), (.60,.43,.68), (1.28,.56,.12), (1.40,.44,.09)):
            m.box("limestone", (*point, z+h/2), (d,d,h), .024)
        m.lathe("limestone", [(1.49,.17,.17), (1.56,.19,.19), (1.67,.16,.16),
                               (1.78,.085,.085), (1.83,.017,.017)],
                32, point, shape=lambda a,p: (point.x+(p[0]-point.x)*(1+.12*cos(8*a)),
                                              point.y+(p[1]-point.y)*(1+.12*cos(8*a)), p[2]))
    for index, a in enumerate(corners):
        b = corners[(index+1)%8]
        segments = ((a, a.lerp(b,.19)), (a.lerp(b,.81), b)) if abs(a.y-b.y)<.01 else ((a,b),)
        for start, end in segments:
            span = end-start
            center = start.lerp(end,.5)
            yaw = atan2(span.y,span.x)
            m.box("granite", (*center,.535), (span.length,.34,.15), .018, yaw)
            m.box("limestone", (*center,1.25), (span.length,.33,.13), .026, yaw)
            m.box("limestone", (*center,1.165), (span.length,.26,.07), .012, yaw)
            count = round(span.length/.53)
            for i in range(count):
                p = start.lerp(end, (i+.5)/count)
                m.circular("limestone", [(.6,.13),(.66,.13),(.70,.08),(.83,.11),
                                         (1.02,.067),(1.10,.078),(1.14,.12)], 8, p)


def pedestal(m):
    m.square("granite", [(1.4,3.2),(1.51,3.2),(1.55,3.13),(1.63,3.04),(1.72,2.94),
                          (1.78,2.72),(1.86,2.67),(2.81,2.55),(2.86,2.64)])
    m.square("granite", [(2.86,2.64),(2.9,2.89),(2.98,3.05),(3.075,3.05),(3.1,2.99)])
    for i in range(4):
        yaw = i*pi/2
        front = Vector((sin(yaw), -cos(yaw), 0))
        across = Vector((cos(yaw), sin(yaw), 0))
        center = front*1.318 + Vector((0,0,2.325))
        m.box("relief", center, (1.91,.093,.70), .021, yaw)
        for sign in (-1,1):
            m.box("rim", center+Vector((0,0,sign*.352)), (1.95,.127,.065), .022, yaw)
            m.box("rim", center+across*sign*.942, (.065,.127,.65), .022, yaw)
        for sx in (-.86,.86):
            for z in (-.27,.27):
                point = center+across*sx+front*.069+Vector((0,0,z))
                m.oval("gold", point, (.024,.024,.024), 10, 6)
        if i:
            def inlaid(x, z):
                return center + front*.054 + across*x + Vector((0,0,z))

            for petal in range(-2,3):
                x = petal*.117
                m.sweep("rim", [inlaid(0,-.104),inlaid(x*.50,-.052),inlaid(x*.91,.035),
                                inlaid(x,.204-.027*petal**2)],
                        [(.012,.010),(.043,.020),(.048,.022),(.003,.006)], 10)
            for sign in (-1,1):
                m.sweep("rim", [inlaid(sign*x,z) for x,z in ((0,-.11),(.15,-.20),(.36,-.21),(.53,-.12))],
                        [(.014,.012),(.024,.017),(.031,.018),(.008,.009)], 8)
                for z in (-.09,.095):
                    points = [inlaid(sign*(.56+.17*(1-t)*cos(t*tau)), z+.13*(1-t)*sin(t*tau))
                              for t in (j/11 for j in range(12))]
                    m.sweep("rim", points, [(.022*(1-j/14),.014) for j in range(12)], 7)
    for x in (-1.58,1.58):
        for y in (-1.58,1.58):
            m.circular("rim", [(1.40,.15),(1.43,.15),(1.46,.116)], 24, (x,y))
            m.circular("uplights", [(1.433,.103),(1.445,.103)], 24, (x,y))


def column(m):
    m.circular("limestone", [(3.10,1.31),(3.18,1.31),(3.22,1.26),(3.28,1.28),
                               (3.36,1.29),(3.44,1.24),(3.48,1.14),(3.53,1.11),
                               (3.60,1.14),(3.68,1.16),(3.73,1.09),(3.78,1.05)], 64)
    levels = [3.77,3.85,3.95,5.25,6.55,8.05,9.55,10.85,11.58,11.72,11.81]

    def flute(a, p):
        x,y,z = p
        end_fade = min(1, max(0, (z-3.77)/.18), max(0, (11.81-z)/.23))
        trough = (.5+.5*cos(18*a))**2
        return x*(1-.088*trough*end_fade), y*(1-.088*trough*end_fade), z

    shaft = []
    for z in levels:
        t = (z-levels[0])/(levels[-1]-levels[0])
        radius = 1.05 - .13*t + .039*sin(pi*t)
        shaft.append((z,radius,radius))
    m.lathe("limestone", shaft, 144, shape=flute)
    m.circular("limestone", [(11.81,.92),(11.87,.983),(11.93,.983),(11.97,.92),
                               (12.03,.919),(12.06,.979),(12.12,.986),(12.18,.95),
                               (12.29,.94),(12.42,1.02),(12.57,1.14),(12.74,1.26),
                               (12.84,1.28),(12.9,1.26)], 72)
    for i in range(18):
        a = i*tau/18
        radial = Vector((cos(a),sin(a),0))
        points = [radial*r+Vector((0,0,z)) for z,r in
                  ((12.16,.933),(12.26,.954),(12.43,1.043),(12.61,1.177),(12.76,1.266),(12.82,1.271))]
        m.sweep("carving", points, [(.018,.022),(.065,.039),(.093,.052),(.079,.058),(.041,.042),(.006,.016)], 10)
    for i in range(4):
        yaw = i*pi/2+pi/4
        outward = Vector((cos(yaw),sin(yaw),0))
        sideways = Vector((-sin(yaw),cos(yaw),0))
        for sign in (-1,1):
            points = []
            for j in range(16):
                t = j/15
                a = t*tau*1.3
                r = .195*(1-t)
                points.append(outward*1.085 + sideways*sign*(.51-r*cos(a)) + Vector((0,0,12.72+r*sin(a))))
            m.sweep("carving", points, [(.048-.027*j/15,.041-.019*j/15) for j in range(16)], 8)
    m.square("limestone", [(12.87,2.32),(12.94,2.50),(13.10,2.50),(13.17,2.40)])
    m.square("granite", [(13.17,2.19),(13.26,2.11),(13.38,1.96)])
    m.square("relief", [(13.38,1.90),(13.48,1.90),(13.53,1.77),(13.70,1.72)])


def statue(m):
    def at(x, y, h):
        return x, y, 13.70+h

    def robe_folds(a, p):
        x, y, z = p
        h = z-13.70
        skirt = max(0, min(1, (1.82-h)/.90))
        pleat = cos(12*a + .8*sin(3*a) + h*1.9)
        wave = skirt*(.076*pleat + .031*cos(19*a-h*1.7)) + .024*cos(7*a+h*2)
        return x*(1+wave)+.065*sin(h*1.8), y*(1+wave)+.045*sin(h*2), z

    for x, y in ((-.29,-.15),(.24,-.08)):
        m.oval("bronze", at(x,y,.14), (.22,.37,.14), 24, 14)
    robe = [(h+13.70, rx, ry) for h,rx,ry in
            ((.17,.65,.46),(.22,.69,.49),(.30,.69,.49),(.45,.64,.46),(.61,.60,.43),
             (.79,.56,.40),(.98,.50,.37),(1.20,.46,.34),(1.38,.42,.32),(1.53,.40,.32),
             (1.65,.42,.33),(1.81,.48,.36),(2.01,.55,.365),(2.17,.59,.34),(2.28,.55,.30),
             (2.39,.44,.245),(2.47,.26,.194),(2.53,.17,.15))]
    m.lathe("bronze", robe, 80, shape=robe_folds)
    m.lathe("rim", [(15.23,.414,.333),(15.255,.446,.352),(15.37,.453,.354),
                    (15.408,.434,.346)], 64, center=(.024,-.008))
    for x in (-.27,-.14,0,.14,.27):
        y = -.355*sqrt(1-(x/.45)**2)-.02
        m.oval("relief", at(x+.02,y,1.625), (.053,.022,.042), 12, 8)
    for side in (-1,1):
        points = [at(side*(.067+.022*i), -.345-.028*i+.013*sin(i*1.4), 1.59-.132*i)
                  for i in range(8)]
        m.sweep("rim", points, [(.027-i*.002,.017) for i in range(8)], 8)
        end = points[-1]
        m.oval("relief", end, (.047,.026,.105), 12, 8)

    for side in (-1,1):
        for layer in range(3):
            x = side*(.48+.042*layer)
            m.oval("relief", at(x,-.018,2.30-.085*layer),
                   (.205-.018*layer,.281-.012*layer,.100), 24, 12)
        # Paired piping follows the collar and crosses on the breast.
        collar = [at(side*.14,-.137,2.54), at(side*.19,-.205,2.48),
                  at(side*.17,-.282,2.39), at(side*.085,-.351,2.29),
                  at(-side*.055,-.368,2.16), at(-side*.25,-.332,1.96)]
        m.sweep("rim", collar, [(.046,.029),(.054,.027),(.052,.023),(.044,.022),(.032,.021),(.012,.018)], 12)

    def sleeve(points, sizes):
        path = [at(*p) for p in points]
        m.sweep("bronze", path, sizes, 40, .12)
        cuff = [Vector(path[-2]).lerp(Vector(path[-1]), t) for t in (.69,.79,.98,1.045)]
        width, depth = sizes[-1]
        m.sweep("rim", cuff, [(width*k, depth*k) for k in (1.22,1.20,1.14,1.04)], 32, .04)

    sleeve([(-.46,0,2.30),(-.60,-.035,2.19),(-.725,-.163,2.06),(-.81,-.37,2.06),
            (-.84,-.59,2.14),(-.84,-.75,2.205),(-.81,-.85,2.23)],
           [(.18,.19),(.24,.235),(.28,.25),(.29,.265),(.252,.258),(.194,.198),(.123,.138)])
    sleeve([(.46,.035,2.30),(.64,.053,2.17),(.766,.038,1.97),(.808,-.08,1.81),
            (.747,-.19,1.71),(.64,-.268,1.64),(.52,-.299,1.61)],
           [(.185,.19),(.235,.23),(.26,.242),(.281,.247),(.275,.235),(.201,.193),(.125,.13)])
    m.oval("bronze", at(.456,-.337,1.61), (.126,.088,.099), 24, 14)
    m.oval("bronze", at(-.796,-.926,2.241), (.118,.107,.121), 28, 16)
    for finger in range(4):
        x = -.856+finger*.037
        m.sweep("bronze", [at(x,-.981,2.294),at(x,-1.019,2.264),at(x+.007,-1.016,2.212)],
                [(.019,.021),(.019,.019),(.013,.016)], 9)
    m.sweep("bronze", [at(-.732,-.882,2.27),at(-.703,-.936,2.294),at(-.741,-.998,2.291)],
            [(.037,.032),(.034,.034),(.024,.023)], 12)

    grip = Vector(at(-.807,-.967,2.236))
    blade_axis = Vector((-.12,-.73,-.67)).normalized()
    guard = grip + blade_axis*.14
    m.sweep("rim", [grip-blade_axis*.16, grip, guard], [(.051,.051),(.048,.048),(.048,.048)], 18)
    m.oval("relief", grip-blade_axis*.17, (.072,.071,.065), 16, 10)
    cross = blade_axis.cross(Vector((0,0,1))).normalized()
    m.sweep("relief", [guard+cross*u-blade_axis*abs(u)*.21 for u in (-.18,-.11,0,.11,.18)],
            [(.021,.028),(.028,.035),(.039,.043),(.028,.035),(.021,.028)], 12)
    blade = [guard+blade_axis*d for d in (.019,.09,.68,1.12,1.29,1.43)]
    m.sweep("blade", blade, [(.066,.026),(.072,.023),(.061,.018),(.050,.015),(.032,.011),(.001,.001)], 4)

    m.oval("bronze", at(.005,-.05,2.52), (.154,.154,.191), 24, 15)
    face_center = -.074
    face_profile = [(13.7+h,x,y) for h,x,y in
                    ((2.51,.087,.090),(2.56,.137,.136),(2.62,.185,.172),(2.72,.216,.197),
                     (2.80,.220,.205),(2.90,.217,.207),(2.995,.207,.194),(3.042,.177,.169),(3.07,.085,.106))]
    fine_profile = [tuple(a+(b-a)*t/3 for a,b in zip(p,q))
                    for p,q in zip(face_profile,face_profile[1:]) for t in range(3)] + face_profile[-1:]

    def anatomy(a, p):
        x, y, z = p
        h = z-13.70
        nose = .095*exp(-((x/.065)**2+((h-2.76)/.087)**2))
        brow = .031*exp(-(((abs(x)-.10)/.062)**2+((h-2.89)/.037)**2))
        cheek = .024*exp(-(((abs(x)-.126)/.063)**2+((h-2.735)/.056)**2))
        socket = .030*exp(-(((abs(x)-.100)/.051)**2+((h-2.841)/.033)**2))
        return x, y - max(0,-sin(a))**2*(nose+brow+cheek-socket), z

    m.lathe("bronze", fine_profile, 64, center=(0,face_center), shape=anatomy)
    for side in (-1,1):
        m.oval("bronze", at(side*.209,-.068,2.776), (.052,.041,.085), 20, 12)
        m.oval("rim", at(side*.238,-.096,2.775), (.016,.013,.042), 14, 9)
        eye = [at(side*x,y,z) for x,y,z in
               ((.048,-.267,2.843),(.076,-.273,2.852),(.113,-.268,2.856),(.155,-.238,2.844))]
        m.sweep("rim", eye, [(.004,.007),(.009,.010),(.008,.010),(.003,.005)], 8)
        moustache = [at(side*x,y,z) for x,y,z in
                     ((.009,-.298,2.708),(.053,-.303,2.701),(.093,-.288,2.681),
                      (.123,-.268,2.657),(.136,-.247,2.626))]
        m.sweep("rim", moustache, [(.014,.017),(.031,.028),(.027,.024),(.016,.017),(.004,.007)], 12, .1)
    beard = [at(0,-.221,2.656),at(0,-.274,2.610),at(.006,-.311,2.531),
             at(.025,-.345,2.446),at(.039,-.366,2.359),at(.031,-.386,2.299)]
    m.sweep("bronze", beard, [(.128,.075),(.142,.095),(.123,.092),(.094,.073),(.062,.051),(.008,.011)], 32, .19)

    m.lathe("bronze", [(16.627,.225,.218),(16.690,.242,.231),(16.82,.229,.21),
                      (17.02,.198,.185),(17.097,.168,.153)], 48, center=(0,-.060))
    m.lathe("rim", [(16.656,.235,.222),(16.681,.248,.237),(16.729,.242,.233)], 48, center=(0,-.060))
    m.box("relief", (0,-.077,17.14), (.66,.79,.103), .031)
    m.box("rim", (0,-.077,17.111), (.675,.805,.035), .013)
    for y in (-.454,.30):
        for i in range(7):
            x = (i-3)*.088
            m.sweep("rim", [at(x,y,3.415),at(x,y-.01,3.24)], [(.008,.008),(.008,.008)], 6)
            m.oval("relief", at(x,y-.01,3.25), (.014,.014,.027), 8, 6)


def add_inscription(gold):
    text_data = bpy.data.curves.new("Vietnamese bronze inscription", 'FONT')
    font = bpy.data.fonts.load(FONT)
    text_data.font = font
    text_data.body = "VUA LÊ THÁI TỔ"
    text_data.align_x = 'CENTER'
    text_data.align_y = 'CENTER'
    text_data.size = .25
    text_data.resolution_u = 5
    text_data.extrude = .008
    text_data.bevel_depth = .002
    text_data.bevel_resolution = 0
    obj = bpy.data.objects.new(text_data.name, text_data)
    bpy.context.collection.objects.link(obj)
    obj.location = (0,-1.372,2.333)
    obj.rotation_euler.x = pi/2
    obj.data.materials.append(gold.data.materials[0])
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.context.view_layer.update()
    obj.scale.x = min(1, 1.68/obj.dimensions.x)
    bpy.ops.object.convert(target='MESH')
    gold.select_set(True)
    bpy.context.view_layer.objects.active = gold
    bpy.ops.object.join()
    bpy.data.fonts.remove(font)


def preview_rig(scene):
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x = 1000
    scene.render.resolution_y = 1000
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    scene.render.film_transparent = True
    world = bpy.data.worlds.new("Hanoi daylight")
    world.use_nodes = True
    scene.world = world
    nodes = world.node_tree.nodes
    sky = nodes.new('ShaderNodeTexSky')
    sky.sky_type = 'MULTIPLE_SCATTERING'
    sky.sun_disc = False
    sky.sun_elevation = .65
    sky.sun_rotation = -.82
    background = nodes.get('Background')
    background.inputs['Strength'].default_value = .135
    world.node_tree.links.new(sky.outputs['Color'], background.inputs['Color'])

    def aim(obj, target):
        obj.rotation_euler = (Vector(target)-obj.location).to_track_quat('-Z','Y').to_euler()

    rig = bpy.data.collections.new("Preview studio")
    scene.collection.children.link(rig)
    for name, kind, position, energy, color, size in (
        ("Late morning key", 'SUN', (7,-10,13), 2.65, (1,.92,.80), .085),
        ("Open sky fill", 'AREA', (-8,-11,14), 1900, (.76,.86,1), 13),
        ("Sculpture edge fill", 'AREA', (3,6,19), 1300, (1,.92,.76), 7),
    ):
        light = bpy.data.lights.new(name, kind)
        light.energy, light.color = energy, color
        if kind == 'SUN':
            light.angle = size
        else:
            light.size = size
        obj = bpy.data.objects.new(name, light)
        rig.objects.link(obj)
        obj.location = position
        aim(obj, (0,0,7) if kind == 'SUN' else (0,0,12))
    ground_mat = material("Studio • warm slate", (.078,.087,.090), .85)
    bpy.ops.mesh.primitive_plane_add(size=800, location=(0,0,-.018))
    ground = bpy.context.object
    ground.name = "Preview floor"
    ground.data.materials.append(ground_mat)
    for collection in list(ground.users_collection):
        collection.objects.unlink(ground)
    rig.objects.link(ground)

    cameras = []
    for name, pos, target, scale in (
        ("Front right", (20,-26,15.4), (0,0,7.9), 21.3),
        ("Front detail", (.7,-26,13.2), (0,-.3,9.53), 16.5),
        ("Front left", (-23,-26,13.7), (0,0,7.85), 21.3),
        ("Rear elevated", (22,24,27), (0,0,7.5), 22.4),
    ):
        cam_data = bpy.data.cameras.new(name)
        cam_data.type = 'ORTHO'
        cam_data.ortho_scale = scale
        cam_data.clip_end = 500
        cam = bpy.data.objects.new(name, cam_data)
        rig.objects.link(cam)
        cam.location = pos
        aim(cam,target)
        cameras.append(cam)
    scene.camera = cameras[0]
    return cameras


def render_grid(scene, cameras, directory):
    tiles = []
    for i, cam in enumerate(cameras):
        scene.camera = cam
        path = directory / f"view-{i}.png"
        scene.render.filepath = str(path)
        bpy.ops.render.render(write_still=True)
        frame = bpy.data.images.load(str(path))
        w,h = frame.size
        pixels = np.empty((h,w,4), dtype=np.float32)
        frame.pixels.foreach_get(pixels.ravel())
        tiles.append(pixels)
        bpy.data.images.remove(frame)
    gap = 6
    grid = np.empty((2*h+gap,2*w+gap,4), dtype=np.float32)
    grid[:] = (.18,.20,.20,1)
    for tile, (x,y) in zip(tiles, ((0,h+gap),(w+gap,h+gap),(0,0),(w+gap,0))):
        grid[y:y+h,x:x+w] = tile
    image = bpy.data.images.new("Four-view preview", width=grid.shape[1], height=grid.shape[0], alpha=False)
    image.pixels.foreach_set(grid.ravel())
    image.file_format = 'PNG'
    image.filepath_raw = str(DESIGN / "dai_vua_le_preview.png")
    image.save()


def export_model(objects):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objects.values():
        obj.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(GLB), export_format='GLB', use_selection=True,
                              export_yup=True, export_apply=True, export_image_format='WEBP',
                              export_image_quality=78, export_meshopt_compression_enable=True,
                              export_draco_mesh_compression_enable=False)
    with GLB.open('rb') as file:
        assert file.read(4) == b'glTF'
        file.read(8)
        length, chunk_type = struct.unpack('<I4s',file.read(8))
        assert chunk_type == b'JSON'
        model = json.loads(file.read(length))
    accessors = model['accessors']
    primitives = [p for mesh in model['meshes'] for p in mesh['primitives']]
    positions = [accessors[p['attributes']['POSITION']] for p in primitives]
    lower = [min(p['min'][axis] for p in positions) for axis in range(3)]
    upper = [max(p['max'][axis] for p in positions) for axis in range(3)]
    triangles = sum(accessors[p['indices']]['count']//3 for p in primitives)
    assert len(model['meshes']) <= 15 and triangles <= 100_000
    assert abs(lower[1]) < .0001 and 16.5 <= upper[1] <= 17.5
    assert lower[0] >= -7.2 and upper[0] <= 7.2 and upper[2] <= 7.35
    assert lower[2] >= -7.2 and 'KHR_draco_mesh_compression' not in model['extensionsUsed']
    assert 'EXT_meshopt_compression' in model['extensionsUsed']
    assert any('EXT_meshopt_compression' in view.get('extensions', {}) for view in model['bufferViews'])
    assert all(image['mimeType'] == 'image/webp' for image in model['images'])
    assert any(p.get('extensions',{}).get('KHR_materials_emissive_strength',{}).get('emissiveStrength',0)>0
               for p in model['materials'])
    print(f"Verified {len(model['meshes'])} meshes, {triangles} triangles, {GLB.stat().st_size:,} bytes")
    print(f"glTF Y-up bounds {lower} to {upper}, {len(model['images'])} WebP images")


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    DESIGN.mkdir(parents=True, exist_ok=True)
    GLB.parent.mkdir(parents=True, exist_ok=True)
    scene = bpy.context.scene
    scene.unit_settings.system = 'METRIC'
    scene.unit_settings.scale_length = 1
    bpy.context.preferences.filepaths.save_version = 0
    with TemporaryDirectory(prefix="dai-vua-le-") as temporary:
        directory = Path(temporary)
        materials = {key: patinated_material(name, base, aged, rough, metal, size, seed, directory)
                     for seed,(key,name,base,aged,rough,metal,size) in enumerate((
            ("granite","Warm granite",(.45,.416,.374),(.29,.33,.24),.81,.0,256),
            ("limestone","Silver limestone",(.66,.642,.582),(.45,.48,.391),.78,.0,256),
            ("pavers","Hewn stone pavers",(.54,.51,.464),(.34,.384,.288),.85,.0,256),
            ("bronze","Antique bronze casting",(.325,.251,.163),(.205,.302,.265),.51,.72,512),
            ("relief","Dark bronze panels",(.268,.201,.127),(.154,.225,.196),.56,.68,256),
        ), start=27)}
        materials.update({
            "carving": material("Carved lotus stone", (.40,.368,.303), .74),
            "rim": material("Polished antique bronze", (.22,.139,.064), .37,.77),
            "gold": material("Raised gold bronze lettering", (.70,.45,.168), .36,.61),
            "blade": material("Weathered Thuận Thiên bronze", (.32,.27,.166), .31,.73),
            "uplights": material("Warm recessed uplights", (1,.63,.29), .29, emission=1.55),
        })
        m = Masonry(materials)
        platform(m)
        pedestal(m)
        column(m)
        statue(m)
        objects = m.finish()
        add_inscription(objects['gold'])
        assert len(bpy.data.images) == 15
        assert all(img.packed_file and max(img.size)<=512 for img in bpy.data.images)
        vram = sum(img.size[0]*img.size[1]*4*4/3 for img in bpy.data.images)
        assert vram <= 8*1024**2
        print(f"Verified {len(bpy.data.images)} packed PBR maps, {vram/1024**2:.1f} MiB RGBA8 with mipmaps")
        export_model(objects)
        cameras = preview_rig(scene)
        scene.render.filepath = "//dai_vua_le_render.png"
        bpy.ops.wm.save_as_mainfile(filepath=str(DESIGN / "dai_vua_le.blend"))
        render_grid(scene,cameras,directory)


if __name__ == '__main__':
    main()
