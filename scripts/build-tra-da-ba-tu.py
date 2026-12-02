"""Build high-craft stylized Hanoi 'Quán Trà Đá Bà Tư' GLB (Blender 5.3 + AI hand-painted PBR + Cycles Warm AO Bake).

Run:
  & "C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe" -b --factory-startup --python-exit-code 1 --python scripts/build-tra-da-ba-tu.py
  python scripts/compress-glb-ktx2.py apps/web/public/models/city/npc_tra_da_ba_tu.glb

Coordinate convention: 1 unit = 1 m, Blender Z-up, centered at (0, 0, 0), -Y = front (+Z glTF).
Footprint matches SERVICE_BUILDINGS['tra_da_ba_tu']: w = 5.8 m, d = 4.2 m.
"""

from __future__ import annotations

import gzip
import math
import os
import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TEX_DIR = os.path.join(ROOT, "design", "landmarks", "tra_da_ba_tu")
BLEND_OUT = r"D:\Projects\model_game\hoan-kiem-landmarks\npc_tra_da_ba_tu.blend"
GLB_OUT = os.path.join(ROOT, "apps", "web", "public", "models", "city", "npc_tra_da_ba_tu.glb")
PREVIEW_DIR = os.path.join(ROOT, "design", "landmarks", "tra_da_ba_tu")

os.makedirs(os.path.dirname(BLEND_OUT), exist_ok=True)
os.makedirs(os.path.dirname(GLB_OUT), exist_ok=True)
os.makedirs(PREVIEW_DIR, exist_ok=True)


# ---------------------------------------------------------------------------
# Image & Material Utilities
# ---------------------------------------------------------------------------

def load_tex(filename: str, is_data: bool = False) -> bpy.types.Image:
    path = os.path.join(TEX_DIR, filename)
    img = bpy.data.images.load(path, check_existing=True)
    img.colorspace_settings.name = "Non-Color" if is_data else "sRGB"
    return img


def make_normal_from_image(src_img: bpy.types.Image, name: str, strength: float = 2.0) -> bpy.types.Image:
    """Derive a tangent-space normal map from an albedo image's luminance."""
    w, h = src_img.size
    px = np.array(src_img.pixels[:], dtype=np.float32).reshape(h, w, 4)
    lum = 0.299 * px[:, :, 0] + 0.587 * px[:, :, 1] + 0.114 * px[:, :, 2]
    gy, gx = np.gradient(lum)
    nx = -gx * strength
    ny = -gy * strength
    nz = np.ones_like(gx)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    out = np.empty((h, w, 4), dtype=np.float32)
    out[:, :, 0] = np.clip(nx * inv * 0.5 + 0.5, 0.0, 1.0)
    out[:, :, 1] = np.clip(ny * inv * 0.5 + 0.5, 0.0, 1.0)
    out[:, :, 2] = np.clip(nz * inv * 0.5 + 0.5, 0.0, 1.0)
    out[:, :, 3] = 1.0
    nrm = bpy.data.images.new(name=name, width=w, height=h, alpha=False)
    nrm.colorspace_settings.name = "Non-Color"
    nrm.pixels.foreach_set(out.ravel())
    nrm.pack()
    return nrm


def pack_rgba_f32(name: str, rgba_f32: np.ndarray, is_data: bool = False) -> bpy.types.Image:
    h, w, _ = rgba_f32.shape
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=False, float_buffer=False)
    img.colorspace_settings.name = "Non-Color" if is_data else "sRGB"
    img.pixels.foreach_set(np.ascontiguousarray(rgba_f32, dtype=np.float32).ravel())
    tmp = os.path.join(PREVIEW_DIR, f"_tmp_pack_{name}.png")
    try:
        img.filepath_raw = tmp
        img.file_format = "PNG"
        img.save()
        img.pack()
        img.colorspace_settings.name = "Non-Color" if is_data else "sRGB"
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)
    return img


def make_source_mat(
    name: str,
    base_rgb: tuple[float, float, float],
    roughness: float = 0.78,
    metallic: float = 0.0,
    tex_img: bpy.types.Image | None = None,
    nrm_img: bpy.types.Image | None = None,
    nrm_strength: float = 0.55,
    tint_mix: float = 0.0,
) -> bpy.types.Material:
    """Create a Cycles source material reading explicitly from UVMap."""
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic

    uv = nt.nodes.new("ShaderNodeUVMap")
    uv.uv_map = "UV_Source"

    if tex_img is not None:
        tcol = nt.nodes.new("ShaderNodeTexImage")
        tcol.image = tex_img
        nt.links.new(uv.outputs["UV"], tcol.inputs["Vector"])
        if tint_mix > 0.0:
            mix = nt.nodes.new("ShaderNodeMix")
            mix.data_type = "RGBA"
            mix.blend_type = "MULTIPLY"
            mix.inputs["Factor"].default_value = tint_mix
            mix.inputs["B"].default_value = (*base_rgb, 1.0)
            nt.links.new(tcol.outputs["Color"], mix.inputs["A"])
            nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
        else:
            nt.links.new(tcol.outputs["Color"], bsdf.inputs["Base Color"])
    else:
        bsdf.inputs["Base Color"].default_value = (*base_rgb, 1.0)

    if nrm_img is not None:
        tnrm = nt.nodes.new("ShaderNodeTexImage")
        tnrm.image = nrm_img
        nt.links.new(uv.outputs["UV"], tnrm.inputs["Vector"])
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = nrm_strength
        nt.links.new(tnrm.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def srgb(r: float, g: float, b: float) -> tuple[float, float, float]:
    """Convert sRGB palette colors to Blender linear RGB for Principled BSDF."""
    return (r ** 2.2, g ** 2.2, b ** 2.2)


def make_palette() -> dict[str, bpy.types.Material]:
    img_stucco = load_tex("tex_hanoi_stucco.png")
    img_tiles = load_tex("tex_clay_tiles.png")
    img_wood = load_tex("tex_aged_wood.png")
    img_hex = load_tex("tex_hex_sidewalk.png")

    nrm_stucco = make_normal_from_image(img_stucco, "nrm_stucco", strength=1.2)
    nrm_tiles = make_normal_from_image(img_tiles, "nrm_tiles", strength=3.4)
    nrm_wood = make_normal_from_image(img_wood, "nrm_wood", strength=2.2)
    nrm_hex = make_normal_from_image(img_hex, "nrm_hex", strength=2.6)

    return {
        "stucco": make_source_mat("stucco", (1.0, 0.95, 0.85), 0.84, tex_img=img_stucco, nrm_img=nrm_stucco, nrm_strength=0.35),
        "interior": make_source_mat("interior", srgb(0.68, 0.48, 0.28), 0.88, tex_img=img_stucco, tint_mix=0.68),
        "cream": make_source_mat("cream", srgb(0.93, 0.88, 0.76), 0.76, tex_img=img_stucco, nrm_img=nrm_stucco, nrm_strength=0.18, tint_mix=0.22),
        "plinth": make_source_mat("plinth", srgb(0.56, 0.55, 0.52), 0.86, nrm_img=nrm_stucco, nrm_strength=0.25),
        "curb": make_source_mat("curb", srgb(0.66, 0.64, 0.60), 0.85, nrm_img=nrm_stucco, nrm_strength=0.22),
        "hex_paver": make_source_mat("hex_paver", (1.0, 1.0, 1.0), 0.84, tex_img=img_hex, nrm_img=nrm_hex, nrm_strength=0.45),
        "clay_tiles": make_source_mat("clay_tiles", (1.0, 1.0, 1.0), 0.76, tex_img=img_tiles, nrm_img=nrm_tiles, nrm_strength=0.72),
        "clay_ridge": make_source_mat("clay_ridge", srgb(0.76, 0.36, 0.22), 0.74, nrm_img=nrm_stucco, nrm_strength=0.25),
        "wood_dark": make_source_mat("wood_dark", srgb(0.76, 0.64, 0.54), 0.66, tex_img=img_wood, nrm_img=nrm_wood, nrm_strength=0.50, tint_mix=0.35),
        "wood_table": make_source_mat("wood_table", (1.0, 0.94, 0.84), 0.68, tex_img=img_wood, nrm_img=nrm_wood, nrm_strength=0.45),
        "shutter_green": make_source_mat("shutter_green", srgb(0.16, 0.38, 0.23), 0.62, nrm_img=nrm_wood, nrm_strength=0.22),
        "win_dark": make_source_mat("win_dark", srgb(0.16, 0.22, 0.24), 0.25),
        "awning_green": make_source_mat("awning_green", srgb(0.22, 0.46, 0.29), 0.82),
        "awning_cream": make_source_mat("awning_cream", srgb(0.93, 0.88, 0.74), 0.84),
        "umbrella_green": make_source_mat("umbrella_green", srgb(0.24, 0.48, 0.30), 0.78),
        "stool_blue": make_source_mat("stool_blue", srgb(0.22, 0.46, 0.80), 0.44),
        "stool_red": make_source_mat("stool_red", srgb(0.76, 0.20, 0.19), 0.44),
        "thermos_red": make_source_mat("thermos_red", srgb(0.80, 0.16, 0.14), 0.30),
        "bucket_blue": make_source_mat("bucket_blue", srgb(0.20, 0.48, 0.76), 0.40),
        "chrome": make_source_mat("chrome", srgb(0.82, 0.83, 0.85), 0.26, metallic=0.82),
        "iron": make_source_mat("iron", srgb(0.18, 0.19, 0.21), 0.46, metallic=0.68),
        "brass": make_source_mat("brass", srgb(0.84, 0.68, 0.30), 0.34, metallic=0.72),
        "ceramic": make_source_mat("ceramic", srgb(0.68, 0.50, 0.34), 0.40),
        "white_plate": make_source_mat("white_plate", srgb(0.93, 0.91, 0.87), 0.36),
        "seeds": make_source_mat("seeds", srgb(0.24, 0.20, 0.17), 0.86),
        "iced_tea": make_source_mat("iced_tea", srgb(0.76, 0.46, 0.14), 0.22),
        "terracotta": make_source_mat("terracotta", srgb(0.74, 0.36, 0.20), 0.78),
        "soil": make_source_mat("soil", srgb(0.26, 0.19, 0.13), 0.94),
        "foliage": make_source_mat("foliage", srgb(0.22, 0.50, 0.22), 0.66),
        "foliage_hi": make_source_mat("foliage_hi", srgb(0.36, 0.64, 0.26), 0.64),
        "jar_gold": make_source_mat("jar_gold", srgb(0.88, 0.70, 0.24), 0.42),
        "jar_coral": make_source_mat("jar_coral", srgb(0.86, 0.34, 0.24), 0.42),
        "jar_mint": make_source_mat("jar_mint", srgb(0.34, 0.70, 0.40), 0.42),
        "jar_amber": make_source_mat("jar_amber", srgb(0.80, 0.48, 0.16), 0.38),
        "tassel_red": make_source_mat("tassel_red", srgb(0.80, 0.18, 0.16), 0.82),
    }


# ---------------------------------------------------------------------------
# Sculpted Geometry Builder
# ---------------------------------------------------------------------------

class CraftBuilder:
    """Builds beveled/curved stylized meshes grouped by material with clean UVMap."""

    def __init__(self, mats: dict[str, bpy.types.Material]):
        self.mats = mats
        self.objs: list[bpy.types.Object] = []

    def _finish_mesh(self, name: str, bm: bmesh.types.BMesh, mat_key: str,
                     uv_scale: float = 0.5, smooth: bool = False, custom_uv: bool = False) -> bpy.types.Object:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        uv_layer = bm.loops.layers.uv.get("UV_Source") or bm.loops.layers.uv.new("UV_Source")
        if not custom_uv:
            for f in bm.faces:
                n = f.normal
                ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
                for l in f.loops:
                    v = l.vert.co
                    if az >= ax and az >= ay:
                        l[uv_layer].uv = (v.x * uv_scale, v.y * uv_scale)
                    elif ax >= ay:
                        l[uv_layer].uv = (v.y * uv_scale, v.z * uv_scale)
                    else:
                        l[uv_layer].uv = (v.x * uv_scale, v.z * uv_scale)
        mesh = bpy.data.meshes.new(name)
        bm.to_mesh(mesh)
        bm.free()
        if smooth:
            mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
        obj = bpy.data.objects.new(name, mesh)
        obj.data.materials.append(self.mats[mat_key])
        bpy.context.collection.objects.link(obj)
        self.objs.append(obj)
        return obj

    def beveled_box(self, name: str, mat_key: str, cx: float, cy: float, cz: float,
                    sx: float, sy: float, sz: float, bevel: float = 0.018, segs: int = 1,
                    rot: tuple[float, float, float] = (0.0, 0.0, 0.0), uv_scale: float = 0.45):
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((sx, sy, sz, 1.0)))
        # Skip bevel on tiny (<8cm) sub-parts to keep building triangle budget <= 8,000 tris
        if bevel > 0.0 and min(sx, sy, sz) >= 0.08:
            max_b = min(sx, sy, sz) * 0.35
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(bevel, max_b),
                            segments=segs, affect="EDGES", clamp_overlap=True)
        xform = Matrix.Translation((cx, cy, cz)) @ Matrix.Rotation(rot[2], 4, "Z") @ Matrix.Rotation(rot[1], 4, "Y") @ Matrix.Rotation(rot[0], 4, "X")
        bmesh.ops.transform(bm, matrix=xform, verts=bm.verts)
        return self._finish_mesh(name, bm, mat_key, uv_scale=uv_scale, smooth=(segs >= 2))

    def cyl(self, name: str, mat_key: str, cx: float, cy: float, cz: float,
            r1: float, r2: float, h: float, segs: int = 16,
            rot: tuple[float, float, float] = (0.0, 0.0, 0.0), smooth: bool = True):
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs,
                              radius1=r1, radius2=r2, depth=h)
        xform = Matrix.Translation((cx, cy, cz)) @ Matrix.Rotation(rot[2], 4, "Z") @ Matrix.Rotation(rot[1], 4, "Y") @ Matrix.Rotation(rot[0], 4, "X")
        bmesh.ops.transform(bm, matrix=xform, verts=bm.verts)
        return self._finish_mesh(name, bm, mat_key, smooth=smooth)

    def lathe(self, name: str, mat_key: str, profile: list[tuple[float, float]],
              cx: float, cy: float, cz: float, segs: int = 16, smooth: bool = True):
        """Revolve a (radius, z) profile around local Z."""
        bm = bmesh.new()
        rings = []
        for r, z in profile:
            if r < 1e-4:
                rings.append([bm.verts.new((0.0, 0.0, z))])
            else:
                ring = []
                for i in range(segs):
                    ang = 2.0 * math.pi * i / segs
                    ring.append(bm.verts.new((math.cos(ang) * r, math.sin(ang) * r, z)))
                rings.append(ring)
        for i in range(len(rings) - 1):
            a, b = rings[i], rings[i + 1]
            if len(a) == 1 and len(b) > 1:
                for j in range(segs):
                    bm.faces.new((a[0], b[(j + 1) % segs], b[j]))
            elif len(a) > 1 and len(b) == 1:
                for j in range(segs):
                    bm.faces.new((a[j], a[(j + 1) % segs], b[0]))
            elif len(a) > 1 and len(b) > 1:
                for j in range(segs):
                    jn = (j + 1) % segs
                    bm.faces.new((a[j], a[jn], b[jn], b[j]))
        bmesh.ops.transform(bm, matrix=Matrix.Translation((cx, cy, cz)), verts=bm.verts)
        return self._finish_mesh(name, bm, mat_key, smooth=smooth)

    def add_roof_slope(self, name: str, x0: float, x1: float, y_ridge: float, y_eave: float,
                       z_ridge: float, z_eave: float, thickness: float = 0.09):
        """Smooth sloped terracotta roof slab with slight Vietnamese eave curve & slope-aligned tile UVs."""
        bm = bmesh.new()
        uv_layer = bm.loops.layers.uv.new("UV_Source")
        steps_s = 5
        steps_x = 1
        top_grid = []
        bot_grid = []
        slope_len = math.hypot(y_eave - y_ridge, z_eave - z_ridge)
        roof_w = x1 - x0
        for ix in range(steps_x + 1):
            tx = ix / steps_x
            x = x0 + tx * roof_w
            t_col, b_col = [], []
            for is_ in range(steps_s + 1):
                s = is_ / steps_s
                y = y_ridge + (y_eave - y_ridge) * s
                # Subtle concave Asian roof sweep (gentle 3.5 cm curve)
                curve = -0.042 * math.sin(s * math.pi)
                z = z_ridge + (z_eave - z_ridge) * s + curve
                t_col.append(bm.verts.new((x, y, z)))
                b_col.append(bm.verts.new((x, y, z - thickness)))
            top_grid.append(t_col)
            bot_grid.append(b_col)

        tile_u_repeat = roof_w / 1.45
        tile_v_repeat = slope_len / 1.45
        for is_ in range(steps_s):
            v0 = (1.0 - is_ / steps_s) * tile_v_repeat
            v1 = (1.0 - (is_ + 1) / steps_s) * tile_v_repeat
            # Top face (tiles running down from ridge to eave)
            f_top = bm.faces.new((top_grid[0][is_], top_grid[1][is_], top_grid[1][is_ + 1], top_grid[0][is_ + 1]))
            uvs = [(0.0, v0), (tile_u_repeat, v0), (tile_u_repeat, v1), (0.0, v1)]
            for l, uv in zip(f_top.loops, uvs):
                l[uv_layer].uv = uv
            # Underside face
            f_bot = bm.faces.new((bot_grid[0][is_ + 1], bot_grid[1][is_ + 1], bot_grid[1][is_], bot_grid[0][is_]))
            for l in f_bot.loops:
                l[uv_layer].uv = (0.1, 0.1)
            # Left & right gable fascia thickness
            for side in (0, 1):
                if side == 0:
                    f_s = bm.faces.new((top_grid[0][is_ + 1], bot_grid[0][is_ + 1], bot_grid[0][is_], top_grid[0][is_]))
                else:
                    f_s = bm.faces.new((top_grid[1][is_], bot_grid[1][is_], bot_grid[1][is_ + 1], top_grid[1][is_ + 1]))
                for l in f_s.loops:
                    l[uv_layer].uv = (0.1, 0.1)
        # Eave and ridge edge caps
        for idx, rev in ((0, True), (steps_s, False)):
            verts = (top_grid[0][idx], top_grid[1][idx], bot_grid[1][idx], bot_grid[0][idx])
            f_c = bm.faces.new(tuple(reversed(verts)) if rev else verts)
            for l in f_c.loops:
                l[uv_layer].uv = (0.2, 0.2)
        return self._finish_mesh(name, bm, "clay_tiles", custom_uv=True)

    def add_gable_triangle(self, name: str, x: float, y0: float, y1: float, z0: float, z_peak: float, thick: float = 0.18):
        bm = bmesh.new()
        ym = 0.5 * (y0 + y1)
        xa, xb = x - thick * 0.5, x + thick * 0.5
        v0 = bm.verts.new((xa, y0, z0))
        v1 = bm.verts.new((xa, y1, z0))
        v2 = bm.verts.new((xa, ym, z_peak))
        v3 = bm.verts.new((xb, y0, z0))
        v4 = bm.verts.new((xb, y1, z0))
        v5 = bm.verts.new((xb, ym, z_peak))
        bm.faces.new((v0, v1, v2))
        bm.faces.new((v4, v3, v5))
        bm.faces.new((v0, v3, v4, v1))
        bm.faces.new((v1, v4, v5, v2))
        bm.faces.new((v2, v5, v3, v0))
        return self._finish_mesh(name, bm, "stucco", uv_scale=0.38)

    def add_louvered_shutter(self, name: str, hinge_x: float, hinge_y: float, z_bot: float,
                             width: float, height: float, yaw_rad: float, slats: int = 11):
        """Build a real 3D Vietnamese louvered wooden shutter hinged at (hinge_x, hinge_y)."""
        bm = bmesh.new()
        thick = 0.042
        frame = 0.062
        # Outer frame rails (local X runs 0..width away from hinge)
        parts = [
            (frame * 0.5, 0.0, height * 0.5, frame, thick, height),
            (width - frame * 0.5, 0.0, height * 0.5, frame, thick, height),
            (width * 0.5, 0.0, frame * 0.5, width - frame * 2, thick, frame),
            (width * 0.5, 0.0, height - frame * 0.5, width - frame * 2, thick, frame),
            (width * 0.5, 0.0, height * 0.5, width - frame * 2, thick * 0.9, frame * 0.7),
        ]
        for px, py, pz, sx, sy, sz in parts:
            m = Matrix.Translation((px, py, pz)) @ Matrix.Diagonal((sx, sy, sz, 1.0))
            bmesh.ops.create_cube(bm, size=1.0, matrix=m)
        # Angled 3D louver slats in lower & upper bays
        slat_w = width - frame * 1.9
        for bay_z0, bay_z1 in ((frame + 0.03, height * 0.5 - frame * 0.45), (height * 0.5 + frame * 0.45, height - frame - 0.03)):
            n_bay = max(4, slats // 2)
            for i in range(n_bay):
                t = (i + 0.5) / n_bay
                sz = bay_z0 + t * (bay_z1 - bay_z0)
                m = Matrix.Translation((width * 0.5, 0.0, sz)) @ Matrix.Rotation(math.radians(32), 4, "X") @ Matrix.Diagonal((slat_w, 0.044, 0.015, 1.0))
                bmesh.ops.create_cube(bm, size=1.0, matrix=m)

        xform = Matrix.Translation((hinge_x, hinge_y, z_bot)) @ Matrix.Rotation(yaw_rad, 4, "Z")
        bmesh.ops.transform(bm, matrix=xform, verts=bm.verts)
        return self._finish_mesh(name, bm, "shutter_green", uv_scale=0.6)

    def add_scalloped_awning(self, name_prefix: str, x0: float, x1: float, y_wall: float,
                             z_wall: float, depth: float, drop: float, stripes: int = 11):
        """Curved sagging striped retractable awning with wavy scalloped front valance."""
        sw = (x1 - x0) / stripes
        for i in range(stripes):
            mat_k = "awning_green" if i % 2 == 0 else "awning_cream"
            bm = bmesh.new()
            xa = x0 + i * sw
            xb = xa + sw
            thick = 0.022
            # Gently sagging sloped top canopy (5 segments along depth)
            segs = 5
            top_l, top_r, bot_l, bot_r = [], [], [], []
            for s_i in range(segs + 1):
                t = s_i / segs
                y = y_wall - depth * t
                sag = -0.045 * math.sin(t * math.pi)
                z = z_wall - drop * t + sag
                top_l.append(bm.verts.new((xa, y, z)))
                top_r.append(bm.verts.new((xb, y, z)))
                bot_l.append(bm.verts.new((xa, y, z - thick)))
                bot_r.append(bm.verts.new((xb, y, z - thick)))
            for s_i in range(segs):
                bm.faces.new((top_l[s_i], top_r[s_i], top_r[s_i + 1], top_l[s_i + 1]))
                bm.faces.new((bot_r[s_i], bot_l[s_i], bot_l[s_i + 1], bot_r[s_i + 1]))
                bm.faces.new((top_l[s_i + 1], bot_l[s_i + 1], bot_l[s_i], top_l[s_i]))
                bm.faces.new((top_r[s_i], bot_r[s_i], bot_r[s_i + 1], top_r[s_i + 1]))
            bm.faces.new((top_l[0], bot_l[0], bot_r[0], top_r[0]))
            bm.faces.new((top_r[-1], bot_r[-1], bot_l[-1], top_l[-1]))

            # Rounded scalloped valance hanging down at front edge (each stripe = 1 round scallop lobe)
            y_front = y_wall - depth
            z_front = z_wall - drop
            val_h = 0.22
            n_arc = 6
            tf_verts, tb_verts = [], []
            bf_verts, bb_verts = [], []
            for k in range(n_arc + 1):
                u = k / n_arc
                x = xa + u * sw
                # Semicircular scallop bottom edge
                lobe = math.sin(u * math.pi)
                zb = z_front - (0.07 + (val_h - 0.07) * (lobe ** 0.72))
                tf_verts.append(bm.verts.new((x, y_front - 0.012, z_front)))
                tb_verts.append(bm.verts.new((x, y_front + 0.012, z_front)))
                bf_verts.append(bm.verts.new((x, y_front - 0.012, zb)))
                bb_verts.append(bm.verts.new((x, y_front + 0.012, zb)))
            for k in range(n_arc):
                bm.faces.new((tf_verts[k], tf_verts[k + 1], bf_verts[k + 1], bf_verts[k]))
                bm.faces.new((tb_verts[k + 1], tb_verts[k], bb_verts[k], bb_verts[k + 1]))
                bm.faces.new((bf_verts[k], bf_verts[k + 1], bb_verts[k + 1], bb_verts[k]))
            self._finish_mesh(f"{name_prefix}_{i}", bm, mat_k, smooth=True)

    def add_plastic_stool(self, name: str, mat_key: str, cx: float, cy: float, z_bot: float, yaw_deg: float = 0.0):
        """Authentic Vietnamese low plastic stool: rounded-square top, finger hole, 4 splayed legs with arch cutouts."""
        bm = bmesh.new()
        h = 0.27
        top_r = 0.125
        bot_r = 0.158
        leg_w = 0.068
        arch_h = 0.175

        # Top rounded-square seat pad
        m_top = Matrix.Translation((0.0, 0.0, h - 0.022)) @ Matrix.Diagonal((top_r * 2.1, top_r * 2.1, 0.044, 1.0))
        ret = bmesh.ops.create_cube(bm, size=1.0, matrix=m_top)
        top_edges = list({e for v in ret["verts"] for e in v.link_edges})
        bmesh.ops.bevel(bm, geom=top_edges, offset=0.022, segments=1, affect="EDGES", clamp_overlap=True)

        # Subtle dark finger-hole recess rim on top center
        m_rim = Matrix.Translation((0.0, 0.0, h + 0.001)) @ Matrix.Diagonal((0.052, 0.024, 0.006, 1.0))
        bmesh.ops.create_cube(bm, size=1.0, matrix=m_rim)

        # Upper apron skirt (below seat)
        m_skirt = Matrix.Translation((0.0, 0.0, h - 0.062)) @ Matrix.Diagonal((top_r * 1.98, top_r * 1.98, 0.056, 1.0))
        bmesh.ops.create_cube(bm, size=1.0, matrix=m_skirt)

        # 4 splayed corner legs
        for sx in (-1.0, 1.0):
            for sy in (-1.0, 1.0):
                p_top = Vector((sx * (top_r - 0.024), sy * (top_r - 0.024), h - 0.04))
                p_bot = Vector((sx * (bot_r - 0.024), sy * (bot_r - 0.024), 0.0))
                mid = (p_top + p_bot) * 0.5
                diff = p_top - p_bot
                leg_len = diff.length
                quat = diff.normalized().to_track_quat("Z", "Y")
                m_leg = Matrix.Translation(mid) @ quat.to_matrix().to_4x4() @ Matrix.Diagonal((leg_w, leg_w, leg_len, 1.0))
                bmesh.ops.create_cube(bm, size=1.0, matrix=m_leg)

        # 4 arched side braces connecting legs just above midpoint
        for ang in (0.0, math.pi * 0.5, math.pi, math.pi * 1.5):
            m_b = (
                Matrix.Rotation(ang, 4, "Z")
                @ Matrix.Translation((0.0, top_r * 0.94, arch_h))
                @ Matrix.Diagonal((top_r * 1.45, 0.024, 0.036, 1.0))
            )
            bmesh.ops.create_cube(bm, size=1.0, matrix=m_b)

        xform = Matrix.Translation((cx, cy, z_bot)) @ Matrix.Rotation(math.radians(yaw_deg), 4, "Z")
        bmesh.ops.transform(bm, matrix=xform, verts=bm.verts)
        return self._finish_mesh(name, bm, mat_key, smooth=False)

    def add_low_tea_table(self, name: str, cx: float, cy: float, z_bot: float, yaw_deg: float = 0.0):
        """Rustic low wooden sidewalk tea table with planked beveled top, 4 angled legs & cross stretchers."""
        w, d, h = 0.82, 0.50, 0.40
        yaw = math.radians(yaw_deg)
        rot_m = Matrix.Rotation(yaw, 4, "Z")
        base_m = Matrix.Translation((cx, cy, z_bot)) @ rot_m

        def add_part(pname, lx, ly, lz, sx, sy, sz, bev=0.0, rx=0.0, ry=0.0):
            bm = bmesh.new()
            bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((sx, sy, sz, 1.0)))
            if bev > 0:
                bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(bev, min(sx, sy, sz) * 0.3),
                                segments=1, affect="EDGES", clamp_overlap=True)
            m = base_m @ Matrix.Translation((lx, ly, lz)) @ Matrix.Rotation(ry, 4, "Y") @ Matrix.Rotation(rx, 4, "X")
            bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
            self._finish_mesh(f"{name}_{pname}", bm, "wood_table", uv_scale=0.8)

        # 3 subtle wooden planks forming the tabletop (bevel only tabletop, flat legs/stretchers)
        plank_d = d / 3.0 - 0.004
        for idx, py in enumerate((-d / 3.0, 0.0, d / 3.0)):
            add_part(f"plank{idx}", 0.0, py, h - 0.020, w, plank_d, 0.038, bev=0.007)
        # Apron rails underneath
        add_part("apron_f", 0.0, -d * 0.36, h - 0.064, w - 0.14, 0.028, 0.052)
        add_part("apron_b", 0.0, d * 0.36, h - 0.064, w - 0.14, 0.028, 0.052)
        # 4 slightly splayed rustic wooden legs
        for i, (sx, sy) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1))):
            add_part(f"leg{i}", sx * (w * 0.42), sy * (d * 0.37), (h - 0.035) * 0.5,
                     0.048, 0.048, h - 0.035, rx=-sy * 0.07, ry=sx * 0.06)
        # Lower side stretchers & center stretcher
        add_part("str_l", -w * 0.43, 0.0, 0.11, 0.034, d * 0.72, 0.034)
        add_part("str_r", w * 0.43, 0.0, 0.11, 0.034, d * 0.72, 0.034)
        add_part("str_m", 0.0, 0.0, 0.11, w * 0.84, 0.034, 0.030)

        # Sunflower seed saucer on tabletop
        p_plate = base_m @ Vector((0.14, 0.03, h + 0.008))
        self.cyl(f"{name}_plate", "white_plate", p_plate.x, p_plate.y, p_plate.z, 0.095, 0.115, 0.016, segs=16)
        self.cyl(f"{name}_seeds", "seeds", p_plate.x, p_plate.y, p_plate.z + 0.011, 0.078, 0.045, 0.018, segs=12)

        # Return tabletop glass positions for translucent glass mesh + add amber tea liquid inside
        g1 = base_m @ Vector((-0.18, -0.05, h))
        g2 = base_m @ Vector((-0.07, 0.09, h))
        for gi, gp in enumerate((g1, g2)):
            self.cyl(f"{name}_tea_{gi}", "iced_tea", gp.x, gp.y, gp.z + 0.044, 0.022, 0.028, 0.076, segs=10)
        return [g1, g2]

    def add_patio_umbrella(self, name: str, cx: float, cy: float, z_bot: float, radius: float = 0.90, pole_h: float = 2.42):
        """10-rib domed green patio umbrella with scalloped valance & concrete weighted base."""
        # Weighted concrete base + collar
        self.lathe(
            f"{name}_base", "curb",
            [(0.0, 0.0), (0.31, 0.0), (0.30, 0.06), (0.24, 0.11), (0.09, 0.13), (0.06, 0.22), (0.0, 0.22)],
            cx, cy, z_bot, segs=16,
        )
        # Brushed metal pole
        self.cyl(f"{name}_pole", "chrome", cx, cy, z_bot + pole_h * 0.5, 0.028, 0.026, pole_h, segs=12)
        # Top wooden/metal finial
        z_peak = z_bot + pole_h + 0.10
        self.lathe(
            f"{name}_finial", "chrome",
            [(0.0, 0.0), (0.05, 0.0), (0.04, 0.05), (0.025, 0.09), (0.0, 0.11)],
            cx, cy, z_peak - 0.02, segs=12,
        )

        # 10-panel ribbed domed canopy with slight sag between ribs + scalloped valance
        bm = bmesh.new()
        panels = 10
        sub = 2  # sub-divisions per panel for soft rib & scallop curve
        n_az = panels * sub
        rings_r = [0.0, 0.24, 0.56, 0.84, 1.0, 1.0]
        rings_z = [0.0, -0.04, -0.16, -0.32, -0.44, -0.58]  # last ring = valance
        ring_verts = []
        for ri, (rf, z_off) in enumerate(zip(rings_r, rings_z)):
            if ri == 0:
                ring_verts.append([bm.verts.new((0.0, 0.0, z_peak))])
            else:
                rverts = []
                for k in range(n_az):
                    ang = 2.0 * math.pi * k / n_az
                    # Distance along panel (0 at rib, 0.5 at panel center)
                    p_u = (k % sub) / sub
                    rib_bulge = math.cos(p_u * math.pi * 2.0)  # +1 at rib, -1 mid-panel
                    rad = radius * rf * (1.0 + (0.022 * rib_bulge if ri < 5 else 0.015 * rib_bulge))
                    z = z_peak + z_off
                    if ri == 5:
                        # Scalloped valance drops lower at panel centers
                        z -= 0.055 * (1.0 - rib_bulge) * 0.5
                    elif ri in (2, 3, 4):
                        z += 0.015 * rib_bulge
                    rverts.append(bm.verts.new((math.cos(ang) * rad, math.sin(ang) * rad, z)))
                ring_verts.append(rverts)

        # Outer surface + double-sided underside (solidified slightly for clean WebGPU culling)
        for ri in range(len(ring_verts) - 1):
            a, b = ring_verts[ri], ring_verts[ri + 1]
            if len(a) == 1:
                for k in range(n_az):
                    bm.faces.new((a[0], b[k], b[(k + 1) % n_az]))
            else:
                for k in range(n_az):
                    kn = (k + 1) % n_az
                    bm.faces.new((a[k], b[k], b[kn], a[kn]))
        # Solidify canopy by 1.6 cm so underside is solid and never paper-thin
        geom_orig = list(bm.faces)
        bmesh.ops.solidify(bm, geom=geom_orig, thickness=0.016)
        bmesh.ops.transform(bm, matrix=Matrix.Translation((cx, cy, 0.0)), verts=bm.verts)
        self._finish_mesh(f"{name}_canopy", bm, "umbrella_green", smooth=True)

        # Exposed underside metal rib struts
        z_hub = z_peak - 0.56
        for p in range(panels):
            ang = 2.0 * math.pi * p / panels
            p0 = Vector((cx, cy, z_hub))
            p1 = Vector((cx + math.cos(ang) * radius * 0.82, cy + math.sin(ang) * radius * 0.82, z_peak - 0.34))
            mid = (p0 + p1) * 0.5
            diff = p1 - p0
            quat = diff.normalized().to_track_quat("Z", "Y")
            bm_r = bmesh.new()
            bmesh.ops.create_cone(bm_r, cap_ends=False, segments=6, radius1=0.008, radius2=0.008, depth=diff.length)
            bmesh.ops.transform(bm_r, matrix=Matrix.Translation(mid) @ quat.to_matrix().to_4x4(), verts=bm_r.verts)
            self._finish_mesh(f"{name}_rib{p}", bm_r, "iron", smooth=True)

    def add_potted_plant(self, name: str, cx: float, cy: float, z_bot: float):
        """Terracotta pot with lush multi-leaf stylized green plant."""
        self.lathe(
            f"{name}_pot", "terracotta",
            [(0.0, 0.0), (0.12, 0.0), (0.165, 0.24), (0.185, 0.25), (0.185, 0.30), (0.155, 0.30), (0.15, 0.25), (0.0, 0.25)],
            cx, cy, z_bot, segs=16,
        )
        self.cyl(f"{name}_soil", "soil", cx, cy, z_bot + 0.255, 0.145, 0.145, 0.02, segs=12)
        # Central woody stems + 12 sculpted curved leaves
        self.cyl(f"{name}_stem", "wood_dark", cx, cy, z_bot + 0.38, 0.020, 0.012, 0.28, segs=8)
        for i in range(12):
            ang = i * (2.0 * math.pi / 12.0) + (0.22 if i % 2 else 0.0)
            tier = i % 3
            lz = z_bot + 0.34 + tier * 0.095
            tilt = math.radians(52 - tier * 14)
            llen = 0.20 - tier * 0.025
            lw = 0.088 - tier * 0.008
            bm = bmesh.new()
            # Diamond-elliptic arched leaf blade
            v0 = bm.verts.new((0.0, 0.0, 0.0))
            v1 = bm.verts.new((-lw * 0.65, llen * 0.42, 0.025))
            v2 = bm.verts.new((0.0, llen * 0.45, 0.012))
            v3 = bm.verts.new((lw * 0.65, llen * 0.42, 0.025))
            v4 = bm.verts.new((0.0, llen, -0.022))
            bm.faces.new((v0, v1, v2))
            bm.faces.new((v0, v2, v3))
            bm.faces.new((v1, v4, v2))
            bm.faces.new((v2, v4, v3))
            bmesh.ops.solidify(bm, geom=list(bm.faces), thickness=0.008)
            m = Matrix.Translation((cx, cy, lz)) @ Matrix.Rotation(ang, 4, "Z") @ Matrix.Rotation(tilt, 4, "X")
            bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
            self._finish_mesh(f"{name}_leaf{i}", bm, "foliage_hi" if tier == 2 else "foliage", smooth=True)


# ---------------------------------------------------------------------------
# Companion Non-Baked Meshes (Crisp Signboard, Glowing Lanterns, Translucent Glass)
# ---------------------------------------------------------------------------

def build_signboard_mesh(cx: float, cy: float, cz: float, w: float, h: float, tilt_deg: float = -6.0, local_y_off: float = -0.048) -> bpy.types.Object:
    """Dedicated crisp textured front face for 'TRÀ ĐÁ BÀ TƯ' so typography stays razor-sharp."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    # Plane facing -Y (front), offset cleanly proud of the backing board in the same tilted frame
    v0 = bm.verts.new((-w * 0.5, local_y_off, -h * 0.5))
    v1 = bm.verts.new((w * 0.5, local_y_off, -h * 0.5))
    v2 = bm.verts.new((w * 0.5, local_y_off, h * 0.5))
    v3 = bm.verts.new((-w * 0.5, local_y_off, h * 0.5))
    f = bm.faces.new((v0, v1, v2, v3))
    for l, uv in zip(f.loops, [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)]):
        l[uv_layer].uv = uv
    xform = Matrix.Translation((cx, cy, cz)) @ Matrix.Rotation(math.radians(tilt_deg), 4, "X")
    bmesh.ops.transform(bm, matrix=xform, verts=bm.verts)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    mesh = bpy.data.meshes.new("tra_da_signboard")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("tra_da_signboard", mesh)

    mat = bpy.data.materials.new("mat_tra_da_signboard")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    bsdf.inputs["Roughness"].default_value = 0.42
    img = load_tex("tex_signboard.png")
    img.pack()
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    obj.data.materials.append(mat)
    bpy.context.collection.objects.link(obj)
    return obj


def build_lanterns_mesh(positions: list[tuple[float, float, float]]) -> bpy.types.Object:
    """Warm glowing ribbed silk Vietnamese lanterns + hidden warm interior light bar."""
    bm = bmesh.new()
    for cx, cy, cz in positions:
        # Ribbed lantern globe (12 vertical segments with subtle pumpkin-rib undulation)
        segs = 14
        rings = [
            (0.06, -0.15), (0.135, -0.115), (0.178, -0.055),
            (0.190, 0.0), (0.178, 0.055), (0.135, 0.115), (0.06, 0.15),
        ]
        rv = []
        for r, z in rings:
            ring = []
            for i in range(segs):
                ang = 2.0 * math.pi * i / segs
                rib = 1.0 + 0.04 * math.cos(i * math.pi)
                ring.append(bm.verts.new((cx + math.cos(ang) * r * rib, cy + math.sin(ang) * r * rib, cz + z)))
            rv.append(ring)
        for ri in range(len(rv) - 1):
            a, b = rv[ri], rv[ri + 1]
            for i in range(segs):
                inext = (i + 1) % segs
                bm.faces.new((a[i], a[inext], b[inext], b[i]))
        bm.faces.new(tuple(reversed(rv[0])))
        bm.faces.new(tuple(rv[-1]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("tra_da_lanterns")
    bm.to_mesh(mesh)
    bm.free()
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    obj = bpy.data.objects.new("tra_da_lanterns", mesh)

    mat = bpy.data.materials.new("mat_tra_da_lanterns")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    bsdf.inputs["Base Color"].default_value = (*srgb(0.99, 0.78, 0.34), 1.0)
    bsdf.inputs["Roughness"].default_value = 0.52
    bsdf.inputs["Emission Color"].default_value = (*srgb(1.0, 0.70, 0.22), 1.0)
    bsdf.inputs["Emission Strength"].default_value = 1.65
    obj.data.materials.append(mat)
    bpy.context.collection.objects.link(obj)
    return obj


def build_glass_mesh(
    cabinet_box: tuple[float, float, float, float, float, float],
    side_window: tuple[float, float, float, float, float],
    tea_glass_pts: list[Vector],
) -> bpy.types.Object:
    """Translucent glass panes for candy cabinet, side window, and tiny iced tea glasses."""
    bm = bmesh.new()

    # 1. Slanted-front candy cabinet glass shell (front slant + top + left/right sides)
    cx, cy, z0, w, d, h = cabinet_box
    x0, x1 = cx - w * 0.5, cx + w * 0.5
    yb, yf = cy + d * 0.5, cy - d * 0.5
    yf_top = cy - d * 0.30
    z1 = z0 + h
    v_flb = bm.verts.new((x0, yf, z0))
    v_frb = bm.verts.new((x1, yf, z0))
    v_flt = bm.verts.new((x0, yf_top, z1))
    v_frt = bm.verts.new((x1, yf_top, z1))
    v_blb = bm.verts.new((x0, yb, z0))
    v_brb = bm.verts.new((x1, yb, z0))
    v_blt = bm.verts.new((x0, yb, z1))
    v_brt = bm.verts.new((x1, yb, z1))
    bm.faces.new((v_flb, v_frb, v_frt, v_flt))  # slanted front
    bm.faces.new((v_flt, v_frt, v_brt, v_blt))  # top
    bm.faces.new((v_blb, v_flb, v_flt, v_blt))  # left
    bm.faces.new((v_frb, v_brb, v_brt, v_frt))  # right

    # 2. Left side window glass pane
    wx, wy, wz, ww, wh = side_window
    m_win = Matrix.Translation((wx, wy, wz)) @ Matrix.Diagonal((0.015, ww, wh, 1.0))
    bmesh.ops.create_cube(bm, size=1.0, matrix=m_win)

    # 3. Iced tea glasses on sidewalk tables
    for pt in tea_glass_pts:
        m_g = Matrix.Translation((pt.x, pt.y, pt.z + 0.055))
        bmesh.ops.create_cone(bm, cap_ends=True, segments=10, radius1=0.026, radius2=0.034, depth=0.11, matrix=m_g)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("tra_da_glass")
    bm.to_mesh(mesh)
    bm.free()
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    obj = bpy.data.objects.new("tra_da_glass", mesh)

    mat = bpy.data.materials.new("mat_tra_da_glass")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    bsdf.inputs["Base Color"].default_value = (*srgb(0.84, 0.94, 0.96), 1.0)
    bsdf.inputs["Roughness"].default_value = 0.08
    bsdf.inputs["Metallic"].default_value = 0.05
    bsdf.inputs["Alpha"].default_value = 0.18
    mat.blend_method = "BLEND"
    obj.data.materials.append(mat)
    bpy.context.collection.objects.link(obj)
    return obj


# ---------------------------------------------------------------------------
# Main Kiosk Assembly (Matching Concept Art Proportions)
# ---------------------------------------------------------------------------

def build_kiosk_geometry() -> tuple[bpy.types.Object, list[bpy.types.Object]]:
    mats = make_palette()
    b = CraftBuilder(mats)

    # Footprint: 5.70 x 4.10 m (fits cleanly inside 5.8 x 4.2 m SERVICE_BUILDINGS lot)
    # 1. Beveled Hanoi stone curb + hexagonal brick apron
    b.beveled_box("curb_slab", "curb", 0.0, 0.0, 0.065, 5.70, 4.10, 0.13, bevel=0.032, segs=2, uv_scale=0.35)
    b.beveled_box("hex_apron", "hex_paver", 0.0, 0.0, 0.128, 5.36, 3.76, 0.016, bevel=0.005, segs=1, uv_scale=0.62)

    # Kiosk body shifted slightly left (x in [-2.48, +1.42], cx = -0.53, w = 3.90 m, y in [-0.24, +1.82], d = 2.06 m)
    # so the right side forms a clean open patio for the ribbed green umbrella & potted plant!
    kx0, kx1 = -2.48, 1.42
    kcx = 0.5 * (kx0 + kx1)  # -0.53
    kw = kx1 - kx0           # 3.90
    ky0, ky1 = -0.24, 1.82
    kcy = 0.5 * (ky0 + ky1)  # +0.79
    kd = ky1 - ky0           # 2.06
    z_floor = 0.13
    z_wall_top = 2.94

    # 2. Gray stone plinth base wrapping kiosk
    b.beveled_box("plinth_back", "plinth", kcx, ky1 - 0.12, z_floor + 0.17, kw + 0.12, 0.32, 0.34, bevel=0.022, segs=1)
    b.beveled_box("plinth_left", "plinth", kx0 + 0.12, kcy, z_floor + 0.17, 0.32, kd + 0.12, 0.34, bevel=0.022, segs=1)
    b.beveled_box("plinth_right", "plinth", kx1 - 0.12, kcy, z_floor + 0.17, 0.32, kd + 0.12, 0.34, bevel=0.022, segs=1)
    b.beveled_box("plinth_front_l", "plinth", kx0 + 0.35, ky0 + 0.10, z_floor + 0.17, 0.78, 0.30, 0.34, bevel=0.022, segs=1)
    b.beveled_box("plinth_front_r", "plinth", kx1 - 0.35, ky0 + 0.10, z_floor + 0.17, 0.78, 0.30, 0.34, bevel=0.022, segs=1)

    # 3. Warm yellow ochre stucco walls with REAL recessed open tea-counter bay!
    # Opening spans x in [-1.70, +0.64], z in [0.96, 2.48]
    open_x0, open_x1 = -1.70, 0.64
    open_z0, open_z1 = 0.96, 2.48
    wall_t = 0.22
    wh = z_wall_top - z_floor
    # Back wall, left wall, right wall
    b.beveled_box("wall_back", "stucco", kcx, ky1 - wall_t * 0.5, z_floor + wh * 0.5, kw, wall_t, wh, bevel=0.014, uv_scale=0.38)
    b.beveled_box("wall_left", "stucco", kx0 + wall_t * 0.5, kcy, z_floor + wh * 0.5, wall_t, kd, wh, bevel=0.014, uv_scale=0.38)
    b.beveled_box("wall_right", "stucco", kx1 - wall_t * 0.5, kcy, z_floor + wh * 0.5, wall_t, kd, wh, bevel=0.014, uv_scale=0.38)
    # Front wall cheeks (left & right of counter opening) + lintel above opening + apron below counter
    lw_w = open_x0 - kx0
    rw_w = kx1 - open_x1
    b.beveled_box("wall_fl", "stucco", kx0 + lw_w * 0.5, ky0 + wall_t * 0.5, z_floor + wh * 0.5, lw_w, wall_t, wh, bevel=0.014, uv_scale=0.38)
    b.beveled_box("wall_fr", "stucco", open_x1 + rw_w * 0.5, ky0 + wall_t * 0.5, z_floor + wh * 0.5, rw_w, wall_t, wh, bevel=0.014, uv_scale=0.38)
    lintel_h = z_wall_top - open_z1
    b.beveled_box("wall_lintel", "stucco", kcx, ky0 + wall_t * 0.5, open_z1 + lintel_h * 0.5, open_x1 - open_x0 + 0.04, wall_t, lintel_h, bevel=0.012, uv_scale=0.38)
    # Warm painted cozy interior backwall, ceiling & wooden display shelf visible behind counter!
    b.beveled_box("int_back", "interior", kcx, ky1 - wall_t - 0.04, z_floor + wh * 0.5, kw - 0.44, 0.08, wh - 0.16, bevel=0.005, uv_scale=0.4)
    b.beveled_box("int_ceil", "wood_dark", kcx, kcy, open_z1 + 0.06, kw - 0.44, kd - 0.44, 0.08, bevel=0.005)
    # Interior wooden cupboard shelf on back-left wall with colorful jars & mugs
    b.beveled_box("int_shelf_box", "wood_dark", -1.18, 1.38, 1.82, 1.02, 0.34, 0.88, bevel=0.012)
    b.beveled_box("int_shelf_mid", "wood_table", -1.18, 1.28, 1.82, 0.96, 0.32, 0.04, bevel=0.006)
    b.beveled_box("int_shelf_top", "wood_table", -1.18, 1.28, 2.24, 1.08, 0.38, 0.05, bevel=0.008)
    for jx, jz, jk in ((-1.46, 1.94, "jar_gold"), (-1.18, 1.94, "jar_coral"), (-0.90, 1.94, "jar_mint"),
                       (-1.38, 1.54, "jar_amber"), (-1.05, 1.54, "white_plate")):
        b.cyl(f"int_jar_{jx:.2f}_{jz:.2f}", jk, jx, 1.22, jz, 0.065, 0.065, 0.17, segs=12)
        b.cyl(f"int_lid_{jx:.2f}_{jz:.2f}", "wood_dark", jx, 1.22, jz + 0.095, 0.058, 0.055, 0.03, segs=12)

    # 4. Chunky beveled French-colonial cream corner pilasters & stepped 3-tier cornice
    pil_w = 0.30
    for px_i, px in enumerate((kx0 + 0.08, kx1 - 0.08)):
        for py_i, py in enumerate((ky0 + 0.08, ky1 - 0.08)):
            tag = f"pil_{px_i}_{py_i}"
            # Base plinth block
            b.beveled_box(f"{tag}_base", "cream", px, py, z_floor + 0.24, pil_w + 0.08, pil_w + 0.08, 0.48, bevel=0.022, segs=1)
            # Shaft
            b.beveled_box(f"{tag}_shaft", "cream", px, py, z_floor + 1.52, pil_w, pil_w, 2.15, bevel=0.018, segs=1)
            # Capital collar
            b.beveled_box(f"{tag}_cap", "cream", px, py, z_wall_top - 0.16, pil_w + 0.09, pil_w + 0.09, 0.16, bevel=0.016, segs=1)

    # Stepped cream cornice wrapping all 4 sides
    b.beveled_box("cornice_1", "cream", kcx, kcy, z_wall_top - 0.04, kw + 0.18, kd + 0.18, 0.11, bevel=0.016, segs=1)
    b.beveled_box("cornice_2", "cream", kcx, kcy, z_wall_top + 0.07, kw + 0.34, kd + 0.34, 0.12, bevel=0.020, segs=1)
    b.beveled_box("cornice_3", "cream", kcx, kcy, z_wall_top + 0.16, kw + 0.44, kd + 0.44, 0.08, bevel=0.016, segs=1)

    # 5. Authentic Sloped Gable Terracotta Roof ('ngói vảy cá') + Gable Triangles + Exposed Rafters + Rounded Ridge
    z_roof_base = z_wall_top + 0.19
    z_roof_peak = z_roof_base + 1.12
    rx0, rx1 = kx0 - 0.34, kx1 + 0.34
    ry_front = ky0 - 0.42
    ry_back = ky1 + 0.42

    b.add_roof_slope("roof_front", rx0, rx1, kcy, ry_front, z_roof_peak, z_roof_base - 0.02, thickness=0.095)
    b.add_roof_slope("roof_back", rx0, rx1, kcy, ry_back, z_roof_peak, z_roof_base - 0.02, thickness=0.095)
    # Left & right gable end triangles
    b.add_gable_triangle("gable_l", kx0 + 0.09, ky0 + 0.06, ky1 - 0.06, z_roof_base - 0.02, z_roof_peak - 0.06, thick=0.18)
    b.add_gable_triangle("gable_r", kx1 - 0.09, ky0 + 0.06, ky1 - 0.06, z_roof_base - 0.02, z_roof_peak - 0.06, thick=0.18)
    # Thick rounded terracotta ridge beam + ornamental end caps
    b.cyl("roof_ridge", "clay_ridge", kcx, kcy, z_roof_peak + 0.04, 0.105, 0.105, (rx1 - rx0) + 0.06,
          segs=14, rot=(0.0, math.pi * 0.5, 0.0))
    for side_x in (rx0 - 0.02, rx1 + 0.02):
        b.cyl(f"ridge_cap_{side_x:.2f}", "clay_ridge", side_x, kcy, z_roof_peak + 0.07, 0.125, 0.09, 0.11,
              segs=12, rot=(0.0, math.pi * 0.5, 0.0))
    # Dark wooden exposed rafters peeking out along front & back eaves + gable purlins
    n_rafters = 9
    for i in range(n_rafters):
        rx = rx0 + 0.22 + (rx1 - rx0 - 0.44) * (i / (n_rafters - 1))
        b.beveled_box(f"rafter_f_{i}", "wood_dark", rx, ry_front + 0.18, z_roof_base - 0.06, 0.09, 0.34, 0.10, bevel=0.012)
        b.beveled_box(f"rafter_b_{i}", "wood_dark", rx, ry_back - 0.18, z_roof_base - 0.06, 0.09, 0.34, 0.10, bevel=0.012)
    # Gable verge purlin ends peeking out left & right
    for t_p in (0.25, 0.58, 0.88):
        yp_f = kcy + (ry_front - kcy) * t_p
        yp_b = kcy + (ry_back - kcy) * t_p
        zp = z_roof_peak + (z_roof_base - z_roof_peak) * t_p - 0.11
        for sx_p in (rx0 + 0.16, rx1 - 0.16):
            b.beveled_box(f"purlin_f_{sx_p:.2f}_{t_p:.2f}", "wood_dark", sx_p, yp_f, zp, 0.36, 0.09, 0.10, bevel=0.010)
            b.beveled_box(f"purlin_b_{sx_p:.2f}_{t_p:.2f}", "wood_dark", sx_p, yp_b, zp, 0.36, 0.09, 0.10, bevel=0.010)

    # 6. Vintage Signboard Housing & Frame ('TRÀ ĐÁ BÀ TƯ') mounted cleanly proud in front of the front eave
    sign_cx, sign_cy, sign_cz = kcx, ky0 - 0.50, z_wall_top + 0.30
    sign_w, sign_h = 2.34, 0.68
    tilt = math.radians(-7.0)
    b.beveled_box("sign_backing", "shutter_green", sign_cx, sign_cy, sign_cz, sign_w + 0.12, 0.082, sign_h + 0.10,
                  bevel=0.015, segs=1, rot=(tilt, 0.0, 0.0))
    # Iron brackets holding signboard cleanly to cornice & roof eave
    for bx in (sign_cx - 0.78, sign_cx + 0.78):
        b.beveled_box(f"sign_brk_{bx:.2f}", "iron", bx, ky0 - 0.22, sign_cz - 0.06, 0.05, 0.52, 0.05, bevel=0.006)

    # 7. Scalloped Striped Retractable Awning + Iron Roller & Side Arms
    awn_x0, awn_x1 = kx0 + 0.24, kx1 - 0.24
    b.add_scalloped_awning("awning", awn_x0, awn_x1, ky0 - 0.06, 2.74, depth=0.96, drop=0.38, stripes=11)
    # Roller tube & iron support arms
    b.cyl("awn_roller", "iron", kcx, ky0 - 0.06, 2.76, 0.032, 0.032, awn_x1 - awn_x0 + 0.10, segs=10, rot=(0.0, math.pi * 0.5, 0.0))
    b.cyl("awn_frontbar", "iron", kcx, ky0 - 1.02, 2.34, 0.020, 0.020, awn_x1 - awn_x0 + 0.04, segs=8, rot=(0.0, math.pi * 0.5, 0.0))
    for sx_a in (awn_x0 + 0.06, awn_x1 - 0.06):
        p0 = Vector((sx_a, ky0 - 0.02, 2.18))
        p1 = Vector((sx_a, ky0 - 0.98, 2.34))
        mid = (p0 + p1) * 0.5
        diff = p1 - p0
        quat = diff.normalized().to_track_quat("Z", "Y")
        bm_arm = bmesh.new()
        bmesh.ops.create_cone(bm_arm, cap_ends=True, segments=8, radius1=0.018, radius2=0.018, depth=diff.length)
        bmesh.ops.transform(bm_arm, matrix=Matrix.Translation(mid) @ quat.to_matrix().to_4x4(), verts=bm_arm.verts)
        b._finish_mesh(f"awn_arm_{sx_a:.2f}", bm_arm, "iron", smooth=True)

    # 8. Dark-Green Louvered Wooden Shutters (front opening + left side window)
    # Front opening timber frame
    b.beveled_box("open_frame_l", "shutter_green", open_x0 + 0.03, ky0 + 0.04, 1.72, 0.08, 0.14, 1.54, bevel=0.010)
    b.beveled_box("open_frame_r", "shutter_green", open_x1 - 0.03, ky0 + 0.04, 1.72, 0.08, 0.14, 1.54, bevel=0.010)
    b.beveled_box("open_frame_t", "shutter_green", kcx, ky0 + 0.04, open_z1 - 0.03, open_x1 - open_x0, 0.14, 0.09, bevel=0.010)
    # Front left shutter swung proudly OUTWARD in front of front wall (-Y side), same for front right!
    b.add_louvered_shutter("shutter_fl", open_x0, ky0 - 0.04, open_z0 + 0.02, 0.54, 1.48, yaw_rad=math.radians(-164), slats=12)
    b.add_louvered_shutter("shutter_fr", open_x1, ky0 - 0.04, open_z0 + 0.02, 0.54, 1.48, yaw_rad=math.radians(-20), slats=12)

    # Left side window with cream lintel/sill, green outer frame, dark recessed glazing & 2 open louvered shutters
    sw_y, sw_z, sw_w, sw_h = kcy - 0.04, 1.62, 0.88, 1.06
    b.beveled_box("side_win_lintel", "cream", kx0 - 0.04, sw_y, sw_z + sw_h * 0.5 + 0.10, 0.14, sw_w + 0.24, 0.12, bevel=0.016, segs=1)
    b.beveled_box("side_win_sill", "cream", kx0 - 0.05, sw_y, sw_z - sw_h * 0.5 - 0.06, 0.18, sw_w + 0.22, 0.09, bevel=0.014, segs=1)
    b.beveled_box("side_win_back", "win_dark", kx0 - 0.01, sw_y, sw_z, 0.06, sw_w, sw_h, bevel=0.004)
    # 4 perimeter frame bars (keeps dark glass backing clearly visible!)
    b.beveled_box("side_win_ft", "shutter_green", kx0 - 0.03, sw_y, sw_z + sw_h * 0.5 + 0.02, 0.09, sw_w + 0.10, 0.06, bevel=0.008)
    b.beveled_box("side_win_fb", "shutter_green", kx0 - 0.03, sw_y, sw_z - sw_h * 0.5 - 0.02, 0.09, sw_w + 0.10, 0.06, bevel=0.008)
    b.beveled_box("side_win_fl", "shutter_green", kx0 - 0.03, sw_y - sw_w * 0.5 - 0.02, sw_z, 0.09, 0.06, sw_h + 0.08, bevel=0.008)
    b.beveled_box("side_win_fr", "shutter_green", kx0 - 0.03, sw_y + sw_w * 0.5 + 0.02, sw_z, 0.09, 0.06, sw_h + 0.08, bevel=0.008)
    b.beveled_box("side_win_mull_v", "shutter_green", kx0 - 0.04, sw_y, sw_z, 0.05, 0.04, sw_h, bevel=0.005)
    b.beveled_box("side_win_mull_h", "shutter_green", kx0 - 0.04, sw_y, sw_z, 0.05, sw_w, 0.04, bevel=0.005)
    b.add_louvered_shutter("shutter_sl", kx0 - 0.05, sw_y - sw_w * 0.5, sw_z - sw_h * 0.5, 0.44, sw_h, yaw_rad=math.radians(-108), slats=10)
    b.add_louvered_shutter("shutter_sr", kx0 - 0.05, sw_y + sw_w * 0.5, sw_z - sw_h * 0.5, 0.44, sw_h, yaw_rad=math.radians(102), slats=10)

    # 9. Lantern Hardware (caps, cords, red tassels — glowing globes built in companion mesh)
    lantern_pos = [(open_x0 + 0.16, ky0 - 0.54, 1.98), (open_x1 - 0.16, ky0 - 0.54, 1.98)]
    for li, (lx, ly, lz) in enumerate(lantern_pos):
        b.cyl(f"lan_cord_{li}", "iron", lx, ly, lz + 0.32, 0.008, 0.008, 0.36, segs=6)
        b.cyl(f"lan_top_{li}", "wood_dark", lx, ly, lz + 0.16, 0.072, 0.062, 0.032, segs=10)
        b.cyl(f"lan_bot_{li}", "wood_dark", lx, ly, lz - 0.16, 0.062, 0.072, 0.032, segs=10)
        b.cyl(f"lan_tassel_{li}", "tassel_red", lx, ly, lz - 0.24, 0.022, 0.010, 0.13, segs=8)

    # 10. Paneled Dark-Wood Tea Counter + Brackets + Handcrafted Countertop Props
    cnt_w = open_x1 - open_x0 + 0.12
    cnt_y = ky0 + 0.04
    cnt_top_z = 0.96
    # Main counter body
    b.beveled_box("counter_body", "wood_dark", kcx, cnt_y + 0.16, z_floor + 0.40, cnt_w - 0.12, 0.54, 0.80, bevel=0.015, uv_scale=0.7)
    # 3 recessed decorative front panels
    for pi in range(3):
        px = kcx + (pi - 1) * 0.72
        b.beveled_box(f"cnt_panel_{pi}", "wood_table", px, cnt_y - 0.12, z_floor + 0.41, 0.56, 0.04, 0.58, bevel=0.010, uv_scale=0.8)
    # Thick overhanging beveled dark-wood countertop slab + corbel brackets
    b.beveled_box("counter_top", "wood_dark", kcx, cnt_y + 0.04, cnt_top_z, cnt_w + 0.14, 0.76, 0.075, bevel=0.016, segs=2, uv_scale=0.75)
    for bx in (open_x0 + 0.06, open_x1 - 0.06):
        b.beveled_box(f"cnt_corbel_{bx:.2f}", "wood_dark", bx, cnt_y - 0.18, cnt_top_z - 0.12, 0.08, 0.24, 0.18, bevel=0.012)

    z_cnt = cnt_top_z + 0.038
    # 10a. Glass Candy Cabinet Frame + Shelves + 6 Colorful Stylized Snack Jars (left of counter)
    cab_cx, cab_cy, cab_w, cab_d, cab_h = -1.24, cnt_y + 0.04, 0.66, 0.36, 0.52
    b.beveled_box("cab_base", "wood_table", cab_cx, cab_cy, z_cnt + 0.018, cab_w, cab_d, 0.036, bevel=0.008)
    b.beveled_box("cab_shelf", "wood_table", cab_cx, cab_cy + 0.02, z_cnt + 0.26, cab_w - 0.05, cab_d - 0.08, 0.022, bevel=0.005)
    b.beveled_box("cab_top_rim", "wood_table", cab_cx, cab_cy + 0.03, z_cnt + cab_h, cab_w, cab_d * 0.80, 0.026, bevel=0.006)
    # 4 corner frame posts (front 2 slanted back slightly)
    for sx in (-1, 1):
        b.beveled_box(f"cab_post_b_{sx}", "wood_dark", cab_cx + sx * (cab_w * 0.48), cab_cy + cab_d * 0.46, z_cnt + cab_h * 0.5, 0.028, 0.028, cab_h, bevel=0.004)
        b.beveled_box(f"cab_post_f_{sx}", "wood_dark", cab_cx + sx * (cab_w * 0.48), cab_cy - cab_d * 0.40, z_cnt + cab_h * 0.5, 0.028, 0.028, cab_h, bevel=0.004, rot=(math.radians(-8), 0.0, 0.0))
    # 6 colorful candy/snack jars inside cabinet (3 bottom, 3 top)
    jar_colors = ["jar_coral", "jar_gold", "jar_mint", "jar_amber", "jar_coral", "jar_gold"]
    for idx in range(6):
        row = idx // 3
        col = idx % 3
        jx = cab_cx + (col - 1) * 0.18
        jy = cab_cy + 0.02
        jz = z_cnt + 0.036 + row * 0.235
        b.cyl(f"cab_jar_{idx}", jar_colors[idx], jx, jy, jz + 0.085, 0.062, 0.062, 0.17, segs=12)
        b.cyl(f"cab_jlid_{idx}", "thermos_red" if idx % 2 == 0 else "wood_dark", jx, jy, jz + 0.18, 0.056, 0.052, 0.028, segs=12)

    # 10b. Classic Red Rạng Đông Thermos ('phích nước đỏ')
    tx, ty = -0.64, cnt_y - 0.02
    b.lathe(
        "thermos_body", "thermos_red",
        [(0.0, 0.0), (0.072, 0.0), (0.078, 0.02), (0.078, 0.29), (0.064, 0.34), (0.052, 0.35), (0.0, 0.35)],
        tx, ty, z_cnt, segs=16,
    )
    b.cyl("thermos_base", "chrome", tx, ty, z_cnt + 0.015, 0.080, 0.080, 0.030, segs=16)
    b.cyl("thermos_collar", "chrome", tx, ty, z_cnt + 0.31, 0.074, 0.066, 0.040, segs=16)
    b.cyl("thermos_cap", "chrome", tx, ty, z_cnt + 0.385, 0.050, 0.044, 0.070, segs=14)
    b.beveled_box("thermos_handle", "thermos_red", tx + 0.095, ty, z_cnt + 0.19, 0.042, 0.022, 0.16, bevel=0.008)

    # 10c. Wooden Tea Tray + Ceramic Teapot + 3 Tiny Cups
    px_t, py_t = -0.18, cnt_y - 0.04
    b.beveled_box("tea_tray", "wood_table", px_t, py_t, z_cnt + 0.014, 0.40, 0.24, 0.028, bevel=0.007)
    b.lathe(
        "teapot", "ceramic",
        [(0.0, 0.0), (0.060, 0.0), (0.085, 0.045), (0.082, 0.105), (0.052, 0.135), (0.060, 0.145), (0.020, 0.155), (0.024, 0.175), (0.0, 0.180)],
        px_t - 0.07, py_t, z_cnt + 0.028, segs=14,
    )
    b.cyl("teapot_spout", "ceramic", px_t - 0.16, py_t, z_cnt + 0.11, 0.016, 0.010, 0.09, segs=8, rot=(0.0, math.radians(-52), 0.0))
    b.beveled_box("teapot_handle", "ceramic", px_t + 0.02, py_t, z_cnt + 0.105, 0.045, 0.018, 0.075, bevel=0.006)
    for ci, (dcx, dcy) in enumerate(((0.08, -0.04), (0.14, 0.03), (0.05, 0.05))):
        b.cyl(f"teacup_{ci}", "ceramic", px_t + dcx, py_t + dcy, z_cnt + 0.054, 0.020, 0.026, 0.048, segs=10)

    # 10d. Blue Plastic Ice Bucket ('thùng đá xanh')
    bx_i, by_i = 0.34, cnt_y + 0.02
    b.cyl("ice_bucket", "bucket_blue", bx_i, by_i, z_cnt + 0.13, 0.105, 0.128, 0.26, segs=16)
    b.cyl("ice_lid", "white_plate", bx_i, by_i, z_cnt + 0.268, 0.134, 0.130, 0.026, segs=16)
    b.beveled_box("ice_knob", "bucket_blue", bx_i, by_i, z_cnt + 0.292, 0.06, 0.028, 0.026, bevel=0.008)

    # 11. Sidewalk Seating Clusters (Natural angles — NOT rigid mirrored robots!)
    glass_pts: list[Vector] = []
    glass_pts += b.add_low_tea_table("table_left", -1.24, -1.18, z_floor, yaw_deg=7.0)
    glass_pts += b.add_low_tea_table("table_right", 0.56, -1.24, z_floor, yaw_deg=-6.0)

    # Authentic Vietnamese plastic stools around tables
    stools = [
        ("stool_l1", "stool_red", -1.82, -1.06, 18.0),
        ("stool_l2", "stool_blue", -1.16, -1.66, -14.0),
        ("stool_l3", "stool_blue", -1.36, -0.76, 8.0),
        ("stool_r1", "stool_red", 0.02, -1.04, 24.0),
        ("stool_r2", "stool_blue", 0.74, -1.72, -11.0),
        ("stool_r3", "stool_red", 0.98, -0.84, -26.0),
    ]
    for sname, scol, sx, sy, syaw in stools:
        b.add_plastic_stool(sname, scol, sx, sy, z_floor, yaw_deg=syaw)

    # Neat stack of 3 spare stools tucked casually between the two tables (matches concept!)
    for si, (scol, syaw) in enumerate((("stool_red", 4.0), ("stool_blue", 8.0), ("stool_blue", 3.0))):
        b.add_plastic_stool(f"stool_stack_{si}", scol, -0.34, -1.10, z_floor + si * 0.072, yaw_deg=syaw)

    # 12. Ribbed Green Patio Umbrella on open right terrace (clean separation from awning & roof!)
    b.add_patio_umbrella("umbrella", 1.98, -1.04, z_floor, radius=0.86, pole_h=2.36)

    # 13. Potted Terracotta Plant nestled beside right kiosk pilaster
    b.add_potted_plant("plant", 1.82, 0.24, z_floor)

    # 14. Join all opaque meshes into ONE single bake-ready mesh `tra_da_opaque`
    bpy.ops.object.select_all(action="DESELECT")
    for obj in b.objs:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = b.objs[0]
    bpy.ops.object.join()
    opaque = bpy.context.active_object
    opaque.name = "tra_da_opaque"
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Companion meshes (Signboard, Glowing Lanterns, Translucent Glass)
    sign_obj = build_signboard_mesh(sign_cx, sign_cy, sign_cz, sign_w, sign_h, tilt_deg=-7.0, local_y_off=-0.044)
    lantern_obj = build_lanterns_mesh(lantern_pos)
    glass_obj = build_glass_mesh(
        cabinet_box=(cab_cx, cab_cy, z_cnt + 0.036, cab_w - 0.02, cab_d - 0.02, cab_h - 0.036),
        side_window=(kx0 - 0.01, sw_y, sw_z, sw_w, sw_h),
        tea_glass_pts=glass_pts,
    )
    return opaque, [sign_obj, lantern_obj, glass_obj]


# ---------------------------------------------------------------------------
# Cycles 2K PBR + Warm Ambient Occlusion Atlas Baking
# ---------------------------------------------------------------------------

def bake_opaque_atlas(opaque: bpy.types.Object, color_size: int = 1024, aux_size: int = 512):
    """Unwrap opaque mesh to UV_Bake, bake Color + Warm Cycles AO (1024) + Normal (512) into 1 compact PBR material."""
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.use_denoising = False

    # Create non-overlapping Smart UV Pack layer `UV_Bake` while preserving `UV_Source` for source textures
    uv_bake = opaque.data.uv_layers.new(name="UV_Bake")
    opaque.data.uv_layers.active = uv_bake
    uv_bake.active_render = True

    bpy.ops.object.select_all(action="DESELECT")
    opaque.select_set(True)
    bpy.context.view_layer.objects.active = opaque
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66.0), island_margin=0.006, area_weight=0.0)
    bpy.ops.object.mode_set(mode="OBJECT")

    def prepare_target_image(img_name: str, sz: int, is_data: bool) -> bpy.types.Image:
        img = bpy.data.images.new(name=img_name, width=sz, height=sz, alpha=False, float_buffer=True)
        img.colorspace_settings.name = "Non-Color" if is_data else "sRGB"
        for mat in opaque.data.materials:
            nt = mat.node_tree
            node = nt.nodes.get("_BAKE_TARGET") or nt.nodes.new("ShaderNodeTexImage")
            node.name = "_BAKE_TARGET"
            node.image = img
            nt.nodes.active = node
        return img

    scene.render.bake.margin = 6
    scene.render.bake.use_clear = True

    # Pass 1: Pure Albedo (Color only, 1 sample -> instant)
    print(f"Baking DIFFUSE color ({color_size})...", flush=True)
    scene.cycles.samples = 1
    scene.render.bake.use_pass_direct = False
    scene.render.bake.use_pass_indirect = False
    scene.render.bake.use_pass_color = True
    img_col = prepare_target_image("bake_col", color_size, is_data=False)
    bpy.ops.object.bake(type="DIFFUSE")

    # Pass 2: Tangent-Space Normal (512, 1 sample -> instant)
    print(f"Baking NORMAL ({aux_size})...", flush=True)
    scene.cycles.samples = 1
    scene.render.bake.normal_space = "TANGENT"
    img_nrm = prepare_target_image("bake_nrm", aux_size, is_data=True)
    bpy.ops.object.bake(type="NORMAL")

    # Pass 3: Crisp Cycles Ambient Occlusion via ShaderNodeAmbientOcclusion(Distance=0.72m) -> EMIT
    print(f"Baking CYCLES AO ({color_size}, distance=0.72m)...", flush=True)
    scene.cycles.samples = 24
    img_ao = prepare_target_image("bake_ao", color_size, is_data=True)
    for mat in opaque.data.materials:
        nt = mat.node_tree
        out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
        ao_node = nt.nodes.new("ShaderNodeAmbientOcclusion")
        ao_node.samples = 12
        ao_node.inputs["Distance"].default_value = 0.72
        emit = nt.nodes.new("ShaderNodeEmission")
        nt.links.new(ao_node.outputs["AO"], emit.inputs["Color"])
        nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])
    bpy.ops.object.bake(type="EMIT")

    # Composite warm stylized AO into Albedo
    print("Compositing Warm AO into Compact 1K Atlas...", flush=True)
    col_px = np.array(img_col.pixels[:], dtype=np.float32).reshape(color_size, color_size, 4)
    ao_px = np.array(img_ao.pixels[:], dtype=np.float32).reshape(color_size, color_size, 4)[:, :, 0:1]
    ao_curve = np.power(np.clip(ao_px, 0.0, 1.0), 0.85)
    shadow_tint = np.array([0.46, 0.41, 0.36], dtype=np.float32).reshape(1, 1, 3)
    ao_rgb = shadow_tint + (1.0 - shadow_tint) * ao_curve

    comp_lin = np.clip(col_px[:, :, :3] * ao_rgb, 0.0, 1.0)
    comp_rgba = np.ones_like(col_px)
    comp_rgba[:, :, :3] = comp_lin
    final_col = pack_rgba_f32("tra_da_atlas_col", comp_rgba, is_data=False)

    nrm_px = np.array(img_nrm.pixels[:], dtype=np.float32).reshape(aux_size, aux_size, 4)
    final_nrm = pack_rgba_f32("tra_da_atlas_nrm", nrm_px, is_data=True)

    # Single compact PBR material: 1024 BaseColor+AO + 512 Normal + scalar stylized matte Roughness (0.72)
    final_mat = bpy.data.materials.new("mat_tra_da_atlas")
    final_mat.use_nodes = True
    nt = final_mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    bsdf.inputs["Roughness"].default_value = 0.72

    t_col = nt.nodes.new("ShaderNodeTexImage")
    t_col.image = final_col
    nt.links.new(t_col.outputs["Color"], bsdf.inputs["Base Color"])

    t_nrm = nt.nodes.new("ShaderNodeTexImage")
    t_nrm.image = final_nrm
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nmap.inputs["Strength"].default_value = 0.82
    nt.links.new(t_nrm.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    opaque.data.materials.clear()
    opaque.data.materials.append(final_mat)

    # Remove all source UV layers so exported GLB has ONLY the baked UV channel
    print("UV layers before cleanup:", [l.name for l in opaque.data.uv_layers], flush=True)
    for layer in list(opaque.data.uv_layers):
        if layer.name != "UV_Bake":
            opaque.data.uv_layers.remove(layer)
    uv_final = opaque.data.uv_layers[0]
    uv_final.name = "UVMap"
    opaque.data.uv_layers.active = uv_final
    uv_final.active_render = True
    uv_vals = [d.uv.x for d in uv_final.data[:20]]
    print("UV layers after cleanup:", [l.name for l in opaque.data.uv_layers], "sample_u:", [round(x, 3) for x in uv_vals[:6]], flush=True)


# ---------------------------------------------------------------------------
# Preview Renders & Export
# ---------------------------------------------------------------------------

def render_previews(objs: list[bpy.types.Object]):
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 1024
    scene.render.resolution_y = 768
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"

    world = bpy.data.worlds.new("PreviewWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs[0].default_value = (0.74, 0.82, 0.90, 1.0)
    bg.inputs[1].default_value = 0.85

    sun_data = bpy.data.lights.new("Sun", type="SUN")
    sun_data.energy = 3.2
    sun_data.angle = math.radians(3.5)
    sun = bpy.data.objects.new("Sun", sun_data)
    sun.rotation_euler = (math.radians(48), math.radians(16), math.radians(-35))
    scene.collection.objects.link(sun)

    fill_data = bpy.data.lights.new("Fill", type="AREA")
    fill_data.energy = 65.0
    fill_data.size = 6.0
    fill_data.color = (0.86, 0.92, 1.0)
    fill = bpy.data.objects.new("Fill", fill_data)
    fill.location = (-5.5, -5.0, 4.5)
    fill.rotation_euler = (Vector((0, 0, 1.4)) - fill.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(fill)

    cam_data = bpy.data.cameras.new("Cam")
    cam_data.lens = 40
    cam = bpy.data.objects.new("Cam", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam

    views = [
        ("preview_front_left.png", Vector((-5.6, -5.8, 3.2)), Vector((0.0, -0.1, 1.55))),
        ("preview_front_right.png", Vector((6.2, -5.8, 3.4)), Vector((0.0, -0.1, 1.55))),
        ("preview_closeup.png", Vector((-1.6, -3.5, 1.95)), Vector((-0.55, -0.35, 1.15))),
    ]
    for fname, loc, tgt in views:
        cam.location = loc
        cam.rotation_euler = (tgt - loc).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(PREVIEW_DIR, fname)
        bpy.ops.render.render(write_still=True)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 0

    opaque, companions = build_kiosk_geometry()
    bake_opaque_atlas(opaque, color_size=1024, aux_size=512)

    all_objs = [opaque, *companions]

    # Measure final stats
    min_v = Vector((1e9, 1e9, 1e9))
    max_v = Vector((-1e9, -1e9, -1e9))
    total_tris = 0
    for o in all_objs:
        o.data.calc_loop_triangles()
        total_tris += len(o.data.loop_triangles)
        for c in o.bound_box:
            w = o.matrix_world @ Vector(c)
            min_v.x = min(min_v.x, w.x); min_v.y = min(min_v.y, w.y); min_v.z = min(min_v.z, w.z)
            max_v.x = max(max_v.x, w.x); max_v.y = max(max_v.y, w.y); max_v.z = max(max_v.z, w.z)

    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)

    bpy.ops.object.select_all(action="DESELECT")
    for o in all_objs:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=GLB_OUT,
        use_selection=True,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_meshopt_compression_enable=True,
        export_meshopt_extension="EXT_meshopt_compression",
        export_draco_mesh_compression_enable=False,
        export_image_format="WEBP",
        export_image_quality=84,
    )

    disk_kb = os.path.getsize(GLB_OUT) / 1024.0
    gz_kb = len(gzip.compress(open(GLB_OUT, "rb").read(), compresslevel=6)) / 1024.0
    size = tuple(round(max_v[i] - min_v[i], 3) for i in range(3))
    print(f"EXPORTED npc_tra_da_ba_tu.glb: meshes={len(all_objs)} tris={total_tris} size={size} disk={disk_kb:.1f}KB gz={gz_kb:.1f}KB", flush=True)

    render_previews(all_objs)
    print(f"PREVIEWS SAVED TO {PREVIEW_DIR}", flush=True)


if __name__ == "__main__":
    main()
