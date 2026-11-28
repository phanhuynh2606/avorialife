"""Build Tòa soạn Báo Hà Nội Mới (44 Lê Thái Tổ) GLB PBR in Blender 5.3.

Run: blender -b --factory-startup --python scripts/build-bao-ha-noi-moi.py
Coordinate: 1 unit = 1m, Z-up, centered at (0,0,0), -Y = front (+Z glTF).
"""

import gzip
import math
import os
import runpy
import tempfile
import bpy
import bmesh
import numpy as np
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BLEND_OUT = r"D:\Projects\model_game\hoan-kiem-landmarks\bao_ha_noi_moi.blend"
PREVIEW_OUT = os.path.join(ROOT, "design", "landmarks", "bao_ha_noi_moi_preview.png")
GLB_OUT = os.path.join(ROOT, "apps", "web", "public", "models", "city", "bao_ha_noi_moi.glb")
FONT_PATH = r"C:\Windows\Fonts\arialbd.ttf"

KTT = runpy.run_path(os.path.join(ROOT, "scripts", "build-kem-trang-tien.py"))


def build_bao_ha_noi_moi(col):
    W, D = 14.0, 10.0
    yf = -D * 0.5  # -5.0 front
    H_PLINTH = 0.55
    H_MAIN = 11.4

    # Granite plinth + 3-storey French colonial ochre-yellow block
    col.add_box("granite", 0, 0, 0.0, W + 0.14, D + 0.14, H_PLINTH, bevel=0.02)
    col.add_box("wall_ochre", 0, 0, H_PLINTH, W, D, H_MAIN - H_PLINTH, bevel=0.02)

    # Horizontal cornice stringcourses between floors
    for y_band in (4.15, 7.75, H_MAIN):
        col.add_box("cream_trim", 0, 0, y_band, W + 0.36, D + 0.36, 0.24, bevel=0.02)

    # 4 bays across W = 14 m
    bays = [-4.8, -1.6, 1.6, 4.8]
    # Ground floor: arched colonial doorways & windows (right 3 bays; left bay has iconic newspaper cabinet)
    for i, bx in enumerate(bays):
        col.add_box("cream_trim", bx, yf - 0.05, 0.85, 1.95, 0.14, 2.55, bevel=0.02)
        col.add_box("shop_glow" if i in (1, 2) else "glass_dark", bx, yf - 0.10, 0.95, 1.55, 0.06, 2.30)
        col.add_box("cream_trim", bx, yf - 0.10, 3.35, 1.45, 0.14, 0.25, bevel=0.02)

    # Famous dark-green sidewalk newspaper display cabinet (tủ kính dán báo Hà Nội Mới) on left front!
    cx = -3.4
    col.add_box("green_cabinet", cx, yf - 0.24, 0.0, 4.3, 0.42, 0.85, bevel=0.02)
    col.add_box("green_cabinet", cx, yf - 0.24, 0.85, 4.3, 0.38, 1.75, bevel=0.02)
    col.add_box("green_cabinet", cx, yf - 0.28, 2.58, 4.55, 0.56, 0.18, bevel=0.02)
    # 4 crisp lit newspaper pages behind glass inside the cabinet
    for p in range(4):
        px = cx - 1.42 + p * 0.95
        col.add_box("paper_sheet", px, yf - 0.44, 1.05, 0.78, 0.04, 1.32)
        col.add_box("red_sign", px, yf - 0.465, 2.18, 0.66, 0.02, 0.12)
        for ln in range(5):
            col.add_box("iron_dark", px, yf - 0.465, 1.22 + ln * 0.18, 0.64, 0.015, 0.04)

    # Floors 2 & 3: tall French windows, open green louvered shutters, iron balconies
    for fl, wy in enumerate((4.75, 8.35)):
        for bx in bays:
            col.add_box("cream_trim", bx, yf - 0.05, wy - 0.08, 1.75, 0.14, 2.35, bevel=0.02)
            col.add_box("glass_dark", bx, yf - 0.10, wy, 1.32, 0.06, 2.15)
            col.add_box("cream_trim", bx, yf - 0.12, wy + 2.28, 2.0, 0.20, 0.16, bevel=0.02)
            for s in (-1.0, 1.0):
                col.add_box("green_shutter", bx + s * 0.98, yf - 0.10, wy, 0.54, 0.06, 2.15, bevel=0.01)
            # Iron balcony on floor 2
            if fl == 0:
                col.add_box("cream_trim", bx, yf - 0.34, wy - 0.14, 2.1, 0.54, 0.12, bevel=0.01)
                col.add_box("iron_dark", bx, yf - 0.58, wy + 0.68, 2.1, 0.04, 0.04)
                for k in range(9):
                    col.add_box("iron_dark", bx - 0.96 + k * 0.24, yf - 0.58, wy - 0.02, 0.028, 0.028, 0.72)

    # Side windows so building looks finished from every angle
    for sx in (-W * 0.5, W * 0.5):
        for wy in (4.85, 8.45):
            for by in (-2.5, 0.5, 3.0):
                col.add_box("glass_dark", sx + (0.04 if sx > 0 else -0.04), by, wy, 0.08, 1.15, 1.85)
                col.add_box("cream_trim", sx + (0.05 if sx > 0 else -0.05), by, wy - 0.08, 0.12, 1.35, 0.12)

    # Red editorial signboard on top fascia ("HÀ NỘI MỚI") + terracotta hipped roof
    col.add_box("red_sign", 1.2, yf - 0.14, 10.65, 8.6, 0.16, 0.88, bevel=0.02)
    col.add_box("gold_trim", 1.2, yf - 0.22, 11.50, 8.7, 0.05, 0.06)
    col.add_box("gold_trim", 1.2, yf - 0.22, 10.62, 8.7, 0.05, 0.06)
    for step in range(8):
        t = step / 8.0
        col.add_box("roof_tile", 0, 0, H_MAIN + 0.24 + step * 0.34, (W + 0.6) * (1.0 - t * 0.42), (D + 0.6) * (1.0 - t * 0.68), 0.36)


def add_sign_text(mat_gold):
    objs = []
    if not os.path.exists(FONT_PATH):
        return objs
    font = bpy.data.fonts.load(FONT_PATH)
    c = bpy.data.curves.new(name="Txt_HNM", type="FONT")
    c.body, c.font, c.size = "BÁO HÀ NỘI MỚI", font, 0.50
    c.align_x, c.align_y = "CENTER", "CENTER"
    c.extrude, c.bevel_depth, c.resolution_u = 0.025, 0.004, 3
    o = bpy.data.objects.new("Txt_HNM", c)
    bpy.context.collection.objects.link(o)
    o.location = (1.2, -5.24, 11.08)
    o.rotation_euler = (math.pi * 0.5, 0.0, 0.0)
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.convert(target="MESH")
    o.select_set(False)
    o.data.materials.clear()
    o.data.materials.append(mat_gold)
    objs.append(o)
    return objs


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    make_pbr_mat = KTT["make_pbr_mat"]
    Collector = KTT["Collector"]
    mats = {
        "wall_ochre":    make_pbr_mat("WallOchre",    (0.86, 0.69, 0.32), 0.78, 0.0, seed=11, size=256),
        "cream_trim":    make_pbr_mat("CreamTrim",    (0.94, 0.90, 0.80), 0.72, 0.0, seed=22, size=256),
        "granite":       make_pbr_mat("Granite",      (0.45, 0.43, 0.40), 0.65, 0.0, seed=33, size=256),
        "green_shutter": make_pbr_mat("GreenShutter", (0.16, 0.36, 0.24), 0.60, 0.0, seed=44, size=256),
        "green_cabinet": make_pbr_mat("GreenCabinet", (0.14, 0.42, 0.26), 0.48, 0.0, seed=55, size=256),
        "roof_tile":     make_pbr_mat("RoofTile",     (0.62, 0.26, 0.16), 0.82, 0.0, seed=66, size=256),
        "red_sign":      make_pbr_mat("RedSign",      (0.68, 0.14, 0.14), 0.45, 0.0, size=0),
        "iron_dark":     make_pbr_mat("IronDark",     (0.14, 0.15, 0.16), 0.45, 0.82, size=0),
        "glass_dark":    make_pbr_mat("GlassDark",    (0.14, 0.20, 0.24), 0.16, 0.15, size=0),
        "gold_trim":     make_pbr_mat("GoldTrim",     (0.95, 0.82, 0.36), 0.28, 0.80, size=0,
                                      emissive_rgb=(0.98, 0.84, 0.38), emissive_strength=0.45),
        "paper_sheet":   make_pbr_mat("PaperSheet",   (0.94, 0.92, 0.86), 0.75, 0.0, size=0,
                                      emissive_rgb=(0.95, 0.92, 0.82), emissive_strength=0.45),
        "shop_glow":     make_pbr_mat("ShopGlow",     (0.98, 0.86, 0.62), 0.25, 0.0, size=0,
                                      emissive_rgb=(1.0, 0.86, 0.58), emissive_strength=0.85),
    }
    col = Collector(mats)
    build_bao_ha_noi_moi(col)
    objs = col.finalize_objects()
    gold_obj = next(o for o in objs if o.name.endswith("_gold_trim"))
    txts = add_sign_text(mats["gold_trim"])
    bpy.ops.object.select_all(action="DESELECT")
    gold_obj.select_set(True)
    for t in txts: t.select_set(True)
    bpy.context.view_layer.objects.active = gold_obj
    bpy.ops.object.join()

    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)
    KTT["render_preview"](PREVIEW_OUT)

    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=GLB_OUT, export_format="GLB", export_yup=True, export_apply=True,
        export_materials="EXPORT", export_image_format="WEBP", export_image_quality=78,
        export_meshopt_compression_enable=True, export_draco_mesh_compression_enable=False,
    )
    tris = sum(len(o.data.loop_triangles) for o in bpy.data.objects if o.type == "MESH" and (o.data.calc_loop_triangles() or True))
    mc = sum(1 for o in bpy.data.objects if o.type == "MESH")
    raw = open(GLB_OUT, "rb").read()
    print(f"DONE bao_ha_noi_moi: meshes={mc} tris={tris} disk={len(raw)/1024:.1f}KB gz={len(gzip.compress(raw,6))/1024:.1f}KB")


if __name__ == "__main__":
    main()
