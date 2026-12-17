"""Blender 5.3 -b -P scripts/build-hood-view.py -- <finished cars> <output>.

Run after split-car-driver-doors.py (including hatchback) and refine-sport-cars.py.
Append one driver-only scene without re-encoding any original Draco stream.
"""
import json
from math import sin, cos
from pathlib import Path
import struct
import sys

import bmesh
import bpy

# Forward cut, lowest visible fender, mirror inner X, bottom, top, rear and front.
# Blender uses -Y forward. The classic mounts its mirrors on the body.
CUTS = {
    "car_hatchback": (1.09, .75, .85, .919, 1.10, .58, .93),
    "jeep": (.95, .91, .93, 1.16, 1.40, .44, .77),
    "sedan_ev": (1.34, .76, .93, .91, 1.08, .30, .61),
    "fullsize-suv": (1.16, .92, .86, 1.11, 1.35, .43, .74),
    "suv": (.97, 1, .81, 1.21, 1.48, .49, .83),
    "sport": (1.38, .56, .80, .77, .92, .35, .65),
    "supercar": (1.39, .54, .825, .742, .88, .46, .78),
    "coupe": (.64, .70, .80, .90, 1.10, -.21, .12),
    "classic": (.48, .67, .511, .94, 1.08, -.02, .019),
}


# Housing centre in the donor mesh and the two cabin stalks (X, forward, Z).
# Seats use the wheel pivots and family scales in vehicles.tsx.
MIRRORS = {
    "car_hatchback": ((.92, .78, .98), (.92, .27, 1.12)),
    "jeep": ((1, .59, 1.26), (.92, .25, 1.31)),
    "sedan_ev": ((1, .46, .99), (.92, .40, 1)),
    "fullsize-suv": ((.94, .59, 1.22), (.92, .40, 1.21)),
    "suv": ((.93, .69, 1.35), (.92, .45, 1.30)),
    "sport": ((.895, .50, .841), (.94, .40, .79)),
    "supercar": ((.902, .65, .791), (.94, .36, .78)),
    "coupe": ((.86, -.08, 1), (.90, -.23, .93)),
    "classic": ((.55, .01, .99), (.68, .005, 1.047)),
}


def read_glb(path):
    raw = path.read_bytes()
    size = struct.unpack_from("<I", raw, 12)[0]
    return json.loads(raw[20:20+size]), raw[28+size:]


def append_scene(source, part, output):
    doc, binary = read_glb(source)
    extra, data = read_glb(part)
    assert len(doc["scenes"]) == 1 and len(extra["meshes"]) == 1
    names = [m["name"] for m in doc["materials"]]
    mesh = extra["meshes"][0]
    for p in mesh["primitives"]:
        p["material"] = names.index(extra["materials"][p["material"]]["name"])
        p["indices"] += len(doc["accessors"])
        for key in p["attributes"]:
            p["attributes"][key] += len(doc["accessors"])
        draco = p["extensions"]["KHR_draco_mesh_compression"]
        draco["bufferView"] += len(doc["bufferViews"])
    # Only copy geometry. Textures and finishes come from the car.
    for view in extra["bufferViews"]:
        start = view.get("byteOffset", 0)
        view["byteOffset"] = len(binary)
        binary += data[start:start+view["byteLength"]]
        binary += bytes(-len(binary) % 4)
    doc["scenes"].append({"nodes": [len(doc["nodes"])]})
    doc["nodes"].append({"name": "hood_view", "mesh": len(doc["meshes"])})
    doc["meshes"].append(mesh)
    doc["accessors"].extend(extra["accessors"])
    doc["bufferViews"].extend(extra["bufferViews"])
    doc["buffers"][0]["byteLength"] = len(binary)
    header = json.dumps(doc, separators=(",", ":")).encode()
    header += b" " * (-len(header) % 4)
    output.write_bytes(struct.pack("<4sIII4s", b"glTF", 2, 28+len(header)+len(binary),
                                   len(header), b"JSON") + header +
                       struct.pack("<I4s", len(binary), b"BIN\0") + binary)


def clip(obj, planes, cut=None):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.transform(obj.matrix_world)
    for point, normal in planes:
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:]+bm.edges[:]+bm.faces[:],
                               plane_co=point, plane_no=normal, clear_inner=True, dist=1e-5)
    if cut:
        # Keep the outside skin. Fold its cut contour back under the dashboard.
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.z < -.05], context="FACES")
        seam = [e for e in bm.edges if e.is_boundary and
                all(abs(v.co.y + cut) < .0001 for v in e.verts)]
        assert seam
        strip = bmesh.ops.extrude_edge_only(bm, edges=seam)
        for v in strip["geom"]:
            if isinstance(v, bmesh.types.BMVert):
                v.co.y += .42
                v.co.z -= .075
    bm.to_mesh(obj.data)
    bm.free()
    obj.parent = None
    obj.matrix_world.identity()
    obj.select_set(True)


def build(source, output):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(source))
    bpy.ops.object.select_all(action="DESELECT")
    scene = bpy.context.scene
    cut, low, x, bottom, top, rear, front = CUTS[source.stem]
    body = next(o for o in scene.objects if o.name in
                ("Body", "Object_2", "Cube_0", "Wheel_H_Car Color_0", "SUV Body_Body_0"))
    for sign, door in ((1, "door_driver"), (-1, "door_passenger")):
        if source.stem == "classic":
            mirror = body.copy()
            mirror.data = body.data.copy()
            scene.collection.objects.link(mirror)
        else:
            mirror = scene.objects[door]
        clip(mirror, [((sign*x, 0, 0), (sign, 0, 0)), ((0, 0, bottom), (0, 0, 1)),
                      ((0, 0, top), (0, 0, -1)), ((0, -rear, 0), (0, -1, 0)),
                      ((0, -front, 0), (0, 1, 0))])
        assert len(mirror.data.polygons) > 0
        (mx, my, mz), (tx, ty, tz) = MIRRORS[source.stem]
        # Angle the passenger mirror inward to clear the A-pillar.
        setback = {"classic": .045, "car_hatchback": .10}.get(source.stem, .14)
        angle = .16 if sign > 0 else -.55
        for v in mirror.data.vertices:
            dx, dy = v.co.x - sign * mx, v.co.y + my
            v.co.x = sign * tx + dx * cos(angle) - dy * sin(angle)
            v.co.y = -ty + (setback if sign < 0 else 0) + dx * sin(angle) + dy * cos(angle)
            v.co.z += tz - mz
    clip(body, [((0, 0, low), (0, 0, 1)), ((0, -cut, 0), (0, -1, 0))], cut)
    # Bring the cowl under the wipers without stretching the paint atlas.
    shift = {"sedan_ev": .24, "sport": .14, "supercar": .20, "coupe": .13}.get(source.stem, 0)
    for v in body.data.vertices:
        v.co.y += shift
        if source.stem == "classic":
            v.co.z -= .085
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.join()
    part = output.with_suffix(".part.glb")
    bpy.ops.export_scene.gltf(filepath=str(part), use_selection=True, export_image_format="NONE",
        export_vertex_color="ACTIVE", export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6, export_draco_position_quantization=16)
    append_scene(source, part, output)
    part.unlink()


src, dst = [Path(s).resolve() for s in sys.argv[sys.argv.index("--")+1:]]
assert src != dst
dst.mkdir(exist_ok=True, parents=True)
for name in CUTS:
    build(src / f"{name}.glb", dst / f"{name}.glb")
