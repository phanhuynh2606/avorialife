# Dựng Nhà Thờ Lớn Hà Nội (40 Nhà Chung) trong Blender 5.3 — kiến trúc Neo-Gothic thực tế + design/landmarks/nha_tho_sheet.png.
# Xuất: design/landmarks/nha_tho_lon.blend, design/landmarks/nha_tho_lon_preview.png, apps/web/public/models/city/nha_tho_lon.glb.
# Chạy: blender -b --factory-startup --python scripts/build-nha-tho-lon.py
import bpy
import bmesh
import math
import os
import numpy as np
from mathutils import Vector, Matrix

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BLEND_OUT = os.path.join(ROOT, "design", "landmarks", "nha_tho_lon.blend")
PREVIEW_OUT = os.path.join(ROOT, "design", "landmarks", "nha_tho_lon_preview.png")
GLB_OUT = os.path.join(ROOT, "apps", "web", "public", "models", "city", "nha_tho_lon.glb")

# Kích thước thực khớp HANOI_MAP.landmarks (nha_tho_lon: w=22, d=38, -Y = mặt tiền nhìn ra Quảng trường Nhà Chung → +Z glTF)
W = 22.0
D = 38.0
Y_FRONT = -D / 2.0  # -19.0
TOWER_W = 6.3
TOWER_H = 26.2
NAVE_W = 10.2
NAVE_WALL_H = 15.2
AISLE_H = 9.4


def tileable_noise(size: int, period: int, seed: int) -> np.ndarray:
    rng = np.random.default_rng(seed)
    grid = rng.random((period, period), dtype=np.float32)
    y = np.linspace(0, period, size, endpoint=False, dtype=np.float32)
    x = np.linspace(0, period, size, endpoint=False, dtype=np.float32)
    xi, yi = np.floor(x).astype(np.int32), np.floor(y).astype(np.int32)
    xf, yf = x - xi, y - yi
    sx, sy = xf * xf * (3.0 - 2.0 * xf), yf * yf * (3.0 - 2.0 * yf)
    x0, x1 = xi % period, (xi + 1) % period
    y0, y1 = yi % period, (yi + 1) % period
    top = grid[np.ix_(y0, x0)] + (grid[np.ix_(y0, x1)] - grid[np.ix_(y0, x0)]) * sx[None, :]
    bot = grid[np.ix_(y1, x0)] + (grid[np.ix_(y1, x1)] - grid[np.ix_(y1, x0)]) * sx[None, :]
    return top + (bot - top) * sy[:, None]


def fbm(size: int, octaves: list[tuple[int, float]], seed: int) -> np.ndarray:
    out = np.zeros((size, size), dtype=np.float32)
    total = 0.0
    for i, (p, w) in enumerate(octaves):
        out += tileable_noise(size, p, seed + i * 41) * w
        total += w
    return out / max(total, 1e-6)


def height_to_normal(h: np.ndarray, strength: float = 2.0) -> np.ndarray:
    dx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * strength
    dy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * strength
    nx, ny, nz = -dx, -dy, np.ones_like(h)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
    return np.clip(np.stack([(nx * inv) * 0.5 + 0.5, (ny * inv) * 0.5 + 0.5, (nz * inv) * 0.5 + 0.5], axis=-1), 0.0, 1.0)


def make_image(name: str, rgb: np.ndarray, is_color: bool = True) -> bpy.types.Image:
    """Lưu tạm PNG trước img.pack() để Blender 5.3 giữ nguyên dữ liệu ảnh PBR khi xuất .glb."""
    h, w, _ = rgb.shape
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=False, float_buffer=False)
    img.colorspace_settings.name = "sRGB" if is_color else "Non-Color"
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[:, :, :3] = np.clip(rgb, 0.0, 1.0)
    img.pixels.foreach_set(rgba.ravel())
    tmp_png = os.path.join(ROOT, "design", "landmarks", f"_tmp_nt_{name}.png")
    img.filepath_raw = tmp_png
    img.file_format = "PNG"
    img.save()
    img.pack()
    img.colorspace_settings.name = "sRGB" if is_color else "Non-Color"
    if os.path.exists(tmp_png):
        os.remove(tmp_png)
    return img


def build_pbr_material(
    name: str,
    albedo_rgb: np.ndarray | None = None,
    rough_arr: np.ndarray | None = None,
    normal_rgb: np.ndarray | None = None,
    base_color: tuple[float, float, float] = (0.6, 0.6, 0.6),
    metallic: float = 0.0,
    roughness: float = 0.80,
    emission_color: tuple[float, float, float] | None = None,
    emission_strength: float = 0.0,
    emission_rgb: np.ndarray | None = None,
    normal_strength: float = 0.55,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    if albedo_rgb is not None:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = make_image(f"{name}_albedo", albedo_rgb, is_color=True)
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])

    if emission_rgb is not None and emission_strength > 0:
        tex_e = nt.nodes.new("ShaderNodeTexImage")
        tex_e.image = make_image(f"{name}_emit", emission_rgb, is_color=True)
        nt.links.new(tex_e.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    elif emission_color and emission_strength > 0:
        bsdf.inputs["Emission Color"].default_value = (*emission_color, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength

    if rough_arr is not None:
        tex_r = nt.nodes.new("ShaderNodeTexImage")
        r3 = np.repeat(rough_arr[:, :, None], 3, axis=2)
        tex_r.image = make_image(f"{name}_rough", r3, is_color=False)
        nt.links.new(tex_r.outputs["Color"], bsdf.inputs["Roughness"])

    if normal_rgb is not None:
        tex_n = nt.nodes.new("ShaderNodeTexImage")
        tex_n.image = make_image(f"{name}_normal", normal_rgb, is_color=False)
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = normal_strength
        nt.links.new(tex_n.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def create_materials() -> dict[str, bpy.types.Material]:
    """Bộ vật liệu PBR đặc trưng Nhà Thờ Lớn Hà Nội: tường đá xám rêu cổ, phào đá vôi sáng, ngói nâu đậm, kính màu Gothic."""
    S = 512
    mats: dict[str, bpy.types.Material] = {}

    # 1. Tường đá & vữa cổ xám rêu phong (đặc trưng trăm năm của Nhà Thờ Lớn Hà Nội)
    n_stone = fbm(S, [(4, 0.42), (12, 0.30), (32, 0.18), (64, 0.10)], seed=17)
    moss_n = fbm(S, [(6, 0.55), (18, 0.45)], seed=23)
    rain = np.repeat(tileable_noise(S, 16, seed=31)[::4, :], 4, axis=0)
    # Mạch đá khối so le
    seam = np.zeros((S, S), dtype=np.float32)
    for r_idx, r in enumerate(range(0, S, 64)):
        seam[r : r + 2, :] = 1.0
        off = 64 if r_idx % 2 else 0
        for c in range(off, S, 128):
            seam[r : r + 64, c : c + 2] = 0.85
    moss_mask = np.clip((moss_n - 0.56) * 2.8, 0.0, 0.48)
    base_v = np.clip(0.45 + (n_stone - 0.5) * 0.20 - rain * 0.09 - seam * 0.11, 0.20, 0.66)
    stone_r = base_v * 1.02 - moss_mask * 0.08
    stone_g = base_v * 0.96 - moss_mask * 0.01
    stone_b = base_v * 0.84 - moss_mask * 0.12
    stone_rgb = np.clip(np.stack([stone_r, stone_g, stone_b], axis=-1), 0.14, 0.74)
    stone_h = np.clip(0.55 + (n_stone - 0.5) * 0.35 - seam * 0.45, 0.0, 1.0)
    stone_rough = np.clip(0.84 + (n_stone - 0.5) * 0.14 + seam * 0.10, 0.70, 0.98)
    mats["stone"] = build_pbr_material(
        "NT_GothicStone",
        albedo_rgb=stone_rgb,
        rough_arr=stone_rough[::2, ::2],
        normal_rgb=height_to_normal(stone_h[::2, ::2], 2.0),
        normal_strength=0.55,
    )

    # 2. Phào chỉ, vòm nhọn, trụ bổ tường & hoa văn đá vôi xám kem ấm hơn tường
    nt = fbm(S, [(6, 0.45), (20, 0.35), (64, 0.20)], seed=51)
    tv = np.clip(0.64 + (nt - 0.5) * 0.15 - rain * 0.05, 0.40, 0.82)
    trim_rgb = np.stack([tv * 1.02, tv * 0.96, tv * 0.84], axis=-1)
    mats["trim"] = build_pbr_material(
        "NT_LimestoneTrim",
        albedo_rgb=trim_rgb[::2, ::2],
        rough_arr=np.clip(0.76 + (nt[::2, ::2] - 0.5) * 0.14, 0.62, 0.94),
        normal_rgb=height_to_normal(nt[::2, ::2], 1.6),
        normal_strength=0.45,
    )

    # 3. Mái ngói đất nung nâu sẫm cổ kính (xếp hàng ngói rõ rệt)
    nr = fbm(S, [(8, 0.4), (24, 0.35), (64, 0.25)], seed=71)
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    course_y = (yy % 32.0) / 32.0
    tile_x = ((xx + ((yy // 32.0) % 2) * 16.0) % 32.0) / 32.0
    ridge = np.exp(-((tile_x - 0.5) ** 2) / 0.08) * 0.35
    step_edge = (course_y < 0.12).astype(np.float32)
    roof_h = np.clip(0.35 + course_y * 0.35 + ridge - step_edge * 0.35 + (nr - 0.5) * 0.15, 0.0, 1.0)
    rv = np.clip(0.28 + (nr - 0.5) * 0.10 - step_edge * 0.08 + ridge * 0.06, 0.14, 0.44)
    roof_rgb = np.stack([rv * 1.12, rv * 0.88, rv * 0.82], axis=-1)
    mats["roof"] = build_pbr_material(
        "NT_RoofTile",
        albedo_rgb=roof_rgb[::2, ::2],
        rough_arr=np.clip(0.80 + (nr[::2, ::2] - 0.5) * 0.14, 0.65, 0.96),
        normal_rgb=height_to_normal(roof_h[::2, ::2], 2.4),
        normal_strength=0.65,
    )

    # 4. Kính màu Gothic trầm cổ điển (nhìn ngoài ban ngày sâu trầm ánh lam/hổ phách/đỏ đô, ban đêm phát sáng ấm)
    S2 = 256
    gy, gx = np.mgrid[0:S2, 0:S2].astype(np.float32) / S2
    # Lưới chì chéo + ngang cổ điển
    d1 = np.abs(((gx * 7.0 + gy * 7.0) % 1.0) - 0.5) > 0.44
    d2 = np.abs(((gx * 7.0 - gy * 7.0) % 1.0) - 0.5) > 0.44
    lead_y = np.abs(((gy * 10.0) % 1.0) - 0.5) > 0.45
    lead = np.maximum(np.maximum(d1, d2), lead_y).astype(np.float32)
    cx_id = np.floor(gx * 7.0).astype(np.int32)
    cy_id = np.floor(gy * 10.0).astype(np.int32)
    cell_h = ((cx_id * 37 + cy_id * 73) % 7)
    palette = np.array(
        [
            [0.10, 0.15, 0.24],
            [0.24, 0.12, 0.13],
            [0.30, 0.22, 0.11],
            [0.12, 0.18, 0.24],
            [0.20, 0.14, 0.20],
            [0.28, 0.20, 0.12],
            [0.13, 0.16, 0.22],
        ],
        dtype=np.float32,
    )
    glass_col = palette[cell_h]
    glass_n = fbm(S2, [(8, 0.6), (24, 0.4)], seed=97)[:, :, None]
    stained_rgb = np.clip(glass_col * (0.72 + 0.40 * glass_n) * (1.0 - 0.85 * lead[:, :, None]), 0.02, 0.55)
    emit_rgb = np.clip(glass_col * (1.35 + 0.35 * glass_n) * (1.0 - 0.95 * lead[:, :, None]), 0.0, 0.85)
    mats["stained_glass"] = build_pbr_material(
        "NT_StainedGlass",
        albedo_rgb=stained_rgb,
        metallic=0.16,
        roughness=0.12,
        emission_rgb=emit_rgb,
        emission_strength=0.35,
    )

    # 5. Gỗ lim cổ tối màu (cửa chính, cửa hông, cửa chớp tháp chuông)
    nw = tileable_noise(S2, 16, seed=113)
    grain_v = np.repeat(nw[::8, :], 8, axis=0)
    wv = np.clip(0.24 + (grain_v - 0.5) * 0.09, 0.13, 0.36)
    wood_rgb = np.stack([wv * 1.15, wv * 0.68, wv * 0.46], axis=-1)
    mats["wood"] = build_pbr_material(
        "NT_DarkTimber",
        albedo_rgb=wood_rgb,
        roughness=0.68,
        normal_rgb=height_to_normal(grain_v, 1.8),
        normal_strength=0.45,
    )

    # 6. Mặt đồng hồ tròn cổ phía trên cửa chính (đặc trưng thực tế Nhà Thờ Lớn Hà Nội)
    mats["clock_face"] = build_pbr_material(
        "NT_ClockFace",
        base_color=(0.92, 0.89, 0.80),
        roughness=0.38,
        emission_color=(0.98, 0.91, 0.74),
        emission_strength=0.45,
    )

    # 7. Sắt đen rèn (kim đồng hồ, cọc số, bản lề cửa gỗ)
    mats["iron"] = build_pbr_material("NT_WroughtIron", base_color=(0.10, 0.10, 0.10), metallic=0.80, roughness=0.42)

    # 8. Bậc đá granite mặt tiền
    ng = fbm(S2, [(8, 0.4), (32, 0.6)], seed=131)
    gv = np.clip(0.52 + (ng - 0.5) * 0.14, 0.36, 0.68)
    mats["steps"] = build_pbr_material(
        "NT_GraniteSteps",
        albedo_rgb=np.stack([gv, gv * 0.98, gv * 0.93], axis=-1),
        roughness=0.72,
        normal_rgb=height_to_normal(ng, 1.4),
        normal_strength=0.35,
    )

    # 9. Tượng đá sáng trong hốc hồi tam giác mặt tiền
    mats["statue"] = build_pbr_material("NT_StatueMarble", base_color=(0.82, 0.79, 0.71), roughness=0.58)
    return mats


class MeshBucket:
    """Gom mảnh theo vật liệu vào 1 bmesh, hỗ trợ vát cạnh và dựng vòm nhọn Gothic chuẩn."""

    def __init__(self, name: str, material: bpy.types.Material, uv_scale: float = 0.22):
        self.name = name
        self.material = material
        self.uv_scale = uv_scale
        self.bm = bmesh.new()

    def _transform_new(self, verts: list[bmesh.types.BMVert], m: Matrix):
        bmesh.ops.transform(self.bm, matrix=m, verts=verts)

    def add_box(
        self,
        cx: float,
        cy: float,
        z0: float,
        sx: float,
        sy: float,
        sz: float,
        bevel: float = 0.0,
        rot_euler: tuple[float, float, float] = (0.0, 0.0, 0.0),
    ):
        ret = bmesh.ops.create_cube(self.bm, size=1.0)
        verts = ret["verts"]
        for v in verts:
            v.co.x *= sx
            v.co.y *= sy
            v.co.z = (v.co.z + 0.5) * sz
        if bevel > 0.0:
            vset = set(verts)
            edges = [e for e in self.bm.edges if e.verts[0] in vset and e.verts[1] in vset]
            bev = bmesh.ops.bevel(
                self.bm,
                geom=edges,
                offset=min(bevel, min(sx, sy, sz) * 0.35),
                segments=1,
                affect="EDGES",
                clamp_overlap=True,
            )
            verts = list({v for v in verts if v.is_valid} | set(bev["verts"]))
        m = (
            Matrix.Translation((cx, cy, z0))
            @ Matrix.Rotation(rot_euler[2], 4, "Z")
            @ Matrix.Rotation(rot_euler[1], 4, "Y")
            @ Matrix.Rotation(rot_euler[0], 4, "X")
        )
        self._transform_new(verts, m)

    def add_cyl(
        self,
        cx: float,
        cy: float,
        z0: float,
        r1: float,
        r2: float,
        depth: float,
        segs: int = 16,
        rot_euler: tuple[float, float, float] = (0.0, 0.0, 0.0),
        smooth: bool = True,
    ):
        ret = bmesh.ops.create_cone(
            self.bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=depth
        )
        verts = ret["verts"]
        for v in verts:
            v.co.z += depth * 0.5
        m = (
            Matrix.Translation((cx, cy, z0))
            @ Matrix.Rotation(rot_euler[2], 4, "Z")
            @ Matrix.Rotation(rot_euler[1], 4, "Y")
            @ Matrix.Rotation(rot_euler[0], 4, "X")
        )
        self._transform_new(verts, m)
        if smooth:
            vset = set(verts)
            for f in self.bm.faces:
                if len(f.verts) == 4 and all(v in vset for v in f.verts):
                    f.smooth = True

    def add_extruded_poly(
        self,
        pts_xz: list[tuple[float, float]],
        depth_y: float,
        cx: float,
        cy: float,
        z0: float,
        rot_z: float = 0.0,
    ):
        """Đùn đa giác phẳng (x, z) dọc trục Y dày depth_y, đặt tâm tại (cx, cy, z0) và xoay rot_z."""
        half = depth_y * 0.5
        m = Matrix.Translation((cx, cy, z0)) @ Matrix.Rotation(rot_z, 4, "Z")
        f_vs = [self.bm.verts.new(m @ Vector((px, -half, pz))) for px, pz in pts_xz]
        b_vs = [self.bm.verts.new(m @ Vector((px, half, pz))) for px, pz in pts_xz]
        self.bm.faces.new(f_vs)
        self.bm.faces.new(list(reversed(b_vs)))
        n = len(pts_xz)
        for i in range(n):
            j = (i + 1) % n
            self.bm.faces.new((f_vs[i], f_vs[j], b_vs[j], b_vs[i]))

    def add_pointed_arch_fill(
        self,
        cx: float,
        cy: float,
        z0: float,
        w: float,
        h_rect: float,
        arch_h: float,
        depth: float,
        rot_z: float = 0.0,
        segs: int = 8,
    ):
        """Tạo tấm vòm nhọn Gothic chuẩn (2 cung tròn gặp nhau tại đỉnh nhọn) để làm kính màu hoặc cửa gỗ."""
        pts = [(-w / 2, 0.0), (w / 2, 0.0), (w / 2, h_rect)]
        # Cung phải từ (w/2, h_rect) lên đỉnh nhọn (0, h_rect + arch_h)
        for i in range(1, segs + 1):
            t = i / segs
            ang = t * (math.pi * 0.5)
            px = (w / 2) * math.cos(ang)
            pz = h_rect + arch_h * math.sin(ang) ** 0.85
            pts.append((px, pz))
        # Cung trái từ đỉnh xuống (-w/2, h_rect)
        for i in range(1, segs + 1):
            t = i / segs
            ang = (1.0 - t) * (math.pi * 0.5)
            px = -(w / 2) * math.cos(ang)
            pz = h_rect + arch_h * math.sin(ang) ** 0.85
            pts.append((px, pz))
        self.add_extruded_poly(pts, depth, cx, cy, z0, rot_z=rot_z)

    def add_pointed_arch_frame(
        self,
        cx: float,
        cy: float,
        z0: float,
        w: float,
        h_rect: float,
        arch_h: float,
        thick: float,
        depth: float,
        rot_z: float = 0.0,
        segs: int = 8,
    ):
        """Tạo khung viền vòm nhọn Gothic nổi (archivolt + 2 trụ đứng + bậu cửa)."""
        m = Matrix.Translation((cx, cy, z0)) @ Matrix.Rotation(rot_z, 4, "Z")
        half = depth * 0.5
        # 2 trụ đứng 2 bên & bậu dưới
        for s in (-1, 1):
            self.add_extruded_poly(
                [(s * (w / 2), 0.0), (s * (w / 2 + thick), 0.0), (s * (w / 2 + thick), h_rect), (s * (w / 2), h_rect)],
                depth,
                cx,
                cy,
                z0,
                rot_z=rot_z,
            )
        # Bậu cửa đá nhô
        self.add_extruded_poly(
            [(-w / 2 - thick * 1.3, -thick * 0.9), (w / 2 + thick * 1.3, -thick * 0.9), (w / 2 + thick * 1.3, 0.05), (-w / 2 - thick * 1.3, 0.05)],
            depth * 1.25,
            cx,
            cy,
            z0,
            rot_z=rot_z,
        )
        # Vòng cung nhọn chia từng đốt tứ giác sạch (không tự cắt)
        for side in (-1, 1):
            prev_in = None
            prev_out = None
            for i in range(segs + 1):
                t = i / segs
                ang = t * (math.pi * 0.5)
                in_x = side * (w / 2) * math.cos(ang)
                in_z = h_rect + arch_h * (math.sin(ang) ** 0.85)
                out_x = side * (w / 2 + thick) * math.cos(ang)
                out_z = h_rect + (arch_h + thick * 1.15) * (math.sin(ang) ** 0.85)
                if prev_in is not None:
                    quad = [prev_in, (in_x, in_z), (out_x, out_z), prev_out]
                    if side < 0:
                        quad.reverse()
                    f_vs = [self.bm.verts.new(m @ Vector((px, -half, pz))) for px, pz in quad]
                    b_vs = [self.bm.verts.new(m @ Vector((px, half, pz))) for px, pz in quad]
                    self.bm.faces.new(f_vs)
                    self.bm.faces.new(list(reversed(b_vs)))
                    for k in range(4):
                        kn = (k + 1) % 4
                        self.bm.faces.new((f_vs[k], f_vs[kn], b_vs[kn], b_vs[k]))
                prev_in = (in_x, in_z)
                prev_out = (out_x, out_z)

    def add_ring(
        self,
        cx: float,
        cy: float,
        cz: float,
        r_in: float,
        r_out: float,
        depth: float,
        segs: int = 24,
        rot_z: float = 0.0,
    ):
        """Vòng đá tròn (khung cửa hoa hồng & khung đồng hồ)."""
        m = Matrix.Translation((cx, cy, cz)) @ Matrix.Rotation(rot_z, 4, "Z")
        half = depth * 0.5
        for i in range(segs):
            a0 = (i / segs) * 2.0 * math.pi
            a1 = ((i + 1) / segs) * 2.0 * math.pi
            quad = [
                (r_in * math.cos(a0), r_in * math.sin(a0)),
                (r_out * math.cos(a0), r_out * math.sin(a0)),
                (r_out * math.cos(a1), r_out * math.sin(a1)),
                (r_in * math.cos(a1), r_in * math.sin(a1)),
            ]
            f_vs = [self.bm.verts.new(m @ Vector((px, -half, pz))) for px, pz in quad]
            b_vs = [self.bm.verts.new(m @ Vector((px, half, pz))) for px, pz in quad]
            self.bm.faces.new(f_vs)
            self.bm.faces.new(list(reversed(b_vs)))
            for k in range(4):
                kn = (k + 1) % 4
                self.bm.faces.new((f_vs[k], f_vs[kn], b_vs[kn], b_vs[k]))

    def finalize(self, collection: bpy.types.Collection) -> bpy.types.Object:
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        uv_layer = self.bm.loops.layers.uv.verify()
        s = self.uv_scale
        for f in self.bm.faces:
            nx, ny, nz = abs(f.normal.x), abs(f.normal.y), abs(f.normal.z)
            for loop in f.loops:
                co = loop.vert.co
                if nz >= nx and nz >= ny:
                    loop[uv_layer].uv = (co.x * s, co.y * s)
                elif nx >= ny:
                    loop[uv_layer].uv = (co.y * s, co.z * s)
                else:
                    loop[uv_layer].uv = (co.x * s, co.z * s)
        mesh = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(mesh)
        self.bm.free()
        mesh.materials.append(self.material)
        obj = bpy.data.objects.new(self.name, mesh)
        collection.objects.link(obj)
        return obj


def add_cross(B: dict[str, MeshBucket], cx: float, cy: float, z0: float, h: float):
    """Thánh giá đá kiểu Gothic đặt trên đỉnh tháp chuông và đỉnh hồi tam giác."""
    arm_w = h * 0.56
    thick = max(0.24, h * 0.11)
    B["trim"].add_box(cx, cy, z0, thick * 1.9, thick * 1.9, 0.28, bevel=0.03)
    B["trim"].add_box(cx, cy, z0 + 0.26, thick, thick, h, bevel=0.03)
    B["trim"].add_box(cx, cy, z0 + 0.26 + h * 0.62, arm_w, thick, thick, bevel=0.03)


def add_gothic_window(
    B: dict[str, MeshBucket],
    cx: float,
    cy: float,
    z0: float,
    w: float,
    h_rect: float,
    arch_h: float,
    rot_z: float = 0.0,
    louvered: bool = False,
    mullions: bool = True,
):
    """Cửa sổ vòm nhọn Gothic: kính màu có đố hoặc cửa chớp gỗ tháp chuông."""
    nx, ny = math.sin(rot_z), -math.cos(rot_z)
    if louvered:
        B["wood"].add_pointed_arch_fill(cx - nx * 0.12, cy - ny * 0.12, z0, w, h_rect, arch_h, 0.14, rot_z=rot_z, segs=6)
        # Nan chớp gỗ tối nghiêng đặc trưng lầu chuông
        n_slats = max(5, int((h_rect + arch_h * 0.5) / 0.36))
        for i in range(n_slats):
            sz = z0 + 0.22 + i * ((h_rect + arch_h * 0.45) / n_slats)
            slat_w = w * (0.94 if sz < z0 + h_rect else max(0.35, 1.0 - (sz - z0 - h_rect) / (arch_h * 1.1)))
            B["wood"].add_box(cx + nx * 0.03, cy + ny * 0.03, sz, slat_w, 0.12, 0.07, rot_euler=(0.35, 0.0, rot_z))
    else:
        B["stained_glass"].add_pointed_arch_fill(cx - nx * 0.06, cy - ny * 0.06, z0, w, h_rect, arch_h, 0.12, rot_z=rot_z, segs=7)
        if mullions and w >= 1.1:
            # Đố đá dọc chia đôi + thanh ngang kính màu
            B["trim"].add_box(cx + nx * 0.04, cy + ny * 0.04, z0, 0.10, 0.14, h_rect + arch_h * 0.72, rot_euler=(0.0, 0.0, rot_z))
            B["trim"].add_box(cx + nx * 0.04, cy + ny * 0.04, z0 + h_rect * 0.52, w, 0.12, 0.09, rot_euler=(0.0, 0.0, rot_z))
    B["trim"].add_pointed_arch_frame(cx + nx * 0.12, cy + ny * 0.12, z0, w, h_rect, arch_h, 0.18, 0.26, rot_z=rot_z, segs=7)


def build_nha_tho_lon():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    col = bpy.data.collections.new("NhaThoLonHaNoi")
    scene.collection.children.link(col)

    mats = create_materials()
    B = {
        "stone": MeshBucket("NT_Stone", mats["stone"], uv_scale=0.18),
        "trim": MeshBucket("NT_Trim", mats["trim"], uv_scale=0.28),
        "roof": MeshBucket("NT_Roof", mats["roof"], uv_scale=0.35),
        "stained_glass": MeshBucket("NT_StainedGlass", mats["stained_glass"], uv_scale=0.32),
        "wood": MeshBucket("NT_Wood", mats["wood"], uv_scale=0.5),
        "clock_face": MeshBucket("NT_ClockFace", mats["clock_face"], uv_scale=0.5),
        "iron": MeshBucket("NT_Iron", mats["iron"], uv_scale=0.6),
        "steps": MeshBucket("NT_Steps", mats["steps"], uv_scale=0.35),
        "statue": MeshBucket("NT_Statue", mats["statue"], uv_scale=0.5),
    }

    # ── 1. NỀN ĐÁ & 4 BẬC TAM CẤP MẶT TIỀN ─────────────────────────────────────
    B["steps"].add_box(0.0, 0.0, 0.0, W + 0.4, D + 0.4, 0.65, bevel=0.03)
    for i in range(4):
        step_h = 0.65 - i * 0.16
        B["steps"].add_box(0.0, Y_FRONT - 0.55 - i * 0.42, 0.0, W + 0.4 - i * 0.2, 0.46, step_h, bevel=0.02)

    # ── 2. HAI THÁP CHUÔNG VUÔNG NEO-GOTHIC (X = ±7.85, Y = -15.85, H = 26.2m) ──
    ty = Y_FRONT + TOWER_W * 0.5  # -15.85
    for side in (-1, 1):
        tx = side * (W * 0.5 - TOWER_W * 0.5)  # ±7.85
        # Thân tháp chính
        B["stone"].add_box(tx, ty, 0.65, TOWER_W, TOWER_W, TOWER_H - 0.65, bevel=0.04)

        # 4 trụ bổ góc giật 3 cấp đặc trưng Gothic
        for sx in (-1, 1):
            for sy in (-1, 1):
                bx = tx + sx * (TOWER_W * 0.5 + 0.12)
                by = ty + sy * (TOWER_W * 0.5 + 0.12)
                B["stone"].add_box(bx, by, 0.65, 0.92, 0.92, 9.0, bevel=0.03)
                B["trim"].add_box(bx, by, 9.65, 0.98, 0.98, 0.24, bevel=0.03)
                B["stone"].add_box(bx, by, 9.85, 0.74, 0.74, 8.6, bevel=0.03)
                B["trim"].add_box(bx, by, 18.45, 0.80, 0.80, 0.22, bevel=0.03)
                B["stone"].add_box(bx, by, 18.65, 0.58, 0.58, TOWER_H - 18.65, bevel=0.03)

        # Gờ phân tầng ngang bọc quanh tháp
        for lz in (6.4, 12.6, 19.0, 25.1):
            B["trim"].add_box(tx, ty, lz, TOWER_W + 0.75, TOWER_W + 0.75, 0.36, bevel=0.04)

        # Tầng 1 mặt tiền tháp: cửa vòm nhọn bên + cửa gỗ tối
        add_gothic_window(B, tx, Y_FRONT - 0.04, 0.75, 2.0, 2.7, 1.85, rot_z=0.0, louvered=False, mullions=False)
        B["wood"].add_pointed_arch_fill(tx, Y_FRONT + 0.02, 0.75, 1.9, 2.6, 1.75, 0.16, rot_z=0.0, segs=6)
        B["iron"].add_box(tx, Y_FRONT - 0.08, 0.75, 0.08, 0.08, 2.6)
        # Cửa sổ nhỏ mặt hồi ngoài tầng 1
        out_rot = math.pi / 2 if side > 0 else -math.pi / 2
        add_gothic_window(B, tx + side * (TOWER_W * 0.5 + 0.04), ty, 1.8, 1.0, 2.4, 1.1, rot_z=out_rot, louvered=False, mullions=False)

        # Tầng 2 (Z = 6.9..12.1): bộ 3 cửa sổ vòm nhọn (lancet) mặt tiền & mặt ngoài
        for rot_z in (0.0, out_rot):
            nx, ny = math.sin(rot_z), -math.cos(rot_z)
            px, py = math.cos(rot_z), math.sin(rot_z)
            fx, fy = tx + nx * (TOWER_W * 0.5 + 0.03), ty + ny * (TOWER_W * 0.5 + 0.03)
            for off, ww, hh, ah in [(-1.55, 0.85, 2.4, 0.95), (0.0, 1.05, 3.1, 1.25), (1.55, 0.85, 2.4, 0.95)]:
                add_gothic_window(B, fx + px * off, fy + py * off, 7.2, ww, hh, ah, rot_z=rot_z, louvered=False, mullions=False)

        # Tầng 3 & Tầng 4 (lầu chuông): bộ 3 vòm chớp gỗ Gothic ở cả 4 mặt tháp
        for lz, hh, ah in [(13.3, 3.2, 1.25), (19.7, 3.4, 1.35)]:
            for rot_z in (0.0, math.pi / 2, math.pi, -math.pi / 2):
                nx, ny = math.sin(rot_z), -math.cos(rot_z)
                px, py = math.cos(rot_z), math.sin(rot_z)
                fx, fy = tx + nx * (TOWER_W * 0.5 + 0.03), ty + ny * (TOWER_W * 0.5 + 0.03)
                for off in (-1.5, 0.0, 1.5):
                    add_gothic_window(B, fx + px * off, fy + py * off, lz, 0.92, hh, ah, rot_z=rot_z, louvered=True, mullions=False)

        # Đỉnh tháp: gờ mái, lan can răng cưa Gothic, 4 chóp góc & Thánh giá giữa
        B["trim"].add_box(tx, ty, TOWER_H - 0.35, TOWER_W + 0.95, TOWER_W + 0.95, 0.45, bevel=0.05)
        B["roof"].add_box(tx, ty, TOWER_H, TOWER_W - 0.3, TOWER_W - 0.3, 0.14)
        # Lan can răng cưa 4 cạnh
        for rot_z in (0.0, math.pi / 2, math.pi, -math.pi / 2):
            nx, ny = math.sin(rot_z), -math.cos(rot_z)
            px, py = math.cos(rot_z), math.sin(rot_z)
            edge_r = TOWER_W * 0.5 + 0.15
            B["trim"].add_box(tx + nx * edge_r, ty + ny * edge_r, TOWER_H + 0.10, TOWER_W + 0.4, 0.42, 0.55, bevel=0.02, rot_euler=(0, 0, rot_z))
            for k in np.linspace(-2.4, 2.4, 5):
                B["trim"].add_box(
                    tx + nx * edge_r + px * float(k),
                    ty + ny * edge_r + py * float(k),
                    TOWER_H + 0.65,
                    0.56,
                    0.46,
                    0.72,
                    bevel=0.03,
                    rot_euler=(0, 0, rot_z),
                )
        # 4 chóp nhọn góc tháp (pinnacles)
        for sx in (-1, 1):
            for sy in (-1, 1):
                px_c = tx + sx * (TOWER_W * 0.5 + 0.14)
                py_c = ty + sy * (TOWER_W * 0.5 + 0.14)
                B["trim"].add_box(px_c, py_c, TOWER_H + 0.10, 0.68, 0.68, 1.35, bevel=0.03)
                B["trim"].add_cyl(px_c, py_c, TOWER_H + 1.45, 0.34, 0.04, 0.95, segs=4, rot_euler=(0, 0, math.pi / 4), smooth=False)
        # Thánh giá đỉnh tháp chuông (tới Z ≈ 29.8m)
        add_cross(B, tx, ty, TOWER_H + 0.14, 3.25)

    # ── 3. MẶT TIỀN GIAN GIỮA: CỔNG CHÍNH 3 LỚP, ĐỒNG HỒ TRÒN, CỬA HOA HỒNG, HỒI TAM GIÁC ──
    cw = W - TOWER_W * 2.0  # 9.4m
    # Khối mặt tiền giữa + hồi tam giác nhọn
    B["stone"].add_box(0.0, Y_FRONT + 2.6, 0.65, cw + 0.4, 5.2, 15.8, bevel=0.04)
    # Tam giác hồi mặt tiền (Z = 16.45 .. 22.0m)
    B["stone"].add_extruded_poly([(-cw * 0.5 - 0.1, 0.0), (cw * 0.5 + 0.1, 0.0), (0.0, 5.6)], 5.2, 0.0, Y_FRONT + 2.6, 16.45)
    # Gờ viền hồi tam giác đá sáng nhô ra trước
    for s in (-1, 1):
        slope_len = math.hypot(cw * 0.5 + 0.3, 5.7)
        ang = math.atan2(5.7, cw * 0.5 + 0.3)
        B["trim"].add_box(
            s * (cw * 0.25 + 0.12),
            Y_FRONT - 0.16,
            16.35 + 5.7 * 0.5,
            slope_len,
            0.55,
            0.48,
            bevel=0.03,
            rot_euler=(0.0, s * ang, 0.0),
        )
    # Gờ ngang mặt tiền giữa
    B["trim"].add_box(0.0, Y_FRONT - 0.14, 7.65, cw + 0.6, 0.52, 0.34, bevel=0.03)
    B["trim"].add_box(0.0, Y_FRONT - 0.14, 10.45, cw + 0.6, 0.52, 0.32, bevel=0.03)
    B["trim"].add_box(0.0, Y_FRONT - 0.14, 16.25, cw + 0.6, 0.55, 0.38, bevel=0.03)

    # Cổng chính vòm nhọn giật 3 lớp sâu (để lộ rõ cửa gỗ đôi chạm khắc & hoa thị bên trong)
    for pw, ph, pah, py_off in [(4.6, 3.6, 2.85, -0.36), (4.0, 3.4, 2.55, -0.16), (3.4, 3.2, 2.25, 0.02)]:
        B["trim"].add_pointed_arch_frame(0.0, Y_FRONT + py_off, 0.65, pw, ph, pah, 0.26, 0.22, rot_z=0.0, segs=9)
    # Viền chữ V đỉnh trán cổng nhọn (không che cửa gỗ)
    for s in (-1, 1):
        glen = math.hypot(2.65, 3.05)
        gang = math.atan2(3.05, 2.65)
        B["trim"].add_box(s * 1.32, Y_FRONT - 0.44, 4.45 + 1.52, glen, 0.30, 0.28, bevel=0.03, rot_euler=(0.0, s * gang, 0.0))
    # Cửa gỗ đôi chạm khắc + hoa thị tympanum phía trên
    B["wood"].add_pointed_arch_fill(0.0, Y_FRONT + 0.12, 0.65, 3.30, 3.20, 2.15, 0.18, rot_z=0.0, segs=8)
    B["trim"].add_box(0.0, Y_FRONT - 0.02, 3.78, 3.35, 0.20, 0.20, bevel=0.02)
    B["iron"].add_box(0.0, Y_FRONT - 0.03, 0.65, 0.10, 0.08, 3.12)
    for px_p in (-0.82, 0.82):
        for pz_p in (1.35, 2.65):
            B["wood"].add_box(px_p, Y_FRONT - 0.01, pz_p, 1.10, 0.08, 0.92, bevel=0.02)
    B["trim"].add_ring(0.0, Y_FRONT - 0.02, 4.78, 0.40, 0.60, 0.16, segs=16)

    # Đồng hồ tròn cổ giữa cổng chính và cửa hoa hồng (đúng thực tế Nhà Thờ Lớn Hà Nội!)
    clk_z = 9.05
    clk_y = Y_FRONT - 0.18
    B["trim"].add_ring(0.0, clk_y, clk_z, 0.94, 1.18, 0.26, segs=24)
    B["clock_face"].add_cyl(0.0, clk_y + 0.04, clk_z, 0.96, 0.96, 0.12, segs=24, rot_euler=(math.pi / 2, 0, 0))
    # 12 cọc số + trục tâm + 2 kim xoay chuẩn quanh đúng tâm đồng hồ (0, clk_y - 0.08, clk_z)
    bm_i = B["iron"].bm
    for h_i in range(12):
        ang = (h_i / 12.0) * 2.0 * math.pi
        tl = 0.20 if h_i % 3 == 0 else 0.13
        tw = 0.065 if h_i % 3 == 0 else 0.04
        ret = bmesh.ops.create_cube(bm_i, size=1.0)
        vs = ret["verts"]
        for v in vs:
            v.co.x *= tw
            v.co.y *= 0.05
            v.co.z = (v.co.z + 0.5) * tl + (0.82 - tl)
        m = Matrix.Translation((0.0, clk_y - 0.08, clk_z)) @ Matrix.Rotation(ang, 4, "Y")
        bmesh.ops.transform(bm_i, matrix=m, verts=vs)
    B["iron"].add_cyl(0.0, clk_y - 0.09, clk_z, 0.08, 0.06, 0.08, segs=10, rot_euler=(math.pi / 2, 0, 0))
    for h_ang, h_len, h_w, y_off in [(-math.radians(56), 0.54, 0.08, -0.10), (math.radians(50), 0.76, 0.06, -0.12)]:
        ret = bmesh.ops.create_cube(bm_i, size=1.0)
        vs = ret["verts"]
        for v in vs:
            v.co.x *= h_w
            v.co.y *= 0.04
            v.co.z = (v.co.z + 0.42) * h_len
        m = Matrix.Translation((0.0, clk_y + y_off, clk_z)) @ Matrix.Rotation(h_ang, 4, "Y")
        bmesh.ops.transform(bm_i, matrix=m, verts=vs)

    # Cửa Hoa Hồng Gothic (Rose Window) ở Z = 13.35m, bán kính 2.05m
    rose_z = 13.35
    rose_y = Y_FRONT - 0.18
    B["trim"].add_ring(0.0, rose_y, rose_z, 1.80, 2.15, 0.34, segs=28)
    B["trim"].add_ring(0.0, rose_y - 0.06, rose_z, 1.56, 1.82, 0.24, segs=28)
    B["trim"].add_ring(0.0, rose_y - 0.08, rose_z, 0.38, 0.56, 0.22, segs=18)
    B["stained_glass"].add_cyl(0.0, rose_y + 0.08, rose_z, 1.82, 1.82, 0.14, segs=24, rot_euler=(math.pi / 2, 0, 0))
    # 12 nan hoa đá tỏa tròn gọn bên trong vòng cửa hoa hồng (r từ 0.48 tới 1.72)
    bm_t = B["trim"].bm
    for i in range(12):
        ang = (i / 12.0) * 2.0 * math.pi
        ret = bmesh.ops.create_cube(bm_t, size=1.0)
        vs = ret["verts"]
        for v in vs:
            v.co.x *= 0.09
            v.co.y *= 0.18
            v.co.z = (v.co.z + 0.5) * 1.24 + 0.48
        m = Matrix.Translation((0.0, rose_y - 0.06, rose_z)) @ Matrix.Rotation(ang, 4, "Y")
        bmesh.ops.transform(bm_t, matrix=m, verts=vs)
        a_mid = ang + math.pi / 12.0
        B["trim"].add_ring(math.sin(a_mid) * 1.36, rose_y - 0.06, rose_z + math.cos(a_mid) * 1.36, 0.14, 0.23, 0.16, segs=10)

    # Hốc tượng nhỏ + tượng đá sáng trên hồi tam giác + Thánh giá giữa
    B["trim"].add_pointed_arch_frame(0.0, Y_FRONT - 0.16, 16.95, 1.25, 1.65, 0.95, 0.18, 0.24, rot_z=0.0, segs=6)
    B["stone"].add_pointed_arch_fill(0.0, Y_FRONT - 0.04, 16.95, 1.22, 1.62, 0.92, 0.14, rot_z=0.0, segs=6)
    # Tượng đơn giản mềm mại trong hốc cao ~1.8m
    B["statue"].add_cyl(0.0, Y_FRONT - 0.16, 17.0, 0.34, 0.22, 1.25, segs=12)
    B["statue"].add_cyl(0.0, Y_FRONT - 0.16, 18.25, 0.24, 0.14, 0.35, segs=12)
    B["statue"].add_cyl(0.0, Y_FRONT - 0.16, 18.60, 0.16, 0.14, 0.26, segs=10)
    add_cross(B, 0.0, Y_FRONT + 0.35, 22.0, 2.8)

    # ── 4. THÂN GIAN GIỮA (NAVE), GIAN BÊN (AISLES), TRỤ BAY & HẬU CUNG ĐA GIÁC ──
    nave_y0 = Y_FRONT + TOWER_W  # -12.7
    nave_y1 = D / 2.0 - 5.2      # +13.8
    nave_len = nave_y1 - nave_y0  # 26.5m
    nave_yc = (nave_y0 + nave_y1) * 0.5

    # Khối thân gian giữa (Nave) + mái ngói dốc 2 mặt
    B["stone"].add_box(0.0, nave_yc, 0.65, NAVE_W, nave_len, NAVE_WALL_H - 0.65, bevel=0.03)
    B["trim"].add_box(0.0, nave_yc, NAVE_WALL_H - 0.22, NAVE_W + 0.55, nave_len + 0.4, 0.36, bevel=0.03)
    # Mái dốc gian giữa (cao từ 15.2 lên 21.0m)
    B["roof"].add_extruded_poly(
        [(-NAVE_W * 0.5 - 0.45, 0.0), (NAVE_W * 0.5 + 0.45, 0.0), (0.0, 5.8)],
        nave_len + 0.5,
        0.0,
        nave_yc,
        NAVE_WALL_H,
    )
    # Bờ nóc mái ngói
    B["trim"].add_box(0.0, nave_yc, NAVE_WALL_H + 5.65, 0.42, nave_len + 0.6, 0.44, bevel=0.03)

    # Hai gian bên (Side Aisles) + mái vẩy 1 chiều + 6 khoang cửa vòm nhọn + trụ bổ & trụ bay (flying buttresses)
    aisle_w = (W - NAVE_W) * 0.5 - 0.6  # 5.3m
    n_bays = 6
    bay_ys = np.linspace(nave_y0 + 2.2, nave_y1 - 2.2, n_bays)
    butt_ys = np.linspace(nave_y0 + 0.2, nave_y1 - 0.2, n_bays + 1)

    for side in (-1, 1):
        ax = side * (NAVE_W * 0.5 + aisle_w * 0.5)
        outer_x = side * (NAVE_W * 0.5 + aisle_w)
        rot_z = math.pi / 2 if side > 0 else -math.pi / 2

        B["stone"].add_box(ax, nave_yc, 0.65, aisle_w, nave_len, AISLE_H - 0.65, bevel=0.03)
        B["trim"].add_box(ax, nave_yc, AISLE_H - 0.22, aisle_w + 0.4, nave_len + 0.2, 0.30, bevel=0.03)
        # Mái dốc 1 chiều phủ gian bên (từ AISLE_H ở ngoài lên 11.4m sát tường gian giữa)
        if side > 0:
            roof_pts = [(NAVE_W * 0.5 - 0.1, 2.2), (outer_x + 0.4, 0.0), (outer_x + 0.4, -0.35), (NAVE_W * 0.5 - 0.1, 1.85)]
        else:
            roof_pts = [(outer_x - 0.4, 0.0), (-NAVE_W * 0.5 + 0.1, 2.2), (-NAVE_W * 0.5 + 0.1, 1.85), (outer_x - 0.4, -0.35)]
        B["roof"].add_extruded_poly(roof_pts, nave_len + 0.3, 0.0, nave_yc, AISLE_H)

        # 6 khoang cửa kính màu Gothic ở gian bên + cặp cửa sổ tầng mái (clerestory) phía trên
        for by in bay_ys:
            by = float(by)
            add_gothic_window(B, outer_x + side * 0.04, by, 2.0, 1.85, 3.8, 1.75, rot_z=rot_z, louvered=False, mullions=True)
            for off in (-0.95, 0.95):
                add_gothic_window(B, side * (NAVE_W * 0.5 + 0.04), by + off, 11.75, 0.72, 1.65, 0.72, rot_z=rot_z, louvered=False, mullions=False)

        # 7 trụ bổ tường đứng giật cấp + trụ bay vươn lên đỡ tường gian giữa
        for by in butt_ys:
            by = float(by)
            B["stone"].add_box(outer_x + side * 0.45, by, 0.65, 1.05, 0.95, AISLE_H + 0.5, bevel=0.03)
            B["trim"].add_box(outer_x + side * 0.48, by, 5.2, 1.16, 1.06, 0.24, bevel=0.03)
            B["trim"].add_box(outer_x + side * 0.48, by, AISLE_H + 1.15, 1.16, 1.06, 0.30, bevel=0.03)
            # Chóp trụ nhỏ
            B["trim"].add_cyl(outer_x + side * 0.45, by, AISLE_H + 1.45, 0.36, 0.05, 0.85, segs=4, rot_euler=(0, 0, math.pi / 4), smooth=False)
            # Dầm trụ bay (flying buttress) nghiêng từ trụ ngoài vào tường clerestory
            span = aisle_w + 0.4
            fly_len = math.hypot(span, 3.2)
            fly_ang = math.atan2(3.2, span)
            B["trim"].add_box(
                side * (NAVE_W * 0.5 + span * 0.5),
                by,
                AISLE_H + 2.1,
                fly_len,
                0.52,
                0.62,
                bevel=0.03,
                rot_euler=(0.0, side * fly_ang, 0.0),
            )

    # ── 5. HẬU CUNG BÁN BÁT GIÁC PHÍA SAU (Y = +13.8 .. +19.0m) ────────────────
    apse_cy = nave_y1 - 0.1
    apse_r = NAVE_W * 0.52  # 5.3m
    apse_h = 13.8
    # Thân hậu cung 5 mặt (nửa bát giác hướng +Y)
    ang_pts = [math.radians(a) for a in (-90, -54, -18, 18, 54, 90)]
    verts_bot = [(apse_r * math.sin(a), apse_cy + apse_r * math.cos(a)) for a in ang_pts]
    bm_s = B["stone"].bm
    ring0 = [bm_s.verts.new((px, py, 0.65)) for px, py in verts_bot]
    ring1 = [bm_s.verts.new((px, py, apse_h)) for px, py in verts_bot]
    for i in range(len(ang_pts) - 1):
        bm_s.faces.new((ring0[i], ring0[i + 1], ring1[i + 1], ring1[i]))
    bm_s.faces.new(ring1)

    # Mái chóp đa giác hậu cung + 5 cửa kính màu cao + 4 trụ bổ hậu cung
    bm_r = B["roof"].bm
    r_out = apse_r + 0.45
    r_ring = [bm_r.verts.new((r_out * math.sin(a), apse_cy + r_out * math.cos(a), apse_h - 0.1)) for a in ang_pts]
    r_apex = bm_r.verts.new((0.0, apse_cy, apse_h + 4.2))
    for i in range(len(ang_pts) - 1):
        bm_r.faces.new((r_ring[i], r_ring[i + 1], r_apex))

    # Gờ mái hậu cung + trụ bổ ở các góc + 5 cửa kính màu cao
    for i in range(len(ang_pts) - 1):
        p0, p1 = verts_bot[i], verts_bot[i + 1]
        mx, my = (p0[0] + p1[0]) * 0.5, (p0[1] + p1[1]) * 0.5
        a_mid = (ang_pts[i] + ang_pts[i + 1]) * 0.5
        # Hướng ngoài của cạnh hậu cung là (sin(a_mid), cos(a_mid)) → rot_z tương ứng với (sin(r), -cos(r))
        rot_z = math.atan2(math.sin(a_mid), -math.cos(a_mid))
        add_gothic_window(B, mx, my, 2.4, 1.55, 5.4, 1.8, rot_z=rot_z, louvered=False, mullions=True)
    for px, py in verts_bot[1:-1]:
        ang = math.atan2(px, py - apse_cy)
        B["stone"].add_box(px + math.sin(ang) * 0.35, py + math.cos(ang) * 0.35, 0.65, 0.85, 0.85, apse_h - 0.4, bevel=0.03, rot_euler=(0, 0, -ang))
        B["trim"].add_box(px + math.sin(ang) * 0.38, py + math.cos(ang) * 0.38, apse_h - 0.25, 0.96, 0.96, 0.28, bevel=0.03, rot_euler=(0, 0, -ang))

    # Kết xuất toàn bộ bucket thành mesh gọn theo vật liệu (9 draw calls!)
    for bucket in B.values():
        bucket.finalize(col)

    return scene, col


def render_preview_sheet(scene: bpy.types.Scene, col: bpy.types.Collection):
    """Render 4 góc (Mặt tiền 3/4, Cận cảnh cổng + đồng hồ + cửa hoa hồng, Mặt hồi trụ bay, Hậu cung & Mái) ghép 2×2."""
    prev_col = bpy.data.collections.new("PreviewStudio")
    scene.collection.children.link(prev_col)

    bpy.ops.mesh.primitive_plane_add(size=180, location=(0, 0, -0.005))
    ground = bpy.context.active_object
    ground.name = "PreviewGround"
    for c in list(ground.users_collection):
        c.objects.unlink(ground)
    prev_col.objects.link(ground)
    gmat = bpy.data.materials.new("PreviewGroundMat")
    gmat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.45, 0.44, 0.41, 1.0)
    gmat.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.90
    ground.data.materials.append(gmat)

    world = bpy.data.worlds.new("PreviewWorld")
    scene.world = world
    wnt = world.node_tree
    wnt.nodes.clear()
    wout = wnt.nodes.new("ShaderNodeOutputWorld")
    wbg = wnt.nodes.new("ShaderNodeBackground")
    wbg.inputs["Strength"].default_value = 0.55
    wsky = wnt.nodes.new("ShaderNodeTexSky")
    wsky.sky_type = "MULTIPLE_SCATTERING"
    wsky.sun_disc = False
    wsky.sun_elevation = math.radians(36)
    wsky.sun_rotation = math.radians(38)
    wnt.links.new(wsky.outputs["Color"], wbg.inputs["Color"])
    wnt.links.new(wbg.outputs["Background"], wout.inputs["Surface"])

    sun_data = bpy.data.lights.new("Sun", type="SUN")
    sun_data.energy = 3.2
    sun_data.color = (1.0, 0.96, 0.90)
    sun_data.angle = math.radians(1.5)
    sun_obj = bpy.data.objects.new("Sun", sun_data)
    sun_obj.rotation_euler = (math.radians(48), math.radians(10), math.radians(-35))
    prev_col.objects.link(sun_obj)

    fill_data = bpy.data.lights.new("SkyFill", type="SUN")
    fill_data.energy = 0.9
    fill_data.color = (0.82, 0.90, 1.0)
    fill_data.angle = math.radians(12.0)
    fill_obj = bpy.data.objects.new("SkyFill", fill_data)
    fill_obj.rotation_euler = (math.radians(55), math.radians(-10), math.radians(145))
    prev_col.objects.link(fill_obj)

    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_data.clip_end = 500.0
    cam = bpy.data.objects.new("PreviewCam", cam_data)
    prev_col.objects.link(cam)
    scene.camera = cam

    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 960
    scene.render.resolution_y = 600
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"

    views = [
        ("front_hero", (26.0, -48.0, 20.0), (0.0, -6.0, 13.5), 34.0),
        ("facade_closeup", (7.5, -36.0, 11.5), (0.0, -19.0, 10.5), 42.0),
        ("side_buttress", (-44.0, -14.0, 16.0), (0.0, -1.0, 11.0), 36.0),
        ("rear_apse", (-28.0, 44.0, 26.0), (0.0, 2.0, 10.5), 34.0),
    ]
    tiles = []
    tmp_dir = os.path.join(ROOT, "design", "landmarks")
    for tag, loc, target, lens in views:
        cam.location = Vector(loc)
        cam.data.lens = lens
        cam.rotation_euler = (Vector(target) - cam.location).to_track_quat("-Z", "Y").to_euler()
        tmp_path = os.path.join(tmp_dir, f"_tmp_nt_{tag}.png")
        scene.render.filepath = tmp_path
        bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(tmp_path)
        w, h = img.size
        tiles.append(np.array(img.pixels[:], dtype=np.float32).reshape((h, w, 4)))
        bpy.data.images.remove(img)
        os.remove(tmp_path)

    grid = np.concatenate([np.concatenate([tiles[2], tiles[3]], axis=1), np.concatenate([tiles[0], tiles[1]], axis=1)], axis=0)
    out_img = bpy.data.images.new("PreviewSheet", width=grid.shape[1], height=grid.shape[0], alpha=True)
    out_img.pixels.foreach_set(grid.ravel())
    out_img.filepath_raw = PREVIEW_OUT
    out_img.file_format = "PNG"
    out_img.save()
    bpy.data.images.remove(out_img)

    for o in list(prev_col.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    bpy.data.collections.remove(prev_col)


def export_assets(scene: bpy.types.Scene, col: bpy.types.Collection):
    os.makedirs(os.path.dirname(BLEND_OUT), exist_ok=True)
    os.makedirs(os.path.dirname(GLB_OUT), exist_ok=True)
    tris, meshes = 0, 0
    min_v, max_v = Vector((1e9, 1e9, 1e9)), Vector((-1e9, -1e9, -1e9))
    bpy.ops.object.select_all(action="DESELECT")
    for o in col.objects:
        if o.type == "MESH":
            meshes += 1
            o.select_set(True)
            tris += sum(max(1, len(p.vertices) - 2) for p in o.data.polygons)
            for c in o.bound_box:
                wc = o.matrix_world @ Vector(c)
                min_v.x, min_v.y, min_v.z = min(min_v.x, wc.x), min(min_v.y, wc.y), min(min_v.z, wc.z)
                max_v.x, max_v.y, max_v.z = max(max_v.x, wc.x), max(max_v.y, wc.y), max(max_v.z, wc.z)

    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)
    bpy.ops.export_scene.gltf(
        filepath=GLB_OUT,
        use_selection=True,
        export_format="GLB",
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="WEBP",
        export_image_quality=78,
        export_meshopt_compression_enable=True,
        export_meshopt_extension="EXT_meshopt_compression",
        export_draco_mesh_compression_enable=False,
    )
    size_kb = os.path.getsize(GLB_OUT) / 1024.0
    print(f"NHA_THO_DONE: meshes={meshes}, tris={tris}, glb={size_kb:.1f} KB")
    print(f"GLTF_BBOX: X=[{min_v.x:.2f}, {max_v.x:.2f}] Y(up)=[{min_v.z:.2f}, {max_v.z:.2f}] Z(front)=[{-max_v.y:.2f}, {-min_v.y:.2f}]")


if __name__ == "__main__":
    scene, col = build_nha_tho_lon()
    render_preview_sheet(scene, col)
    export_assets(scene, col)
