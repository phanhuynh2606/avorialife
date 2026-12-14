"""Blender 5.3: blender -b -t 8 --python-exit-code 1 -P scripts/build-ev-vehicles.py -- --render"""

import argparse
import json
import math
import struct
import subprocess
import sys
import tempfile
from pathlib import Path

import bmesh
import bpy
from mathutils import Quaternion, Vector


ROOT = Path(__file__).resolve().parents[1]
MODELS = ROOT / "docs/handoff/vehicles/ev-vehicles-review"
REVIEW = MODELS / "renders"
SOLIDCRAFT = Path(r"C:\Program Files\SolidCraft\solidcraft-cli.exe")
STEER_PIVOT = (0, .97, .361)
STEER_AXIS = (0, .915, -.403)


def xyz(point):
    x, y, z = point
    return Vector((x, -z, y))


def linear(rgb):
    srgb = [int(rgb[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(v / 12.92 if v <= .04045 else ((v + .055) / 1.055)**2.4 for v in srgb)


def material(name, rgb, rough, metal=0., emission=0.):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    color = (*linear(rgb), 1)
    mat.diffuse_color = color
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    bsdf.inputs["Emission Color"].default_value = color
    bsdf.inputs["Emission Strength"].default_value = emission
    return mat


def mesh(name, points, faces, materials, indices=None, smooth=False):
    data = bpy.data.meshes.new(name)
    data.from_pydata([xyz(p) for p in points], [], faces)
    data.validate()
    data.update()
    for mat in materials:
        data.materials.append(mat)
    for face in data.polygons:
        face.use_smooth = smooth
        if indices is not None:
            face.material_index = indices[face.index]
    # Closed patches use outward winding regardless of the mirrored side they were drawn on.
    bm = bmesh.new()
    bm.from_mesh(data)
    if all(e.is_manifold for e in bm.edges):
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        bm.to_mesh(data)
    bm.free()
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    return obj


def loft(name, rings, materials, strips=None, smooth=True):
    n = len(rings[0])
    faces = [tuple(reversed(range(n)))]
    indices = [0]
    for row in range(len(rings) - 1):
        a = row * n
        b = a + n
        for col in range(n):
            nxt = (col + 1) % n
            faces.append((a + col, a + nxt, b + nxt, b + col))
            indices.append(strips(row, col) if strips else 0)
    faces.append(tuple(range((len(rings) - 1) * n, len(rings) * n)))
    indices.append(0)
    return mesh(name, [p for ring in rings for p in ring], faces, materials, indices, smooth)


def ellipse(span, segments, ring):
    return [ring(math.cos(i * math.tau / segments) * span, math.sin(i * math.tau / segments))
            for i in range(segments)]


def shell(name, stations, mat, segments=12):
    return loft(name, [ellipse(w, segments, lambda x, t: (x, y + h * t, z))
                       for z, w, y, h in stations], [mat])


def tube(name, points, radius, mat, sides=8):
    rings = []
    for i, point in enumerate(map(Vector, points)):
        tangent = (Vector(points[min(i + 1, len(points) - 1)]) - Vector(points[max(i - 1, 0)])).normalized()
        across = tangent.cross(Vector((0, 0, 1) if abs(tangent.z) < .9 else (0, 1, 0))).normalized()
        up = tangent.cross(across)
        rings.append(ellipse(1, sides, lambda c, s: tuple(point + radius * (across * c + up * s))))
    return loft(name, rings, [mat])


def face_patch(name, outline, mat, offset):
    return loft(name, [outline, [(x + offset[0], y + offset[1], z + offset[2]) for x, y, z in outline]], [mat], smooth=False)


def bevel_box(name, center, size, mat, bevel, segments=2):
    bpy.ops.mesh.primitive_cube_add(size=1, location=xyz(center))
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = (size[0], size[2], size[1])
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(mat)
    mod = obj.modifiers.new("Edge highlights", "BEVEL")
    mod.width, mod.segments = bevel, segments
    bpy.ops.object.modifier_apply(modifier=mod.name)
    mod = obj.modifiers.new("Panel normals", "WEIGHTED_NORMAL")
    bpy.ops.object.modifier_apply(modifier=mod.name)
    return obj


def join(name, objects, pivot=(0, 0, 0)):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.join()
    obj = bpy.context.object
    obj.name = obj.data.name = name
    bpy.context.scene.cursor.location = xyz(pivot)
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    return obj


def parent(obj, node):
    obj.parent = node
    obj.location -= node.location


def cad_rotor(folder, name, radius, height, holes):
    """Disk profile and through-holes are booleans in CAD, tessellated in millimeters."""
    def cylinder(**params):
        return {"command": "solid.cylinder", "params": {"axis": "X", **params}}

    def bore(y, z, r):
        return cylinder(base=[-1, y, z], radius=r, height=height + 2, operation="cut", targets=[name])

    commands = [cylinder(base=[0, 0, 0], radius=radius, height=height, body_name=name), bore(0, 0, radius * .36)]
    for i in range(holes):
        theta = math.tau * i / holes
        commands.append(bore(round(radius * .78 * math.cos(theta), 5), round(radius * .78 * math.sin(theta), 5), 5))
    recipe = folder / f"{name}.json"
    export = folder / f"{name}.obj"
    recipe.write_text(json.dumps({"commands": commands}), encoding="utf-8")
    subprocess.run([str(SOLIDCRAFT), "run", str(recipe), "--out", str(export), "--chord", "2.5", "--quiet"], check=True)
    points, faces = [], []
    for line in export.read_text(encoding="utf-8").splitlines():
        kind, *args = line.split() or [""]
        if kind == "v":
            points.append(tuple(float(x) / 1000 for x in args[:3]))
        elif kind == "f":
            faces.append(tuple(int(x.split("/")[0]) - 1 for x in args))
    bm = bmesh.new()
    verts = [bm.verts.new(p) for p in points]
    for face in faces:
        bm.faces.new([verts[i] for i in face])
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=.00001)
    bmesh.ops.dissolve_limit(bm, angle_limit=.19, verts=list(bm.verts), edges=list(bm.edges))
    bm.verts.index_update()
    points = [tuple(v.co) for v in bm.verts]
    faces = [tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    assert points and faces
    assert math.isclose(max(v[1] for v in points) - min(v[1] for v in points), 2 * radius / 1000, abs_tol=.004)
    assert math.isclose(max(v[0] for v in points) - min(v[0] for v in points), height / 1000, abs_tol=.00001)
    print(name, "CAD rotor faces:", len(faces), flush=True)
    return points, faces


def annulus(name, rings, mat):
    obj = loft(name, rings + rings[:1], [mat])
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if len(f.verts) == len(rings[0])], context="FACES_ONLY")
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=.00001)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(obj.data)
    bm.free()
    return obj


def wheel(name, center, r, width, side, trim, alloy, rotor, spokes):
    x, y, z = center
    rings = [ellipse(r * t, 32, lambda c, s: (x + width * a, y + c, z + r * t * s))
             for a, t in [(-.50, .72), (-.50, .89), (-.42, .96), (-.25, 1), (.25, 1), (.42, .96), (.50, .89), (.50, .72)]]
    pieces = [annulus("Tire", rings, trim)]
    for direction in (side,) if side else (-1, 1):
        outer = x + direction * width * .48
        rings = [ellipse(r * rad, 24, lambda c, s: (outer + direction * dx, y + c, z + r * rad * s))
                 for dx, rad in [(-.004, .73), (.004, .73), (.005, .66), (-.010, .64)]]
        pieces.append(annulus("Rim lip", rings, alloy))
        vertices, faces = rotor
        rotor_x = outer - direction * width * .19
        pieces.append(mesh("SolidCraft rotor", [(rotor_x + direction * a, y + b, z + c) for a, b, c in vertices], faces, [alloy]))
        for i in range(spokes):
            a = i * math.tau / spokes
            outline = [(outer, y + r * t * math.cos(a + dt), z + r * t * math.sin(a + dt))
                       for t, dt in [(.14, -.28), (.30, -.07), (.68, -.15), (.70, -.04), (.38, .14), (.14, .28)]]
            pieces.append(face_patch("Swept spoke", outline, alloy, (-direction * .012, 0, 0)))
        pieces.append(tube("Axle hub", [(outer - direction * .022, y, z), (outer + direction * .007, y, z)], r * .19, alloy, 12))
    return join(name, pieces, center)


def ribbon(name, path, height, mat, depth=.007):
    return loft(name, [[(x, y - height / 2, z - depth), (x, y - height / 2, z),
                        (x, y + height / 2, z), (x, y + height / 2, z - depth)]
                       for x, y, z in path], [mat], smooth=False)


def scooter(rotor):
    paint = material("Scooter_Paint", "eaf0f5", .32, .11)
    trim = material("Scooter_Graphite", "30343b", .49)
    alloy = material("Scooter_Alloy", "aab8c1", .29, .22)
    cyan = material("EV_Cyan", "35c2e8", .32)
    glass = material("Glass", "4c6f85", .16, .08)
    head = material("Projector_LED", "e4faff", .23, emission=4.5)
    tail = material("Tail_LED", "fd202b", .25, emission=4)
    body = [
        shell("Battery tray", [(-.66, .15, .22, .067), (-.49, .22, .21, .095), (-.26, .235, .19, .08),
                               (.18, .235, .18, .074), (.36, .205, .22, .11), (.50, .15, .30, .10)], paint),
        shell("Step-through floor", [(-.53, .15, .30, .060), (-.34, .215, .263, .046),
                                     (.20, .222, .253, .026), (.31, .195, .31, .061), (.41, .15, .40, .035)], trim),
        shell("Battery riser under seat", [(-.77, .105, .548, .037), (-.59, .161, .49, .116), (-.46, .174, .447, .158),
                                          (-.35, .154, .463, .178), (-.24, .124, .516, .16), (-.115, .102, .601, .091),
                                          (-.057, .073, .647, .044)], trim),
        shell("Rear cowling", [(-.96, .14, .60, .058), (-.87, .22, .60, .095), (-.70, .26, .58, .136),
                               (-.50, .255, .55, .154), (-.33, .217, .545, .136), (-.19, .145, .52, .105),
                               (-.10, .075, .50, .07)], paint),
        shell("Saddle", [(-.88, .122, .735, .026), (-.77, .168, .751, .04), (-.59, .176, .742, .042),
                         (-.37, .147, .723, .055), (-.20, .14, .719, .053), (-.09, .109, .706, .045),
                         (-.035, .064, .68, .016)], trim),
        bevel_box("Rear mudguard", (0, .384, -.917), (.16, .19, .115), trim, .028),
        ribbon("Wraparound red tail", [(-.195, .642, -.884), (-.158, .659, -.943), (-.104, .654, -.973),
                                      (0, .643, -.995), (.104, .654, -.973), (.158, .659, -.943), (.195, .642, -.884)], .024, tail, -.012),
    ]
    for side in (-1, 1):
        body.extend([
            tube("Passenger grab rail", [(side * .168, .736, -.57), (side * .193, .786, -.74),
                                         (side * .147, .781, -.882)], .014, trim),
            tube("Blue floor sill", [(side * .185, .31, .34), (side * .218, .262, .17), (side * .225, .26, -.19),
                                     (side * .204, .30, -.43), (side * .166, .39, -.42)], .008, cyan),
            tube("Cowling accent", [(side * .185, .426, -.56), (side * .23, .48, -.49),
                                      (side * .234, .535, -.38), (side * .216, .574, -.33)], .007, cyan),
            tube("Swingarm", [(side * .145, .312, -.38), (side * .13, .285, -.71)], .032, trim),
            tube("Rear damper", [(side * .103, .35, -.73), (side * .118, .55, -.58)], .019, trim),
        ])
    body.append(loft("Leg shield", [ellipse(w, 16, lambda x, t: (x, y, z + d * t)) for y, z, w, d in
                                   [(.28, .35, .17, .055), (.39, .46, .22, .104), (.52, .53, .233, .145),
                                    (.64, .545, .233, .167), (.77, .485, .205, .143), (.88, .422, .16, .124),
                                    (.94, .382, .109, .082)]], [paint, trim],
                     lambda row, col: int(col >= 8)))
    body.append(bevel_box("Projector surround", (0, .692, .677), (.104, .19, .042), trim, .020))
    steer = [
        shell("Handlebar cowl", [(.185, .095, .992, .048), (.23, .167, .996, .058), (.32, .195, .990, .068),
                                 (.397, .126, .99, .066), (.449, .077, .983, .038)], paint),
        bevel_box("LCD bezel", (0, 1.041, .235), (.145, .052, .080), trim, .014),
        bevel_box("LCD glass", (0, 1.070, .234), (.121, .009, .059), glass, .004),
        decal("LCD digits", [(-.052, 1.075, .210), (.052, 1.075, .210),
                             (.052, 1.075, .258), (-.052, 1.075, .258)],
              display_texture("Dashboard_026", "026", "273948", "b9edfe", .4)),
        tube("Upper yoke", [(-.115, .955, .37), (.115, .955, .37)], .035, trim),
    ]
    for side in (-1, 1):
        steer.extend([
            tube("Grip", [(side * .144, .999, .295), (side * .253, 1.052, .245), (side * .339, 1.076, .212)], .014, trim),
            tube("Brake lever", [(side * .21, 1.04, .272), (side * .268, 1.042, .298), (side * .319, 1.048, .277)], .006, trim),
            tube("Mirror stalk", [(side * .134, 1.022, .338), (side * .19, 1.101, .307), (side * .278, 1.117, .240)], .008, trim),
            shell("Elliptic mirror case", [(.207, .054, 1.124, .021), (.216, .064, 1.125, .025),
                                           (.226, .061, 1.125, .024), (.239, .032, 1.126, .015)], trim, 12),
            shell("Elliptic mirror face", [(.204, .046, 1.124, .017), (.207, .053, 1.124, .019),
                                           (.212, .053, 1.124, .019)], glass, 12),
            tube("Telescopic fork", [(side * .085, .285, .663), (side * .089, .55, .543),
                                     (side * .073, .859, .411)], .020, trim, 12),
        ])
        for mirror in steer[-3:-1]:
            mirror.location.x = side * .276
    fender = []
    for i in range(15):
        t = math.radians(-82 + 159 * i / 14)
        y, z = .285 + .315 * math.cos(t), .663 + .315 * math.sin(t)
        fender.append([(-.073, y, z), (-.056, y + .017 * math.cos(t), z + .017 * math.sin(t)),
                       (.056, y + .017 * math.cos(t), z + .017 * math.sin(t)), (.073, y, z),
                       (.057, y - .004, z), (-.057, y - .004, z)])
    steer.append(loft("Front fender", fender, [paint]))
    # Headlamps sit in the stationary fairing, while only the handlebar and fork turn.
    body.extend([tube("Projector capsule", [(0, y, z - .009), (0, y, z)], .026, head, 12)
                 for y, z in [(.65, .714), (.719, .707)]])
    for side in (-1, 1):
        body.append(ribbon("V-shaped DRL", [(side * .049, .623, .711), (side * .105, .644, .704),
                                          (side * .163, .675, .677), (side * .202, .710, .635)], .014, head))
    steering = join("steer", steer, STEER_PIVOT)
    parent(wheel("wheel_front", (0, .285, .663), .285, .115, 0, trim, alloy, rotor, 8), steering)
    wheel("wheel_rear", (0, .285, -.688), .285, .122, 0, trim, alloy, rotor, 8)
    join("Body", body)


def arch_height(z):
    dz = min(abs(z + 1.40), abs(z - 1.42))
    # Edge clears the tire at rest and during steering.
    return max(.16, .33 + math.sqrt(max(0, .39**2 - dz**2))) if dz < .39 else .16


def car_skin(stations, paint):
    rings = []
    for z, w, y in stations:
        shoulder = math.copysign(min(abs(z), 2.34), z)
        rings.append([(0, .14, z), (w * .78, .14, z), (w * .995, arch_height(z), z), (w, y - .057, shoulder),
                      (w * .91, y, shoulder), (w * .64, y + .021, shoulder), (0, y + .018, shoulder),
                      (-w * .64, y + .021, shoulder), (-w * .91, y, shoulder), (-w, y - .057, shoulder),
                      (-w * .995, arch_height(z), z), (-w * .78, .14, z)])
    return loft("Wheel-arched monocoque", rings, [paint])


def display_texture(name, text, rgb, foreground, emission):
    digits = {
        "0": (7, 5, 5, 5, 7), "2": (7, 1, 7, 4, 7), "3": (7, 1, 7, 1, 7),
        "6": (7, 4, 7, 5, 7), "8": (7, 5, 7, 5, 7), "A": (2, 5, 7, 5, 5),
        "-": (0, 0, 7, 0, 0), ".": (0, 0, 0, 0, 2),
    }
    width, height = max(32, 8 * (len(text) + 1)), 16
    image = bpy.data.images.new(name, width, height, alpha=False)
    pixels = [(*linear(rgb), 1)] * (width * height)
    ink = (*linear(foreground), 1)
    for i, char in enumerate(text):
        for y, mask in enumerate(digits[char]):
            for x in range(3):
                if mask & (4 >> x):
                    dx = width // 2 - len(text) * 4 + i * 8 + x * 2
                    dy = 11 - y * 2
                    for row in (dy, dy - 1):
                        pixels[row * width + dx:row * width + dx + 2] = [ink, ink]
    image.pixels.foreach_set([value for pixel in pixels for value in pixel])
    image.update()
    image.pack()
    mat = material(name, rgb, .34, emission=emission)
    nodes = mat.node_tree
    bitmap = nodes.nodes.new("ShaderNodeTexImage")
    bitmap.image = image
    bitmap.interpolation = "Closest"
    coordinates = nodes.nodes.new("ShaderNodeUVMap")
    coordinates.uv_map = "UVMap"
    nodes.links.new(coordinates.outputs["UV"], bitmap.inputs["Vector"])
    bsdf = nodes.nodes.get("Principled BSDF")
    nodes.links.new(bitmap.outputs["Color"], bsdf.inputs["Base Color"])
    nodes.links.new(bitmap.outputs["Color"], bsdf.inputs["Emission Color"])
    return mat


def decal(name, outline, mat):
    obj = mesh(name, outline, [(0, 1, 2, 3)], [mat])
    uv = obj.data.uv_layers.new(name="UVMap")
    for loop, coordinate in zip(uv.data, [(0, 0), (1, 0), (1, 1), (0, 1)]):
        loop.uv = coordinate
    return obj


def supercar(rotor):
    paint = material("Car_Paint", "eaf0f5", .31, .12)
    trim = material("Carbon_Graphite", "242b34", .42)
    alloy = material("Turbine_Alloy", "687380", .26, .22)
    cyan = material("EV_Cyan", "35c2e8", .32)
    glass = material("Glass", "4c6f85", .16, .08)
    head = material("Matrix_LED", "e4faff", .21, emission=4.7)
    tail = material("Tail_LED", "ff202e", .23, emission=4.7)
    stations = [
        (-2.375, .72, .64), (-2.31, .90, .735), (-2.16, .951, .781),
        (-1.82, .978, .817), (-1.79, .983, .819), (-1.74, .986, .821), (-1.65, .995, .827),
        (-1.53, .995, .833), (-1.40, .995, .837), (-1.27, .995, .834), (-1.15, .979, .805),
        (-1.06, .956, .777), (-1.01, .942, .758), (-.96, .925, .747), (-.81, .858, .735),
        (-.65, .823, .723), (-.38, .824, .726), (-.14, .851, .730), (.17, .877, .739),
        (.48, .918, .754), (.78, .944, .776), (1.00, .973, .797), (1.03, .979, .798),
        (1.08, .987, .809), (1.17, .994, .824), (1.30, .995, .839), (1.42, .995, .838),
        (1.57, .991, .820), (1.68, .985, .787), (1.77, .970, .751), (1.81, .961, .733),
        (1.85, .953, .718), (2.00, .920, .695), (2.17, .861, .656), (2.30, .783, .604),
        (2.375, .63, .542),
    ]
    body = [
        car_skin(stations, paint),
        shell("Carbon underfloor", [(-2.34, .82, .152, .039), (-2.24, .939, .146, .050),
                                    (-1.83, .825, .139, .040), (-.8, .716, .137, .038), (.9, .72, .14, .041),
                                    (1.88, .817, .147, .038), (2.30, .785, .136, .035), (2.375, .67, .136, .027)], trim, 16),
        ribbon("Rear blackout panel", [(-.883, .659, -2.277), (-.787, .648, -2.357), (-.62, .626, -2.372),
                                       (0, .626, -2.375), (.62, .626, -2.372),
                                       (.787, .648, -2.357), (.883, .659, -2.277)], .123, trim, -.003),
        ribbon("Carbon rear diffuser", [(-.845, .225, -2.240), (-.72, .231, -2.354), (-.46, .239, -2.375),
                                        (0, .250, -2.375), (.46, .239, -2.375),
                                        (.72, .231, -2.354), (.845, .225, -2.240)], .173, trim, -.003),
        face_patch("Central front intake", [(-.468, .204, 2.376), (.468, .204, 2.376), (.504, .335, 2.374),
                                            (.36, .371, 2.368), (-.36, .371, 2.368), (-.504, .335, 2.374)],
                   trim, (0, 0, -.006)),
        ribbon("Full-width LED rear lightbar", [(-.883, .697, -2.277), (-.787, .688, -2.356), (-.62, .667, -2.376),
                                                (-.27, .665, -2.378), (0, .665, -2.378), (.27, .665, -2.378),
                                                (.62, .667, -2.376), (.787, .688, -2.356), (.883, .697, -2.277)], .022, tail, -.004),
        shell("Raised aero wing", [(-2.266, .782, .837, .025), (-2.19, .87, .856, .032),
                                   (-2.08, .927, .859, .030), (-1.98, .908, .838, .023), (-1.92, .797, .82, .011)], paint),
        decal("Rear registration", [(.205, .455, -2.378), (-.205, .455, -2.378),
                                    (-.205, .553, -2.378), (.205, .553, -2.378)],
              display_texture("Registration_30A-268.26", "30A-268.26", "f5f9ff", "19283a", .18)),
    ]
    cabin = [(-1.91, .707, .794, .810), (-1.64, .748, .800, .861), (-1.30, .766, .802, .940),
             (-.93, .742, .799, 1.062), (-.57, .713, .797, 1.158), (-.21, .687, .795, 1.213),
             (.08, .675, .793, 1.220), (.35, .672, .793, 1.191), (.58, .680, .792, 1.136),
             (.83, .708, .789, 1.015), (1.06, .714, .785, .893), (1.22, .685, .780, .809)]
    body.append(loft(
        "Wraparound windscreen and dark roof",
        [[(w * x, belt - .027 + (roof - belt + .027) * y, z)
          for x, y in [(-.94, .0), (-1, .0), (-.91, .38), (-.74, .77), (-.55, .94), (-.32, .99), (0, 1),
                       (.32, .99), (.55, .94), (.74, .77), (.91, .38), (1, .0), (.94, .0)]]
         for z, w, belt, roof in cabin],
        [glass, trim], lambda row, col: int((4 <= col <= 7 and 4 <= row <= 7) or col in (0, 11, 12))))
    for side in (-1, 1):
        def panel(name, outline, mat, offset):
            return face_patch(name, [(side * x, y, z) for x, y, z in outline], mat,
                              (side * offset[0], offset[1], offset[2]))

        body.extend([
            panel("Scalloped door intake", [(.942, .65, -.99), (.886, .606, -.65), (.862, .44, -.36),
                                            (.878, .28, -.55), (.931, .33, -.95), (.967, .52, -1.10)], trim, (.012, 0, 0)),
            panel("Door blade", [(.924, .624, -.88), (.872, .57, -.56), (.846, .47, -.30),
                                 (.865, .32, -.50), (.907, .36, -.79)], paint, (.017, 0, .018)),
            tube("Sill accent", [(side * .914, .176, -.99), (side * .843, .168, -.52), (side * .863, .165, .20),
                                (side * .925, .168, .83), (side * .948, .171, .99)], .009, cyan),
            panel("Front brake air inlet", [(.528, .207, 2.365), (.714, .218, 2.333), (.812, .292, 2.277),
                                           (.763, .366, 2.313), (.574, .358, 2.372)], trim, (.006, 0, .004)),
            panel("Swept headlamp bezel", [(.499, .587, 2.365), (.625, .613, 2.329), (.786, .668, 2.214),
                                           (.854, .712, 2.072), (.840, .720, 2.007), (.738, .677, 2.095),
                                           (.636, .637, 2.250)], trim, (.005, .012, .012)),
            ribbon("Headlamp DRL", [(side * .512, .602, 2.369), (side * .636, .628, 2.333),
                                    (side * .764, .667, 2.239), (side * .843, .713, 2.085)], .013, head),
            panel("Hood relief vent", [(.212, .752, 1.84), (.344, .748, 1.84), (.425, .788, 1.58),
                                       (.257, .809, 1.55)], trim, (0, .008, .016)),
            tube("Mirror mount", [(side * .628, .873, .598), (side * .80, .902, .594)], .028, trim),
            bevel_box("Pearl mirror cap", (side * .812, .914, .599), (.178, .062, .101), paint, .024),
            bevel_box("Mirror glass", (side * .812, .910, .546), (.137, .040, .008), glass, .004),
            bevel_box("Wing stanchion", (side * .536, .796, -2.123), (.044, .156, .14), trim, .012),
            panel("Diffuser channel", [(.26, .123, -2.352), (.34, .158, -2.365),
                                        (.40, .311, -2.314), (.33, .326, -2.274)], trim, (.02, 0, .014)),
        ])
        for x, y, z in [(.636, .644, 2.314), (.703, .666, 2.277), (.771, .695, 2.211), (.812, .714, 2.148)]:
            body.append(bevel_box("Matrix optic", (side * x, y, z), (.030, .017, .041), head, .005, 1))
        for x, z in [(.74, -2.266), (.54, -2.33), (.15, -2.355)]:
            body.append(bevel_box("Diffuser strake", (side * x, .178, z + .012), (.024, .120, .069), trim, .008, 1))
    join("Body", body)
    for axle, z in [("f", 1.42), ("r", -1.40)]:
        for label, direction in [("l", 1), ("r", -1)]:
            wheel(f"wheel_{axle}_{label}", (direction * .838, .33, z), .33, .272, direction, trim, alloy, rotor, 8)


def bounds(objects):
    bpy.context.view_layer.update()
    points = [obj.matrix_world @ vert.co for obj in objects for vert in obj.data.vertices]
    return [(min(p[i] for p in points), max(p[i] for p in points)) for i in (0, 2, 1)]


def export(code, names):
    objects = list(bpy.context.scene.objects)
    assert {o.name for o in objects} == set(names)
    x, y, backwards = bounds(objects)
    print(code, "XYZ GLB bounds:", x, y, (-backwards[1], -backwards[0]), flush=True)
    assert abs(y[0]) < .00001
    bpy.ops.object.select_all(action="SELECT")
    path = MODELS / f"{code}.glb"
    bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", use_selection=True,
                             export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
                             export_draco_position_quantization=14, export_draco_normal_quantization=10)
    content = path.read_bytes()
    payload_length, kind = struct.unpack_from("<I4s", content, 12)
    assert kind == b"JSON"
    glb = json.loads(content[20:20 + payload_length])
    primitives = [p for m in glb["meshes"] for p in m["primitives"]]
    triangles = sum(glb["accessors"][p["indices"]]["count"] // 3 for p in primitives)
    print(code, len(content), "bytes", triangles, "triangles", len(primitives), "primitives", flush=True)
    assert "KHR_draco_mesh_compression" in glb["extensionsUsed"]
    assert all(texture.get("texCoord", 0) >= 0 for mat in glb["materials"]
               for group in (mat, mat["pbrMetallicRoughness"])
               for name, texture in group.items() if name.endswith("Texture"))
    assert len(content) <= 180_000 and 5000 <= triangles <= 9500 and len(primitives) <= 15


def render(code, length, center):
    REVIEW.mkdir(parents=True, exist_ok=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 24
    scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = 960, 640
    scene.render.resolution_percentage = 100
    scene.world = bpy.data.worlds.new("Studio sky")
    scene.world.use_nodes = True
    scene.world.node_tree.nodes.get("Background").inputs[0].default_value = (.23, .27, .35, 1)
    scene.world.node_tree.nodes.get("Background").inputs[1].default_value = .42
    bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, 0))
    bpy.context.object.data.materials.append(material("Studio floor", "9d9c97", .73))
    for name, location, scale, energy, tint in [
        ("Key", (-3.2, 5.2, 2.8), 4, 1150, (1, .91, .79)),
        ("Fill", (4, 2.8, 2.2), 3, 570, (.78, .89, 1)),
        ("Rim", (1.8, 4, -3.6), 3.8, 1300, (.88, .94, 1)),
    ]:
        lamp = bpy.data.lights.new(name, "AREA")
        light = bpy.data.objects.new(name, lamp)
        scene.collection.objects.link(light)
        light.location = xyz(location) * length / 3
        light.rotation_euler = (xyz((0, center, 0)) - light.location).to_track_quat("-Z", "Y").to_euler()
        lamp.energy, lamp.size, lamp.color = energy * (length / 3)**2, scale * length / 3, tint
    data = bpy.data.cameras.new("Studio")
    camera = bpy.data.objects.new("Studio", data)
    scene.collection.objects.link(camera)
    scene.camera = camera
    data.type = "ORTHO"
    data.ortho_scale = length * 1.22
    for name, coords in [("front-3q", (1, .47, 1.22)), ("rear-3q", (1.04, .45, -1.2)), ("side-steer-45", (1.4, .31, .14))]:
        camera.location = xyz(coords) * length
        camera.rotation_euler = (xyz((0, center, 0)) - camera.location).to_track_quat("-Z", "Y").to_euler()
        if name == "side-steer-45":
            steering = bpy.data.objects.get("steer")
            if steering:
                steering.rotation_mode = "QUATERNION"
                steering.rotation_quaternion = Quaternion(xyz(STEER_AXIS), math.pi / 4)
            else:
                for wheel_name in ("wheel_f_l", "wheel_f_r"):
                    bpy.data.objects[wheel_name].rotation_euler.z = math.pi / 4
        scene.render.filepath = str(REVIEW / f"{code}-{name}.png")
        bpy.ops.render.render(write_still=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--render", action="store_true")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    with tempfile.TemporaryDirectory(prefix="avoria-ev-") as work:
        folder = Path(work)
        for code, build, rotor_spec, length, center, names in [
            ("scooter_ev", scooter, (100, 6, 8), 1.99, .58, ("Body", "steer", "wheel_front", "wheel_rear")),
            ("supercar_ev", supercar, (173, 12, 10), 4.75, .59, ("Body", "wheel_f_l", "wheel_f_r", "wheel_r_l", "wheel_r_r")),
        ]:
            bpy.ops.wm.read_factory_settings(use_empty=True)
            build(cad_rotor(folder, code, *rotor_spec))
            export(code, names)
            if args.render:
                render(code, length, center)


if __name__ == "__main__":
    main()
