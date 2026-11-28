"""Build Cột mốc Km0 Hà Nội (Ngã tư Đinh Tiên Hoàng – Hàng Khay) GLB PBR in Blender 5.3.

Run: blender -b --factory-startup --python scripts/build-cot-moc-km0.py
Coordinate: 1 unit = 1m, Z-up, centered at (0,0,0), -Y = front (+Z glTF).
"""

import gzip
import math
import os
import runpy
import tempfile
import bpy
import numpy as np
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BLEND_OUT = r"D:\Projects\model_game\hoan-kiem-landmarks\cot_moc_km0.blend"
PREVIEW_OUT = os.path.join(ROOT, "design", "landmarks", "cot_moc_km0_preview.png")
GLB_OUT = os.path.join(ROOT, "apps", "web", "public", "models", "city", "cot_moc_km0.glb")
FONT_PATH = r"C:\Windows\Fonts\arialbd.ttf"

KTT = runpy.run_path(os.path.join(ROOT, "scripts", "build-kem-trang-tien.py"))


def build_cot_moc_km0(col):
    # 2-tier stepped light/dark granite base (2.4m -> 1.85m)
    col.add_box("granite_light", 0, 0, 0.0, 2.45, 2.45, 0.16, bevel=0.03)
    col.add_box("granite_mid", 0, 0, 0.16, 1.90, 1.90, 0.20, bevel=0.03)
    # Main dark polished granite monolith (1.60 x 1.60 x 1.88 m)
    col.add_box("granite_dark", 0, 0, 0.36, 1.60, 1.60, 1.88, bevel=0.04)
    # Molded stepped stone cap
    col.add_box("granite_mid", 0, 0, 2.24, 1.72, 1.72, 0.16, bevel=0.03)
    col.add_box("bronze_gold", 0, 0, 2.40, 1.38, 1.38, 0.05, bevel=0.015)

    # Front (-Y) and rear (+Y) framed bronze plaques
    for sy in (-0.81, 0.81):
        col.add_box("bronze_gold", 0, sy, 0.62, 1.24, 0.06, 1.38, bevel=0.015)
        col.add_box("bronze_dark", 0, sy + (-0.025 if sy < 0 else 0.025), 0.70, 1.08, 0.04, 1.22)
    # Subtle warm perimeter uplight strip at plinth step for ?night=1
    for sx in (-0.92, 0.92):
        col.add_cyl("bronze_dark", sx, -0.96, 0.16, 0.07, 0.06, 0.10, segs=10)
        col.add_cyl("uplight", sx, -0.96, 0.26, 0.05, 0.05, 0.02, segs=10)


def add_km0_text(mat_gold):
    objs = []
    if not os.path.exists(FONT_PATH):
        return objs
    font = bpy.data.fonts.load(FONT_PATH)
    for txt, sz, zp in [("Km 0", 0.36, 1.48), ("HÀ NỘI", 0.22, 1.02)]:
        c = bpy.data.curves.new(name=f"Txt_{txt}", type="FONT")
        c.body, c.font, c.size = txt, font, sz
        c.align_x, c.align_y = "CENTER", "CENTER"
        c.extrude, c.bevel_depth, c.resolution_u = 0.022, 0.004, 4
        o = bpy.data.objects.new(f"Txt_{txt}", c)
        bpy.context.collection.objects.link(o)
        o.location = (0.0, -0.86, zp)
        o.rotation_euler = (math.pi * 0.5, 0.0, 0.0)
        bpy.context.view_layer.objects.active = o
        o.select_set(True)
        bpy.ops.object.convert(target="MESH")
        o.select_set(False)
        o.data.materials.clear()
        o.data.materials.append(mat_gold)
        objs.append(o)
    return objs


def render_km0_preview(out_path):
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x, scene.render.resolution_y = 800, 600
    scene.view_settings.view_transform = "AgX"
    world = bpy.data.worlds.new("PreviewWorld")
    scene.world = world
    nt = world.node_tree
    nt.nodes.clear()
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Color"].default_value = (0.58, 0.67, 0.78, 1.0)
    bg.inputs["Strength"].default_value = 0.85
    out = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])
    sun_d = bpy.data.lights.new("Sun", type="SUN"); sun_d.energy = 2.8
    sun = bpy.data.objects.new("Sun", sun_d); scene.collection.objects.link(sun)
    sun.rotation_euler = (math.radians(48), math.radians(15), math.radians(-35))
    cam_d = bpy.data.cameras.new("Cam"); cam_d.lens = 45.0
    cam = bpy.data.objects.new("Cam", cam_d); scene.collection.objects.link(cam)
    scene.camera = cam

    views = [
        ((3.6, -4.2, 2.4), (0, 0, 1.2)),
        ((0.0, -3.8, 1.4), (0, -0.8, 1.25)),
        ((-3.6, -4.0, 2.2), (0, 0, 1.2)),
        ((3.2, 3.8, 3.2), (0, 0, 1.1)),
    ]
    imgs, tmps = [], []
    for idx, (pos, tgt) in enumerate(views):
        cam.location = pos
        cam.rotation_euler = (Vector(tgt) - Vector(pos)).to_track_quat("-Z", "Y").to_euler()
        fd, tmp = tempfile.mkstemp(suffix=".png", prefix=f"km0_v{idx}_"); os.close(fd); tmps.append(tmp)
        scene.render.filepath = tmp
        bpy.ops.render.render(write_still=True)
        im = bpy.data.images.load(tmp)
        w, h = im.size
        buf = np.empty(w * h * 4, dtype=np.float32); im.pixels.foreach_get(buf)
        imgs.append(buf.reshape((h, w, 4)))
        bpy.data.images.remove(im)
    grid = np.concatenate([np.concatenate([imgs[2], imgs[3]], axis=1), np.concatenate([imgs[0], imgs[1]], axis=1)], axis=0)
    gh, gw, _ = grid.shape
    oi = bpy.data.images.new("Grid", width=gw, height=gh, alpha=True)
    oi.pixels.foreach_set(grid.ravel()); oi.filepath_raw = out_path; oi.file_format = "PNG"; oi.save()
    bpy.data.images.remove(oi)
    for f in tmps:
        if os.path.exists(f): os.remove(f)
    for o in (sun, cam):
        bpy.data.objects.remove(o, do_unlink=True)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    make_pbr_mat = KTT["make_pbr_mat"]
    Collector = KTT["Collector"]
    mats = {
        "granite_light": make_pbr_mat("GraniteLight", (0.64, 0.62, 0.58), 0.72, 0.0, seed=11, size=256),
        "granite_mid":   make_pbr_mat("GraniteMid",   (0.46, 0.44, 0.41), 0.62, 0.0, seed=22, size=256),
        "granite_dark":  make_pbr_mat("GraniteDark",  (0.20, 0.19, 0.19), 0.34, 0.06, seed=33, size=256),
        "bronze_dark":   make_pbr_mat("BronzeDark",   (0.28, 0.22, 0.14), 0.42, 0.78, seed=44, size=256),
        "bronze_gold":   make_pbr_mat("BronzeGold",   (0.84, 0.66, 0.26), 0.26, 0.88, size=0,
                                      emissive_rgb=(0.90, 0.72, 0.30), emissive_strength=0.25),
        "uplight":       make_pbr_mat("Uplight",      (1.0, 0.88, 0.62), 0.2, 0.0, size=0,
                                      emissive_rgb=(1.0, 0.86, 0.54), emissive_strength=1.4),
    }
    col = Collector(mats)
    build_cot_moc_km0(col)
    objs = col.finalize_objects()
    gold_obj = next(o for o in objs if o.name.endswith("_bronze_gold"))
    txts = add_km0_text(mats["bronze_gold"])
    bpy.ops.object.select_all(action="DESELECT")
    gold_obj.select_set(True)
    for t in txts: t.select_set(True)
    bpy.context.view_layer.objects.active = gold_obj
    bpy.ops.object.join()

    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)
    render_km0_preview(PREVIEW_OUT)

    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=GLB_OUT, export_format="GLB", export_yup=True, export_apply=True,
        export_materials="EXPORT", export_image_format="WEBP", export_image_quality=78,
        export_meshopt_compression_enable=True, export_draco_mesh_compression_enable=False,
    )
    tris = sum(len(o.data.loop_triangles) for o in bpy.data.objects if o.type == "MESH" and (o.data.calc_loop_triangles() or True))
    mc = sum(1 for o in bpy.data.objects if o.type == "MESH")
    raw = open(GLB_OUT, "rb").read()
    print(f"DONE cot_moc_km0: meshes={mc} tris={tris} disk={len(raw)/1024:.1f}KB gz={len(gzip.compress(raw,6))/1024:.1f}KB")


if __name__ == "__main__":
    main()
