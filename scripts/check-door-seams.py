"""Requires Pillow in system Python. Blender -b --factory-startup --python-exit-code 1 -P scripts/check-door-seams.py [-- model ...]."""
import json
import math
from pathlib import Path
import runpy
import subprocess
import sys
import tempfile

OUT = Path(tempfile.gettempdir()) / "str13-seams"
ROOT = Path(__file__).resolve().parents[1]
PROPOSED = {
    "muscle": ((1.170,.300),(-.850,.300),(-.880,.705),(-.420,1.300),(1.135,.710)),
    "suv": ((.880,.543),(-.050,.543),(-.075,.790),(-.075,1.835),(.575,1.835),(.905,1.270),(.905,.810)),
    "jeep": ((.875,.510),(-.270,.510),(-.480,1.770),(.540,1.770),(.855,1.200)),
    "fullsize-suv": ((.885,.400),(-.200,.400),(-.200,1.200),(-.180,1.650),(.300,1.625),(.415,1.600),
                     (.880,1.220),(.905,1.100),(.935,.885),(.925,.690)),
    "sedan_ev": ((.870,.255),(-.220,.275),(-.285,1.345),(-.080,1.340),(.150,1.295),
                 (.400,1.200),(.620,1.090),(.800,.965),(.860,.900),(.895,.750),(.895,.620)),
    "supercar_ev": ((.905,.165),(-.385,.220),(-.460,.400),(-.540,.675),(-.595,1.095),
                    (-.180,1.145),(.035,1.135),(.250,1.070),(.740,.815),(.865,.640)),
    "coupe": ((.225,.380),(-.610,.420),(-.695,.430),(-.795,.470),(-.880,.550),(-.985,.690),
              (-1.035,.800),(-.985,1.225),(-.760,1.245),(-.420,1.225),
              (-.230,1.180),(.310,.925)),
    "classic": ((.090,.385),(-.010,.365),(-.300,.360),(-.410,.365),(-.460,.385),(-.480,.405),
                (-.545,.590),(-.550,.750),(-.530,.820),(-.100,1.000),(.060,.810),(.160,.660),
                (.200,.555),(.205,.500),(.170,.440)),
}


def annotate(name, left, top, outlines):
    from PIL import Image, ImageDraw

    path = OUT / f"{name}.png"
    with Image.open(OUT / f"{name}-base.png") as base:
        image = base.convert("RGB").resize((base.width * 3, base.height * 3))
    draw = ImageDraw.Draw(image, "RGBA")

    def xy(z, y):
        return round((left - z) * 600) + 1, round((top - y) * 600) + 1

    for x in range(1, image.width, 60):
        draw.line((x, 0, x, image.height), (255, 200, 0, 90))
        draw.text((x, 4), f"{left - (x-1)/600:.1f}", stroke_width=1, stroke_fill="black")
    for y in range(1, image.height, 60):
        draw.line((0, y, image.width, y), (255, 200, 0, 90))
        draw.text((4, y), f"{top - (y-1)/600:.1f}", stroke_width=1, stroke_fill="black")
    image.save(OUT / f"{name}-grid.png")
    for contour in outlines:
        draw.line([xy(*p) for p in contour + contour[:1]], "red", 2)
    proposal = PROPOSED.get(name)
    if proposal:
        for a, b, c in zip(proposal[-1:] + proposal, proposal, proposal[1:] + proposal[:1]):
            assert (b[0]-a[0])*(c[1]-b[1]) <= (b[1]-a[1])*(c[0]-b[0]) + 1e-9, (name, b)
        draw.line([xy(*p) for p in proposal + proposal[:1]], "lime", 2)
    image.save(path)


def material_color(mat):
    import numpy as np

    socket = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"]
    if not socket.links:
        return np.array(socket.default_value[:3]).reshape(1, 1, 3)
    node = socket.links[0].from_node
    if node.type == "MIX":
        node = next(link.from_node for pin in node.inputs for link in pin.links if link.from_node.type == "TEX_IMAGE")
    image = node.image
    w, h = image.size
    pixels = np.empty(w * h * 4, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    return pixels.reshape(h, w, 4)[:, :, :3]


def project(name, names, outlines, revision="a4503832"):
    import bpy
    import numpy as np
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    from mathutils.geometry import barycentric_transform

    bpy.ops.wm.read_factory_settings(use_empty=True)
    with tempfile.TemporaryDirectory() as tmp:
        source = Path(tmp) / f"{name}.glb"
        source.write_bytes(subprocess.check_output(
            ["git", "show", f"{revision}:apps/web/public/models/vehicles/{name}.glb"], cwd=ROOT))
        bpy.ops.import_scene.gltf(filepath=str(source))
    vertices, faces, samples = [], [], []
    for node in names:
        obj = bpy.context.scene.objects[node]
        mesh = obj.data
        colors = [material_color(m) for m in mesh.materials]
        uv = mesh.uv_layers.active
        offset = len(vertices)
        vertices.extend(obj.matrix_world @ v.co for v in mesh.vertices)
        for tri in mesh.loop_triangles:
            faces.append(tuple(offset + i for i in tri.vertices))
            coords = [Vector((*uv.data[i].uv, 0)) if uv else Vector() for i in tri.loops]
            samples.append((colors[tri.material_index], coords))
    tree = BVHTree.FromPolygons(vertices, faces, all_triangles=True)
    zs, ys = zip(*(p for outline in outlines for p in outline))
    left, top = [math.ceil((max(axis) + .25) * 10) / 10 for axis in (zs, ys)]
    w, h = [round((start - min(axis) + .25) * 200) for start, axis in ((left, zs), (top, ys))]
    rgba = np.full((h, w, 4), .12, dtype=np.float32)
    rgba[:, :, 3] = 1
    hits = 0
    for row in range(h):
        for col in range(w):
            # glTF (x, y, z) becomes Blender (x, -z, y).
            point, _, index, _ = tree.ray_cast((3, col / 200 - left, top - row / 200), (-1, 0, 0), 3)
            if index is None:
                continue
            hits += 1
            texture, coords = samples[index]
            u, v, _ = barycentric_transform(point, *(vertices[i] for i in faces[index]), *coords)
            th, tw = texture.shape[:2]
            rgba[h-1-row, col, :3] = texture[int((v % 1)*th), int((u % 1)*tw)]
    assert hits and np.isfinite(rgba).all(), name
    result = bpy.data.images.new(name, width=w, height=h, float_buffer=True)
    result.pixels.foreach_set(rgba.ravel())
    result.filepath_raw = str(OUT / f"{name}-base.png")
    result.file_format = "PNG"
    result.save()
    subprocess.run(["python", __file__, json.dumps([name, left, top, outlines])], check=True)


if __name__ == "__main__":
    if sys.argv[0].endswith(".py"):
        annotate(*json.loads(sys.argv[1]))
    else:
        OUT.mkdir(exist_ok=True)
        split = runpy.run_path(str(ROOT / "scripts/split-car-driver-doors.py"))
        cars = {k: (nodes, [outline]) for k, (nodes, outline, _) in split["DOORS"].items()}
        cars["car_hatchback"] = (("Body", "door_driver"), [
            [(-y, z) for y, z in split["pipeline"][part]] for part in ("LOWER", "UPPER")])
        for model in sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else cars:
            # a4503832 already has a separate driver door on the hatchback.
            if model == "car_hatchback":
                project(model, ("Body",), cars[model][1], "cd9d94eb")
                (OUT / f"{model}.png").replace(OUT / f"{model}-fused.png")
            project(model, *cars[model])

