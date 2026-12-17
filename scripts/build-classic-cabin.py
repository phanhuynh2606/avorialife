"""Blender 5.3 -b --factory-startup -P scripts/build-classic-cabin.py"""
from math import cos, sin, pi
from pathlib import Path

from tempfile import TemporaryDirectory
from subprocess import run
from shutil import which

import bmesh
import bpy
from mathutils import Vector

folder = Path(__file__).resolve().parents[1] / "apps/web/public/models/vehicles"
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(folder / "classic.glb"))
body = bpy.context.scene.objects["Object_2"]
frame = bmesh.new()
frame.from_mesh(body.data)
frame.transform(body.matrix_world)
bmesh.ops.remove_doubles(frame, verts=frame.verts[:], dist=.0005)
# Two isolated windshield halves. Leave the opaque glass triangles behind.
keep = set()
for v in frame.verts:
    if v.co.z > 1.28 and v not in keep:
        stack = [v]
        while stack:
            u = stack.pop()
            keep.add(u)
            stack.extend(e.other_vert(u) for e in u.link_edges if e.other_vert(u) not in keep)
assert len(keep) == 42
bmesh.ops.delete(frame, geom=[v for v in frame.verts if v not in keep], context="VERTS")
bmesh.ops.delete(frame, geom=[f for f in frame.faces if f.calc_area() > .005], context="FACES")
assert len(frame.faces) == 36
# Local X right, Y forward, Z up. Origin is the driverWheel pivot.
for v in frame.verts:
    x, y, z = v.co
    v.co = (.245-x, .16-y, z-.94)
bmesh.ops.reverse_faces(frame, faces=frame.faces[:])
bpy.ops.wm.read_factory_settings(use_empty=True)
parts = {}


def material(name, rgb, rough=.6, metal=0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    shader = m.node_tree.nodes.get("Principled BSDF").inputs
    shader["Base Color"].default_value = (*rgb, 1)
    shader["Roughness"].default_value = rough
    shader["Metallic"].default_value = metal
    return m


chrome = material("nickel", (.56,.49,.34), .24, .65)
wood = material("trim", (.3,.08,.02), .21)
hide = material("leather", (.16,.04,.02))
piping = material("stitch", (.64,.38,.17))
paint = material("paint", (1,1,1))
dark = material("carpet", (.041,.016,.012), .96)
black = material("bakelite", (.017,.009,.006), .25)
cream = material("ivory", (.92,.76,.46), .32)
group = None


def add(mat):
    obj = bpy.context.object
    obj.data.materials.append(mat)
    parts.setdefault(group or mat.name, []).append(obj)
    return obj


def box(mat, pos, size, bevel=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=pos)
    obj = add(mat)
    obj.dimensions = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel:
        mod = obj.modifiers.new("edge", "BEVEL")
        mod.width, mod.segments = bevel, 2
        bpy.ops.object.modifier_apply(modifier=mod.name)


def rod(mat, start, end, r, sides=12):
    a, b = Vector(start), Vector(end)
    bpy.ops.mesh.primitive_cylinder_add(vertices=sides, radius=r, depth=(b-a).length,
        location=(a+b)/2, rotation=(b-a).to_track_quat("Z","Y").to_euler())
    for p in add(mat).data.polygons:
        p.use_smooth = len(p.vertices)==4


def ring(mat, pos, r, thickness, segments=40):
    bpy.ops.mesh.primitive_torus_add(major_radius=r, minor_radius=thickness,
        major_segments=segments, minor_segments=8, location=pos, rotation=(pi/2,0,0))
    for p in add(mat).data.polygons:
        p.use_smooth = True


bpy.ops.mesh.primitive_cube_add()
frame.to_mesh(add(chrome).data)
frame.free()
box(dark, (.245,-.29,-.54), (1.18,1.55,.06))
box(dark, (.245,.31,-.28), (1.15,.21,.56))
box(paint, (.245,.463,.014), (1.15,.41,.119), .03)
box(wood, (.245,.247,-.027), (1.12,.097,.24), .026)
# Fine irregular walnut grain just inside the two nickel rails.
grain = material("walnut", (.241,.062,.017), .21)
verts, faces = [], []
for i in range(29):
    for j in range(49):
        x = -.288 + j*.0222
        z = -.118 + i*.0065 + .002*sin(i*7+j*.3) + .003*sin(j*.45+i*.2)
        k = len(verts)
        verts.extend([(x,.198,z), (x,.198,z+.001*(1+sin(i+j*.6)))])
        if j:
            faces.append((k-2,k,k+1,k-1))
mesh = bpy.data.meshes.new("veneer")
mesh.from_pydata(verts, [], faces)
veneer = bpy.data.objects.new("veneer", mesh)
bpy.context.collection.objects.link(veneer)
veneer.data.materials.append(grain)
parts["walnut"] = [veneer]
for z in (.073,-.126):
    rod(chrome, (-.3,.199,z), (.79,.199,z), .003)
for x, s in [(-.335,1),(.825,-1)]:
    box(hide, (x,-.353,-.232), (.089,1.34,.51), .026)
    box(paint, (x,-.353,.031), (.104,1.34,.055), .013)
    box(wood, (x+s*.038,-.35,-.027), (.034,1.31,.062), .009)
    rod(chrome,(x,-.35,-.121),(x+s*.087,-.35,-.121),.021)
    rod(chrome,(x+s*.087,-.35,-.121),(x+s*.087,-.224,-.093),.011)
    rod(chrome,(x,.16,.033),(x-s*.1,.16,.109),.008)
    for i in range(11):
        y = -.84+i*.095
        rod(piping,(x+s*.045,y,-.09),(x+s*.045,y,-.38),.0016,6)
for i in range(12):
    x = -.234+i*.087
    box(hide,(x,-.464,-.323),(.09,.48,.15),.02)
    box(hide,(x,-.696,-.121),(.09,.118,.524),.023)
rod(piping,(-.27,-.63,.108),(.76,-.63,.108),.004)
rod(chrome,(.245,.12,-.54),(.29,-.08,-.044),.009)
bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=8, radius=.032, location=(.29,-.08,-.044))
for p in add(black).data.polygons:
    p.use_smooth = True
rod(black,(0,0,0),(0,.32,-.175),.028)
for x,r in [(.46,.072),(.337,.035),(.583,.035)]:
    rod(black,(x,.194,0),(x,.203,0),r+.007,40)
    ring(chrome,(x,.19,0),r+.002,.004)
    if x != .46:
        rod(cream,(x,.19,0),(x,.195,0),r,32)
        for i in range(-4,5):
            a = i*.55
            rod(black,(x+.024*sin(a),.189,.024*cos(a)),(x+.03*sin(a),.189,.03*cos(a)),.0016,6)
        rod(black,(x,.187,0),(x+(.018 if x<.46 else -.011),.187,.019),.002)
for x in (.33,.38,.54,.59):
    rod(chrome,(x,.175,-.072),(x,.2,-.072),.009)
    rod(black,(x,.165,-.072),(x,.178,-.072),.015)

group = "steering_wheel"
ring(black,(0,0,0),.194,.013,64)
ring(chrome,(0,-.012,0),.194,.0018,64)
for a in (0,2*pi/3,-2*pi/3):
    for offset in (-.007,0,.007):
        dx,dz = offset*cos(a),offset*sin(a)
        rod(chrome,(dx,0,dz),(dx+.193*sin(a),0,dz-.193*cos(a)),.003,8)
rod(chrome,(0,-.023,0),(0,.025,0),.039,32)
rod(black,(0,-.028,0),(0,-.023,0),.032,32)
ring(chrome,(0,-.028,0),.023,.002)

for name, objects in parts.items():
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    if len(objects)>1:
        bpy.ops.object.join()
    bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    objects[0].name = name
with TemporaryDirectory() as tmp:
    raw = str(Path(tmp) / "classic.glb")
    out = folder / "classic-cabin.glb"
    bpy.ops.export_scene.gltf(filepath=raw, export_texcoords=False)
    run([which("npx"), "-y", "gltfpack@0.25.0", "-i", raw, "-o", str(out), "-kn", "-km", "-cc"], check=True)
    assert out.stat().st_size <= 250000
