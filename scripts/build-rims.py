"""Blender 5.3 -b -P scripts/build-rims.py. Unit wheel, outward along +X."""
import bpy
from math import cos, sin, tau
from pathlib import Path

bpy.ops.wm.read_factory_settings(use_empty=True)
verts, faces, shades = [], [], []


def point(x, r, a, offset=0):
    verts.append((x, r*cos(a)-offset*sin(a), r*sin(a)+offset*cos(a)))
    return len(verts)-1


def face(indices, shade):
    faces.append(indices)
    shades.append(shade)


def lathe(profile, n=40):
    last = []
    for x, r, shade in profile:
        ring = [point(x, r, i*tau/n) for i in range(n)]
        if last:
            for i in range(n):
                face([last[i-1], ring[i-1], ring[i], last[i]], shade)
        last = ring


def spoke(a, inner, outer, shade):
    # Bevel along both edges to catch the showroom key light.
    rings = []
    for x, r, width, offset in (inner, outer):
        rings.append([point(x+dx, r, a, offset+width*t)
                      for dx, t in [(-.023,-1), (-.006,-1), (0,-.72),
                                    (0,.72), (-.006,1), (-.023,1)]])
    u, v = rings
    for i in range(6):
        face([u[i-1], v[i-1], v[i], u[i]], shade if i != 0 else .08)
    face(u, shade)
    face(v[::-1], shade)


def finish(name):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.validate()
    mesh.update()
    colors = mesh.color_attributes.new(name="Color", type="BYTE_COLOR", domain="CORNER")
    for polygon, value in zip(mesh.polygons, shades, strict=True):
        for i in polygon.loop_indices:
            colors.data[i].color = (value, value, value, 1)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    verts.clear()
    faces.clear()
    shades.clear()


for style in range(1, 5):
    lathe([(.006,.001,0), (.006,.48,.12), (.006,.59,.028), (.006,.66,.014),
           (.075,.675,.23), (.085,.69,.98), (.082,.725,.78), (-.018,.727,.28)])
    lathe([(.125,.001,0), (.125,.096,.19), (.119,.114,1),
           (.11,.18,.54), (.081,.20,.9), (.005,.20,.26)], 24)
    if style == 1:
        for i in range(5):
            for sign in (-1, 1):
                spoke(tau*i/5, (.106,.15,.036,.042*sign), (.079,.67,.042,.144*sign), .85)
    if style == 2:
        for i in range(12):
            for sign in (-1, 1):
                spoke(tau*i/12, (.094,.16,.021,0), (.074,.62,.024,.26*sign), .92)
    if style == 3:
        lathe([(.16,.001,0), (.154,.16,.95), (.134,.28,.86), (.098,.36,.8),
               (.061,.39,.5), (.06,.44,.94), (.042,.48,.27), (.036,.66,.64)])
        for i in range(14):
            spoke(tau*i/14, (.049,.50,.047,0), (.045,.609,.058,0), .035)
    if style == 4:
        lathe([(.08,.56,0), (.081,.665,.32)], 32)
        for i in range(8):
            spoke(tau*i/8, (.104,.16,.055,0), (.092,.598,.103,0), .36)
        for i in range(20):
            spoke(tau*i/20, (.097,.608,.025,0), (.097,.656,.025,0), 1)
    if style != 3:
        for i in range(5):
            spoke(tau*i/5, (.13,.122,.016,0), (.13,.156,.016,0), .09)
    finish(f"rim{style}")

for i in range(-2, 3):
    spoke(i*.16, (.046,.348,.031,0), (.049,.549 if abs(i)<2 else .51,.048,0), 1)
finish("caliper")
lathe([(-.1,.001,0), (-.1,.82,.006), (0,.84,.035), (.02,.89,.93),
       (.02,.98,1), (0,1,.85), (-5,1,.48)], 24)
finish("exhaust")
target = Path(__file__).resolve().parents[1]/"apps/web/public/models/vehicles/rims.glb"
bpy.ops.export_scene.gltf(filepath=str(target), export_format="GLB",
                          export_vertex_color="ACTIVE", export_all_vertex_colors=True,
                          export_draco_mesh_compression_enable=True, export_materials="NONE", export_texcoords=False)
