"""Build Kem Tràng Tiền (35 Tràng Tiền, Hoàn Kiếm) GLB PBR in Blender 5.3.

Run: blender -b --factory-startup --python scripts/build-kem-trang-tien.py
Coordinate: 1 unit = 1m, Z-up, centered at (0,0,0), -Y = front (+Z glTF).
"""

import gzip
import math
import os
import tempfile
import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BLEND_OUT = r"D:\Projects\model_game\hoan-kiem-landmarks\kem_trang_tien.blend"
PREVIEW_OUT = os.path.join(ROOT, "design", "landmarks", "kem_trang_tien_preview.png")
GLB_OUT = os.path.join(ROOT, "apps", "web", "public", "models", "city", "kem_trang_tien.glb")
FONT_PATH = r"C:\Windows\Fonts\arialbd.ttf"

os.makedirs(os.path.dirname(BLEND_OUT), exist_ok=True)
os.makedirs(os.path.dirname(PREVIEW_OUT), exist_ok=True)
os.makedirs(os.path.dirname(GLB_OUT), exist_ok=True)


def _noise2d(h, w, scale, seed):
    rng = np.random.default_rng(seed)
    gh, gw = max(2, int(h // scale) + 2), max(2, int(w // scale) + 2)
    grid = rng.random((gh, gw), dtype=np.float32)
    ys, xs = np.linspace(0, gh - 2, h, dtype=np.float32), np.linspace(0, gw - 2, w, dtype=np.float32)
    yi, xi = np.floor(ys).astype(np.int32), np.floor(xs).astype(np.int32)
    fy, fx = (ys - yi)[:, None], (xs - xi)[None, :]
    fy, fx = fy * fy * (3 - 2 * fy), fx * fx * (3 - 2 * fx)
    return (grid[yi[:, None], xi[None, :]] * (1 - fx) + grid[yi[:, None], xi[None, :] + 1] * fx) * (1 - fy) + \
           (grid[yi[:, None] + 1, xi[None, :]] * (1 - fx) + grid[yi[:, None] + 1, xi[None, :] + 1] * fx) * fy


def fbm(size, seed, octaves=(16, 8, 4)):
    acc = np.zeros((size, size), dtype=np.float32)
    amp, tot = 1.0, 0.0
    for i, sc in enumerate(octaves):
        acc += _noise2d(size, size, sc, seed + i * 31) * amp
        tot += amp
        amp *= 0.5
    return acc / tot


def pack_image(name, rgba_u8, is_data=False):
    h, w, _ = rgba_u8.shape
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=False, float_buffer=False)
    img.colorspace_settings.name = "Non-Color" if is_data else "sRGB"
    arr = np.ascontiguousarray(rgba_u8[::-1, :, :], dtype=np.float32) / 255.0
    img.pixels.foreach_set(arr.ravel())
    tmp = os.path.join(ROOT, "design", "landmarks", f"_tmp_ktt_{name}.png")
    try:
        img.filepath_raw = tmp
        img.file_format = "PNG"
        img.save()
        img.pack()
        img.colorspace_settings.name = "Non-Color" if is_data else "sRGB"
        assert img.packed_file is not None and len(img.packed_file.data) > 100
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)
    return img


def height_to_normal(h_map, strength=1.8):
    gy, gx = np.gradient(h_map.astype(np.float32))
    nx, ny, nz = -gx * strength, -gy * strength, np.ones_like(gx)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    r = np.clip((nx * inv * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    g = np.clip((ny * inv * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    b = np.clip((nz * inv * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    return np.stack([r, g, b, np.full_like(r, 255)], axis=-1)


def make_pbr_mat(name, base_rgb, roughness, metallic=0.0, seed=1, size=256,
                 var=0.06, normal_str=1.4, emissive_rgb=None, emissive_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    bsdf.inputs["Metallic"].default_value = metallic
    if emissive_rgb and emissive_strength > 0:
        bsdf.inputs["Emission Color"].default_value = (*emissive_rgb, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emissive_strength

    if size > 0:
        n1 = fbm(size, seed, (max(4, size // 8), max(2, size // 16), max(2, size // 32)))
        albedo = np.zeros((size, size, 4), dtype=np.uint8)
        for c in range(3):
            albedo[:, :, c] = np.clip((base_rgb[c] + (n1 - 0.5) * var * 2.0) * 255.0, 0, 255).astype(np.uint8)
        albedo[:, :, 3] = 255
        rough_arr = np.clip((roughness + (n1 - 0.5) * 0.14) * 255.0, 15, 248).astype(np.uint8)
        rough_rgba = np.stack([rough_arr, rough_arr, rough_arr, np.full_like(rough_arr, 255)], axis=-1)
        norm_rgba = height_to_normal(n1, strength=normal_str)

        tex_a = nt.nodes.new("ShaderNodeTexImage"); tex_a.image = pack_image(f"{name}_a", albedo, False)
        nt.links.new(tex_a.outputs["Color"], bsdf.inputs["Base Color"])
        tex_r = nt.nodes.new("ShaderNodeTexImage"); tex_r.image = pack_image(f"{name}_r", rough_rgba, True)
        nt.links.new(tex_r.outputs["Color"], bsdf.inputs["Roughness"])
        tex_n = nt.nodes.new("ShaderNodeTexImage"); tex_n.image = pack_image(f"{name}_n", norm_rgba, True)
        nmap = nt.nodes.new("ShaderNodeNormalMap"); nmap.inputs["Strength"].default_value = 0.5
        nt.links.new(tex_n.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    else:
        bsdf.inputs["Base Color"].default_value = (*base_rgb, 1.0)
        bsdf.inputs["Roughness"].default_value = roughness
    return mat


class Collector:
    def __init__(self, materials):
        self.materials = materials
        self.bms = {k: bmesh.new() for k in materials}

    def add_box(self, key, cx, cy, z0, sx, sy, sz, rot_x=0.0, rot_z=0.0, bevel=0.0):
        bm = self.bms[key]
        mat = (Matrix.Translation((cx, cy, z0 + sz * 0.5))
               @ Matrix.Rotation(rot_z, 4, "Z")
               @ Matrix.Rotation(rot_x, 4, "X")
               @ Matrix.Diagonal((sx, sy, sz, 1.0)))
        res = bmesh.ops.create_cube(bm, size=1.0, matrix=mat)
        if bevel > 0.0:
            verts = set(res["verts"])
            edges = [e for e in bm.edges if e.verts[0] in verts and e.verts[1] in verts]
            bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=1, affect="EDGES", clamp_overlap=True)

    def add_cyl(self, key, cx, cy, z0, r1, r2, h, segs=12, rot_x=0.0):
        bm = self.bms[key]
        mat = Matrix.Translation((cx, cy, z0 + h * 0.5)) @ Matrix.Rotation(rot_x, 4, "X")
        bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=h, matrix=mat)

    def finalize_objects(self):
        objs = []
        for key, bm in self.bms.items():
            if not len(bm.verts):
                bm.free()
                continue
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            uv_layer = bm.loops.layers.uv.verify()
            for f in bm.faces:
                n = f.normal
                ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
                for loop in f.loops:
                    co = loop.vert.co
                    if az >= ax and az >= ay:
                        loop[uv_layer].uv = (co.x * 0.35, co.y * 0.35)
                    elif ax >= ay:
                        loop[uv_layer].uv = (co.y * 0.35, co.z * 0.35)
                    else:
                        loop[uv_layer].uv = (co.x * 0.35, co.z * 0.35)
            mesh = bpy.data.meshes.new(f"KTT_{key}")
            bm.to_mesh(mesh)
            bm.free()
            obj = bpy.data.objects.new(f"KTT_{key}", mesh)
            bpy.context.collection.objects.link(obj)
            obj.data.materials.append(self.materials[key])
            objs.append(obj)
        return objs


def build_kem_trang_tien(col):
    W, D = 12.0, 10.0
    yf = -D * 0.5  # -5.0 front
    H_PLINTH = 0.45
    H_F1 = 4.0
    H_MAIN = 8.1

    # Granite plinth + main 2-storey warm cream-yellow colonial block
    col.add_box("granite", 0, 0, 0.0, W + 0.12, D + 0.12, H_PLINTH, bevel=0.02)
    col.add_box("wall_yellow", 0, 0.0, H_PLINTH, W, D, H_MAIN - H_PLINTH, bevel=0.02)
    # Wide central warm glowing parlor entrance & counter showcase on front (-Y)
    col.add_box("iron_dark", 0, yf - 0.03, H_PLINTH, 5.4, 0.08, 3.15)
    col.add_box("shop_glow", 0, yf - 0.06, H_PLINTH + 0.06, 5.1, 0.05, 2.95)
    col.add_box("cream_trim", 0, yf - 0.10, H_PLINTH, 3.6, 0.12, 0.88, bevel=0.015)
    for mx in (-1.65, 0.0, 1.65):
        col.add_box("iron_dark", mx, yf - 0.09, H_PLINTH + 0.06, 0.07, 0.05, 2.95)
    col.add_box("iron_dark", 0, yf - 0.09, H_PLINTH + 2.35, 5.1, 0.05, 0.07)

    # Side arched shop windows
    for sx in (-4.4, 4.4):
        col.add_box("cream_trim", sx, yf - 0.04, 1.15, 1.85, 0.12, 2.25, bevel=0.02)
        col.add_box("shop_glow", sx, yf - 0.08, 1.25, 1.55, 0.06, 2.0)
        col.add_box("iron_dark", sx, yf - 0.11, 1.25, 0.06, 0.04, 2.0)
        col.add_box("iron_dark", sx, yf - 0.11, 2.25, 1.55, 0.04, 0.06)

    # Central wide portal arch surround + cornice belt
    col.add_box("cream_trim", -2.85, yf - 0.04, H_PLINTH, 0.42, 0.24, H_F1 - H_PLINTH, bevel=0.02)
    col.add_box("cream_trim", 2.85, yf - 0.04, H_PLINTH, 0.42, 0.24, H_F1 - H_PLINTH, bevel=0.02)
    col.add_box("cream_trim", 0, yf - 0.06, H_F1 - 0.45, 6.2, 0.26, 0.45, bevel=0.02)
    col.add_box("cream_trim", 0, 0, H_F1, W + 0.35, D + 0.35, 0.26, bevel=0.02)

    # Iconic green-and-cream striped angled awning overhead (Z = 3.55 - 4.05 m, clear of plaque at Z=2.5m)
    stripes = 12
    sw = (W - 0.6) / stripes
    for i in range(stripes):
        sx = -(W - 0.6) * 0.5 + (i + 0.5) * sw
        key = "green_brand" if i % 2 == 0 else "cream_trim"
        col.add_box(key, sx, yf - 0.85, 3.68, sw - 0.01, 1.75, 0.07, rot_x=0.22)
        col.add_box(key, sx, yf - 1.70, 3.36, sw - 0.01, 0.05, 0.26)
    for sx in (-5.5, -2.8, 2.8, 5.5):
        col.add_box("iron_dark", sx, yf - 0.8, 3.45, 0.05, 1.6, 0.05, rot_x=-0.12)

    # Second floor: 3 tall French colonial windows with green louvered shutters & iron balconies
    for bx in (-3.6, 0.0, 3.6):
        wy = 4.65
        col.add_box("cream_trim", bx, yf - 0.05, wy - 0.08, 1.85, 0.14, 2.45, bevel=0.02)
        col.add_box("glass_dark", bx, yf - 0.10, wy, 1.42, 0.06, 2.22)
        col.add_box("cream_trim", bx, yf - 0.12, wy + 2.38, 2.15, 0.22, 0.18, bevel=0.02)
        # Green louvered shutters open on both sides
        for s in (-1.0, 1.0):
            col.add_box("green_shutter", bx + s * 1.06, yf - 0.10, wy, 0.58, 0.06, 2.22, bevel=0.01)
        # Juliette iron balcony
        col.add_box("cream_trim", bx, yf - 0.34, wy - 0.14, 2.2, 0.56, 0.12, bevel=0.01)
        col.add_box("iron_dark", bx, yf - 0.60, wy + 0.72, 2.2, 0.05, 0.05)
        for k in range(9):
            rx = bx - 1.0 + k * 0.25
            col.add_box("iron_dark", rx, yf - 0.60, wy - 0.02, 0.03, 0.03, 0.76)

    # Vertical pilasters along front & side windows
    for px in (-5.75, -1.8, 1.8, 5.75):
        col.add_box("cream_trim", px, yf - 0.06, H_F1 + 0.26, 0.38, 0.18, H_MAIN - H_F1 - 0.26, bevel=0.01)
    for sx in (-W * 0.5, W * 0.5):
        for by in (-2.5, 0.5, 3.0):
            col.add_box("glass_dark", sx + (0.04 if sx > 0 else -0.04), by, 5.0, 0.08, 1.2, 1.8)
            col.add_box("cream_trim", sx + (0.05 if sx > 0 else -0.05), by, 4.92, 0.12, 1.4, 0.12)

    # Top brand signboard fascia ("KEM TRÀNG TIỀN") + stepped parapet & terracotta hip roof
    col.add_box("cream_trim", 0, 0, H_MAIN, W + 0.4, D + 0.4, 0.28, bevel=0.02)
    col.add_box("wall_yellow", 0, yf + 0.15, H_MAIN + 0.28, W, 0.35, 1.25)
    col.add_box("green_brand", 0, yf - 0.06, H_MAIN + 0.34, W - 0.8, 0.16, 1.05, bevel=0.02)
    col.add_box("gold_trim", 0, yf - 0.15, H_MAIN + 1.38, W - 0.6, 0.06, 0.07)
    col.add_box("gold_trim", 0, yf - 0.15, H_MAIN + 0.31, W - 0.6, 0.06, 0.07)
    # Pitched terracotta roof behind front parapet
    for step in range(6):
        t = step / 6.0
        col.add_box("roof_tile", 0, 0.45, H_MAIN + 0.28 + step * 0.32, (W - 0.4) * (1.0 - t * 0.28), (D - 1.2) * (1.0 - t * 0.52), 0.34)


def add_sign_text(mat_gold):
    objs = []
    if not os.path.exists(FONT_PATH):
        return objs
    font = bpy.data.fonts.load(FONT_PATH)
    for txt, sz, zp in [("KEM TRÀNG TIỀN", 0.68, 9.02), ("SINCE 1958 · 35 TRÀNG TIỀN", 0.24, 8.54)]:
        c = bpy.data.curves.new(name=f"Txt_{txt}", type="FONT")
        c.body, c.font, c.size = txt, font, sz
        c.align_x, c.align_y = "CENTER", "CENTER"
        c.extrude, c.bevel_depth, c.resolution_u = 0.025, 0.004, 3
        o = bpy.data.objects.new(f"Txt_{txt}", c)
        bpy.context.collection.objects.link(o)
        o.location = (0.0, -5.16, zp)
        o.rotation_euler = (math.pi * 0.5, 0.0, 0.0)
        bpy.context.view_layer.objects.active = o
        o.select_set(True)
        bpy.ops.object.convert(target="MESH")
        o.select_set(False)
        o.data.materials.clear()
        o.data.materials.append(mat_gold)
        objs.append(o)
    return objs


def render_preview(out_path):
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x, scene.render.resolution_y = 960, 720
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"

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

    cam_d = bpy.data.cameras.new("Cam"); cam_d.lens = 40.0
    cam = bpy.data.objects.new("Cam", cam_d); scene.collection.objects.link(cam)
    scene.camera = cam

    views = [
        ((14.5, -16.5, 8.5), (0, 0, 4.5)),
        ((0.0, -14.5, 4.8), (0, -4.5, 4.8)),
        ((-14.5, -15.5, 8.0), (0, 0, 4.5)),
        ((13.0, 15.0, 12.5), (0, 0, 4.2)),
    ]
    imgs, tmps = [], []
    for idx, (pos, tgt) in enumerate(views):
        cam.location = pos
        cam.rotation_euler = (Vector(tgt) - Vector(pos)).to_track_quat("-Z", "Y").to_euler()
        fd, tmp = tempfile.mkstemp(suffix=".png", prefix=f"ktt_v{idx}_"); os.close(fd); tmps.append(tmp)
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
    mats = {
        "wall_yellow":   make_pbr_mat("WallYellow",   (0.90, 0.78, 0.48), 0.78, 0.0, seed=11, size=256),
        "cream_trim":    make_pbr_mat("CreamTrim",    (0.94, 0.90, 0.80), 0.72, 0.0, seed=22, size=256),
        "granite":       make_pbr_mat("Granite",      (0.46, 0.44, 0.41), 0.65, 0.0, seed=33, size=256),
        "green_brand":   make_pbr_mat("GreenBrand",   (0.14, 0.44, 0.28), 0.55, 0.0, seed=44, size=256),
        "green_shutter": make_pbr_mat("GreenShutter", (0.18, 0.38, 0.25), 0.62, 0.0, seed=55, size=256),
        "roof_tile":     make_pbr_mat("RoofTile",     (0.58, 0.25, 0.16), 0.82, 0.0, seed=66, size=256),
        "iron_dark":     make_pbr_mat("IronDark",     (0.15, 0.16, 0.17), 0.45, 0.82, size=0),
        "glass_dark":    make_pbr_mat("GlassDark",    (0.14, 0.20, 0.24), 0.16, 0.15, size=0),
        "gold_trim":     make_pbr_mat("GoldTrim",     (0.92, 0.82, 0.48), 0.30, 0.75, size=0,
                                      emissive_rgb=(0.95, 0.84, 0.50), emissive_strength=0.4),
        "shop_glow":     make_pbr_mat("ShopGlow",     (0.98, 0.86, 0.62), 0.25, 0.0, size=0,
                                      emissive_rgb=(1.0, 0.86, 0.58), emissive_strength=0.9),
    }
    col = Collector(mats)
    build_kem_trang_tien(col)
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
    render_preview(PREVIEW_OUT)

    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=GLB_OUT, export_format="GLB", export_yup=True, export_apply=True,
        export_materials="EXPORT", export_image_format="WEBP", export_image_quality=78,
        export_meshopt_compression_enable=True, export_draco_mesh_compression_enable=False,
    )
    tris = sum(len(o.data.loop_triangles) for o in bpy.data.objects if o.type == "MESH" and (o.data.calc_loop_triangles() or True))
    mc = sum(1 for o in bpy.data.objects if o.type == "MESH")
    raw = open(GLB_OUT, "rb").read()
    print(f"DONE kem_trang_tien: meshes={mc} tris={tris} disk={len(raw)/1024:.1f}KB gz={len(gzip.compress(raw,6))/1024:.1f}KB")


if __name__ == "__main__":
    main()
