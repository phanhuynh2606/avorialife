"""Build the Bà Kiệu-era memorial adapted to the Hanoi map footprint.

Run: blender -b --factory-startup --python-exit-code 1 --python scripts/build-cam-tu-quan.py
Blender -Y faces the lake and exports as glTF +Z. Reference for period dress:
https://nhandan.vn/nhung-cong-trinh-mang-dau-an-quyet-tu-de-to-quoc-quyet-sinh-trong-long-thu-do-ha-noi-post985805.html
"""

import json
import struct
from math import cos, pi, sin, tau
from pathlib import Path
from tempfile import TemporaryDirectory

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[1]
DESIGN = ROOT / "design/landmarks"
GLB = ROOT / "apps/web/public/models/city/cam_tu_quan.glb"
FONT = "C:/Windows/Fonts/arialbd.ttf"
STATUE_BASE = 3.95


def packed_image(name, rgb, color_space):
    size = len(rgb)
    img = bpy.data.images.new(name, width=size, height=size, alpha=False)
    img.colorspace_settings.name = color_space
    pixels = np.ones((size, size, 4), dtype=np.float32)
    pixels[:, :, :3] = np.clip(rgb, 0, 1)
    img.pixels.foreach_set(pixels.ravel())
    path = DESIGN / f"_tmp_ctq_{name}.png"
    img.filepath_raw = str(path)
    img.file_format = 'PNG'
    try:
        img.save()
        img.pack()
        img.colorspace_settings.name = color_space
        assert img.packed_file is not None
    finally:
        path.unlink(missing_ok=True)
    return img


def material(name, color, roughness, metal=0, emission=0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    for key, value in (
        ("Base Color", (*color, 1)), ("Roughness", roughness), ("Metallic", metal),
        ("Emission Color", (*color, 1)), ("Emission Strength", emission),
    ):
        shader.inputs[key].default_value = value
    return mat


def weathered(name, base, weather, roughness, metal, size, seed):
    mat = material(name, base, roughness, metal)
    y, x = np.indices((size, size), dtype=np.float32) * (tau / size)
    rng = np.random.default_rng(seed)
    cloud = np.zeros_like(x)
    for frequency, amplitude in ((2, .24), (5, .135), (12, .08), (28, .055)):
        for _ in range(4):
            u, v = rng.integers(-frequency, frequency + 1, size=2)
            cloud += amplitude/4 * np.sin(u*x + v*y + rng.uniform(0, tau))
    grain = rng.random(x.shape, dtype=np.float32) - .5
    patina = np.clip((cloud + .05) * 3.8, 0, .96)[..., None]
    color = (np.array(base)*(1-patina) + np.array(weather)*patina)
    color *= 1 + cloud[..., None]*.48 + grain[..., None]*(.22 if metal else .48)
    height = cloud*.40 + grain*(.021 if metal else .046)
    normal = np.stack((
        2.4*(np.roll(height, 1, 1) - np.roll(height, -1, 1)),
        2.4*(np.roll(height, 1, 0) - np.roll(height, -1, 0)),
        np.ones_like(x),
    ), axis=-1)
    normal = .5 + .5 * normal / np.linalg.norm(normal, axis=-1, keepdims=True)
    orm = np.stack((np.ones_like(x), roughness + cloud*.25 + grain*.10,
                    metal*(1 - patina[..., 0]*.35)), axis=-1)
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    shader = nodes.get("Principled BSDF")
    textures = []
    for index, (suffix, rgb, space) in enumerate((
        ("color", color, "sRGB"), ("normal", normal, "Non-Color"),
        ("orm", orm, "Non-Color"),
    )):
        node = nodes.new('ShaderNodeTexImage')
        node.label = f"{name} {suffix}"
        node.image = packed_image(f"{name.lower().replace(' ', '_')}_{suffix}", rgb, space)
        node.location = (-660, 300 - index*300)
        textures.append(node)
    color_tex, normal_tex, mask_tex = textures
    normal_map = nodes.new('ShaderNodeNormalMap')
    normal_map.location = (-320, 15)
    channels = nodes.new('ShaderNodeSeparateColor')
    channels.location = (-320, -230)
    links.new(color_tex.outputs["Color"], shader.inputs["Base Color"])
    links.new(normal_tex.outputs["Color"], normal_map.inputs["Color"])
    links.new(normal_map.outputs["Normal"], shader.inputs["Normal"])
    links.new(mask_tex.outputs["Color"], channels.inputs["Color"])
    links.new(channels.outputs["Green"], shader.inputs["Roughness"])
    links.new(channels.outputs["Blue"], shader.inputs["Metallic"])
    return mat


class Mesh:
    def __init__(self, transform=None):
        self.data = bmesh.new()
        self.transform = transform or (lambda p: p)

    def rings(self, rings, smooth=True):
        rows = [[self.data.verts.new(self.transform(p)) for p in row] for row in rings]
        for lower, upper in zip(rows, rows[1:]):
            for i in range(len(lower)):
                j = (i + 1) % len(lower)
                self.data.faces.new((lower[i], lower[j], upper[j], upper[i])).smooth = smooth
        self.data.faces.new(rows[0][::-1])
        self.data.faces.new(rows[-1])

    def box(self, center, size, bevel=.015):
        matrix = Matrix.Translation(center) @ Matrix.Diagonal((*size, 1))
        verts = bmesh.ops.create_cube(self.data, size=1, matrix=matrix)["verts"]
        if bevel:
            edges = {edge for v in verts for edge in v.link_edges}
            result = bmesh.ops.bevel(self.data, geom=list(edges), offset=bevel, segments=1,
                                    affect='EDGES', clamp_overlap=True)
            verts = set(verts).union(result["verts"])
        for v in verts:
            if v.is_valid:
                v.co = self.transform(v.co)

    def loft(self, profile, sides=24, fold=0):
        # Each row describes its own ellipse, centre shift and fold phase.
        rings = []
        for i, (x, y, z, rx, ry) in enumerate(profile):
            row = []
            for j in range(sides):
                a = j*tau/sides
                deformation = 1 + fold*(cos(5*a + i*.51) + .38*sin(9*a - i*.39))
                row.append((x + rx*deformation*cos(a), y + ry*deformation*sin(a), z))
            rings.append(row)
        self.rings(rings)

    def oval(self, center, radii, sides=16, rows=10, yaw=0):
        matrix = Matrix.Translation(center) @ Matrix.Rotation(yaw, 4, 'Z') @ Matrix.Diagonal((*radii, 1))
        verts = bmesh.ops.create_uvsphere(self.data, u_segments=sides, v_segments=rows,
                                         radius=1, matrix=matrix)["verts"]
        for v in verts:
            v.co = self.transform(v.co)
            for face in v.link_faces:
                face.smooth = True

    def sweep(self, points, radii, sides=12, fold=0):
        curve = [Vector(p) for p in points]
        rings = []
        for i, (p, (x, y)) in enumerate(zip(curve, radii, strict=True)):
            direction = (curve[min(i+1, len(curve)-1)] - curve[max(i-1, 0)]).normalized()
            guide = Vector((1, 0, 0) if abs(direction.y) > .93 else (0, 1, 0))
            a = direction.cross(guide).normalized()
            b = a.cross(direction)
            ring = []
            for j in range(sides):
                t = j*tau/sides
                r = 1 + fold*(cos(5*t + i*.63) + .4*sin(7*t - i*.45))
                ring.append(p + r*(x*cos(t)*a + y*sin(t)*b))
            rings.append(ring)
        self.rings(rings)

    def finish(self, name, mat, uv_scale=.8, sculpt=False, triangle_limit=None):
        mesh = bpy.data.meshes.new(name)
        bmesh.ops.recalc_face_normals(self.data, faces=list(self.data.faces))
        self.data.to_mesh(mesh)
        self.data.free()
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        obj.data.materials.append(mat)
        bpy.context.view_layer.objects.active = obj
        if sculpt:
            obj.data.remesh_voxel_size = .017
            bpy.ops.object.voxel_remesh()
            smoothing = obj.modifiers.new("Cast surface smoothing", 'SMOOTH')
            smoothing.factor, smoothing.iterations = .7, 3
            bpy.ops.object.modifier_apply(modifier=smoothing.name)
            for face in obj.data.polygons:
                face.use_smooth = True
        if triangle_limit is not None:
            obj.data.calc_loop_triangles()
            reduction = obj.modifiers.new("Game topology", 'DECIMATE')
            reduction.ratio = min(1, triangle_limit / len(obj.data.loop_triangles))
            bpy.ops.object.modifier_apply(modifier=reduction.name)
        obj.data.validate()
        uv = obj.data.uv_layers.new(name="PBR mapping")
        for face in obj.data.polygons:
            axis = max(range(3), key=lambda i: abs(face.normal[i]))
            u, v = ((1, 2), (0, 2), (0, 1))[axis]
            for index in face.loop_indices:
                p = obj.data.vertices[obj.data.loops[index].vertex_index].co
                uv.data[index].uv = (p[u]*uv_scale, p[v]*uv_scale)
        return obj


def join(primary, others):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in (primary, *others):
        obj.select_set(True)
    bpy.context.view_layer.objects.active = primary
    bpy.ops.object.join()
    primary.data.validate()
    return primary


def rectangular_profile(mesh, profile, y=0, clip=.07):
    rings = []
    for z, w, d in profile:
        x, r = w/2, d/2
        rings.append([(a, b + y, z) for a, b in (
            (-x+clip, -r), (x-clip, -r), (x, -r+clip), (x, r-clip),
            (x-clip, r), (-x+clip, r), (-x, r-clip), (-x, -r+clip),
        )])
    mesh.rings(rings, smooth=False)


def platform(stone, die, trim, fixtures, lamps):
    for level, width, depth in ((0, 12, 7), (1, 10.4, 5.8), (2, 8.8, 4.6)):
        z = level*.35
        rectangular_profile(stone, [
            (z, width-.13, depth-.13), (z+.045, width, depth),
            (z+.21, width, depth), (z+.24, width-.075, depth-.075),
            (z+.285, width, depth), (z+.335, width, depth),
            (z+.35, width-.065, depth-.065),
        ])
        # Thin staggered joints on the uncovered tread, including return sides.
        for x in np.arange(-width/2+.8, width/2-.4, 1.36):
            for side in (-1, 1):
                die.box((x, side*(depth/2-.312), z+.349), (.014, .53, .006), 0)
        for y in np.arange(-depth/2+.8, depth/2-.5, 1.09):
            for side in (-1, 1):
                die.box((side*(width/2-.405), y, z+.349), (.71,.014,.006), 0)
    rectangular_profile(die, [
        (1.05, 5.60, 2.60), (1.135, 5.60, 2.60), (1.18, 5.45, 2.47),
        (1.27, 5.45, 2.47), (1.36, 5.31, 2.35), (3.49, 5.08, 2.18),
        (3.56, 5.25, 2.33), (3.65, 5.25, 2.33),
    ])
    rectangular_profile(trim, [
        (3.65, 5.52, 2.55), (3.69, 5.60, 2.64), (3.75, 5.60, 2.64),
        (3.79, 5.80, 2.80), (3.90, 5.80, 2.80), (3.95, 5.69, 2.69),
    ])
    for x in (-3, -1.72, 1.72, 3):
        fixtures.loft([(x,-3.20,z,r,r) for z,r in (
            (.346,.153),(.370,.153),(.386,.135),(.386,.112),(.363,.101),
        )], sides=28)
        lamps.loft([(x,-3.20,.366,.108,.108), (x,-3.20,.378,.108,.108)], sides=24)
    fixtures.loft([(0,-2.60,z+.35,r,r*.74) for z,r in (
        (.35,.29), (.40,.30), (.46,.21), (.51,.23), (.56,.31), (.61,.39),
        (.69,.47), (.77,.51), (.81,.51), (.831,.48), (.814,.44),
        (.74,.43), (.64,.31), (.61,.20),
    )], sides=40)
    for x in (-.21,-.11,0,.12,.23):
        fixtures.sweep([(x,-2.57,.98),(x*.94,-2.56,1.23),(x*1.08,-2.54,1.32+abs(x)*.21)],
                       [(.014,.014),(.014,.014),(.009,.009)], sides=8)


def extruded_outline(mesh, outline, y_front, y_back):
    mesh.rings([[(x, y, z) for x,z in outline] for y in (y_back, y_front)], smooth=False)


def star(mesh, x, y, z, radius):
    outline = [(x + r*cos(pi/2 + i*pi/5), z + r*sin(pi/2 + i*pi/5))
               for i in range(10) for r in (radius*(.41 if i%2 else 1),)]
    extruded_outline(mesh, outline, y-.033, y)


def memorial_wall(stone, die, trim, relief, emblem):
    rectangular_profile(stone, [(0,11.05,1.07), (.17,11.05,1.07), (.22,11,1.03),
                               (1.05,11,1.03)], y=2.40)
    rectangular_profile(stone, [(1.05,11,.85), (1.16,11,.85), (1.24,10.95,.83),
                               (6.25,10.95,.83)], y=2.4)
    rectangular_profile(trim, [(6.22,11.00,.88), (6.27,11.17,.95), (6.31,11.17,.95),
                              (6.36,11.40,1.05), (6.56,11.40,1.05),
                              (6.65,11.30,.98)], y=2.4)
    for x in (-5.36, 5.36):
        stone.box((x,1.978,3.65), (.24,.19,5.02), .045)
    trim.box((0,1.957,1.43), (10.75,.23,.21), .026)
    trim.box((0,2.833,1.46), (10.75,.12,.22), .027)
    for z in (2.57,3.76,4.95):
        die.box((0,2.816,z), (10.92,.012,.012), 0)
    for row in range(4):
        for x in np.arange(-4.4 + .69*(row % 2), 5.3, 1.37):
            die.box((x,2.816,1.975+1.19*row), (.012,.012,1.175), 0)
    for i, x in enumerate((-4.18,-2.51,-.84,.84,2.51,4.18)):
        def arch(radius, bottom, spring):
            return [(x-radius,bottom),(x+radius,bottom)] + [
                (x+radius*cos(j*pi/20),spring+radius*sin(j*pi/20)) for j in range(21)
            ]
        extruded_outline(die, arch(.775,1.62,5.05), 1.93, 2.02)
        extruded_outline(relief, arch(.694,1.72,5.02), 1.88, 1.945)
        for j in range(3):
            cx = x + (j-1)*.39
            height = 3.64 + ((i+j*2)%4)*.23
            extruded_outline(relief, [(cx-.19,2.4),(cx+.19,2.4),(cx+.19,height-.17),
                                       (cx+.01,height),(cx-.19,height-.20)], 1.836,1.89)
            for z in (3.10,3.36):
                relief.box((cx,1.826,z), (.15,.027,.16), .012)
        for k in range(2):
            cx = x+(k-.5)*.53
            cy = 1.797
            z = 3.04 + .14*((i+k)%2)
            lean = -.14 if (k+i)%2 else .14
            relief.loft([(cx,cy,z-.62,.14,.08),(cx,cy,z-.08,.18,.09),
                         (cx+lean*.45,cy,z+.30,.21,.10),
                         (cx+lean,cy,z+.39,.065,.06)], sides=14, fold=.06)
            relief.oval((cx+lean,cy,z+.57), (.117,.079,.154), 12, 7)
            relief.loft([(cx+lean,cy,z+.62,.14,.088),(cx+lean,cy,z+.75,.095,.067)],
                        sides=14)
            relief.sweep([(cx-.15,cy,z+.26),(cx-.22,cy-.025,z-.02),(cx+.1,cy-.05,z+.015)],
                         [(.085,.055),(.072,.063),(.044,.048)], sides=10)
            relief.sweep([(cx+.15,cy,z+.24),(cx+.22,cy-.03,z+.04),(cx+.02,cy-.05,z+.28)],
                         [(.082,.058),(.07,.06),(.047,.049)], sides=10)
        for j in range(3):
            z = 1.97 + .14*j
            for k in range(3):
                relief.box((x+(k-1)*.375+(j%2)*.06,1.825,z), (.327,.10,.088), .021)
        star(emblem,x,1.893,5.24,.19)


def head(mesh, detail, center, kind):
    x, y, z = center
    mesh.loft([(x,y+.045,z-.46,.122,.126), (x,y+.024,z-.17,.125,.129),
               (x,y,z-.07,.156,.155)], sides=20)
    mesh.loft([(x,y-.048,z-.196,.060,.082), (x,y-.054,z-.17,.102,.112),
               (x,y-.030,z-.12,.149,.148), (x,y-.01,z-.045,.172,.164),
               (x,y+.008,z+.02,.174,.162), (x,y+.022,z+.10,.167,.164),
               (x,y+.034,z+.161,.142,.149), (x,y+.040,z+.204,.095,.101)],
              sides=36)
    for side in (-1,1):
        mesh.oval((x+side*.163,y+.018,z-.044), (.033,.049,.070), 14, 9)
        mesh.oval((x+side*.074,y-.134,z-.048), (.085,.049,.066), 20, 12, side*.20)
        detail.sweep([(x+side*.028,y-.153,z+.027),(x+side*.071,y-.163,z+.041),
                      (x+side*.110,y-.154,z+.023),(x+side*.130,y-.128,z+.011)],
                     [(.013,.013),(.017,.015),(.013,.010),(.008,.008)], sides=9)
        detail.oval((x+side*.068,y-.162,z+.006), (.036,.011,.010), 14, 8, side*.16)
    mesh.sweep([(x,y-.139,z+.059),(x,y-.177,z+.017),
                (x,y-.198,z-.044),(x,y-.175,z-.069)],
               [(.026,.027),(.026,.031),(.043,.027),(.038,.019)], sides=16)
    detail.sweep([(x-.056,y-.163,z-.102),(x,y-.182,z-.100),(x+.05,y-.165,z-.106)],
                 [(.005,.007),(.009,.009),(.006,.006)], sides=10)
    if kind == "scarf":
        mesh.loft([(x,y+.014,z+.071,.179,.167), (x,y+.027,z+.13,.183,.173),
                   (x,y+.041,z+.205,.154,.141), (x,y+.047,z+.241,.096,.098)],
                  sides=32, fold=.035)
        detail.sweep([(x-.16,y+.12,z+.11),(x-.085,y+.22,z+.03),
                      (x-.13,y+.24,z-.20),(x-.22,y+.23,z-.36)],
                     [(.051,.05),(.088,.045),(.064,.028),(.020,.012)], sides=12)
    else:
        detail.loft([(x,y-.008,z+.073,.237,.229),(x,y-.008,z+.092,.242,.237),
                     (x,y+.011,z+.128,.226,.216),(x,y+.019,z+.163,.165,.167),
                     (x,y+.026,z+.249,.147,.144),(x,y+.035,z+.278,.083,.099),
                     (x,y+.037,z+.286,.026,.039)], sides=40)
        detail.loft([(x,y+.020,z+.142,.167,.169),(x,y+.021,z+.178,.166,.165)],
                    sides=36)
        detail.oval((x,y-.143,z+.158), (.046,.022,.047), 14, 9)


def leg(mesh, hip, knee, ankle, foot, width):
    h, k, a = map(Vector, (hip, knee, ankle))
    mesh.sweep([h, h.lerp(k,.32),h.lerp(k,.65),k,k.lerp(a,.23),
                k.lerp(a,.45),k.lerp(a,.73),a],
               [(width*f,width*g) for f,g in ((1.15,1.02),(1,.96),(.81,.88),
                (.79,.81),(.73,.79),(.71,.78),(.59,.64),(.51,.55))], sides=22, fold=.075)
    x, y = foot
    mesh.loft([(x,y,.006,.117,.238),(x,y-.014,.033,.127,.249),
               (x,y-.017,.077,.129,.245),(x,y+.012,.138,.124,.211),
               (x,y+.071,.189,.112,.151),(x,y+.105,.29,.108,.103),
               (x,y+.114,.35,.105,.098)], sides=24)


def arm(mesh, detail, shoulder, elbow, wrist, fist):
    s, e, w, p = map(Vector, (shoulder, elbow, wrist, fist))
    mesh.sweep([s,s.lerp(e,.23),s.lerp(e,.51),s.lerp(e,.76),e,e.lerp(w,.16),
                e.lerp(w,.41),e.lerp(w,.66),e.lerp(w,.84),w,w.lerp(p,.25)],
               [(.21,.203),(.205,.192),(.178,.17),(.155,.163),(.151,.151),
                (.156,.154),(.138,.138),(.121,.117),(.108,.106),(.109,.107),
                (.080,.078)], sides=22, fold=.079)
    detail.sweep([e.lerp(w,.81), e.lerp(w,.94), w], [(.116,.113),(.113,.112),(.112,.109)])
    mesh.oval(p, (.105,.096,.119), 19, 14)
    for j in range(4):
        detail.oval((p.x+(j-1.5)*.037,p.y-.070,p.z+.019-.013*j),(.026,.044,.054),12,8)
    detail.sweep([p+Vector((-.091,-.018,.063)),p+Vector((-.087,-.077,.025)),
                  p+Vector((-.051,-.11,-.014))], [(.031,.032),(.030,.030),(.022,.023)], sides=10)


def defender(name, bronze, props, x, y, angle, posture):
    rotation = Matrix.Rotation(angle, 3, 'Z')
    origin = Vector((x,y,STATUE_BASE-.005))

    def place(p):
        return rotation @ Vector(p) + origin

    body, detail = Mesh(place), Mesh(place)
    if posture == "standard":
        hips = ((-.205,.095,1.60),(.235,.207,1.63))
        knees = ((-.39,-.34,.88),(.41,.37,.89))
        ankles = ((-.47,-.40,.24),(.49,.54,.25))
        coat = [
            (-.04,.16,1.285,.453,.281),(-.015,.18,1.40,.46,.30),
            (.027,.179,1.56,.426,.306),(.047,.146,1.78,.374,.285),
            (.077,.071,1.96,.399,.30),(.105,.005,2.18,.467,.323),
            (.135,-.009,2.37,.531,.284),(.150,-.018,2.48,.47,.262),
            (.144,-.021,2.57,.267,.185),(.146,-.038,2.62,.136,.133),
        ]
        face = (.17,-.096,2.985)
        arms = (
            ((-.24,-.024,2.422),(-.545,-.299,2.04),(-.259,-.672,2.13),(-.165,-.73,2.20)),
            ((.525,-.02,2.403),(.85,-.124,2.65),(.79,-.36,3.08),(.76,-.40,3.18)),
        )
        hat = "helmet"
    elif posture == "woman":
        hips = ((-.18,.06,1.39),(.17,.13,1.40))
        knees = ((-.31,-.40,.76),(.28,.253,.81))
        ankles = ((-.39,-.47,.24),(.35,.40,.25))
        coat = [
            (-.015,.12,1.33,.36,.21),(.015,.10,1.49,.326,.229),
            (.035,.055,1.66,.265,.203),(.040,.017,1.84,.272,.217),
            (.055,-.015,2.01,.354,.259),(.050,-.018,2.19,.389,.218),
            (.038,-.030,2.31,.337,.187),(.019,-.056,2.394,.128,.131),
        ]
        face = (-.027,-.107,2.703)
        arms = (
            ((-.272,-.014,2.224),(-.556,-.201,1.99),(-.70,-.48,2.10),(-.776,-.55,2.15)),
            ((.365,-.01,2.222),(.540,-.254,1.93),(.258,-.49,2.027),(.168,-.53,2.062)),
        )
        hat = "scarf"
        for back in (-1,1):
            body.loft([(-back*.045, .21+back*.24, .56+back*.08,.32,.049),
                       (back*.046, .17+back*.29, .75,.355,.064),
                       (back*.055, .11+back*.27, 1.05,.356,.080),
                       (0,.09+back*.158,1.31,.358,.099),
                       (0,.088+back*.096,1.47,.314,.123)], sides=32, fold=.095)
    else:
        hips = ((-.19,.36,1.413),(.19,.30,1.471))
        knees = ((-.38,-.37,.82),(.39,.33,.854))
        ankles = ((-.43,-.42,.25),(.49,.57,.24))
        coat = [
            (-.01,.32,1.28,.416,.275),(.016,.315,1.44,.425,.293),
            (.044,.27,1.59,.397,.296),(.056,.188,1.75,.369,.283),
            (.067,.074,1.93,.420,.30),(.100,-.014,2.12,.466,.286),
            (.115,-.10,2.31,.46,.264),(.131,-.161,2.40,.339,.204),
            (.132,-.208,2.45,.138,.139),
        ]
        face = (.139,-.331,2.731)
        arms = (
            ((-.253,-.093,2.259),(-.483,-.35,1.96),(-.15,-.626,2.015),(-.044,-.68,2.07)),
            ((.481,-.09,2.274),(.661,-.245,1.93),(.726,-.625,2.081),(.789,-.687,2.13)),
        )
        hat = "helmet"
    body.loft(coat, sides=48, fold=.045)
    for h,k,a in zip(hips,knees,ankles, strict=True):
        leg(body,h,k,a,(a[0],a[1]-.11),.195 if posture == "woman" else .217)
    for points in arms:
        arm(body,detail,*points)
    head(body,detail,face,hat)
    for side in (-1,1):
        points = []
        for px,py,pz,w,d in coat[-4:]:
            shift = (pz-coat[-4][2])*.29
            points.append((px+side*(.04+shift),py-d-.017+shift*.18,pz))
        detail.sweep(points, [(.034,.036),(.043,.04),(.046,.039),(.017,.022)], sides=10)
    for px,py,pz,w,d in coat[1:-2]:
        detail.oval((px+.055,py-d-.006,pz),(.035,.020,.035),12,8)
    if posture != "woman":
        for side in (-1,1):
            for stripe in (.16,.28):
                seam = [(px+side*stripe,py-d*(1-(stripe/w)**2)**.5-.012,pz)
                        for px,py,pz,w,d in coat[:-2]]
                detail.sweep(seam,[(.016,.018)]*len(seam),sides=8)
            px,py,pz,w,d = coat[4]
            detail.sweep([(px+side*.15,py-d-.012,pz-.028),
                          (px+side*.25,py-d+.015,pz+.012),
                          (px+side*.35,py-d+.095,pz+.03)],
                         [(.022,.030),(.029,.036),(.022,.026)], sides=10)
        if posture == "worker":
            detail.oval((.12,.306,1.91),(.315,.255,.394),20,14)
            for side in (-1,1):
                detail.sweep([(.10+side*.29,-.16,2.32),(.09+side*.24,-.264,2.12),
                              (.073+side*.19,-.221,1.85),(.051+side*.21,.22,1.54)],
                             [(.047,.040)]*4, sides=10)
    else:
        for side in (-1,1):
            detail.sweep([(side*.12,-.131,2.32),(side*.26,-.187,2.13),
                          (side*.249,-.184,1.89),(side*.22,-.113,1.61)],
                         [(.017,.021)]*4,sides=10)
    if posture != "standard":
        first, second = place(arms[0][-1]), place(arms[1][-1])
        axis = (second-first).normalized()
        if posture == "woman":
            first, second, axis = second, first, -axis
        # Solid bronze silhouettes cast in the hands of the figures.
        heel, tip = first-axis*.49, second+axis*.52
        props.sweep([heel,first-axis*.14,first,second,tip],
                    [(.094,.073),(.092,.070),(.057,.065),(.045,.048),(.022,.026)], sides=14)
        props.sweep([tip-axis*.30,tip+axis*.15,tip+axis*.47],
                    [(.032,.031),(.026,.028),(.008,.013)], sides=8)
    primary = body.finish(name, bronze, 1.12, sculpt=True, triangle_limit=5100)
    fine = detail.finish(name+" details", bronze, 1.12, triangle_limit=3650)
    return join(primary, [fine]), place(arms[1][-1])


def flag(props, cloth, gold, hand):
    bottom = hand + Vector((-.34,.27,-2.3))
    bottom.z = 4.03
    top = hand + Vector((.255,-.205,1.355))
    props.sweep([bottom,hand,top], [(.04,.04),(.039,.039),(.035,.035)], sides=18)
    props.oval(top, (.067,.065,.092), 16,12)
    direction = (top-bottom).normalized()
    hoist = top - direction*.12

    def sheet(u, v, offset=0):
        return hoist - direction*(.94*v) + Vector((
            1.49*u, u*(.36*sin(tau*(u-.18*v))+.37) + offset,
            u*(.145*sin(tau*(u-.12*v)) - .20*v),
        ))

    front = [[sheet(i/34,j/18,-.023) for i in range(35)] for j in range(19)]
    back = [[sheet(i/34,j/18,.023) for i in range(35)] for j in range(19)]
    a, b = [[ [cloth.data.verts.new(p) for p in row] for row in layer]
            for layer in (front,back)]
    for rows, reverse in ((a,False),(b,True)):
        for j in range(18):
            for i in range(34):
                face = [rows[j][i],rows[j][i+1],rows[j+1][i+1],rows[j+1][i]]
                cloth.data.faces.new(face[::-1] if reverse else face).smooth = True
    edge = ([(0,i) for i in range(35)] + [(j,34) for j in range(1,19)] +
            [(18,i) for i in range(33,-1,-1)] + [(j,0) for j in range(17,0,-1)])
    for (j,i),(k,l) in zip(edge,edge[1:]+edge[:1]):
        cloth.data.faces.new((a[j][i],b[j][i],b[k][l],a[k][l])).smooth = True
    for depth in (-.031,.031):
        center = Vector((.49,.48))
        points = [Vector((.49+s*.137*cos(pi/2+i*pi/5),.48-s*.235*sin(pi/2+i*pi/5)))
                  for i in range(10) for s in (.42 if i%2 else 1,)]
        for i in range(10):
            a,b = points[i]-center,points[(i+1)%10]-center
            rows = []
            for j in range(7):
                rows.append([gold.data.verts.new(sheet(*(center+(a*k+b*(j-k))/6),depth))
                             for k in range(j+1)])
            for j in range(6):
                for k in range(j+1):
                    triangle = (rows[j][k],rows[j+1][k],rows[j+1][k+1])
                    gold.data.faces.new(triangle if depth<0 else triangle[::-1]).smooth = True
                    if k < j:
                        triangle = (rows[j][k],rows[j+1][k+1],rows[j][k+1])
                        gold.data.faces.new(triangle if depth<0 else triangle[::-1]).smooth = True


def inscription(mat):
    font = bpy.data.fonts.load(FONT)
    objects = []
    for title,z,width in (("QUYẾT TỬ ĐỂ TỔ QUỐC",2.81,4.46),("QUYẾT SINH",2.08,3.44)):
        text = bpy.data.curves.new(title,'FONT')
        text.body, text.font, text.align_x, text.align_y = title,font,'CENTER','CENTER'
        text.resolution_u = 3
        text.extrude, text.bevel_depth, text.bevel_resolution = .042,.007,0
        obj = bpy.data.objects.new(title,text)
        bpy.context.collection.objects.link(obj)
        bpy.context.view_layer.update()
        obj.scale = (width/obj.dimensions.x,)*3
        obj.rotation_euler = (pi/2 + .040,0,0)
        obj.location = (0,-1.19 + (z-1.36)*.040,z)
        obj.data.materials.append(mat)
        objects.append(obj)
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.convert(target='MESH')
    obj = join(objects[0],objects[1:])
    obj.name = "Quyết tử để Tổ quốc quyết sinh · raised gilded letters"
    obj.data.name = obj.name
    bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    bpy.data.fonts.remove(font)
    return obj


def studio(scene):
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x, scene.render.resolution_y = 1120, 880
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    scene.world = bpy.data.worlds.new("Daylight · Hanoi")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (.56,.65,.76,1)
    bg.inputs["Strength"].default_value = .85
    rig = bpy.data.collections.new("Preview studio")
    scene.collection.children.link(rig)

    def aim(name, data, pos, target):
        obj = bpy.data.objects.new(name,data)
        rig.objects.link(obj)
        obj.location = pos
        obj.rotation_euler = (Vector(target)-obj.location).to_track_quat('-Z','Y').to_euler()
        return obj

    for name, kind, pos, target, energy, color, size in (
        ("Daylight key", 'SUN', (4,-9,12), (0,0,3.7), 3.2, (1,.92,.80), .14),
        ("Open sky fill", 'AREA', (-6,-7,11), (0,0,5), 1600, (.78,.88,1), 9),
        ("Sculpture rim", 'AREA', (3,5,11), (0,0,6), 2100, (1,.91,.75), 8),
        ("Rear wall fill", 'AREA', (-6,8,9), (0,0,3), 950, (.89,.93,1), 10),
    ):
        light = bpy.data.lights.new(name,kind)
        light.energy, light.color = energy,color
        if kind == 'SUN':
            light.angle = size
        else:
            light.size = size
        aim(name,light,pos,target)
    bpy.ops.mesh.primitive_plane_add(size=180,location=(0,0,-.027))
    floor = bpy.context.object
    floor.name = "Preview floor"
    floor.data.materials.append(material("Studio slate",(.09,.111,.126),.79))
    bpy.context.collection.objects.unlink(floor)
    rig.objects.link(floor)
    cameras = []
    for name,pos,target,span in (
        ("01 · Front right", (14,-24,11), (0,.10,4.10), 14.9),
        ("02 · Bronze and inscription", (0,-22,5.6), (0,-.08,5.34), 9.8),
        ("03 · Front left", (-16,-24,11.9), (0,.14,4.13), 15.0),
        ("04 · Rear elevated", (17,15,19), (0,.10,3.08), 16.9),
    ):
        camera = bpy.data.cameras.new(name)
        camera.type, camera.ortho_scale = 'ORTHO',span
        cameras.append(aim(name,camera,pos,target))
    scene.camera = cameras[0]
    return cameras


def render_grid(scene, cameras):
    tiles = []
    with TemporaryDirectory(prefix="ctq-preview-") as folder:
        for i, camera in enumerate(cameras):
            scene.camera = camera
            path = Path(folder) / f"view-{i}.png"
            scene.render.filepath = str(path)
            bpy.ops.render.render(write_still=True)
            image = bpy.data.images.load(str(path))
            w,h = image.size
            tile = np.empty((h,w,4), dtype=np.float32)
            image.pixels.foreach_get(tile.ravel())
            tiles.append(tile)
            bpy.data.images.remove(image)
    gap = 8
    grid = np.empty((2*h+gap,2*w+gap,4), dtype=np.float32)
    grid[:] = (.67,.70,.72,1)
    for tile,(x,y) in zip(tiles,((0,h+gap),(w+gap,h+gap),(0,0),(w+gap,0)), strict=True):
        grid[y:y+h,x:x+w] = tile
    sheet = bpy.data.images.new("Four-view contact sheet",width=grid.shape[1],height=grid.shape[0],alpha=False)
    sheet.pixels.foreach_set(grid.ravel())
    sheet.file_format = 'PNG'
    sheet.filepath_raw = str(DESIGN / "cam_tu_quan_preview.png")
    sheet.save()


def export_model(objects):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objects:
        obj.select_set(True)
    result = bpy.ops.export_scene.gltf(
        filepath=str(GLB), use_selection=True, export_format='GLB', export_yup=True, export_apply=True,
        export_meshopt_compression_enable=True, export_draco_mesh_compression_enable=False,
        export_image_format='WEBP', export_image_quality=78,
    )
    assert result == {'FINISHED'}
    with GLB.open('rb') as file:
        magic, version, size = struct.unpack('<4sII',file.read(12))
        assert (magic,version,size) == (b'glTF',2,GLB.stat().st_size)
        length, chunk = struct.unpack('<I4s',file.read(8))
        assert chunk == b'JSON'
        model = json.loads(file.read(length))
        _, chunk = struct.unpack('<I4s',file.read(8))
        assert chunk == b'BIN\0'
        payload = file.read()
    accessors, views = model['accessors'], model['bufferViews']
    primitives = [p for mesh in model['meshes'] for p in mesh['primitives']]
    points = [accessors[p['attributes']['POSITION']] for p in primitives]
    lower = [min(p['min'][axis] for p in points) for axis in range(3)]
    upper = [max(p['max'][axis] for p in points) for axis in range(3)]
    triangles = sum(accessors[p['indices']]['count']//3 for p in primitives)
    assert len(model['meshes']) <= 15 and triangles <= 100_000
    assert abs(lower[1]) < .0001 and 8 <= upper[1] <= 8.8
    assert abs(lower[0]+6) < .0001 and abs(upper[0]-6) < .0001
    assert lower[2] >= -3.6 and upper[2] <= 3.8
    assert 'EXT_meshopt_compression' in model['extensionsUsed']
    assert any('EXT_meshopt_compression' in view.get('extensions',{}) for view in views)
    assert 'KHR_draco_mesh_compression' not in model['extensionsUsed']
    assert len(model['images']) > 0
    for image in model['images']:
        offset = views[image['bufferView']].get('byteOffset',0)
        assert image['mimeType'] == 'image/webp'
        assert payload[offset:offset+4] == b'RIFF' and payload[offset+8:offset+12] == b'WEBP'
    assert any(m.get('extensions',{}).get('KHR_materials_emissive_strength',{}).get('emissiveStrength',0)>1
               for m in model['materials'])
    print(f"Verified {len(model['meshes'])} meshes, {triangles:,} triangles, {GLB.stat().st_size:,} bytes")
    print(f"glTF Y-up bounds {lower} to {upper}, {len(model['images'])} embedded WebP images")


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    DESIGN.mkdir(parents=True,exist_ok=True)
    GLB.parent.mkdir(parents=True,exist_ok=True)
    scene = bpy.context.scene
    scene.unit_settings.system, scene.unit_settings.scale_length = 'METRIC',1
    bpy.context.preferences.filepaths.save_version = 0
    granite = weathered("Silver mist granite",(.49,.47,.426),(.33,.37,.342),.76,0,256,12)
    dark = weathered("Honed charcoal granite",(.219,.223,.229),(.11,.15,.15),.48,0,256,20)
    cap = weathered("Weathered gray coping",(.379,.368,.336),(.28,.326,.293),.65,0,256,36)
    cast = weathered("Cast bronze with verdigris",(.344,.255,.161),(.166,.262,.226),.54,.72,512,46)
    panel = weathered("Dark narrative bronze",(.267,.209,.138),(.095,.21,.19),.62,.65,256,52)
    red = weathered("Oxblood bronze standard",(.46,.129,.076),(.205,.078,.053),.45,.47,256,61)
    gilding = material("Gilded bronze",(.61,.35,.081),.33,.57)
    light = material("Recessed warm uplights",(1,.59,.20),.31,.06,2.2)
    stone,die,trim,fixtures,lamps,relief,props,cloth,emblem = (Mesh() for _ in range(9))
    platform(stone,die,trim,fixtures,lamps)
    memorial_wall(stone,die,trim,relief,emblem)
    lead,hand = defender("Standard bearer · quilted áo trấn thủ",cast,props,-.09,.14,-.08,"standard")
    woman,_ = defender("Militiawoman · áo dài and headscarf",cast,props,-1.68,-.285,-.26,"woman")
    worker,_ = defender("Self-defense worker · forward stance",cast,props,1.54,-.25,.27,"worker")
    flag(props,cloth,emblem,hand)
    lettering = inscription(gilding)
    join(lettering, [emblem.finish("Gilded flag stars",gilding,1)])
    objects = [lead,woman,worker,lettering]
    objects.extend(mesh.finish(name,mat,scale) for mesh,name,mat,scale in (
        (stone,"Three-tier granite platform and memorial wall",granite,1.02),
        (die,"Tapered black granite die and arched surrounds",dark,1.02),
        (trim,"Molded pedestal cap and memorial cornice",cap,.92),
        (fixtures,"Incense urn and uplight housings",cast,1.4),
        (lamps,"Four recessed amber lenses",light,1),
        (props,"Cast bronze ceremonial props",cast,1.25),
        (cloth,"Red bronze revolutionary flag",red,1.12),
    ))
    objects.append(relief.finish("Six bronze arches · Hanoi street defense",panel,1.1,triangle_limit=6400))
    assert len(bpy.data.images) == 18
    assert all(img.packed_file and max(img.size) <= 512 for img in bpy.data.images)
    vram = sum(img.size[0]*img.size[1]*4*4/3 for img in bpy.data.images)
    assert vram <= 10*1024**2
    print(f"Verified {len(bpy.data.images)} packed maps, {vram/1024**2:.2f} MiB RGBA8 with mipmaps")
    export_model(objects)
    cameras = studio(scene)
    scene.render.filepath = "//cam_tu_quan_render.png"
    bpy.ops.wm.save_as_mainfile(filepath=str(DESIGN / "cam_tu_quan.blend"))
    render_grid(scene,cameras)


if __name__ == '__main__':
    main()
