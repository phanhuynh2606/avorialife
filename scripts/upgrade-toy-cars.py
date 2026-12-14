"""Rebuild the three car GLBs from immutable backups and render matched comparisons."""

import json
import math
import shutil
import struct
import subprocess
import sys
import tempfile
from functools import cache
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
LIVE = ROOT / "apps/web/public/models/vehicles"
REVIEW = ROOT / "docs/handoff/vehicles/vehicles-upgrade-review"
BEFORE, AFTER = REVIEW / "before", REVIEW / "after"
CARS = {"car_hatchback": .31, "jeep": .46, "muscle": .33}
WHEELS = {"wheel_f_l", "wheel_f_r", "wheel_r_l", "wheel_r_r"}
SOLIDCRAFT = Path("C:/Program Files/SolidCraft/solidcraft-cli.exe")


def document(path):
    data = path.read_bytes()
    assert data[:4] == b"glTF"
    length = struct.unpack_from("<I", data, 12)[0]
    return json.loads(data[20:20 + length])


def metrics(doc):
    extents, tris = {}, 0
    for node in doc["nodes"]:
        origin = node.get("translation", (0, 0, 0))
        primitives = doc["meshes"][node["mesh"]]["primitives"]
        positions = [doc["accessors"][p["attributes"]["POSITION"]] for p in primitives]
        low = [min(a["min"][i] for a in positions) + origin[i] for i in range(3)]
        high = [max(a["max"][i] for a in positions) + origin[i] for i in range(3)]
        extents[node["name"]] = (low, high)
        tris += sum(doc["accessors"][p["indices"]]["count"] // 3 for p in primitives)
    low = [min(a[i] for a, _ in extents.values()) for i in range(3)]
    high = [max(b[i] for _, b in extents.values()) for i in range(3)]
    return low, high, extents, tris


def import_car(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(path))


def aim(obj, point):
    obj.rotation_euler = (Vector(point) - obj.location).to_track_quat("-Z", "Y").to_euler()


def render_car(path, folder, reference):
    import_car(path)
    if folder == AFTER:
        verify_decoded_wheels(path.stem)
    low, high, _, _ = metrics(reference)
    height = high[1] - low[1]
    length = high[2] - low[2]
    center = Vector((0, -(high[2] + low[2]) / 2, low[1] + height * .48))
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 20
    scene.cycles.use_denoising = True
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 6
    scene.render.resolution_x, scene.render.resolution_y = 900, 575
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"

    world = bpy.data.worlds.new("Studio fill")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (.62, .72, .84, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = .38
    scene.world = world

    studio = bpy.data.collections.new("COL_Studio")
    scene.collection.children.link(studio)
    bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, low[1] - .005))
    floor = bpy.context.object
    mat = bpy.data.materials.new("Warm plaster")
    mat.use_nodes = True
    mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (.24, .20, .155, 1)
    floor.data.materials.append(mat)
    for label, position, power, color, size in (
        ("Key", (3.5, -4, 6), 950, (1, .86, .69), (5, 3)),
        ("Fill", (-4, -1, 3.5), 750, (.80, .89, 1), (4, 4)),
        ("Rim", (1.5, 5, 4), 1200, (1, .93, .79), (4, 2)),
        ("Strip", (5, 1, 2.6), 400, (1, .96, .9), (2, 5)),
    ):
        data = bpy.data.lights.new(label, "AREA")
        light = bpy.data.objects.new(label, data)
        studio.objects.link(light)
        light.location = position
        data.energy, data.color, data.shape = power, color, "RECTANGLE"
        data.size, data.size_y = size
        aim(light, center)

    camera = bpy.data.objects.new("CAM_Review", bpy.data.cameras.new("Review"))
    studio.objects.link(camera)
    scene.camera = camera
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = length * 1.24
    for view, offset in (
        ("front", (6.4, -8.4, 3.5)),
        ("rear", (6.4, 8.4, 3.1)),
        ("side-45", (8, 0, 0)),
    ):
        camera.location = center + Vector(offset)
        aim(camera, center)
        if view == "side-45":
            for name in WHEELS:
                wheel = bpy.data.objects[name]
                wheel.rotation_mode = "YXZ"
                wheel.rotation_euler.x += math.pi / 4
        scene.render.filepath = str(folder / f"{path.stem}-{view}.png")
        bpy.ops.render.render(write_still=True)


def verify_decoded_wheels(name):
    radius = CARS[name]
    for label in WHEELS:
        wheel = bpy.data.objects[label]
        points = [v.co for v in wheel.data.vertices]
        assert abs(wheel.location.z - radius) < .0001
        assert max(abs(min(p[i] for p in points) + radius) for i in (1, 2)) < .001
        assert max(abs(max(p[i] for p in points) - radius) for i in (1, 2)) < .001
        assert abs(max(math.hypot(p.y, p.z) for p in points) - radius) < .001


def capture_before():
    BEFORE.mkdir(parents=True, exist_ok=True)
    for name in CARS:
        original = BEFORE / f"{name}.glb"
        if not original.exists():
            source = LIVE / original.name
            assert "Texture" in {m["name"] for m in document(source)["materials"]}, source
            shutil.copyfile(source, original)
        if any(not (BEFORE / f"{name}-{view}.png").is_file() for view in ("front", "rear", "side-45")):
            render_car(original, BEFORE, document(original))


def srgb(hex_color):
    channels = bytes.fromhex(hex_color)
    return tuple(c / 3294.6 if c < 11 else ((c / 255 + .055) / 1.055) ** 2.4 for c in channels) + (1,)


def material(name, color, roughness, metal, coat=0, emission=0):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = srgb(color)
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = mat.diffuse_color
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metal
    bsdf.inputs["Coat Weight"].default_value = coat
    bsdf.inputs["Coat Roughness"].default_value = .17
    bsdf.inputs["Emission Color"].default_value = mat.diffuse_color
    bsdf.inputs["Emission Strength"].default_value = emission
    return mat


DIGITS = {
    "0": (14, 17, 19, 21, 25, 17, 14), "1": (4, 12, 4, 4, 4, 4, 14),
    "2": (14, 17, 1, 6, 8, 16, 31), "3": (30, 1, 1, 14, 1, 1, 30),
    "4": (2, 6, 10, 18, 31, 2, 2), "5": (31, 16, 16, 30, 1, 1, 30),
    "6": (14, 16, 16, 30, 17, 17, 14), "7": (31, 1, 2, 4, 8, 8, 8),
    "8": (14, 17, 17, 14, 17, 17, 14), "9": (14, 17, 17, 15, 1, 1, 14),
    "A": (14, 17, 17, 31, 17, 17, 17), "-": (0, 0, 0, 14, 0, 0, 0),
}


def license_plate(mat, label):
    width, height = 256, 64
    image = bpy.data.images.new("Bien so " + label, width=width, height=height, alpha=False)
    pixels = list(srgb("f2f4f7")) * (width * height)
    for y in range(height):
        for x in range(width):
            if min(x, y, width - 1 - x, height - 1 - y) in (3, 4, 5):
                start = (y * width + x) * 4
                pixels[start:start + 3] = [.055] * 3
    for index, char in enumerate(label):
        for row, bits in enumerate(DIGITS[char]):
            for col in range(5):
                if bits & (16 >> col):
                    x0 = 21 + index * 24 + col * 4
                    y0 = 45 - row * 5
                    for yy in range(y0, y0 + 5):
                        for xx in range(x0, x0 + 4):
                            start = (yy * width + xx) * 4
                            pixels[start:start + 3] = [.025] * 3
    image.pixels.foreach_set(pixels)
    image.pack()
    tex = mat.node_tree.nodes.new("ShaderNodeTexImage")
    tex.image = image
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    for socket in ("Base Color", "Emission Color"):
        mat.node_tree.links.new(tex.outputs["Color"], bsdf.inputs[socket])


class Geometry:
    def __init__(self):
        self.points, self.faces = [], []
        self.materials, self.smooth, self.uvs = [], [], {}

    def add(self, points, faces, material_slot, smooth=False):
        first = len(self.points)
        self.points.extend(points)
        self.faces.extend(tuple(i + first for i in face) for face in faces)
        self.materials.extend([material_slot] * len(faces))
        self.smooth.extend([smooth] * len(faces))

    def loft(self, rings, slot, closed=False, smooth=False):
        count = len(rings[0])
        spans = len(rings) if closed else len(rings) - 1
        faces = [(j * count + i, j * count + (i + 1) % count,
                  ((j + 1) % len(rings)) * count + (i + 1) % count,
                  ((j + 1) % len(rings)) * count + i)
                 for j in range(spans) for i in range(count)]
        if not closed:
            faces.extend([tuple(reversed(range(count))), tuple(range(spans * count, (spans + 1) * count))])
        self.add([v for ring in rings for v in ring], faces, slot, smooth)

    def prism(self, polygon, offset, slot, smooth=False):
        self.loft((polygon, [tuple(a + b for a, b in zip(p, offset)) for p in polygon]), slot, smooth=smooth)

    def box(self, center, size, slot, bevel=0):
        x, y, z = center
        a, b, c = (s / 2 for s in size)
        if not bevel:
            self.prism([(x-a, y-b, z-c), (x+a, y-b, z-c), (x+a, y-b, z+c), (x-a, y-b, z+c)],
                       (0, 2*b, 0), slot)
            return
        d = min(bevel, a * .65, b * .65, c * .65)
        outline = [(-a+d,-b),(a-d,-b),(a,-b+d),(a,b-d),(a-d,b),(-a+d,b),(-a,b-d),(-a,-b+d)]
        self.loft([[(x+u*scale,y+v*scale,z+h) for u,v in outline]
                   for h,scale in ((-c,.94),(-c+d,1),(c-d,1),(c,.94))], slot, smooth=True)

    def rod(self, a, b, radius, slot, segments=6):
        start, stop = Vector(a), Vector(b)
        direction = (stop - start).normalized()
        u = direction.cross((0, 0, 1) if abs(direction.z) < .9 else (0, 1, 0)).normalized()
        v = direction.cross(u)
        self.loft([[tuple(p + radius * (u * math.cos(t) + v * math.sin(t)))
                    for t in angles(segments)] for p in (start, stop)], slot, smooth=True)

    def lathe(self, axis, center, profile, slot, segments=28, closed=True):
        i, j = ((1, 2), (0, 2))[axis]
        rings = []
        for depth, radius in profile:
            ring = []
            for angle in angles(segments):
                p = list(center)
                p[axis] += depth
                p[i] += radius * math.cos(angle)
                p[j] += radius * math.sin(angle)
                ring.append(p)
            rings.append(ring)
        self.loft(rings, slot, closed, smooth=True)

    def plate(self, y, z, face, x, width):
        # X is reversed at the nose because the model's front points along glTF +Z.
        a, b = x-face*width/2, x+face*width/2
        corners = [(a,y,z-.053),(b,y,z-.053),(b,y,z+.053),(a,y,z+.053)]
        first = len(self.points)
        self.prism(corners, (0,-face*.012,0), "Car_Plate")
        self.uvs.update({first + i: uv for i, uv in enumerate(((0,0),(1,0),(1,1),(0,1)))})
        self.uvs.update({first + 4 + i: uv for i, uv in enumerate(((0,0),(1,0),(1,1),(0,1)))})

    def object(self, name, pivot, mats, collection, wheel_atlas=False):
        # GLTFLoader names multi-material children after the mesh. Only the pivots may start with wheel.
        mesh = bpy.data.meshes.new("SM_" + name)
        mesh.from_pydata([(x, -y, z) for x,y,z in self.points], [], self.faces)
        obj = bpy.data.objects.new(name, mesh)
        collection.objects.link(obj)
        obj.location = (pivot[0], -pivot[1], pivot[2])
        slots = ["Car_Wheel"] if wheel_atlas else sorted(set(self.materials))
        for slot in slots:
            mesh.materials.append(mats[slot])
        indices = {slot: i for i, slot in enumerate(slots)}
        uv = mesh.uv_layers.new(name="Surface").data if self.uvs or wheel_atlas else None
        for polygon, slot, smooth in zip(mesh.polygons, self.materials, self.smooth):
            polygon.material_index = 0 if wheel_atlas else indices[slot]
            polygon.use_smooth = smooth
            if wheel_atlas:
                for li in polygon.loop_indices:
                    uv[li].uv = ((WHEEL_SURFACES.index(slot)+.5)/len(WHEEL_SURFACES),.5)
            elif uv is not None and slot == "Car_Plate":
                for vi, li in zip(polygon.vertices, polygon.loop_indices):
                    uv[li].uv = self.uvs[vi]
        bm = bmesh.new()
        bm.from_mesh(mesh)
        count = len(bm.verts)
        bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=.00001)
        assert len(bm.verts) == count, f"{name}: duplicate coordinates"
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        for edge in bm.edges:
            assert edge.is_manifold, f"{name}: non-manifold edge"
            edge.smooth = edge.calc_face_angle() < math.radians(57)
        assert all(v.link_edges for v in bm.verts), f"{name}: loose vertex"
        bm.to_mesh(mesh)
        bm.free()
        assert not mesh.validate()
        mesh.update()
        mesh.calc_loop_triangles()
        return obj


def angles(count):
    return (math.tau * i / count for i in range(count))


PAINT, TIRE, ALLOY = "Car_Paint", "Car_Tire", "Car_Alloy"
TRIM, CHROME, GLASS = "Car_Trim_Dark", "Car_Chrome", "Glass"
LAMP, TAIL, SIGNAL = "Car_Headlight", "Car_Taillight", "Car_Signal"
DRL, ROOF, ACCENT = "Car_DRL", "Car_Roof", "Car_Accent"
CALIPER = "Caliper"
WHEEL_SURFACES = (TIRE, ALLOY, CHROME, TRIM, CALIPER)


def wheel_material(mats):
    mat = material("Car_Wheel","ffffff",1,1)
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes["Principled BSDF"]
    source = [mats[slot].node_tree.nodes["Principled BSDF"].inputs for slot in WHEEL_SURFACES]

    def atlas(name, pixels, data=False):
        image = bpy.data.images.new(name, 4*len(pixels), 4, alpha=False)
        if data:
            image.colorspace_settings.name = "Non-Color"
        row = [channel for pixel in pixels for _ in range(4) for channel in pixel]
        image.pixels.foreach_set(row * 4)
        image.pack()
        texture = nodes.new("ShaderNodeTexImage")
        texture.image, texture.interpolation = image, "Closest"
        return texture.outputs["Color"]

    # Each wheel uses one primitive. Four texels per swatch keep filtering within its color.
    links.new(atlas("Wheel Base", [tuple(s["Base Color"].default_value) for s in source]),
              bsdf.inputs["Base Color"])
    channels = nodes.new("ShaderNodeSeparateColor")
    links.new(atlas("Wheel MR", [(1,s["Roughness"].default_value,s["Metallic"].default_value,1)
                                for s in source], data=True), channels.inputs[0])
    links.new(channels.outputs["Green"], bsdf.inputs["Roughness"])
    links.new(channels.outputs["Blue"], bsdf.inputs["Metallic"])
    return mat


def wheel_geometry(radius, half_width, sign, name):
    muscle = name == "muscle"
    g = Geometry()
    w, r = half_width, radius
    g.lathe(0, (0,0,0), [(sign*w*a, r*b) for a,b in
            ((-1,.72),(-1,.9),(-.73,1),(.73,1),(1,.9),(1,.72))], TIRE)
    if name == "jeep":
        # Six-millimeter shoulder scallops leave the full contact radius at the cardinal angles.
        for i, (x,y,z) in enumerate(g.points):
            if abs(x) > w*.70 and i % 7 and i % 2:
                g.points[i] = (x,y*.986,z*.986)
    rim = .73 if muscle else .71
    g.lathe(0, (0,0,0), [(sign*w*a,r*b) for a,b in
            ((.50,rim),(.95,rim),(.95,rim-.055),(.51,rim-.08))], ALLOY, 24)
    g.lathe(0, (0,0,0), [(sign*w*.17,r*.51),(sign*w*.49,r*.51)], CHROME, 20, False)
    g.lathe(0, (0,0,0), [(sign*w*.50,r*.20),(sign*w*.90,r*.18)], ALLOY, 14, False)
    for angle in angles(5):
        for branch in ((-1,1) if muscle else (0,)):
            def spoke(radial, lateral, depth):
                return (sign*w*depth, r*(radial*math.cos(angle)-lateral*math.sin(angle)),
                        r*(radial*math.sin(angle)+lateral*math.cos(angle)))
            g.prism([spoke(.16,.022*branch-.058,.75),spoke(.16,.022*branch+.058,.75),
                     spoke(.667,.100*branch+.040,.88),spoke(.667,.100*branch-.040,.88)],
                    (-sign*w*.25,0,0), ALLOY)
    g.box((sign*w*.52,-r*.48,r*.12), (w*.50,r*.14,r*.27), CALIPER if muscle else TRIM)
    return g

def lerp(a, b, t):
    return a + (b - a) * t


def between(a, b, t):
    return tuple(lerp(x, y, t) for x, y in zip(a, b))


def inset(polygon, amount):
    center = tuple(sum(axis) / len(axis) for axis in zip(*polygon))
    return [between(p, center, amount) for p in polygon]


CAD_PARTS = {
    "bumper": (4, (
        ("solid.box", {"length":1520, "width":86, "height":120, "center":[0,0,0]}),
        ("solid.chamfer", {"edges":[[0,43,60],[0,43,-60],[760,43,0],[-760,43,0]], "distance":15}),
    )),
    "guard": (3, (
        ("solid.box", {"length":1190, "width":57, "height":38, "center":[0,0,0]}),
        ("solid.fillet", {"edges":[[0,28.5,19],[0,-28.5,19]], "radius":11}),
    )),
    "exhaust": (4, (
        ("solid.cylinder", {"radius":62,"height":136,"base":[0,-30,0],"axis":"Y"}),
        ("solid.chamfer", {"edges":[[62,-30,0]],"distance":3}),
        ("solid.cylinder", {"radius":48,"height":144,"base":[0,-34,0],"axis":"Y","operation":"cut"}),
    )),
}


@cache
def cad_mesh(part):
    chord, recipe = CAD_PARTS[part]
    try:
        with tempfile.TemporaryDirectory(dir=REVIEW, prefix="solidcraft-") as folder:
            obj_path = Path(folder) / f"{part}.obj"
            subprocess.run([str(SOLIDCRAFT),"run","-","--out",str(obj_path),"--chord",str(chord),"--quiet"],
                           input=json.dumps([{"command":key,"params":args} for key,args in recipe]),
                           text=True, capture_output=True, check=True, timeout=30)
            lines = obj_path.read_text(encoding="utf8").splitlines()
    except (OSError, subprocess.SubprocessError) as exc:
        print(f"SOLIDCRAFT {part}: Blender fallback ({getattr(exc, 'stderr', None) or exc})",flush=True)
        return None
    points = [tuple(float(coord) / 1000 for coord in line.split()[1:4])
              for line in lines if line.startswith("v ")]
    faces = [tuple(int(index.split("/")[0])-1 for index in line.split()[1:])
             for line in lines if line.startswith("f ")]
    mesh = bpy.data.meshes.new(part)
    mesh.from_pydata(points,[],faces)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=.00001)
    bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(.4), verts=list(bm.verts), edges=list(bm.edges))
    bm.verts.index_update()
    assert bm.faces and all(e.is_manifold for e in bm.edges), part
    points = [tuple(v.co) for v in bm.verts]
    clean_faces = [tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    bpy.data.meshes.remove(mesh)
    print(f"SOLIDCRAFT {part}: {len(faces)} -> {sum(len(f)-2 for f in clean_faces)} tris, chord {chord} mm",flush=True)
    return points, clean_faces


def add_cad(g, part, center, slot):
    cad = cad_mesh(part)
    if not cad:
        return False
    points, faces = cad
    g.add([tuple(a+b for a,b in zip(p,center)) for p in points], faces, slot, smooth=True)
    return True


# Width fractions and belt heights from tail to nose. Jeep has room behind the tailgate for its spare.
STYLE = {
    "car_hatchback": {
        "color": "e8edf2", "plate": "30A-52186", "sill": .19, "arch": .057,
        "profile": ((-1,.78,.70),(-.91,.92,.84),(-.65,.96,.89),(-.28,.95,.92),
                    (.32,.96,.92),(.61,.96,.89),(.87,.9,.81),(1,.78,.72)),
        "cabin": (-1.75, 1.11, -1.10, -.36, .81, .61), "roof_allow": .012,
    },
    "jeep": {
        "color": "d8c292", "plate": "30A-70462", "sill": .40, "arch": .067,
        "profile": ((-1,.87,1.15),(-.91,.91,1.20),(-.61,.93,1.21),(-.21,.91,1.20),
                    (.43,.92,1.18),(.70,.94,1.19),(.94,.92,1.15),(1,.82,1.13)),
        "cabin": (-1.55, .91, -1.42, .54, .76, .68), "roof_allow": .122,
    },
    "muscle": {
        "color": "d94436", "plate": "30A-68037", "sill": .215, "arch": .058,
        "profile": ((-1,.79,.72),(-.94,.96,.80),(-.71,1,.83),(-.45,.98,.82),
                    (.22,.93,.81),(.64,.96,.83),(.90,.96,.79),(1,.80,.70)),
        "cabin": (-1.96,1.01,-.58,-.26,.80,.63), "roof_allow": 0,
    },
}



def make_body(name, radius, low, high, pivots):
    style = STYLE[name]
    jeep = name == "jeep"
    muscle = name == "muscle"
    hatch = name == "car_hatchback"
    width = min(-low[0], high[0])
    height, nose = high[1], high[2]
    tail = low[2] + (.26 if jeep else .045)
    nose -= .039
    sill = style["sill"]
    arch = radius + style["arch"]
    axles = sorted({round(p[1], 4) for p in pivots.values()})
    stations = [(nose * p if p > 0 else -tail * p, width * x, z)
                for p,x,z in style["profile"]]

    def profile(y):
        for a,b in zip(stations, stations[1:]):
            if y <= b[0] + 1e-6:
                return between(a,b,max(0,(y-a[0])/(b[0]-a[0])))[1:]
        return stations[-1][1:]

    def arch_line(y, r):
        distance = min(abs(y-a) for a in axles)
        return max(sill, radius + math.sqrt(max(0, r*r - distance*distance))
                   if distance < r else sill)

    rows = {round(y,5) for y,_,_ in stations[1:-1]} | {tail,nose}
    for a in axles:
        end_angle = 0
        for i in range(13):
            t = lerp(end_angle, math.pi-end_angle, i/12)
            y = a + arch * math.cos(t)
            if tail < y < nose:
                rows.add(y)
        for side in (-1,1):
            y = a + side * (arch + .028)
            if tail < y < nose:
                rows.add(y)

    # The shoulder and rocker continue through the wheel openings. Each arch is in the shell topology.
    def shell_section(y):
        x, z = profile(y)
        bottom = arch_line(y, arch)
        return ((x*.945,y,bottom), (x,y,lerp(bottom,z,.36)), (x*.997,y,max(z-.115,lerp(bottom,z,.65))),
                (x*.946,y,z-.030), (x*.79,y,z), (0,y,z+.021))

    def skin(y, z):
        section = shell_section(y)
        for a,b in zip(section,section[1:]):
            if z <= b[2]:
                return lerp(a[0],b[0],max(0,(z-a[2])/max(.0001,b[2]-a[2])))
        return section[-2][0]

    g = Geometry()
    rings = []
    for y in sorted(rows):
        side = shell_section(y)
        rings.append([*side, *((-x,y,z) for x,y,z in reversed(side[:-1]))])
    g.loft(rings, PAINT, smooth=True)
    g.box((0,(nose+tail)*.5,sill+.045), (width*1.18,nose-tail-.23,.11), TRIM)
    for axle in axles:
        for side in (-1,1):
            # Closed, faceted plastic flare with a rolled outward lip.
            flare = .056 if jeep else .016
            arc = 0
            rings = []
            for i in range(13):
                t = lerp(arc, math.pi-arc, i/12)
                ring = []
                for radial, outward in ((-.008,-.013),(0,flare),(.033,flare*.75),(.044,-.016)):
                    y = axle + (arch+radial)*math.cos(t)
                    z = radius + (arch+radial)*math.sin(t)
                    x = profile(y)[0]
                    ring.append((side*(x*.968+outward), y, z+.006))
                rings.append(ring)
            g.loft(rings, TRIM, smooth=True)

    back, front, upper_back, upper_front, base_width, roof_width = style["cabin"]
    roof = height - style["roof_allow"]
    bx, ux = width*base_width, width*roof_width
    bz, fz = profile(back)[1]-.008, profile(front)[1]-.005
    bottom_back = (bx,back,bz)
    bottom_front = (bx,front,fz)
    eave = roof - (.035 if jeep else .067)
    top_back = (ux,upper_back,eave)
    top_front = (ux,upper_front,eave)
    g.loft([
        [(-bx,back,bz),(bx,back,bz),(bx,front,fz),(-bx,front,fz)],
        [(-ux,upper_back,eave),(ux,upper_back,eave),(ux,upper_front,eave),(-ux,upper_front,eave)],
        [(-ux*.95,upper_back+.027,roof-.024),(ux*.95,upper_back+.027,roof-.024),
         (ux*.95,upper_front-.027,roof-.024),(-ux*.95,upper_front-.027,roof-.024)],
        [(-ux*.81,upper_back+.083,roof),(ux*.81,upper_back+.083,roof),
         (ux*.81,upper_front-.083,roof),(-ux*.81,upper_front-.083,roof)],
    ], ROOF if hatch else PAINT, smooth=True)

    def window(poly, direction):
        direction = Vector(direction)
        gasket = [tuple(Vector(p)+direction*.007) for p in inset(poly,.075)]
        g.prism(gasket, tuple(direction*.014), TRIM)
        glass = [tuple(Vector(p)+direction*.017) for p in inset(gasket,.067)]
        g.prism(glass, tuple(direction*.009), GLASS)

    front_glass = [(-bx,front,fz),(bx,front,fz),top_front,(-ux,upper_front,eave)]
    rear_glass = [(-bx,back,bz),(bx,back,bz),top_back,(-ux,upper_back,eave)]
    window(front_glass, (0,1,.35 if jeep else .62))
    window(rear_glass, (0,-1,.30 if jeep else .57))
    for side in (-1,1):
        for a,b in ((.025,.42),(.447,.972)) if muscle else ((.025,.42),(.459,.970)):
            points = [between(bottom_back,bottom_front,a),between(bottom_back,bottom_front,b),
                      between(top_back,top_front,b),between(top_back,top_front,a)]
            window([(side*x,y,z) for x,y,z in points], (side,0,.21))
        sill_end = axles[0] + arch*.94, axles[-1] - arch*.97
        if jeep:
            seams = [back+.29, lerp(back,front,.51), front-.06]
        else:
            seams = [sill_end[0]+.08, sill_end[1]-.07]
        if hatch:
            seams.insert(1, lerp(back,front,.47))
        for y in seams:
            bottom_z = max(sill+.091,arch_line(y,arch)+.035)
            top_z = profile(y)[1]-.112
            if top_z > bottom_z + .05:
                rings = []
                for i in range(5):
                    z = lerp(bottom_z,top_z,i/4)
                    u = y + .030*(1-i/4)**2
                    x = skin(u,z)
                    rings.append([(side*(x+d),u+v,z) for d,v in ((-.004,-.003),(.006,-.003),(.006,.003),(-.004,.003))])
                g.loft(rings, TRIM)
        handles = [lerp(back,front,.55)]
        if not muscle:
            handles.append(lerp(back,front,.32))
        for y in handles:
            z = profile(y)[1]-.143
            g.box((side*(skin(y,z)+.011),y,z),(.025,.151,.026),TRIM,.005)
            g.box((side*(skin(y,z)+.021),y-.005,z+.005),(.020,.106,.016),PAINT,.003)
        mirror_y = lerp(back,front,.90)
        mirror_z = fz + .042
        mirror_outer = width - .002
        g.rod((side*(bx-.018),mirror_y,mirror_z-.05),
              (side*(mirror_outer-.115),mirror_y-.015,mirror_z+.017),.026,TRIM)
        g.box((side*(mirror_outer-.105),mirror_y-.028,mirror_z+.042),(.21,.151,.106),PAINT,.026)
        g.box((side*(mirror_outer-.105),mirror_y-.101,mirror_z+.042),(.155,.019,.067),TRIM,.007)
        g.box((side*(mirror_outer-.105),mirror_y-.114,mirror_z+.042),(.123,.012,.050),CHROME,.004)
        rocker_z = sill + .056
        a,b = sill_end
        g.box((side*(profile((a+b)/2)[0]*.943),(a+b)/2,rocker_z),
              (.138 if jeep else .078,b-a,.087 if jeep else .056),TRIM,.015)
        if jeep:
            g.box((side*(width*.918),(a+b)/2,rocker_z+.046),(.079,b-a-.12,.018),CHROME)

    for side in (-1,1):
        a = (side*.10,front+.007,fz+.033)
        b = (side*.42,lerp(front,upper_front,.15)+.030,lerp(fz,eave,.15)+.017)
        g.rod(a,b,.009,TRIM)
        g.rod((b[0]-.127,b[1]-.008,b[2]-.003),(b[0]+.127,b[1]-.008,b[2]+.012),.010,TRIM)

    if hatch:
        def rear_wiper_point(x, t):
            return (x, lerp(back,upper_back,t)-.032, lerp(bz,eave,t)+.010)

        g.rod(rear_wiper_point(-.075,.09),rear_wiper_point(.241,.35),.008,TRIM)
        g.rod(rear_wiper_point(.055,.32),rear_wiper_point(.428,.385),.009,TRIM)

    # Hood and hatch gaps sit on the stamped sheet metal at chassis height.
    for side in (-1,1):
        hood_rows = [front+.13] + [y for y,_,_ in stations if front+.14 < y < nose-.09] + [nose-.085]
        seam = [(side*profile(y)[0]*.70,y,profile(y)[1]+.003+ .021*(1-.70/.79)) for y in hood_rows]
        for a,b in zip(seam,seam[1:]):
            g.rod(a,b,.005,TRIM)
    rear_seam = tail+.111
    g.rod((-.50,rear_seam,profile(rear_seam)[1]+.015),
          (.50,rear_seam,profile(rear_seam)[1]+.015),.006,TRIM)
    return g, profile


def fascias(g, name, low, high, profile):
    jeep, muscle = name == "jeep", name == "muscle"
    hatch = not jeep and not muscle
    nose, tail = high[2] - .039, low[2] + (.26 if jeep else .045)
    front_z, rear_z = profile(nose)[1], profile(tail)[1]

    def applique(polygon, y, face, layers):
        for inset_amount, rise, thickness, slot in layers:
            contour = [(x,y+face*rise,z) for x,_,z in inset([(x,y,z) for x,z in polygon], inset_amount)]
            g.prism(contour, (0,-face*thickness,0), slot)

    def intake(x, y, z, half_width, half_height, face=1):
        w,h = half_width,half_height
        poly = [(x-w,z+h*.54),(x-w*.82,z+h),(x+w*.82,z+h),(x+w,z+h*.54),
                (x+w*.88,z-h*.70),(x+w*.73,z-h),(x-w*.73,z-h),(x-w*.88,z-h*.70)]
        applique(poly,y,face,((0,.015,.024,TRIM),(.16,.019,.010,ROOF if hatch else CHROME)))
        applique(poly,y,face,((.24,.023,.005,TRIM),))

    for face, end, z in ((1,nose,front_z),(-1,tail,rear_z)):
        lip_z = z - (.49 if jeep else .352)
        end_x = profile(end)[0]
        front_jeep = jeep and face > 0
        if not front_jeep or not add_cad(g,"bumper",(0,end-.006,lip_z),TRIM):
            g.box((0,end-face*.005,lip_z),(end_x*1.95,.077,.128 if jeep else .110),TRIM,.018)
        if front_jeep:
            if not add_cad(g,"guard",(0,end+.006,lip_z+.072),CHROME):
                g.box((0,end+.006,lip_z+.072),(1.19,.057,.038),CHROME,.010)
        else:
            g.box((0,end+face*.003,lip_z-.055),(end_x*1.72,.070,.039),CHROME if jeep else TRIM,.007)
        plate_x = -.664 if jeep and face < 0 else 0
        plate_width = .308 if plate_x else .428
        g.box((plate_x,end+face*.017,lip_z+.009),(plate_width+.026,.032,.119),TRIM,.007)
        g.plate(end+face*.039,lip_z+.009,face,plate_x,plate_width)

    if hatch:
        # Slim continuous EV light signatures. The closed upper mask stays painted.
        for end,face,z,slot in ((nose,1,front_z-.078,DRL),(tail,-1,rear_z-.118,TAIL)):
            half = .699
            poly = [(-half,z+.007),(-half+.062,z-.025),(half-.062,z-.025),(half,z+.007),
                    (half-.010,z-.051),(half-.077,z-.061),(-half+.077,z-.061),(-half+.010,z-.051)]
            applique(poly,end,face,((0,.013,.024,ROOF),(.18,.024,.014,slot)))
        intake(0,nose,front_z-.238,.475,.067)
        for side in (-1,1):
            x = side*.585
            intake(x,nose,front_z-.240,.102,.076)
            g.box((x,nose+.035,front_z-.209),(.104,.007,.016),LAMP)
            g.box((side*.643,nose+.031,front_z-.121),(.080,.008,.013),SIGNAL)
            g.box((side*.503,nose+.033,front_z-.317),(.226,.008,.012),ACCENT)
        return

    if muscle:
        intake(0,nose,front_z-.189,.429,.102)
        for z in (front_z-.235,front_z-.187,front_z-.139):
            g.box((0,nose+.026,z),(.571,.010,.011),TRIM)
        for side in (-1,1):
            intake(side*.540,nose,front_z-.240,.147,.073)
            for i in range(3):
                x,z = side*(.365+i*.107),front_z-.088+i*.012
                poly = [(x-side*.050,z-.025),(x+side*.050,z-.015),(x+side*.029,z+.020),(x-side*.038,z+.009)]
                applique(poly,nose,1,((0,.020,.016,TRIM),(.18,.031,.013,LAMP)))
            g.box((side*.659,nose+.035,front_z-.163),(.058,.012,.013),SIGNAL)
            x,z = side*.535,rear_z-.161
            g.box((x,tail-.014,z),(.410,.033,.145),TRIM,.016)
            for i in (-1,0,1):
                u = x+i*.108
                poly = [(u-.025,z-.049),(u+.015,z-.042),(u+.027,z+.050),(u-.018,z+.044)]
                applique(poly,tail,-1,((0,.035,.020,TAIL),))
        g.box((0,tail-.005,rear_z-.423),(1.20,.075,.112),TRIM,.018)
        for x in (-.421,-.218,.218,.421):
            g.box((x,tail-.016,rear_z-.455),(.025,.047,.067),TRIM)
        return

    for side in (-1,1):
        center = (side*.646,nose+.010,front_z-.136)
        g.lathe(1,center,[(-.024,.129),(.017,.123),(.023,.102),(-.010,.102)],TRIM,20)
        g.lathe(1,center,[(.024,.110),(.028,.104),(.028,.089),(.020,.088)],DRL,20)
        g.lathe(1,center,[(.018,.082),(.024,.074)],LAMP,20,False)
        aux = (side*.552,nose+.015,front_z-.335)
        g.lathe(1,aux,[(-.027,.065),(.011,.072),(.018,.053),(-.008,.053)],TRIM,16)
        g.lathe(1,aux,[(.013,.054),(.021,.049)],LAMP,16,False)
        x,z = side*.682,rear_z-.142
        g.box((x,tail-.018,z),(.154,.042,.206),TRIM,.010)
        for dz in (-.051,0,.051):
            g.box((x,tail-.036,z+dz),(.108,.013,.026),TAIL)
        g.box((x,tail-.034,z+.086),(.098,.011,.018),SIGNAL)

    z = front_z-.179
    for i in range(-3,4):
        x,w,h = .126*i,.052,.135
        poly = [(x-w,z-h*.83),(x-w*.70,z-h),(x+w*.70,z-h),(x+w,z-h*.83),
                (x+w,z+h*.83),(x+w*.70,z+h),(x-w*.70,z+h),(x-w,z+h*.83)]
        applique(poly,nose,1,((0,.012,.022,CHROME),(.19,.021,.018,TRIM)))
        g.box((x,nose+.024,z),(.061,.009,.007),CHROME)


def signature_details(g, name, radius, low, high, profile):
    width = min(-low[0],high[0])
    roof, nose, tail = high[1],high[2],low[2]
    if name == "jeep":
        upper = roof - .122
        for sign in (-1,1):
            for y in (-1.20,.28):
                g.box((sign*.527,y,upper+.027),(.064,.119,.073),TRIM,.010)
            g.rod((sign*.546,-1.34,roof-.023),(sign*.546,.42,roof-.023),.023,TRIM,8)
        for y in (-1.29,-.75,-.21,.36):
            g.rod((-.552,y,roof-.025),(.552,y,roof-.025),.023,TRIM,8)
        c = (.207,tail+.133,.94)
        g.lathe(1,c,[(-.133,.34),(-.130,.40),(-.092,.444),(.092,.444),(.130,.40),(.133,.34),
                     (.112,.303),(-.112,.303)],TIRE)
        g.lathe(1,c,[(-.134,.313),(-.136,.29),(-.096,.29),(-.092,.312)],ALLOY,24)
        g.lathe(1,c,[(-.099,.284),(-.077,.281)],TRIM,24,False)
        g.lathe(1,c,[(-.126,.084),(-.088,.097)],CHROME,16,False)
        for t in angles(5):
            x, y, z = c
            def p(r, side):
                return (x+r*math.cos(t)-side*math.sin(t), y-.117, z+r*math.sin(t)+side*math.cos(t))
            g.prism([p(.066,-.033),p(.066,.033),p(.282,.027),p(.282,-.027)],(0,.022,0),ALLOY)
    elif name == "car_hatchback":
        g.box((0,-1.19,roof-.079),(width*1.23,.22,.053),ROOF,.014)
        for sign in (-1,1):
            g.rod((sign*.55,-1.14,roof-.11),(sign*.57,-.97,roof-.061),.032,ROOF)
        g.prism([(-.031,-.79,roof-.021),(-.031,-.607,roof-.021),
                 (-.031,-.729,roof),(-.031,-.769,roof-.008)],(.062,0,0),ROOF)
    else:
        for sign in (-1,1):
            rings = []
            for y,x,crest in ((1.13,.24,.022),(1.50,.28,.045),(1.89,.31,.037),(2.22,.32,.021)):
                z = profile(y)[1]+.009
                rings.append([(sign*(x+dx),y,z+dz) for dx,dz in ((-.078,-.01),(.062,-.02),(.016,crest))])
            g.loft(rings,PAINT,smooth=True)
            points = [(sign*x,y,profile(y)[1]+h)
                      for x,y,h in ((.104,1.26,.023),(.232,1.34,.025),(.272,1.67,.036),(.117,1.58,.025))]
            g.prism(points,(0,0,.013),TRIM)
            for y in (1.395,1.485,1.558):
                g.box((sign*.175,y,profile(y)[1]+.043),(.111,.019,.012),TRIM)
        for a,b in ((.040,.086),(-.086,-.040)):
            for start,end in ((1.1,2.28),(-2.31,-2.018)):
                sections = [start, *(u for u in (-2.25,1.53,1.97,2.18) if start < u < end), end]
                g.loft([[(x,u,profile(u)[1]+h) for x,h in ((a,.020),(b,.020),(b,.026),(a,.026))]
                        for u in sections],"Car_Stripe")
        spoiler_z = profile(tail+.15)[1]+.018
        g.loft([
            [(-.77,tail+.033,spoiler_z-.041),(.77,tail+.033,spoiler_z-.041),
             (.78,tail+.17,spoiler_z-.006),(-.78,tail+.17,spoiler_z-.006)],
            [(-.72,tail+.044,spoiler_z+.032),(.72,tail+.044,spoiler_z+.032),
             (.73,tail+.16,spoiler_z+.020),(-.73,tail+.16,spoiler_z+.020)],
        ],TRIM,smooth=True)
        for side in (-1,1):
            center = (side*.605,tail+.031,.277)
            if not add_cad(g,"exhaust",center,CHROME):
                g.lathe(1,center,[(-.027,.062),(.115,.057),(.115,.047),(-.024,.047)],CHROME,16)
            g.lathe(1,center,[(.07,.046),(.083,.046)],TRIM,16,False)


def make_materials(name):
    mats = {
        PAINT: material(PAINT,STYLE[name]["color"],.33,.11,.38,.028),
        TIRE: material(TIRE,"1a1c20",.88,0),
        ALLOY: material(ALLOY,"cfd6de",.24,.86),
        TRIM: material(TRIM,"22252b",.65,.06),
        CHROME: material(CHROME,"e2e6ea",.15,.92),
        GLASS: material(GLASS,"4c6f85",.16,.08,.21),
        LAMP: material(LAMP,"f5f4eb",.23,.10,.25,2.6),
        DRL: material(DRL,"eaf4ff",.22,.06,.25,2.7),
        TAIL: material(TAIL,"f3132c",.30,.11,.28,2.6),
        SIGNAL: material(SIGNAL,"e49a33",.30,.13,.25,.40),
        "Car_Plate": material("Car_Plate","f2f4f7",.49,.01,emission=.18),
        CALIPER: material(CALIPER,"aa2d35",.42,.10),
    }
    if name == "muscle":
        mats["Car_Stripe"] = material("Car_Stripe","ebedf0",.33,.13,.32,.019)
    if name == "car_hatchback":
        mats[ROOF] = material(ROOF,"252d38",.28,.08,.41)
        mats[ACCENT] = material(ACCENT,"4bc5e9",.35,.10,.30,.07)
    license_plate(mats["Car_Plate"],STYLE[name]["plate"])
    mats["Car_Wheel"] = wheel_material(mats)
    return mats


def validate(path, old, name, radius):
    doc = document(path)
    low, high, extents, tris = metrics(doc)
    old_low, old_high, _, old_tris = metrics(old)
    assert len(doc["nodes"]) == 5 and set(extents) == WHEELS | {"Body"}
    assert 4500 <= tris <= 9500, tris
    assert path.stat().st_size <= 150_000, path.stat().st_size
    assert abs(low[1]) < .001, low
    assert max(abs(a-b) for a,b in zip(low+high,old_low+old_high)) < .025, (low,high,old_low,old_high)
    materials = {m["name"]: m for m in doc["materials"]}
    assert set(materials) >= {PAINT,TRIM,CHROME,GLASS,LAMP,TAIL,SIGNAL,"Car_Plate","Car_Wheel"}
    primitives = sum(len(mesh["primitives"]) for mesh in doc["meshes"])
    assert primitives <= 15 and len(doc["meshes"]) == 5, primitives
    paint = materials[PAINT]["pbrMetallicRoughness"]
    assert .08 <= paint["metallicFactor"] <= .14 and .30 <= paint["roughnessFactor"] <= .36
    for slot in (LAMP,TAIL,DRL) if name != "muscle" else (LAMP,TAIL):
        assert materials[slot]["extensions"]["KHR_materials_emissive_strength"]["emissiveStrength"] >= 2.2
    assert "metallicRoughnessTexture" in materials["Car_Wheel"]["pbrMetallicRoughness"]
    old_nodes = {node["name"]: node for node in old["nodes"]}
    body = doc["meshes"][next(n["mesh"] for n in doc["nodes"] if n["name"] == "Body")]
    for slot, side in ((LAMP, 1), (TAIL, -1)):
        primitive = next(p for p in body["primitives"] if doc["materials"][p["material"]]["name"] == slot)
        bounds = doc["accessors"][primitive["attributes"]["POSITION"]]
        assert bounds["min" if side > 0 else "max"][2] * side > .65
    for node in doc["nodes"]:
        if node["name"] in WHEELS:
            x,y,z = node["translation"]
            ox,_,oz = old_nodes[node["name"]]["translation"]
            assert abs(x-ox) < .001 and abs(z-oz) < .001
            assert abs(y-radius) < .0001 and set(node) == {"name","mesh","translation"}
            assert not doc["meshes"][node["mesh"]]["name"].startswith("wheel")
            assert len(doc["meshes"][node["mesh"]]["primitives"]) == 1
            assert (z>0) == node["name"].startswith("wheel_f")
            a,b = extents[node["name"]]
            assert abs(a[1]) < .001 and abs(b[1]/2-radius) < .015
            assert abs((b[2]-a[2])/2-radius) < .015
    dimensions = tuple(round(b-a, 4) for a,b in zip(low, high))
    print(f"VALIDATED {name}: {old_tris} -> {tris} tris, {primitives} primitives, {path.stat().st_size} bytes, {dimensions} m",
          flush=True)


def build(name, radius):
    filename = f"{name}.glb"
    old = document(BEFORE / filename)
    low, high, extents, _ = metrics(old)
    pivots = {n["name"]: (n["translation"][0],n["translation"][2],radius)
              for n in old["nodes"] if n["name"] in WHEELS}
    bpy.ops.wm.read_factory_settings(use_empty=True)
    collection = bpy.data.collections.new("COL_Geo")
    bpy.context.scene.collection.children.link(collection)
    mats = make_materials(name)
    g, profile = make_body(name,radius,low,high,pivots)
    fascias(g,name,low,high,profile)
    signature_details(g,name,radius,low,high,profile)
    body = g.object("Body",(0,0,0),mats,collection)
    modifier = body.modifiers.new("Panel normals","WEIGHTED_NORMAL")
    modifier.keep_sharp = True
    modifier.weight = 30
    for wheel,pivot in sorted(pivots.items()):
        a,b = extents[wheel]
        wheel_geometry(radius,(b[0]-a[0])/2,1 if pivot[0]>0 else -1,name).object(
            wheel,pivot,mats,collection,wheel_atlas=True)
    staging = REVIEW / filename
    bpy.ops.export_scene.gltf(filepath=str(staging),export_format="GLB",export_apply=True,
                              export_draco_mesh_compression_enable=True,
                              export_draco_position_quantization=14,
                              export_draco_normal_quantization=11,export_yup=True)
    validate(staging,old,name,radius)
    return staging, old


def main():
    capture_before()
    args = sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else []
    if "--before-only" in args:
        return
    selected = {name: radius for name,radius in CARS.items() if not args or name in args}
    assert selected and (not args or set(args) == set(selected)), args
    AFTER.mkdir(parents=True, exist_ok=True)
    builds = [build(name,radius) for name,radius in selected.items()]
    for staging, old in builds:
        render_car(staging, AFTER, old)
    for staging, _ in builds:
        staging.replace(LIVE / staging.name)


if __name__ == "__main__":
    main()

