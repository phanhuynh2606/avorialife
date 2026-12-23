"""Build the caught-fish GLBs from their side-view portraits (fish_*.webp).

Run blender --background --factory-startup --python-exit-code 1 --python scripts/build-fishing-models.py [-- <output folder>].
"""
import json
import math
import struct
import sys
from pathlib import Path

import bpy
import numpy as np

ART = Path(__file__).resolve().parents[1] / "apps/web/public/models/fishing"
OUT = Path(sys.argv[sys.argv.index("--")+1]) if "--" in sys.argv else ART
OUT.mkdir(exist_ok=True, parents=True)
W, H, ZOOM = 320, 180, 3
SCALE = .96/W  # The model spans .96 units; the length in game is set by the catch weight.
# Width to height ratio, then the body outline without fins: portrait pixels (x, back, belly).
SPECIES = {
    "fish_ro_dong": (.56, "55,80,112 70,77,112 85,73,117 100,64,122 130,53,130 160,47,131 200,45,130 220,47,128 240,52,124 262,64,117 285,79,109 298,85,104 306,89,96"),
    "fish_chep": (.62, "45,79,109 60,77,110 80,75,111 100,70,117 130,62,128 160,53,132 185,48,133 210,48,132 240,54,126 265,67,121 285,81,117 300,91,114 313,101,108"),
    "fish_loc": (.9, "42,76,104 60,75,105 85,71,108 120,68,109 160,68,110 200,68,111 225,68,109 250,69,106 275,73,102 292,78,97 305,82,93 313,85,89"),
    "fish_chach_vang": (.92, "40,81,101 60,82,101 80,82,102 110,80,104 145,76,106 190,75,107 230,77,105 260,75,102 275,77,101 290,82,99 300,87,96 306,91,94"),
    "fish_koi_gam": (.68, "50,74,100 70,74,101 90,74,104 110,69,109 130,62,114 160,59,118 190,58,120 215,57,119 240,60,117 262,68,113 285,80,107 300,88,104 312,94,99"),
    "fish_tra_khong_lo": (.78, "45,80,103 60,80,101 80,79,102 105,75,109 130,72,118 160,69,124 190,67,126 215,67,126 240,71,122 262,77,116 285,84,109 300,89,104 313,95,100"),
    "fish_loc_bong": (.9, "42,77,104 60,75,105 85,71,108 120,68,111 160,67,114 200,66,114 228,67,113 250,70,109 275,76,105 295,82,99 308,86,94 316,88,91"),
}


def blur(a, r):
    for axis in (0, 1):
        pad = [(r, r) if i == axis else (0, 0) for i in range(a.ndim)]
        c = np.cumsum(np.pad(a, pad, mode="edge"), axis=axis)
        c = np.concatenate([np.zeros_like(np.take(c, [0], axis)), c], axis)
        n = a.shape[axis]
        a = (np.take(c, range(2*r+1, 2*r+1+n), axis)-np.take(c, range(n), axis))/(2*r+1)
    return a


def enlarge(a, axis):
    """Catmull-Rom enlargement by ZOOM along one axis."""
    n = a.shape[axis]
    p = (np.arange(n*ZOOM)+.5)/ZOOM-.5
    i = np.floor(p).astype(int)
    t = (p-i).reshape([-1 if k == axis else 1 for k in range(a.ndim)])
    s = [np.take(a, np.clip(i+k, 0, n-1), axis) for k in (-1, 0, 1, 2)]
    return .5*(2*s[1]+(s[2]-s[0])*t+(2*s[0]-5*s[1]+4*s[2]-s[3])*t*t+(3*s[1]-s[0]-3*s[2]+s[3])*t**3)


def skin(name):
    source = bpy.data.images.load(str(ART/name)+".webp")
    assert tuple(source.size) == (W, H)
    pixels = np.empty(W*H*4, np.float32)
    source.pixels.foreach_get(pixels)
    pixels = pixels.reshape(H, W, 4).astype(float)
    color, alpha = pixels[..., :3], pixels[..., 3:]
    # Spread fish colors under the transparent area so the cut edge has no dark halo.
    solid = np.where(alpha > .9, 1., 0.)
    fill, weight = color*solid, solid
    for _ in range(6):
        fill, weight = blur(fill, 4), blur(weight, 4)
        fill, weight = np.where(solid > 0, color, fill), np.where(solid > 0, 1., weight)
    color = np.where(solid > 0, color, fill/np.maximum(weight, 1e-6))
    big = enlarge(enlarge(np.concatenate([color, alpha], 2), 0), 1)
    big[..., :3] += (big[..., :3]-blur(big[..., :3], 2))*.8
    grain = np.random.default_rng(7).normal(0, .012, big.shape[:2])
    big[..., :3] += grain[..., None]
    image = bpy.data.images.new(name, W*ZOOM, H*ZOOM, alpha=True)
    image.pixels.foreach_set(np.clip(big, 0, 1).astype(np.float32).ravel())
    image.pack()
    return image


def build(ratio, outline):
    vertices, uvs, faces = [], [], []
    stations = np.array([[float(v) for v in p.split(",")] for p in outline.split()])

    def add(px, py, y, sample=None):
        vertices.append((px*SCALE-.54, y, (H/2-py)*SCALE))
        uvs.append((px/W, 1-(py if sample is None else sample)/H))

    # Fins and tail: one sheet cut out by the portrait's own alpha, dense enough to bend with the tail.
    columns, rows = 32, 6
    for i in range(columns+1):
        for j in range(rows+1):
            px, py = i*W/columns, 14+j*(152/rows)
            add(px, py, .007*math.sin(px/26)*min(1, abs(py-90)/45))
            if i and j:
                n = i*(rows+1)+j
                faces.append((n-rows-2, n-1, n, n-rows-1))
    # Body: elliptical rings that follow the outline, with the portrait projected from both sides.
    xs = np.linspace(stations[0, 0], stations[-1, 0], 37)
    back, belly = (blur(np.interp(xs, stations[:, 0], stations[:, k])[:, None], 1)[:, 0] for k in (1, 2))
    sides, first = 24, len(vertices)
    for i, x in enumerate(xs):
        middle, half = (back[i]+belly[i])/2, (belly[i]-back[i])/2
        along = i/(len(xs)-1)
        girth = half*ratio*SCALE*(.12+.88*math.sin(min(1, along/.55)*math.pi/2))
        for j in range(sides):
            a = math.tau*j/sides
            # Sample a little inside the outline: the rim of the ring faces away from the camera.
            add(x, middle-half*math.sin(a), girth*math.cos(a), middle-half*.93*math.sin(a))
            if i:
                n, m = first+i*sides+j, first+i*sides+(j+1) % sides
                faces.append((n-sides, m-sides, m, n))
    last = first+(len(xs)-1)*sides
    add(xs[-1]+2, (back[-1]+belly[-1])/2, 0)
    for j in range(sides):
        faces.append((last+j, last+(j+1) % sides, len(vertices)-1))
    return vertices, uvs, faces


def export(name, ratio, outline):
    vertices, uvs, faces = build(ratio, outline)
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    assert not mesh.validate()
    layer = mesh.uv_layers.new()
    for loop in mesh.loops:
        layer.data[loop.index].uv = uvs[loop.vertex_index]
    for poly in mesh.polygons:
        poly.use_smooth = True
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes = material.node_tree.nodes
    tex = nodes.new("ShaderNodeTexImage")
    tex.image = skin(name)
    shader = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    material.node_tree.links.new(tex.outputs[0], shader.inputs["Base Color"])
    material.node_tree.links.new(tex.outputs[1], shader.inputs["Alpha"])
    shader.inputs["Roughness"].default_value = .4
    mesh.materials.append(material)
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    bpy.ops.object.armature_add(enter_editmode=True)
    arm = bpy.context.object
    root = arm.data.edit_bones[0]
    root.name = "Body"
    root.head, root.tail = (.36, 0, 0), (-.14, 0, 0)
    tail = arm.data.edit_bones.new("Tail")
    tail.head, tail.tail, tail.parent = root.tail, (-.51, 0, 0), root
    bpy.ops.object.mode_set(mode="OBJECT")
    obj.parent = arm
    obj.modifiers.new("Swim", "ARMATURE").object = arm
    for bone in ("Body", "Tail"):
        group = obj.vertex_groups.new(name=bone)
        for v in mesh.vertices:
            weight = min(1, max(0, (-v.co.x-.045)/.22))
            group.add([v.index], weight if bone == "Tail" else 1-weight, "REPLACE")
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    obj.select_set(True)
    path = OUT/(name+".glb")
    bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", use_selection=True, export_animations=False,
        export_image_format="WEBP", export_image_quality=82, export_yup=True)
    # A cutout needs no transparency sorting; the exporter would mark the material as blended.
    data = path.read_bytes()
    size = struct.unpack_from("<I", data, 12)[0]
    doc = json.loads(data[20:20+size])
    for m in doc["materials"]:
        m.update(alphaMode="MASK", alphaCutoff=.45, doubleSided=True)
    header = json.dumps(doc, separators=(",", ":")).encode()
    header += b" "*(-len(header) % 4)
    rest = data[20+size:]
    path.write_bytes(struct.pack("<4sIII4s", b"glTF", 2, 20+len(header)+len(rest), len(header), b"JSON")+header+rest)
    print(name, sum(len(p.vertices)-2 for p in mesh.polygons), "triangles", path.stat().st_size, "bytes")
    bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.objects.remove(arm, do_unlink=True)


bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
for name, (ratio, outline) in SPECIES.items():
    export(name, ratio, outline)
