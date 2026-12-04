"""Build 6 Hanoi Hoan Kiem NPC & service houses as Blender 5.3 PBR GLBs (Meshopt + WebP).

Run: blender -b --factory-startup --python-exit-code 1 --python scripts/build-npc-houses.py
Coordinate: 1 unit = 1 m, Z-up, centered at (0, 0, 0), -Y = front (+Z glTF).
"""

import gzip
import math
import os
import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BLEND_DIR = r"D:\Projects\model_game\hoan-kiem-landmarks"
GLB_DIR = os.path.join(ROOT, "apps", "web", "public", "models", "city")
PREVIEW_OUT = os.path.join(ROOT, "design", "landmarks", "npc_houses_preview.png")
FONT_PATH = r"C:\Windows\Fonts\arialbd.ttf"

os.makedirs(BLEND_DIR, exist_ok=True)
os.makedirs(GLB_DIR, exist_ok=True)
os.makedirs(os.path.dirname(PREVIEW_OUT), exist_ok=True)


def _noise2d(h, w, scale, seed):
    rng = np.random.default_rng(seed)
    gh, gw = max(2, int(h // scale) + 2), max(2, int(w // scale) + 2)
    grid = rng.random((gh, gw), dtype=np.float32)
    ys = np.linspace(0, gh - 2, h, dtype=np.float32)
    xs = np.linspace(0, gw - 2, w, dtype=np.float32)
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
    tmp = os.path.join(ROOT, "design", "landmarks", f"_tmp_npc_{name}.png")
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


def height_to_normal(h_map, strength=1.6):
    gy, gx = np.gradient(h_map.astype(np.float32))
    nx, ny, nz = -gx * strength, -gy * strength, np.ones_like(gx)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    r = np.clip((nx * inv * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    g = np.clip((ny * inv * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    b = np.clip((nz * inv * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    return np.stack([r, g, b, np.full_like(r, 255)], axis=-1)


def make_pbr_mat(name, base_rgb, roughness, metallic=0.0, seed=1, size=256,
                 var=0.06, normal_str=1.2, emissive_rgb=None, emissive_strength=0.0, height_map=None):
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
        n1 = height_map if height_map is not None else fbm(
            size, seed, (max(4, size // 8), max(2, size // 16), max(2, size // 32)))
        albedo = np.zeros((size, size, 4), dtype=np.uint8)
        for c in range(3):
            v = np.clip(base_rgb[c] + (n1 - 0.5) * var * 2.0, 0.0, 1.0)
            albedo[:, :, c] = (v * 255.0).astype(np.uint8)
        albedo[:, :, 3] = 255
        img_col = pack_image(f"{name}_col", albedo, is_data=False)
        tex_col = nt.nodes.new("ShaderNodeTexImage")
        tex_col.image = img_col
        nt.links.new(tex_col.outputs["Color"], bsdf.inputs["Base Color"])

        rough_v = np.clip((roughness + (n1 - 0.5) * 0.14) * 255.0, 10, 250).astype(np.uint8)
        img_r = pack_image(f"{name}_rgh", np.stack([rough_v, rough_v, rough_v, np.full_like(rough_v, 255)], axis=-1), is_data=True)
        tex_r = nt.nodes.new("ShaderNodeTexImage")
        tex_r.image = img_r
        nt.links.new(tex_r.outputs["Color"], bsdf.inputs["Roughness"])

        img_n = pack_image(f"{name}_nrm", height_to_normal(n1, normal_str), is_data=True)
        tex_n = nt.nodes.new("ShaderNodeTexImage")
        tex_n.image = img_n
        nrm = nt.nodes.new("ShaderNodeNormalMap")
        nrm.inputs["Strength"].default_value = 0.45
        nt.links.new(tex_n.outputs["Color"], nrm.inputs["Color"])
        nt.links.new(nrm.outputs["Normal"], bsdf.inputs["Normal"])
    else:
        bsdf.inputs["Base Color"].default_value = (*base_rgb, 1.0)
        bsdf.inputs["Roughness"].default_value = roughness
    return mat


class Builder:
    """Groups geometry by material key so each house exports as <= 12 meshes."""

    def __init__(self, mats):
        self.mats = mats
        self.bms = {k: bmesh.new() for k in mats}

    def box(self, key, cx, cy, cz, sx, sy, sz, rot_x=0.0, rot_z=0.0):
        mat = Matrix.Translation((cx, cy, cz))
        if rot_z:
            mat = mat @ Matrix.Rotation(rot_z, 4, "Z")
        if rot_x:
            mat = mat @ Matrix.Rotation(rot_x, 4, "X")
        mat = mat @ Matrix.Diagonal((sx, sy, sz, 1.0))
        bmesh.ops.create_cube(self.bms[key], size=1.0, matrix=mat)

    def cyl(self, key, cx, cy, cz, r1, r2, h, segs=12, rot_x=0.0):
        mat = Matrix.Translation((cx, cy, cz))
        if rot_x:
            mat = mat @ Matrix.Rotation(rot_x, 4, "X")
        bmesh.ops.create_cone(
            self.bms[key], cap_ends=True, cap_tris=False, segments=segs,
            radius1=r1, radius2=r2, depth=h, matrix=mat,
        )

    def pitched_roof(self, key, cx, cy, z0, sx, sy, h, steps=7):
        for i in range(steps):
            t0 = i / steps
            t1 = (i + 1) / steps
            w = sx * (1.0 - t0 * 0.78)
            d = sy * (1.0 - t0 * 0.25)
            sh = h * (t1 - t0) + 0.02
            self.box(key, cx, cy, z0 + h * (t0 + t1) * 0.5, w, d, sh)

    def gable_roof(self, key, cx, cy, z0, sx, sy, h, steps=8):
        """Pitched roof running front-to-back (ridge along Y) or side-to-side (ridge along X)."""
        for i in range(steps):
            t = i / steps
            d = sy * (1.0 - t * 0.92)
            sh = h / steps + 0.03
            self.box(key, cx, cy, z0 + h * (t + 0.5 / steps), sx, d, sh)

    def awning(self, k1, k2, cx, y_front, z_top, width, depth, stripes=7, drop=0.35):
        sw = width / stripes
        slope = math.atan2(drop, depth)
        for i in range(stripes):
            sx = cx - width * 0.5 + (i + 0.5) * sw
            k = k1 if i % 2 == 0 else k2
            self.box(k, sx, y_front - depth * 0.5, z_top - drop * 0.5, sw * 0.99, depth, 0.05, rot_x=slope)

    def add_text(self, key, text, cx, cy, cz, size=0.36, extrude=0.03):
        font = bpy.data.fonts.load(FONT_PATH, check_existing=True)
        bpy.ops.object.text_add(location=(cx, cy, cz), rotation=(math.pi / 2, 0, 0))
        obj = bpy.context.active_object
        obj.data.body = text
        obj.data.font = font
        obj.data.size = size
        obj.data.align_x = "CENTER"
        obj.data.align_y = "CENTER"
        obj.data.extrude = extrude
        obj.data.resolution_u = 3
        bpy.context.view_layer.update()
        bpy.ops.object.convert(target="MESH")
        mesh_obj = bpy.context.active_object
        mesh_obj.data.transform(mesh_obj.matrix_world)
        self.bms[key].from_mesh(mesh_obj.data)
        bpy.data.objects.remove(mesh_obj, do_unlink=True)

    def finalize(self):
        objs = []
        for k, bm in self.bms.items():
            if len(bm.verts) == 0:
                bm.free()
                continue
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            uv_layer = bm.loops.layers.uv.verify()
            for f in bm.faces:
                n = f.normal
                ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
                for l in f.loops:
                    v = l.vert.co
                    if az >= ax and az >= ay:
                        l[uv_layer].uv = (v.x * 0.35, v.y * 0.35)
                    elif ax >= ay:
                        l[uv_layer].uv = (v.y * 0.35, v.z * 0.35)
                    else:
                        l[uv_layer].uv = (v.x * 0.35, v.z * 0.35)
            mesh = bpy.data.meshes.new(k)
            bm.to_mesh(mesh)
            bm.free()
            obj = bpy.data.objects.new(k, mesh)
            obj.data.materials.append(self.mats[k])
            bpy.context.collection.objects.link(obj)
            objs.append(obj)
        return objs


def base_palette(seed_off=0):
    return {
        "wall": make_pbr_mat("wall", (0.87, 0.77, 0.54), 0.84, seed=10 + seed_off, size=256, var=0.07),
        "trim": make_pbr_mat("trim", (0.94, 0.92, 0.87), 0.72, seed=20 + seed_off, size=256, var=0.04),
        "roof": make_pbr_mat("roof", (0.58, 0.22, 0.14), 0.80, seed=30 + seed_off, size=256, var=0.07, normal_str=1.9),
        "wood": make_pbr_mat("wood", (0.34, 0.21, 0.12), 0.72, seed=40 + seed_off, size=256, var=0.06),
        "green": make_pbr_mat("green", (0.11, 0.36, 0.21), 0.64, seed=50 + seed_off, size=256, var=0.05),
        "red": make_pbr_mat("red", (0.68, 0.12, 0.11), 0.58, seed=60 + seed_off, size=0),
        "iron": make_pbr_mat("iron", (0.14, 0.15, 0.17), 0.42, metallic=0.72, size=0),
        "stone": make_pbr_mat("stone", (0.42, 0.41, 0.39), 0.88, seed=70 + seed_off, size=256, var=0.06),
        "glass": make_pbr_mat("glass", (0.22, 0.33, 0.42), 0.14, metallic=0.15, size=0),
        "gold": make_pbr_mat("gold", (0.95, 0.82, 0.36), 0.35, metallic=0.55, size=0,
                             emissive_rgb=(1.0, 0.82, 0.36), emissive_strength=0.45),
        "lamp": make_pbr_mat("lamp", (1.0, 0.90, 0.65), 0.25, size=0,
                             emissive_rgb=(1.0, 0.78, 0.38), emissive_strength=1.8),
        "accent": make_pbr_mat("accent", (0.18, 0.46, 0.76), 0.45, size=0),
    }


# npc_tra_da_ba_tu đã tách sang scripts/build-tra-da-ba-tu.py (PBR vẽ tay + Cycles AO bake).


def build_tiem_may():
    """2. Tiệm May Áo Dài Chị Lan (4.4 x 6.9 x 9.2 m) — Phố Hàng Gai (lô 3246)."""
    mats = base_palette(200)
    b = Builder(mats)
    W, D = 4.4, 6.9
    yf = -D * 0.5
    # Nền đá & thân nhà ống 2 tầng
    b.box("stone", 0, 0, 0.10, W, D, 0.20)
    b.box("wall", 0, 0.15, 3.85, W - 0.04, D - 0.3, 7.3)
    # Phào phân tầng & mái
    b.box("trim", 0, 0, 3.82, W + 0.08, D + 0.06, 0.18)
    b.box("trim", 0, 0, 7.52, W + 0.12, D + 0.10, 0.22)
    for sx in (-W * 0.5 + 0.16, W * 0.5 - 0.16):
        b.box("trim", sx, yf + 0.08, 3.85, 0.28, 0.22, 7.3)
    # Tầng trệt: tủ kính trưng bày Áo Dài hai bên + cửa gỗ ở giữa
    b.box("wood", 0, yf + 0.16, 1.9, W - 0.5, 0.22, 3.4)
    b.box("glass", -1.25, yf + 0.08, 1.72, 1.15, 0.08, 2.35)
    b.box("glass", 1.25, yf + 0.08, 1.72, 1.15, 0.08, 2.35)
    # Ma-nơ-canh Áo Dài đỏ & vàng phát sáng nhẹ trong tủ kính
    for sx, k in ((-1.25, "red"), (1.25, "gold")):
        b.cyl(k, sx, yf + 0.42, 1.35, 0.22, 0.11, 1.35, segs=10)
        b.cyl("trim", sx, yf + 0.42, 2.18, 0.11, 0.11, 0.22, segs=8)
        b.box("lamp", sx, yf + 0.35, 2.72, 0.85, 0.16, 0.08)
    # Cửa ra vào kính khung gỗ giữa
    b.box("glass", 0, yf + 0.12, 1.55, 1.05, 0.08, 2.55)
    b.box("gold", 0.35, yf + 0.04, 1.35, 0.05, 0.06, 0.28)
    # Mái hiên vải đỏ - kem nhỏ
    b.awning("red", "trim", 0, yf - 0.02, 3.42, W - 0.3, 0.85, stripes=7, drop=0.25)
    # Biển hiệu gỗ đỏ chữ vàng TIỆM MAY CHỊ LAN
    b.box("red", 0, yf - 0.06, 3.92, 3.6, 0.10, 0.62)
    b.box("gold", 0, yf - 0.04, 3.92, 3.74, 0.08, 0.72)
    b.add_text("gold", "TIỆM MAY CHỊ LAN", 0, yf - 0.13, 3.92, size=0.27, extrude=0.025)
    # Tầng 2: 2 cửa chớp xanh + ban công sắt uốn
    for sx in (-1.02, 1.02):
        b.box("glass", sx, yf + 0.04, 5.55, 0.92, 0.10, 1.95)
        b.box("green", sx - 0.60, yf - 0.02, 5.55, 0.28, 0.07, 1.95)
        b.box("green", sx + 0.60, yf - 0.02, 5.55, 0.28, 0.07, 1.95)
        b.box("trim", sx, yf - 0.04, 6.60, 1.48, 0.18, 0.14)
    # Ban công sắt tầng 2
    b.box("trim", 0, yf - 0.32, 4.50, 3.4, 0.66, 0.12)
    b.box("iron", 0, yf - 0.62, 5.38, 3.4, 0.05, 0.06)
    for i in range(11):
        bx = -1.6 + i * 0.32
        b.box("iron", bx, yf - 0.62, 4.94, 0.04, 0.04, 0.84)
    # Mái ngói phố cổ
    b.pitched_roof("roof", 0, 0.15, 7.62, W - 0.2, D - 0.4, 1.55, steps=7)
    return b.finalize(), (8.5, -10.0, 6.5), (0, 0, 4.2)


def build_cho_troi():
    """3. Cổng & Nhà Lồng Chợ Trời Hàng Đào — Bác Ba (6.7 x 5.8 x 7.2 m, lô 1950)."""
    mats = base_palette(300)
    b = Builder(mats)
    W, D = 6.7, 5.8
    yf = -D * 0.5
    # Nền chợ
    b.box("stone", 0, 0, 0.10, W, D, 0.20)
    # Tường hậu & 2 cánh tường bên mở sảnh chợ (cao khít mép mái ngói)
    b.box("wall", 0, D * 0.5 - 0.25, 2.55, W - 0.1, 0.45, 4.72)
    for sx in (-W * 0.5 + 0.25, W * 0.5 - 0.25):
        b.box("wall", sx, 0.1, 2.55, 0.45, D - 0.4, 4.72)
    # 4 cột cổng chợ mặt tiền
    for sx in (-2.85, -1.35, 1.35, 2.85):
        b.box("trim", sx, yf + 0.25, 2.25, 0.36, 0.36, 4.3)
        b.box("stone", sx, yf + 0.25, 0.45, 0.46, 0.46, 0.72)
    # Khung biển đỏ lớn trên cổng chợ
    b.box("red", 0, yf + 0.18, 4.35, 6.2, 0.24, 1.05)
    b.box("gold", 0, yf + 0.20, 4.35, 6.38, 0.18, 1.18)
    b.add_text("gold", "CHỢ TRỜI HÀNG ĐÀO", 0, yf + 0.04, 4.35, size=0.40, extrude=0.03)
    # Mái ngói 2 lớp kiểu nhà lồng chợ
    b.pitched_roof("roof", 0, 0.1, 4.88, W + 0.2, D + 0.2, 1.35, steps=6)
    b.box("trim", 0, 0.1, 6.22, 3.8, 3.2, 0.28)
    b.pitched_roof("roof", 0, 0.1, 6.36, 4.0, 3.4, 0.85, steps=4)
    # Mái bạt sọc đỏ-trắng phía trước
    b.awning("red", "trim", 0, yf + 0.05, 3.55, 5.6, 1.05, stripes=9, drop=0.28)
    # 2 dãy sạp hàng gỗ bên trong sảnh chợ + sọt hàng nhiều màu
    for sx in (-1.95, 1.95):
        b.box("wood", sx, 0.3, 0.58, 1.7, 3.4, 0.86)
        b.box("red", sx - 0.35, -0.4, 1.12, 0.45, 0.55, 0.24)
        b.box("green", sx + 0.32, 0.4, 1.12, 0.48, 0.55, 0.24)
        b.box("gold", sx, 1.2, 1.12, 0.55, 0.45, 0.24)
    # Đèn lồng chợ
    for sx in (-2.0, 0.0, 2.0):
        b.cyl("lamp", sx, yf - 0.35, 3.12, 0.16, 0.16, 0.32, segs=10)
    return b.finalize(), (9.2, -9.8, 5.5), (0, 0, 3.2)


def build_nha_van_hoa():
    """4. Nhà Văn Hóa Hoàn Kiếm — Cô Hòa (5.0 x 13.6 x 9.6 m, lô 915 mặt phố Tràng Thi)."""
    mats = base_palette(400)
    b = Builder(mats)
    W, D = 5.0, 13.6
    yf = -D * 0.5
    # Nền bậc tam cấp
    b.box("stone", 0, 0, 0.16, W, D, 0.32)
    b.box("stone", 0, yf - 0.30, 0.10, 3.2, 0.65, 0.20)
    # Thân nhà 2 tầng vàng Pháp cổ
    b.box("wall", 0, 0.4, 4.0, W - 0.06, D - 0.8, 7.4)
    b.box("trim", 0, 0.4, 4.0, W + 0.08, D - 0.6, 0.20)
    b.box("trim", 0, 0.4, 7.72, W + 0.14, D - 0.5, 0.24)
    # Hiên cột trắng mặt tiền Phố Tràng Thi
    for sx in (-2.1, -0.9, 0.9, 2.1):
        b.cyl("trim", sx, yf + 0.22, 2.15, 0.18, 0.16, 3.7, segs=12)
        b.box("stone", sx, yf + 0.22, 0.45, 0.44, 0.44, 0.35)
    # Cửa chính gỗ kính lớn + bảng tin kính bên cạnh
    b.box("wood", 0, yf + 0.85, 1.65, 1.75, 0.16, 2.75)
    b.box("glass", 0, yf + 0.82, 1.85, 1.35, 0.10, 1.85)
    # Bảng tin cộng đồng sáng đèn
    b.box("trim", -1.55, yf + 0.78, 1.75, 0.95, 0.10, 1.15)
    b.box("lamp", -1.55, yf + 0.74, 1.75, 0.78, 0.06, 0.92)
    # Biển đỏ chữ vàng NHÀ VĂN HÓA + sao vàng
    b.box("red", 0, yf + 0.10, 4.18, 4.4, 0.16, 0.76)
    b.box("gold", 0, yf + 0.12, 4.18, 4.54, 0.12, 0.88)
    b.add_text("gold", "NHÀ VĂN HÓA", 0, yf - 0.02, 4.18, size=0.38, extrude=0.03)
    # Tầng 2: 3 cửa sổ vòm chớp xanh áp sát mặt tường chính (y = yf + 0.8) + cửa sổ dọc hông
    for sx in (-1.45, 0.0, 1.45):
        b.box("glass", sx, yf + 0.78, 5.75, 0.82, 0.10, 1.85)
        b.box("green", sx - 0.50, yf + 0.73, 5.75, 0.20, 0.06, 1.85)
        b.box("green", sx + 0.50, yf + 0.73, 5.75, 0.20, 0.06, 1.85)
    for sy in (-3.2, -0.4, 2.4, 5.0):
        for side in (-1, 1):
            b.box("glass", side * (W * 0.5 - 0.02), sy, 2.05, 0.08, 1.1, 1.65)
            b.box("glass", side * (W * 0.5 - 0.02), sy, 5.75, 0.08, 1.1, 1.65)
    # Đèn tường ấm
    for sx in (-2.1, 2.1):
        b.cyl("lamp", sx, yf + 0.02, 2.85, 0.11, 0.11, 0.24, segs=8)
    # Mái ngói đỏ
    b.pitched_roof("roof", 0, 0.4, 7.84, W + 0.1, D - 0.6, 1.72, steps=8)
    return b.finalize(), (11.5, -13.5, 7.2), (0, 0, 4.2)


def build_van_phong_phuong():
    """5. Văn Phòng Phường Hàng Trống (6.0 x 6.4 x 9.2 m, lô 1400 mặt phố Nhà Chung)."""
    mats = base_palette(500)
    b = Builder(mats)
    W, D = 6.0, 6.4
    yf = -D * 0.5
    b.box("stone", 0, 0, 0.16, W, D, 0.32)
    b.box("wall", 0, 0.15, 3.9, W - 0.06, D - 0.3, 7.2)
    b.box("trim", 0, 0.15, 3.92, W + 0.08, D - 0.1, 0.18)
    b.box("trim", 0, 0.15, 7.52, W + 0.14, D, 0.22)
    # Pilasters
    for sx in (-2.75, -1.05, 1.05, 2.75):
        b.box("trim", sx, yf + 0.06, 3.9, 0.28, 0.22, 7.2)
    # Cửa gỗ lớn + cửa sổ 2 bên
    b.box("wood", 0, yf + 0.10, 1.68, 1.65, 0.16, 2.75)
    b.box("glass", 0, yf + 0.06, 1.92, 1.25, 0.10, 1.75)
    for sx in (-1.92, 1.92):
        b.box("glass", sx, yf + 0.06, 1.95, 1.05, 0.10, 1.55)
        b.box("green", sx - 0.62, yf + 0.01, 1.95, 0.22, 0.06, 1.55)
        b.box("green", sx + 0.62, yf + 0.01, 1.95, 0.22, 0.06, 1.55)
    # Tầng 2 cửa chớp xanh + ban công chính giữa
    for sx in (-1.92, 0.0, 1.92):
        b.box("glass", sx, yf + 0.06, 5.62, 1.05, 0.10, 1.85)
        b.box("green", sx - 0.62, yf + 0.01, 5.62, 0.22, 0.06, 1.85)
        b.box("green", sx + 0.62, yf + 0.01, 5.62, 0.22, 0.06, 1.85)
    # Biển UBND / VĂN PHÒNG PHƯỜNG
    b.box("red", 0, yf - 0.05, 3.98, 4.9, 0.12, 0.68)
    b.box("gold", 0, yf - 0.03, 3.98, 5.04, 0.08, 0.78)
    b.add_text("gold", "VĂN PHÒNG PHƯỜNG", 0, yf - 0.13, 3.98, size=0.31, extrude=0.025)
    # Cột cờ đỏ sao vàng gắn mặt tiền tầng 2
    b.cyl("iron", 0, yf - 0.45, 7.65, 0.03, 0.03, 2.2, segs=8, rot_x=0.45)
    b.box("red", 0, yf - 0.95, 8.25, 0.06, 1.1, 0.72)
    b.box("gold", 0, yf - 0.95, 8.25, 0.09, 0.22, 0.22)
    # 2 đèn tường ấm
    for sx in (-1.05, 1.05):
        b.cyl("lamp", sx, yf - 0.08, 2.65, 0.11, 0.11, 0.24, segs=8)
    b.pitched_roof("roof", 0, 0.15, 7.64, W + 0.1, D - 0.1, 1.55, steps=7)
    return b.finalize(), (9.5, -10.5, 6.5), (0, 0, 4.2)


def build_quan_an_vat():
    """6. Quán Ăn Vặt Dì Út (5.4 x 3.0 x 4.0 m) — tựa tường gần Hàng Khay / Bà Triệu."""
    mats = base_palette(600)
    mats["orange"] = make_pbr_mat("orange", (0.86, 0.42, 0.14), 0.56, seed=610, size=0)
    b = Builder(mats)
    # Nền lát gạch
    b.box("stone", 0, 0, 0.06, 5.4, 3.0, 0.12)
    # Ki-ốt phía sau (y = +0.1 .. +1.5)
    b.box("wall", 0, 0.85, 1.48, 5.2, 1.35, 2.72)
    b.box("trim", 0, 0.85, 2.90, 5.36, 1.48, 0.14)
    # Quầy gỗ + tủ kính bày xiên nướng/nem chua + nồi nước dùng inox
    b.box("wood", -0.5, 0.05, 0.52, 3.4, 0.66, 0.84)
    b.box("glass", -1.15, 0.02, 1.22, 1.45, 0.48, 0.56)
    b.box("orange", -1.45, 0.02, 1.08, 0.35, 0.28, 0.14)
    b.box("red", -0.90, 0.02, 1.08, 0.35, 0.28, 0.14)
    b.cyl("iron", 0.55, 0.05, 1.12, 0.22, 0.22, 0.36, segs=12)
    # Mái ngói nhỏ + mái hiên sọc cam-trắng
    b.pitched_roof("roof", 0, 0.85, 2.96, 5.4, 1.55, 0.95, steps=5)
    b.awning("orange", "trim", 0, 0.15, 2.74, 5.2, 1.45, stripes=9, drop=0.32)
    # Biển sáng ĂN VẶT DÌ ÚT
    b.box("red", 0, 0.10, 3.06, 3.8, 0.10, 0.58)
    b.box("gold", 0, 0.12, 3.06, 3.94, 0.08, 0.68)
    b.add_text("gold", "ĂN VẶT DÌ ÚT", 0, 0.03, 3.06, size=0.33, extrude=0.025)
    # Dây bóng đèn vàng ấm dưới hiên
    for sx in (-2.0, -1.0, 0.0, 1.0, 2.0):
        b.cyl("lamp", sx, -0.95, 2.38, 0.08, 0.08, 0.14, segs=8)
    # 2 bàn nhựa thấp + ghế nhựa đỏ/xanh
    for tx in (-1.35, 1.35):
        b.box("wood", tx, -0.92, 0.28, 0.82, 0.58, 0.34)
        for dx, dy, k in ((-0.58, 0, "red"), (0.58, 0, "accent"), (0, -0.45, "red")):
            b.cyl(k, tx + dx, -0.92 + dy, 0.22, 0.15, 0.12, 0.24, segs=8)
    return b.finalize(), (6.5, -6.2, 3.8), (0, 0, 1.7)


def build_thu_y():
    """7. Phòng Khám Thú Y Bác Sĩ Tâm (3.9 x 3.6 x 4.4 m) — Phố Lý Thái Tổ."""
    mats = base_palette(700)
    mats["mint"] = make_pbr_mat("mint", (0.84, 0.94, 0.90), 0.72, seed=710, size=256, var=0.04)
    mats["teal"] = make_pbr_mat("teal", (0.10, 0.50, 0.44), 0.52, seed=720, size=0)
    b = Builder(mats)
    W, D = 3.9, 3.6
    yf = -D * 0.5
    b.box("stone", 0, 0, 0.08, W, D, 0.16)
    b.box("mint", 0, 0.15, 1.58, W - 0.1, D - 0.3, 2.88)
    b.box("trim", 0, 0.15, 3.08, W + 0.08, D - 0.15, 0.16)
    # Cửa kính lớn + cửa sổ phòng khám + bàn tiếp đón
    b.box("teal", 0, yf + 0.16, 1.48, 3.2, 0.16, 2.55)
    b.box("glass", -0.65, yf + 0.12, 1.48, 1.45, 0.08, 2.25)
    b.box("glass", 0.85, yf + 0.12, 1.42, 1.10, 0.08, 2.35)
    b.box("gold", 0.45, yf + 0.04, 1.25, 0.05, 0.06, 0.28)
    # Biểu tượng chữ thập xanh thú y nổi bật + biển phòng khám
    b.box("teal", 0, yf - 0.04, 3.28, 3.55, 0.10, 0.62)
    b.box("trim", 0, yf - 0.02, 3.28, 3.68, 0.08, 0.72)
    b.add_text("trim", "THÚ Y BÁC SĨ TÂM", 0.22, yf - 0.11, 3.28, size=0.25, extrude=0.025)
    # Chữ thập xanh-trắng bên trái biển
    b.box("trim", -1.42, yf - 0.10, 3.28, 0.36, 0.04, 0.12)
    b.box("trim", -1.42, yf - 0.10, 3.28, 0.12, 0.04, 0.36)
    # Mái hiên sọc xanh ngọc - trắng + đèn tường ấm
    b.awning("teal", "trim", 0, yf - 0.02, 2.86, 3.6, 0.78, stripes=7, drop=0.22)
    for sx in (-1.65, 1.65):
        b.cyl("lamp", sx, yf - 0.06, 2.42, 0.10, 0.10, 0.22, segs=8)
    b.pitched_roof("roof", 0, 0.15, 3.16, W + 0.06, D - 0.15, 1.15, steps=6)
    return b.finalize(), (6.0, -5.8, 3.8), (0, 0, 1.8)


def fishing_builder(front):
    mats = base_palette(800)
    fine_grain = np.repeat(_noise2d(256, 32, 4, 810), 8, axis=1)
    mats["deck"] = make_pbr_mat("fishing_deck", (0.48, 0.35, 0.23), 0.79,
                                var=0.048, normal_str=0.64, height_map=fine_grain)
    b = Builder(mats)
    # Flat connector branches off the shared ring at the same deck height.
    b.box("wood", 0, front - 0.85, 0.531, 1.9, 1.7, 0.15)
    for i in range(8):
        b.box("deck", 0, front - (i + 0.5) * 1.7 / 8, 0.604, 1.9, 1.7 / 8 - 0.009, 0.032)
    for x in (-0.91, 0.91):
        b.box("wood", x, front - 0.74, 1.13, 0.08, 1.48, 0.09)
        b.box("wood", x, front - 1.39, 0.89, 0.10, 0.10, 0.6)
    return b


def build_khu_cau_ca():
    """Chòi bán mồi và sàn câu mở ra hồ, nối thẳng với lối dạo."""
    # Keep the original GLB origin. Local map depth zero is Blender Y = -1.75.
    front = -1.75
    b = fishing_builder(front)
    for v, width, columns in ((0, 2.3, (-0.95, 0.95)), (2.25, 10.4, (-4.85, -2.45, 0, 2.45, 4.85))):
        end = 2.25 if v == 0 else 5.9
        for x in columns:
            for row in (v + 0.23, end - 0.23):
                b.cyl("wood", x, front + row, 0.0, 0.09, 0.11, 1.18, segs=8)
        b.box("wood", 0, front + (v + end) / 2, 0.531, width, end - v, 0.15)
        count = round((end - v) / 0.24)
        step = (end - v) / count
        for i in range(count):
            b.box("deck", 0, front + v + (i + 0.5) * step, 0.604, width, step - 0.014, 0.032)
    for side in (-1, 1):
        for x, v, length in ((1.08, 1.125, 2.25), (5.13, 4.075, 3.65)):
            b.box("wood", x * side, front + v, 1.16, 0.1, length, 0.09)
            for dv in (-length / 2 + 0.08, 0, length / 2 - 0.08):
                b.box("wood", x * side, front + v + dv, 0.9, 0.14, 0.14, 0.62)
        b.box("wood", side * 3.17, front + 2.32, 1.16, 4.05, 0.1, 0.09)
        for x in (2.45, 4.0):
            b.box("wood", x * side, front + 2.32, 0.9, 0.12, 0.12, 0.59)
    b.box("wood", 0, front + 5.83, 1.0, 10.4, 0.11, 0.09)
    for x in (-4.9, -3.55, -2.35, -1.15, 0, 1.15, 2.35, 3.55, 4.9):
        b.box("wood", x, front + 5.83, 0.84, 0.12, 0.14, 0.48)

    # Quầy mồi trên nhánh Bến Sen, chừa lối đi giữa sàn.
    kx, ky = -4.15, front + 3.18
    b.box("stone", kx, ky, 0.65, 1.78, 1.24, 0.08)
    for sx in (-0.8, 0.8):
        for sy in (-0.56, 0.56):
            b.box("wood", kx + sx, ky + sy, 1.56, 0.11, 0.11, 1.81)
    b.box("green", kx, ky - 0.23, 1.04, 1.66, 0.61, 0.76)
    b.box("wood", kx, ky - 0.23, 1.46, 1.78, 0.69, 0.09)
    b.box("green", kx, ky + 0.58, 1.55, 1.64, 0.08, 1.76)
    for slope in (-1, 1):
        for tile in range(4):
            dy = (tile + 0.5) * 0.225
            b.box("roof", kx, ky + slope * dy, 2.81 - dy * 0.32, 2.09, 0.26, 0.085,
                  rot_x=-slope * math.atan(0.32))
    b.box("wood", kx, ky - 0.60, 2.35, 1.76, 0.08, 0.27)
    b.add_text("gold", "MỒI CÂU ÔNG NĂM", kx, ky - 0.65, 2.35, size=0.135, extrude=0.008)
    for dx in (-0.53, -0.15, 0.24):
        b.cyl("accent", kx + dx, ky - 0.23, 1.60, 0.10, 0.086, 0.20, segs=8)

    b.box("wood", 0, front - 0.1, 2.25, 2.23, 0.12, 0.29)
    for x in (-1.08, 1.08):
        b.box("wood", x, front + 0.03, 1.43, 0.12, 0.27, 1.66)
    b.add_text("gold", "KHU CÂU CÁ BẾN SEN", 0, front - 0.17, 2.25, size=0.142, extrude=0.008)

    for x in (-4.15, -2.95, -1.75, 1.75, 2.95, 4.15):
        for dx in (-0.16, 0.16):
            for dv in (-0.14, 0.14):
                b.box("wood", x + dx, front + 5.18 + dv, 0.76, 0.045, 0.045, 0.28)
        b.box("green", x, front + 5.18, 0.92, 0.46, 0.5, 0.065)
        b.cyl("accent", x + 0.465, front + 5.165, 0.78, 0.145, 0.12, 0.29, segs=10)
        b.cyl("wood", x + 0.17, front + 5.71, 1.15, 0.017, 0.012, 1.12, segs=6, rot_x=-0.68)
    for x in (-2.25, 2.25, 4.3):
        b.box("wood", x, front + 2.32, 0.91, 0.12, 0.12, 0.67)
        b.cyl("lamp", x, front + 2.32, 1.27, 0.075, 0.075, 0.15, segs=8)

    # Cluster floating leaves off the sides, outside the area used for casting.
    for x, v, radius in ((-5.48, 1.03, 0.25), (-4.97, 1.24, 0.31), (-5.60, 1.67, 0.21),
                         (4.74, 0.96, 0.24), (5.26, 1.2, 0.31), (5.76, 1.64, 0.24)):
        bm = b.bms["green"]
        center = bm.verts.new((x, front + v, 0.021))
        edge = []
        for index in range(10):
            angle = 0.25 + index * (math.tau - 0.50) / 9
            edge.append(bm.verts.new((x + math.cos(angle) * radius,
                                      front + v + math.sin(angle) * radius * 0.84, 0.017)))
        bm.faces.new([center, *edge])
        b.cyl("green", x - 0.03, front + v, 0.005, 0.06, 0.06, 0.02, segs=6)
    return b.finalize(), (9.0, -12.5, 9.0), (0, 0.15, 0.7)


def build_choi_cau_bo_dong():
    """Chòi câu bờ Đông, mái che lối vào và bốn chỗ câu ngoài trời."""
    front = -1.75
    b = fishing_builder(front)
    for x in (-2.35, 0, 2.35):
        for v in (0.24, 2.25, 4.42):
            b.cyl("wood", x, front + v, 0, 0.09, 0.11, 1.18, segs=8)
    b.box("wood", 0, front + 2.325, 0.531, 5.2, 4.65, 0.15)
    for i in range(20):
        step = 4.65 / 20
        b.box("deck", 0, front + (i + 0.5) * step, 0.604, 5.2, step - 0.014, 0.032)

    for side in (-1, 1):
        x = side * 2.53
        b.box("wood", x, front + 2.325, 1.12, 0.11, 4.65, 0.10)
        b.box("wood", side * 1.775, front + 0.07, 1.12, 1.65, 0.10, 0.10)
        for v in (0.07, 1.65, 3.1, 4.58):
            b.box("wood", x, front + v, 0.89, 0.14, 0.14, 0.59)
        for v in (0.5, 2.21):
            b.box("wood", side * 1.2, front + v, 1.53, 0.16, 0.16, 1.83)
        b.cyl("lamp", side * 1.2, front + 0.5, 1.88, 0.095, 0.095, 0.18, segs=8)
    b.box("wood", 0, front + 4.58, 1.0, 5.2, 0.10, 0.10)
    for x in (-1.68, 0, 1.68):
        b.box("wood", x, front + 4.58, 0.83, 0.12, 0.14, 0.48)
    # Gable ridge along the walkway. The low eaves sit outside the central passage.
    for side in (-1, 1):
        for tile in range(6):
            dx = (tile + 0.5) * 0.25
            b.box("roof", side * dx, front + 1.35, 2.96 - dx * 0.36, 2.5, 0.29, 0.078,
                  rot_x=math.atan(0.36), rot_z=side * math.pi * 0.5)
    b.box("wood", 0, front + 0.42, 2.44, 2.36, 0.10, 0.29)
    b.add_text("gold", "CHÒI CÂU BỜ ĐÔNG", 0, front + 0.36, 2.44, size=0.16, extrude=0.008)
    for x in (-1.77, -0.59, 0.59, 1.77):
        for dx in (-0.15, 0.15):
            for dv in (-0.14, 0.14):
                b.box("wood", x + dx, front + 4.01 + dv, 0.76, 0.045, 0.045, 0.28)
        b.box("green", x, front + 4.01, 0.91, 0.46, 0.46, 0.065)
        b.cyl("accent", x + 0.435, front + 4.05, 0.76, 0.135, 0.102, 0.27, segs=10)
        b.cyl("wood", x + 0.14, front + 4.53, 1.12, 0.017, 0.011, 1.04, segs=6, rot_x=-0.65)
    return b.finalize(), (7.0, -9.8, 6.6), (0, 0, 1.35)


def build_ben_tau():
    """9. Bến Tàu Hồ Gươm (3.4 x 6.2 x 4.2 m) — cầu tàu gỗ chìa ra hồ + ki-ốt bán vé."""
    mats = base_palette(900)
    b = Builder(mats)
    W, D = 3.4, 6.2
    # Cầu tàu gỗ dài 6.2 m trên cọc đóng xuống nước
    for sx in (-1.45, 1.45):
        for sy in (-2.7, -1.35, 0.0, 1.35, 2.7):
            b.cyl("wood", sx, sy, 0.0, 0.09, 0.10, 1.12, segs=8)
    b.box("wood", 0, 0, 0.54, W, D, 0.12)
    # Lan can hai bên cầu + 4 cọc buộc dây tàu bằng gang
    for sx in (-1.62, 1.62):
        b.box("wood", sx, -0.35, 1.25, 0.08, 4.9, 0.08)
        for sy in (-2.6, -1.4, -0.2, 1.0):
            b.box("wood", sx, sy, 0.90, 0.07, 0.07, 0.72)
        for sy in (-2.4, -0.8):
            b.cyl("iron", sx * 0.85, sy, 0.76, 0.09, 0.11, 0.34, segs=8)
    # Ki-ốt bán vé mái ngói đỏ ở đầu cầu phía bờ (y = +1.3 .. +3.0)
    b.box("wall", 0, 2.15, 1.62, 2.75, 1.65, 2.12)
    b.box("glass", 0, 1.30, 1.68, 1.55, 0.08, 1.15)
    b.box("wood", 0, 1.24, 1.08, 1.75, 0.32, 0.10)
    b.box("trim", 0, 2.15, 2.74, 2.95, 1.85, 0.14)
    b.pitched_roof("roof", 0, 2.15, 2.82, 3.25, 2.15, 1.15, steps=6)
    # Biển BẾN TÀU HỒ GƯƠM
    b.box("accent", 0, 1.22, 2.88, 2.75, 0.10, 0.48)
    b.box("trim", 0, 1.24, 2.88, 2.88, 0.08, 0.56)
    b.add_text("gold", "BẾN TÀU HỒ GƯƠM", 0, 1.15, 2.88, size=0.22, extrude=0.02)
    # 4 cột đèn cầu tàu phát sáng đêm
    for sx in (-1.55, 1.55):
        for sy in (-2.6, 0.6):
            b.cyl("iron", sx, sy, 1.62, 0.04, 0.04, 1.25, segs=6)
            b.cyl("lamp", sx, sy, 2.32, 0.11, 0.11, 0.24, segs=8)
    return b.finalize(), (7.2, -7.2, 4.2), (0, 0.3, 1.7)


SPECS = [
    ("npc_tiem_may", build_tiem_may),
    ("npc_cho_troi", build_cho_troi),
    ("npc_nha_van_hoa", build_nha_van_hoa),
    ("npc_van_phong_phuong", build_van_phong_phuong),
    ("npc_quan_an_vat", build_quan_an_vat),
    ("npc_thu_y", build_thu_y),
    ("npc_khu_cau_ca", build_khu_cau_ca),
    ("npc_choi_cau_bo_dong", build_choi_cau_bo_dong),
    ("npc_ben_tau", build_ben_tau),
]


def render_tile(cam_loc, target, out_path):
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 640
    scene.render.resolution_y = 480
    scene.render.image_settings.file_format = "PNG"

    world = bpy.data.worlds.new("Studio")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.58, 0.67, 0.78, 1.0)
        bg.inputs[1].default_value = 0.85

    sun_data = bpy.data.lights.new("Sun", type="SUN")
    sun_data.energy = 2.8
    sun_obj = bpy.data.objects.new("Sun", sun_data)
    sun_obj.rotation_euler = (math.radians(52), math.radians(15), math.radians(-38))
    scene.collection.objects.link(sun_obj)

    cam_data = bpy.data.cameras.new("Cam")
    cam_data.lens = 38
    cam_obj = bpy.data.objects.new("Cam", cam_data)
    cam_obj.location = cam_loc
    direction = Vector(target) - Vector(cam_loc)
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    scene.render.filepath = out_path
    bpy.ops.render.render(write_still=True)


def stitch_contact_sheet(paths, out_path):
    imgs = []
    for p in paths:
        im = bpy.data.images.load(p)
        w, h = im.size
        px = np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4)
        imgs.append(px)
        bpy.data.images.remove(im)
    while len(imgs) % 3 != 0:
        imgs.append(np.zeros_like(imgs[0]))
    rows = [np.concatenate(imgs[i:i + 3], axis=1) for i in range(0, len(imgs), 3)]
    grid = np.concatenate(list(reversed(rows)), axis=0)  # Blender image bottom-to-top
    gh, gw, _ = grid.shape
    out = bpy.data.images.new("sheet", width=gw, height=gh, alpha=False)
    out.pixels.foreach_set(grid.ravel())
    out.filepath_raw = out_path
    out.file_format = "PNG"
    out.save()
    bpy.data.images.remove(out)


def main():
    tile_paths = []
    for name, fn in SPECS:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.context.preferences.filepaths.save_version = 0
        objs, cam_loc, target = fn()

        blend_path = os.path.join(BLEND_DIR, f"{name}.blend")
        glb_path = os.path.join(GLB_DIR, f"{name}.glb")
        bpy.ops.wm.save_as_mainfile(filepath=blend_path)

        bpy.ops.object.select_all(action="DESELECT")
        for o in objs:
            o.select_set(True)
        bpy.ops.export_scene.gltf(
            filepath=glb_path,
            use_selection=True,
            export_format="GLB",
            export_yup=True,
            export_apply=True,
            export_meshopt_compression_enable=True,
            export_meshopt_extension="EXT_meshopt_compression",
            export_draco_mesh_compression_enable=False,
            export_image_format="WEBP",
            export_image_quality=78,
        )
        tris = sum(len(o.data.polygons) * 2 for o in objs)
        disk_kb = os.path.getsize(glb_path) / 1024.0
        gz_kb = len(gzip.compress(open(glb_path, "rb").read(), compresslevel=6)) / 1024.0
        print(f"OK {name:22s}: {len(objs):2d} meshes, ~{tris:5d} tris, {disk_kb:5.1f} KB (gz {gz_kb:4.1f} KB)", flush=True)

        tile = os.path.join(ROOT, "design", "landmarks", f"_tile_{name}.png")
        render_tile(cam_loc, target, tile)
        tile_paths.append(tile)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    stitch_contact_sheet(tile_paths, PREVIEW_OUT)
    for p in tile_paths:
        if os.path.exists(p):
            os.remove(p)
    print(f"PREVIEW SAVED: {PREVIEW_OUT}", flush=True)


if __name__ == "__main__":
    main()
