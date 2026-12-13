"""Run blender --background --factory-startup --python-exit-code 1 --python scripts/build-fishing-models.py."""
import json
import math
import struct
from pathlib import Path

import bpy
from mathutils import Vector

OUT = Path(__file__).resolve().parents[1] / "apps/web/public/models/fishing"
OUT.mkdir(exist_ok=True, parents=True)
# Back, flank, belly, fins, fin rays, markings, iris, pupil, highlight.
SPECIES = {
    "fish_ro_dong": ("314434 71854b d6d896 b17938 ddbd68 263934", .155, .079, "spines", 0),
    "fish_chep": ("96512d e4a43c ffe1a1 b84725 f28334 f9c954", .169, .103, "carp", 2),
    "fish_loc": ("27272b 59463a cab495 332d2a 856044 171a1b", .098, .09, "snake", 0),
    "fish_chach_vang": ("c27014 f9af23 ffe39a df701d ffd95b 99511b", .059, .054, "loach", 3),
    "fish_koi_gam": ("ede7d7 fffaf2 f8deca da542e ffe8ce 21262b", .126, .095, "koi", 2),
    "fish_tra_khong_lo": ("293848 587387 e1e9e7 405362 a7c8d4 22374a", .135, .119, "cat", 2),
    "fish_loc_bong": ("243e41 448987 e3d597 b24a2b ffad58 193a45", .103, .088, "stripe", 0),
}
# Use one palette image for every skinned mesh, including the small details.
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
atlas = bpy.data.images.new("shoal", width=144, height=112, alpha=False)
pixels = []
for row in SPECIES.values():
    colors = (row[0] + " ffb937 111727 ffffff").split()
    line = [v for c in colors for _ in range(16) for v in [*(n/255 for n in bytes.fromhex(c)), 1]]
    pixels.extend(line*16)
atlas.pixels[:] = pixels
atlas.filepath_raw = str(OUT / "shoal.png")
atlas.file_format = "PNG"
atlas.save()
material = bpy.data.materials.new("Lake palette")
material.use_nodes = True
nodes = material.node_tree.nodes
tex = nodes.new("ShaderNodeTexImage")
tex.image = atlas
tex.interpolation = "Closest"
shader = nodes.get("Principled BSDF")
material.node_tree.links.new(tex.outputs[0], shader.inputs["Base Color"])
shader.inputs["Roughness"].default_value = .42


def face(indices, color):
    faces.append(indices)
    swatches.append(color)


def ball(center, axes, color, sides=10):
    start = len(vertices)
    for i in range(7):
        a = math.pi*(i/6-.5)
        for j in range(sides):
            b = math.tau*j/sides
            vertices.append(tuple(p+r*d for p,r,d in zip(center, axes,
                (math.cos(a)*math.cos(b), math.cos(a)*math.sin(b), math.sin(a)))))
            if i:
                n = start+i*sides+j
                m = start+i*sides+(j+1)%sides
                face((n-sides,m-sides,m,n),color)


def fin(anchor, outline, color=3):
    start = len(vertices)
    vertices.extend([anchor, *outline])
    for i in range(len(outline)-1):
        face((start,start+i+1,start+i+2),color if i%3 else 4)


def tube(points, radius, color):
    for i, point in enumerate(points):
        axis = (Vector(points[min(i+1,len(points)-1)])-Vector(points[max(0,i-1)])).normalized()
        u = axis.orthogonal().normalized()
        v = axis.cross(u)
        start = len(vertices)
        for j in range(5):
            angle = math.tau*j/5
            vertices.append(Vector(point)+(u*math.cos(angle)+v*math.sin(angle))*radius*(1-.6*i/len(points)))
            if i:
                n,m = start+j,start+(j+1)%5
                face((n-5,m-5,m,n),color)


def paint(x,z,i,j):
    if kind == "koi":
        if (x-.155)**2+((z-.54)*.14)**2 < .011 or (x+.16)**2+((z-.35)*.17)**2 < .007 or x>.32 and z>.28:
            return 3
        if (x+.01)**2+((z-.34)*.11)**2 < .003 or -.29<x<-.23 and z>.25:
            return 5
    if kind == "stripe" and -.29<x<.21 and abs(z-.2*math.sin(x*24))<.37:
        return 5 if i%5 else 4
    if kind == "spines" and (abs(x+.23)<.022 and abs(z)<.26 or -.22<x<.19 and i%4==0 and z>-.28):
        return 5
    if kind == "snake" and -.26<x<.2 and (i+j)%4==0 and z>-.45:
        return 5
    if z>.59:
        return 0
    if z<-.38:
        return 2
    if kind=="carp" and x<.22 and (i+j)%3==1:
        return 5
    return 1


def model():
    broad = kind in ("cat","snake","stripe")
    fork = kind in ("carp","koi","cat")
    # Stations along the spine. Girth varies independently from the head profile.
    profile = [(-.32,.19,.18),(-.25,.32,.27),(-.12,.67,.65),(.04,1,1),(.18,.91,1),
               (.28,.71,.9),(.35,.53 if broad else .38,.82 if broad else .55),(.41,.23 if broad else .11,.45 if broad else .17)]
    for i in range(33):
        x = -.32+.73*i/32
        a,b = next((a,b) for a,b in zip(profile,profile[1:]) if x <= b[0]+1e-6)
        t = (x-a[0])/(b[0]-a[0])
        h,w = (a[k]*(1-t)+b[k]*t for k in (1,2))
        for j in range(20):
            angle = math.tau*j/20
            z = math.sin(angle)
            vertices.append((x,width*w*math.cos(angle),height*h*z))
            if i:
                n,m = i*20+j,i*20+(j+1)%20
                face((n-20,m-20,m,n),paint(x,math.sin(angle+.157),i,j))
    face(tuple(reversed(range(20))),0)
    face(tuple(range(640,660)),1)
    tail = .135 if fork else .105 if kind=="spines" else .077
    fin((-.29,0,0),[(-.31,0,tail*.21),(-.39,0,tail*.77),(-.52,0,tail),
        (-.49,0,.52*tail),(-.42 if fork else -.54,0,0),(-.49,0,-.52*tail),(-.52,0,-tail),(-.385,0,-tail*.72),(-.31,0,-.21*tail)])
    if kind=="spines":
        for i in range(10):
            x = -.195+i*.039
            z = height*(1-10*(x-.055)**2)
            fin((x,0,z-.03),[(x-.04,0,z), (x-.018,0,z+.056),(x+.025,0,z-.01)])
    elif kind in ("snake","stripe"):
        fin((0,0,height*.7),[(-.29,0,.015),(-.26,0,.08),(-.13,0,.109),(.05,0,.14),(.23,0,.105),(.25,0,.061)])
    else:
        fin((.075,0,height*.8),[(-.17,0,.02),(-.145,0,height*.98),(-.04,0,height*1.24),
            (-.06,0,height*1.66 if kind=="cat" else height*1.39),(.1,0,height*.98)])
    fin((-.09,0,-height*.46),[(-.25,0,-.02),(-.24,0,-height*1.14),(-.1,0,-height*1.03),(-.04,0,-height*.6)])
    for side in (-1,1):
        y = side*width
        fin((.16,y*.83,-height*.14),[(.19,y*.87,-height*.22),(.11,y*1.25,-height*.61),
            (-.035,y*1.53,-height*.98),(.01,y*1.57,-height*.43),(.12,y*1.04,-height*.11)])
        eye = min(.027,height*.205)
        for dy,r,color in [(0,1.17,0),(.27,1,6),(.61,.73,7)]:
            ball((.305,y*.795+side*eye*dy,height*.17),(eye*r,eye*r*.66,eye*r),color)
        ball((.312,y*.795+side*eye*1.09,height*.17+eye*.28),(eye*.22,)*3,8,6)
        tube([(.414,0,-.004),(.398,y*.53,-.009),(.36,y*.69,-.005)],.004,7)
        for n in range(whiskers):
            reach = .24 if kind=="cat" else .072
            tube([(.391,y*.4,-.01),(.425+n*.01,y*.87,-.026),(.402-reach*n*.47,y*(1.26+n*.3),-.03-reach*.5)],.0045,0)


def rig_and_export(name,row):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices,[],faces)
    assert not mesh.validate() and len(mesh.polygons)==len(swatches)
    mesh.materials.append(material)
    uv = mesh.uv_layers.new()
    for poly,c in zip(mesh.polygons,swatches):
        poly.use_smooth = True
        for loop in poly.loop_indices:
            uv.data[loop].uv = ((c+.5)/9,(row+.5)/7)
    obj = bpy.data.objects.new(name,mesh)
    scene.collection.objects.link(obj)
    bpy.ops.object.armature_add(enter_editmode=True)
    arm = bpy.context.object
    root = arm.data.edit_bones[0]
    root.name = "Body"
    root.head,root.tail = (.36,0,0),(-.14,0,0)
    tail = arm.data.edit_bones.new("Tail")
    tail.head,tail.tail,tail.parent = root.tail,(-.51,0,0),root
    bpy.ops.object.mode_set(mode="OBJECT")
    obj.parent = arm
    obj.modifiers.new("Swim","ARMATURE").object = arm
    for bone in ("Body","Tail"):
        group = obj.vertex_groups.new(name=bone)
        for v in mesh.vertices:
            weight = min(1,max(0,(-v.co.x-.045)/.22))
            group.add([v.index],weight if bone=="Tail" else 1-weight,"REPLACE")
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    obj.select_set(True)
    path = OUT / name
    bpy.ops.export_scene.gltf(filepath=str(path)+".gltf",export_format="GLTF_SEPARATE",use_selection=True,
        export_animations=False,export_image_format="AUTO",export_yup=True)
    # Pack geometry only. Each GLB references the same external palette.
    doc = json.loads(path.with_suffix(".gltf").read_text())
    assert len(doc["skins"])==1 and len(doc["meshes"])==1 and doc["images"][0]["uri"]=="shoal.png"
    binary = (OUT / doc["buffers"][0].pop("uri")).read_bytes()
    header = json.dumps(doc,separators=(",",":")).encode()
    header += b" "*(-len(header)%4)
    binary += bytes(-len(binary)%4)
    path.with_suffix(".glb").write_bytes(struct.pack("<4sIII4s",b"glTF",2,28+len(header)+len(binary),len(header),b"JSON")
        + header + struct.pack("<I4s",len(binary),b"BIN\0") + binary)
    for ext in (".gltf",".bin"):
        path.with_suffix(ext).unlink()
    bpy.data.objects.remove(obj,do_unlink=True)
    bpy.data.objects.remove(arm,do_unlink=True)


for row,(name,(_,height,width,kind,whiskers)) in enumerate(SPECIES.items()):
    vertices,faces,swatches = [],[],[]
    model()
    rig_and_export(name,row)
