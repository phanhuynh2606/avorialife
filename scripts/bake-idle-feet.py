"""Bake per-avatar idle corrections for grounded ankles and relaxed spine posture."""
import json
import math
from pathlib import Path
import runpy
import struct

import bpy
from mathutils import Quaternion, Vector

io = runpy.run_path(str(Path(__file__).with_name("build-car-transitions.py")))
load_glb, write_glb, import_glb = (io[name] for name in ("load_glb", "write_glb", "import_glb"))
MODELS = io["MODELS"]
FEET = ("mixamorig:LeftFoot", "mixamorig:RightFoot")
SPINE = tuple("mixamorig:" + name for name in ("Spine", "Spine1", "Spine2"))
UP = Vector((0, 1, 0))


def sole_normals(path):
    objects = import_glb(path)
    try:
        mesh = max((o for o in objects if o.type == "MESH"), key=lambda o: len(o.data.vertices))
        world = mesh.matrix_world
        vertices = [world @ v.co for v in mesh.data.vertices]
        height = max(v.z for v in vertices) - min(v.z for v in vertices)
        normals = {}
        for foot in FEET:
            names = {foot.replace(":", ""), foot.replace("Foot", "ToeBase").replace(":", "")}
            groups = {g.index for g in mesh.vertex_groups if g.name.replace(":", "") in names}
            shoe = {v.index for v in mesh.data.vertices if sum(g.weight for g in v.groups if g.group in groups) > 0.9}
            low = min(vertices[i].z for i in shoe)
            # Area-weight the underside of the heel and forefoot. Exclude the curved upper and toe cap.
            normal = Vector((0, 0, 0))
            for p in mesh.data.polygons:
                if not all(i in shoe and vertices[i].z < low + height * .025 for i in p.vertices):
                    continue
                a,b,c = (vertices[i] for i in p.vertices[:3])
                n = (b-a).cross(c-a)
                if n.z < -0.8 * n.length:
                    normal -= n
            assert normal.length > 1e-8, (path, foot)
            normal.normalize()
            normals[foot] = Vector((normal.x, normal.z, -normal.y))
        return normals
    finally:
        for o in objects:
            bpy.data.objects.remove(o, do_unlink=True)


def values(gltf, binary, index, width):
    acc = gltf["accessors"][index]
    view = gltf["bufferViews"][acc["bufferView"]]
    assert acc["componentType"] == 5126 and "byteStride" not in view
    start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    return list(struct.iter_unpack("<" + "f"*width, binary[start:start + 4*width*acc["count"]]))


def quat(xyzw):
    x,y,z,w = xyzw
    return Quaternion((w,x,y,z)).normalized()


def bake():
    lib, binary = load_glb(MODELS / "characters/anims.glb")
    idle = next(a for a in lib["animations"] if a["name"] == "idle")
    tracks = {}
    timeline = None
    for channel in idle["channels"]:
        t = channel["target"]
        if t["path"] != "rotation":
            continue
        sampler = idle["samplers"][channel["sampler"]]
        times = values(lib, binary, sampler["input"], 1)
        if timeline is None:
            timeline = times
        assert times == timeline and sampler.get("interpolation", "LINEAR") == "LINEAR"
        tracks[lib["nodes"][t["node"]]["name"]] = [quat(q) for q in values(lib,binary,sampler["output"],4)]
    out = {"asset":{"version":"2.0"}, "scene":0, "scenes":[{"nodes":list(range(len(FEET + SPINE)))}],
           "nodes":[{"name":name} for name in FEET + SPINE], "animations":[], "bufferViews":[], "accessors":[]}
    payload = bytearray()
    def accessor(rows, kind, **bounds):
        start = len(payload)
        for row in rows:
            payload.extend(struct.pack("<"+"f"*len(row), *row))
        i = len(out["bufferViews"])
        out["bufferViews"].append({"buffer":0,"byteOffset":start,"byteLength":len(payload)-start})
        out["accessors"].append({"bufferView":i,"componentType":5126,"count":len(rows),"type":kind,**bounds})
        return i
    time = accessor(timeline,"SCALAR",min=list(timeline[0]),max=list(timeline[-1]))
    presets = sorted((MODELS/"characters").glob("*_0[12].glb")) + sorted((MODELS/"outfits").glob("*_aodai.glb"))
    for path in presets:
        normals = sole_normals(path)
        nodes = load_glb(path)[0]["nodes"]
        parent = {c:i for i,n in enumerate(nodes) for c in n.get("children",[])}
        def rotation(i,frame):
            n = nodes[i]
            assert "matrix" not in n
            base = quat(n.get("rotation",(0,0,0,1)))
            local = tracks[n["name"]][frame] if frame is not None and n.get("name") in tracks else base
            return rotation(parent[i],frame) @ local if i in parent else local
        anim = {"name":path.stem,"channels":[],"samplers":[]}
        for side,foot in enumerate(FEET):
            i = next(i for i,n in enumerate(nodes) if n.get("name") == foot)
            bind_up = rotation(i,None).inverted() @ normals[foot]
            samples = []
            before = []
            for f in range(len(timeline)):
                q = rotation(i,f)
                normal = q @ bind_up
                before.append(math.degrees(normal.angle(UP)))
                corrected = rotation(parent[i],f).inverted() @ normal.rotation_difference(UP) @ q
                corrected.normalize()
                if samples and corrected.dot(prev) < 0:
                    corrected.negate()
                assert ((rotation(parent[i],f) @ corrected) @ bind_up - UP).length < 1e-4
                samples.append((corrected.x,corrected.y,corrected.z,corrected.w))
                prev = corrected
            print("IDLE SOLE", path.stem, foot, round(max(before),2), "degrees -> level")
            anim["samplers"].append({"input":time,"output":accessor(samples,"VEC4")})
            anim["channels"].append({"sampler":side,"target":{"node":side,"path":"rotation"}})
        if path.stem in ("male_01", "female_01", "male_01_aodai", "female_01_aodai"):
            for index, name in enumerate(SPINE, start=len(FEET)):
                node = next(n for n in nodes if n.get("name") == name)
                rest = quat(node.get("rotation", (0, 0, 0, 1)))
                keys = tracks[name]
                # Offset the resting curve toward this rig's neutral spine.
                # Apply the same offset across frames to preserve breathing.
                neutral = keys[0].slerp(rest, 0.7)
                offset = neutral @ keys[0].inverted()
                samples = []
                for key in keys:
                    q = offset @ key
                    samples.append((q.x, q.y, q.z, q.w))
                anim["samplers"].append({"input": time, "output": accessor(samples, "VEC4")})
                anim["channels"].append({"sampler": index, "target": {"node": index, "path": "rotation"}})
        out["animations"].append(anim)
    assert len(out["animations"]) == 6
    write_glb(MODELS/"characters/idle-feet.glb", out, bytes(payload))


if __name__ == "__main__":
    bake()
