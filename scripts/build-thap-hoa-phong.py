# Dựng Tháp Hòa Phong (Bờ Đông Hồ Gươm — 1898, di tích Chùa Báo Ân) trong Blender 5.3 đúng kiến trúc gạch cổ thực tế.
# Xuất: design/landmarks/thap_hoa_phong.blend, design/landmarks/thap_hoa_phong_preview.png, apps/web/public/models/city/thap_hoa_phong.glb.
# Chạy: blender -b --factory-startup --python scripts/build-thap-hoa-phong.py
import bpy
import bmesh
import math
import os
import numpy as np
from mathutils import Vector, Matrix

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BLEND_OUT = os.path.join(ROOT, "design", "landmarks", "thap_hoa_phong.blend")
PREVIEW_OUT = os.path.join(ROOT, "design", "landmarks", "thap_hoa_phong_preview.png")
GLB_OUT = os.path.join(ROOT, "apps", "web", "public", "models", "city", "thap_hoa_phong.glb")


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
        out += tileable_noise(size, p, seed + i * 37) * w
        total += w
    return out / max(total, 1e-6)


def height_to_normal(h: np.ndarray, strength: float = 2.2) -> np.ndarray:
    dx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * strength
    dy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * strength
    nx, ny, nz = -dx, -dy, np.ones_like(h)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
    return np.clip(np.stack([(nx * inv) * 0.5 + 0.5, (ny * inv) * 0.5 + 0.5, (nz * inv) * 0.5 + 0.5], axis=-1), 0.0, 1.0)


def make_image(name: str, rgb: np.ndarray, is_color: bool = True) -> bpy.types.Image:
    """Lưu tạm PNG trước img.pack() để Blender 5.3 giữ nguyên dữ liệu ảnh PBR."""
    h, w, _ = rgb.shape
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=False, float_buffer=False)
    img.colorspace_settings.name = "sRGB" if is_color else "Non-Color"
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[:, :, :3] = np.clip(rgb, 0.0, 1.0)
    img.pixels.foreach_set(rgba.ravel())
    tmp_png = os.path.join(ROOT, "design", "landmarks", f"_tmp_thp_{name}.png")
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
    roughness: float = 0.82,
    emission_color: tuple[float, float, float] | None = None,
    emission_strength: float = 0.0,
    normal_strength: float = 0.60,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if emission_color and emission_strength > 0:
        bsdf.inputs["Emission Color"].default_value = (*emission_color, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    if albedo_rgb is not None:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = make_image(f"{name}_albedo", albedo_rgb, is_color=True)
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    if rough_arr is not None:
        tex_r = nt.nodes.new("ShaderNodeTexImage")
        tex_r.image = make_image(f"{name}_rough", np.repeat(rough_arr[:, :, None], 3, axis=2), is_color=False)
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
    """Bộ vật liệu PBR Tháp Hòa Phong: gạch trần đỏ nâu rêu cổ, vữa vôi cũ, đá xanh nền, ngói rêu, gỗ lim, đèn ấm."""
    S = 512
    mats: dict[str, bpy.types.Material] = {}

    # 1. Gạch cổ trần đỏ nâu có mạch vữa vôi & vệt rêu phong
    nb = fbm(S, [(6, 0.4), (18, 0.35), (64, 0.25)], seed=19)
    moss_b = fbm(S, [(4, 0.55), (14, 0.45)], seed=23)
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    row_h, col_w = 16.0, 48.0
    row_id = np.floor(yy / row_h).astype(np.int32)
    x_shift = (xx + (row_id % 2) * (col_w * 0.5)) % S
    col_id = np.floor(x_shift / col_w).astype(np.int32)
    # Biến thiên sắc độ từng viên gạch cổ
    brick_var = (((row_id * 53 + col_id * 97) % 19) / 19.0 - 0.5) * 0.14
    mortar = (((yy % row_h) < 2.2) | ((x_shift % col_w) < 2.2)).astype(np.float32)
    moss_m = np.clip((moss_b - 0.58) * 2.6, 0.0, 0.42)
    br = np.clip(0.50 + brick_var + (nb - 0.5) * 0.14, 0.25, 0.68)
    bg = np.clip(0.28 + brick_var * 0.6 + (nb - 0.5) * 0.10, 0.14, 0.44)
    bb = np.clip(0.20 + brick_var * 0.4 + (nb - 0.5) * 0.08, 0.10, 0.34)
    # Trộn mạch vữa sáng xám kem và rêu xanh rêu cổ
    r_ch = br * (1 - mortar) + 0.56 * mortar - moss_m * 0.16
    g_ch = bg * (1 - mortar) + 0.50 * mortar + moss_m * 0.08
    b_ch = bb * (1 - mortar) + 0.42 * mortar - moss_m * 0.08
    brick_rgb = np.clip(np.stack([r_ch, g_ch, b_ch], axis=-1), 0.10, 0.78)
    brick_h = np.clip(0.62 + (nb - 0.5) * 0.25 - mortar * 0.52, 0.0, 1.0)
    mats["brick"] = build_pbr_material(
        "THP_AncientBrick",
        albedo_rgb=brick_rgb,
        rough_arr=np.clip(0.84 + (nb[::2, ::2] - 0.5) * 0.12 + mortar[::2, ::2] * 0.10, 0.72, 0.98),
        normal_rgb=height_to_normal(brick_h[::2, ::2], 2.4),
        normal_strength=0.65,
    )

    # 2. Vữa vôi cũ màu kem xám vàng (phào chỉ, ô hoành phi 4 mặt, bờ nóc, đài sen & bầu hồ lô)
    np_ = fbm(S, [(4, 0.45), (16, 0.35), (48, 0.20)], seed=41)
    pv = np.clip(0.68 + (np_ - 0.5) * 0.16 - moss_m * 0.14, 0.42, 0.85)
    plaster_rgb = np.stack([pv * 1.00, pv * 0.92, pv * 0.77], axis=-1)
    mats["plaster"] = build_pbr_material(
        "THP_PlasterLime",
        albedo_rgb=plaster_rgb[::2, ::2],
        rough_arr=np.clip(0.82 + (np_[::2, ::2] - 0.5) * 0.14, 0.68, 0.96),
        normal_rgb=height_to_normal(np_[::2, ::2], 1.5),
        normal_strength=0.42,
    )

    # 3. Đá xanh Thanh Hóa nền 2 bậc
    ns = fbm(S, [(6, 0.4), (24, 0.35), (64, 0.25)], seed=67)
    s_seam = np.zeros((S, S), dtype=np.float32)
    for r in range(0, S, 64):
        s_seam[r : r + 2, :] = 1.0
    for c in range(0, S, 128):
        s_seam[:, c : c + 2] = 0.85
    sv = np.clip(0.46 + (ns - 0.5) * 0.14 - s_seam * 0.10, 0.26, 0.64)
    mats["stone"] = build_pbr_material(
        "THP_Bluestone",
        albedo_rgb=np.stack([sv * 0.98, sv * 0.99, sv * 0.95], axis=-1)[::2, ::2],
        rough_arr=np.clip(0.78 + (ns[::2, ::2] - 0.5) * 0.14, 0.62, 0.95),
        normal_rgb=height_to_normal(np.clip(ns[::2, ::2] - s_seam[::2, ::2] * 0.4, 0, 1), 1.8),
        normal_strength=0.45,
    )

    # 4. Ngói mũi hài cổ phủ rêu xanh tự nhiên
    nt = fbm(S, [(6, 0.4), (20, 0.35), (64, 0.25)], seed=83)
    moss_r = fbm(S, [(4, 0.6), (12, 0.4)], seed=89)
    ty = (yy % 24.0) / 24.0
    tx = ((xx + ((yy // 24.0) % 2) * 12.0) % 24.0) / 24.0
    ridge = np.exp(-((tx - 0.5) ** 2) / 0.08) * 0.38
    lip = (ty < 0.14).astype(np.float32)
    tile_h = np.clip(0.35 + ty * 0.32 + ridge - lip * 0.35 + (nt - 0.5) * 0.14, 0.0, 1.0)
    rm = np.clip((moss_r - 0.48) * 2.8, 0.0, 0.62)
    tr = np.clip(0.34 + (nt - 0.5) * 0.10 - lip * 0.07, 0.16, 0.48) * (1 - rm) + 0.28 * rm
    tg = np.clip(0.24 + (nt - 0.5) * 0.08 - lip * 0.05, 0.12, 0.36) * (1 - rm) + 0.34 * rm
    tb = np.clip(0.18 + (nt - 0.5) * 0.06 - lip * 0.04, 0.09, 0.28) * (1 - rm) + 0.20 * rm
    mats["roof"] = build_pbr_material(
        "THP_MossyTile",
        albedo_rgb=np.clip(np.stack([tr, tg, tb], axis=-1), 0.08, 0.55)[::2, ::2],
        rough_arr=np.clip(0.84 + (nt[::2, ::2] - 0.5) * 0.12, 0.70, 0.98),
        normal_rgb=height_to_normal(tile_h[::2, ::2], 2.5),
        normal_strength=0.68,
    )

    # 5. Gỗ lim tối dưới diềm mái & khung nội thất
    mats["wood"] = build_pbr_material("THP_DarkTimber", base_color=(0.22, 0.14, 0.10), roughness=0.72)

    # 6. Đèn lồng ấm treo trong vòm tầng 1 & hốc khám tầng 2–3
    mats["lantern"] = build_pbr_material(
        "THP_WarmGlow",
        base_color=(0.96, 0.80, 0.48),
        roughness=0.25,
        emission_color=(1.0, 0.76, 0.38),
        emission_strength=0.85,
    )
    mats["dark_recess"] = build_pbr_material("THP_DarkRecess", base_color=(0.11, 0.09, 0.08), roughness=0.92)
    return mats


class MeshBucket:
    def __init__(self, name: str, material: bpy.types.Material, uv_scale: float = 0.32):
        self.name = name
        self.material = material
        self.uv_scale = uv_scale
        self.bm = bmesh.new()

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
        bmesh.ops.transform(self.bm, matrix=m, verts=verts)

    def add_extruded_poly(self, pts_xz: list[tuple[float, float]], depth_y: float, cx: float, cy: float, z0: float, rot_z: float = 0.0):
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

    def add_arch_spandrel(self, cx: float, cy: float, z_spring: float, r: float, h_top: float, depth: float, rot_z: float = 0.0, segs: int = 12):
        """Khối tường gạch trên vòm cuốn bán nguyệt (để hở hẳn khoảng vòm thông bên dưới!)."""
        pts = [(-r, h_top), (r, h_top)]
        for i in range(segs + 1):
            a = (i / segs) * math.pi  # 0 (phải) -> pi (trái)
            pts.append((r * math.cos(a), r * math.sin(a)))
        self.add_extruded_poly(pts, depth, cx, cy, z_spring, rot_z=rot_z)

    def add_arch_ring(self, cx: float, cy: float, z_spring: float, r_in: float, r_out: float, depth: float, rot_z: float = 0.0, segs: int = 12):
        """Viền vòm cuốn bán nguyệt nổi (archivolt)."""
        m = Matrix.Translation((cx, cy, z_spring)) @ Matrix.Rotation(rot_z, 4, "Z")
        half = depth * 0.5
        for i in range(segs):
            a0 = (i / segs) * math.pi
            a1 = ((i + 1) / segs) * math.pi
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

    def add_curved_square_roof(self, w_bot: float, w_top: float, z0: float, rise: float, steps: int = 6):
        """Mái cổ 4 mặt cong lõm (mái đao Việt Nam), 4 góc hơi vểnh nhẹ lên ở mép mái."""
        rings = []
        for s in range(steps + 1):
            t = s / steps
            # Biên dạng cong lõm duyên dáng của mái chùa cổ Việt Nam
            half = (w_bot * 0.5) * ((1.0 - t) ** 1.18) + (w_top * 0.5) * (1.0 - (1.0 - t) ** 1.18)
            z = z0 + rise * (t ** 1.45)
            # Nâng nhẹ 4 góc mái ở mép ngoài để tạo độ uốn cổ truyền
            corner_lift = 0.16 * ((1.0 - t) ** 2.2)
            ring = [
                self.bm.verts.new((-half, -half, z + corner_lift)),
                self.bm.verts.new((half, -half, z + corner_lift)),
                self.bm.verts.new((half, half, z + corner_lift)),
                self.bm.verts.new((-half, half, z + corner_lift)),
            ]
            rings.append(ring)
        for s in range(steps):
            r0, r1 = rings[s], rings[s + 1]
            for i in range(4):
                j = (i + 1) % 4
                self.bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
        self.bm.faces.new(list(reversed(rings[0])))
        self.bm.faces.new(rings[-1])

    def add_eave_horn(self, x0: float, y0: float, z0: float, dir_x: float, dir_y: float, scale: float = 1.0):
        """Đầu đao cong vút 4 góc mái chùa cổ (ống vuốt thon cong lên theo đường chéo góc)."""
        segs = 7
        rings = []
        ux, uy = dir_x / math.hypot(dir_x, dir_y), dir_y / math.hypot(dir_x, dir_y)
        px, py = -uy, ux
        for i in range(segs + 1):
            t = i / segs
            out = (0.44 * t) * scale
            up = (0.36 * (t ** 1.9)) * scale
            cx = x0 + ux * out
            cy = y0 + uy * out
            cz = z0 + up
            rad = (0.15 * (1.0 - 0.65 * t)) * scale
            ring = []
            for k in range(6):
                a = (k / 6.0) * 2.0 * math.pi
                # Mặt cắt ống xoay vuông góc tương đối theo đường cong
                ring.append(self.bm.verts.new((cx + px * math.cos(a) * rad, cy + py * math.cos(a) * rad, cz + math.sin(a) * rad)))
            rings.append(ring)
        for i in range(segs):
            r0, r1 = rings[i], rings[i + 1]
            for k in range(6):
                kn = (k + 1) % 6
                f = self.bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
                f.smooth = True
        self.bm.faces.new(rings[-1])

    def add_lathe(self, profile_rz: list[tuple[float, float]], sides: int = 16, smooth: bool = True):
        rings = []
        for r, z in profile_rz:
            if r <= 1e-4:
                rings.append([self.bm.verts.new((0.0, 0.0, z))])
            else:
                rings.append([self.bm.verts.new((r * math.cos(i * 2 * math.pi / sides), r * math.sin(i * 2 * math.pi / sides), z)) for i in range(sides)])
        for k in range(len(rings) - 1):
            r0, r1 = rings[k], rings[k + 1]
            if len(r0) == 1 and len(r1) > 1:
                for i in range(sides):
                    f = self.bm.faces.new((r0[0], r1[i], r1[(i + 1) % sides]))
                    f.smooth = smooth
            elif len(r1) == 1 and len(r0) > 1:
                for i in range(sides):
                    f = self.bm.faces.new((r0[i], r0[(i + 1) % sides], r1[0]))
                    f.smooth = smooth
            elif len(r0) > 1 and len(r1) > 1:
                for i in range(sides):
                    j = (i + 1) % sides
                    f = self.bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
                    f.smooth = smooth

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


def add_tier_roof(B: dict[str, MeshBucket], w_eave: float, w_top: float, z0: float, rise: float, horn_scale: float):
    """Dựng 1 tầng mái ngói rêu cong lõm + gỗ diềm dưới + 4 sống mái vữa + 4 đầu đao cong vút."""
    B["wood"].add_box(0.0, 0.0, z0 - 0.16, w_eave * 0.90, w_eave * 0.90, 0.24, bevel=0.02)
    B["roof"].add_curved_square_roof(w_eave, w_top, z0 - 0.04, rise, steps=6)
    # 4 bờ chảy (sống góc) bằng vữa vôi chạy dọc 4 góc mái + 4 đầu đao cong vút
    for sx in (-1, 1):
        for sy in (-1, 1):
            B["plaster"].add_eave_horn(sx * (w_eave * 0.49), sy * (w_eave * 0.49), z0 + 0.10, sx, sy, scale=horn_scale)
            x0, y0, z_b = sx * (w_eave * 0.50), sy * (w_eave * 0.50), z0 + 0.14
            x1, y1, z_t = sx * (w_top * 0.50), sy * (w_top * 0.50), z0 + rise + 0.02
            xm, ym, zm = (x0 + x1) * 0.5, (y0 + y1) * 0.5, (z_b + z_t) * 0.5
            diag_len = math.hypot(x1 - x0, y1 - y0, z_t - z_b)
            yaw = math.atan2(y1 - y0, x1 - x0)
            pitch = math.atan2(z_t - z_b, math.hypot(x1 - x0, y1 - y0))
            B["plaster"].add_box(xm, ym, zm - 0.08, diag_len, 0.17, 0.15, bevel=0.02, rot_euler=(0.0, -pitch, yaw))


def build_thap_hoa_phong():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    col = bpy.data.collections.new("ThapHoaPhong")
    scene.collection.children.link(col)

    mats = create_materials()
    B = {
        "brick": MeshBucket("THP_Brick", mats["brick"], uv_scale=0.38),
        "plaster": MeshBucket("THP_Plaster", mats["plaster"], uv_scale=0.32),
        "stone": MeshBucket("THP_Stone", mats["stone"], uv_scale=0.35),
        "roof": MeshBucket("THP_Roof", mats["roof"], uv_scale=0.45),
        "wood": MeshBucket("THP_Wood", mats["wood"], uv_scale=0.5),
        "lantern": MeshBucket("THP_Lantern", mats["lantern"], uv_scale=0.8),
        "dark_recess": MeshBucket("THP_DarkRecess", mats["dark_recess"], uv_scale=0.5),
    }

    # ── 1. NỀN ĐÁ XANH 2 CẤP (Z = 0 .. 0.70m) ──────────────────────────────────
    B["stone"].add_box(0.0, 0.0, 0.0, 6.6, 6.6, 0.34, bevel=0.03)
    B["stone"].add_box(0.0, 0.0, 0.34, 5.7, 5.7, 0.36, bevel=0.03)
    # 4 lối bậc ngắn ở 4 phía cửa vòm
    for rot_z in (0.0, math.pi / 2, math.pi, -math.pi / 2):
        nx, ny = math.sin(rot_z), -math.cos(rot_z)
        B["stone"].add_box(nx * 3.1, ny * 3.1, 0.0, 2.2, 0.55, 0.34, bevel=0.02, rot_euler=(0, 0, rot_z))

    # ── 2. TẦNG 1: 4 TRỤ GÓC GẠCH CỔ + 4 VÒM CUỐN THÔNG 4 PHÍA (Z = 0.70 .. 4.55m) ──
    z1 = 0.70
    for sx in (-1, 1):
        for sy in (-1, 1):
            px, py = sx * 1.66, sy * 1.66
            B["brick"].add_box(px, py, z1, 1.38, 1.38, 3.65, bevel=0.035)
            # Chân đế trụ & chỉ gạch giật cấp
            B["plaster"].add_box(px, py, z1, 1.48, 1.48, 0.24, bevel=0.02)
            B["plaster"].add_box(px, py, z1 + 2.35, 1.46, 1.46, 0.14, bevel=0.02)

    # 4 cửa vòm cuốn bán nguyệt thông 4 phía (r = 0.98m) + ô biển vữa trên đỉnh vòm
    for rot_z in (0.0, math.pi / 2, math.pi, -math.pi / 2):
        nx, ny = math.sin(rot_z), -math.cos(rot_z)
        B["brick"].add_arch_spandrel(nx * 1.85, ny * 1.85, z1 + 2.40, 0.98, 1.25, 0.98, rot_z=rot_z, segs=12)
        B["plaster"].add_arch_ring(nx * 2.35, ny * 2.35, z1 + 2.40, 0.95, 1.14, 0.14, rot_z=rot_z, segs=12)
        # Ô hoành phi đắp vữa cổ phía trên mỗi vòm (Báo Ân / Báo Nghĩa / Báo Đức / Báo Phúc)
        B["plaster"].add_box(nx * 2.38, ny * 2.38, z1 + 3.55, 1.85, 0.12, 0.42, bevel=0.02, rot_euler=(0, 0, rot_z))
        B["brick"].add_box(nx * 2.40, ny * 2.40, z1 + 3.62, 1.65, 0.08, 0.28, rot_euler=(0, 0, rot_z))

    # Dầm trần vòm tầng 1 + đèn lồng cổ treo giữa lòng vòm
    B["brick"].add_box(0.0, 0.0, z1 + 3.55, 4.72, 4.72, 0.50, bevel=0.03)
    B["plaster"].add_box(0.0, 0.0, z1 + 3.98, 4.92, 4.92, 0.16, bevel=0.02)
    B["wood"].add_box(0.0, 0.0, z1 + 3.05, 0.06, 0.06, 0.55)
    B["lantern"].add_lathe([(0.0, z1 + 2.65), (0.20, z1 + 2.75), (0.24, z1 + 2.95), (0.16, z1 + 3.12), (0.0, z1 + 3.18)], sides=12)

    # Mái tầng 1 (Z = 4.78 .. 5.88m)
    add_tier_roof(B, 6.40, 3.45, 4.78, 1.12, horn_scale=1.0)

    # ── 3. TẦNG 2: THÂN GẠCH VUÔNG + 4 KHÁM VÒM LÕM + MÁI RÊU (Z = 5.78 .. 9.05m) ──
    z2 = 5.78
    w2 = 3.32
    B["brick"].add_box(0.0, 0.0, z2, w2, w2, 2.25, bevel=0.035)
    B["plaster"].add_box(0.0, 0.0, z2, w2 + 0.18, w2 + 0.18, 0.16, bevel=0.02)
    B["plaster"].add_box(0.0, 0.0, z2 + 2.12, w2 + 0.20, w2 + 0.20, 0.14, bevel=0.02)
    for rot_z in (0.0, math.pi / 2, math.pi, -math.pi / 2):
        nx, ny = math.sin(rot_z), -math.cos(rot_z)
        r_face = w2 * 0.5
        B["dark_recess"].add_box(nx * (r_face + 0.01), ny * (r_face + 0.01), z2 + 0.42, 0.96, 0.08, 1.25, rot_euler=(0, 0, rot_z))
        B["plaster"].add_arch_ring(nx * (r_face + 0.06), ny * (r_face + 0.06), z2 + 1.25, 0.46, 0.62, 0.12, rot_z=rot_z, segs=10)
        B["plaster"].add_box(nx * (r_face + 0.06), ny * (r_face + 0.06), z2 + 0.34, 1.28, 0.14, 0.12, bevel=0.02, rot_euler=(0, 0, rot_z))
        # Đèn hắt ấm nhỏ trong hốc khám
        B["lantern"].add_box(nx * (r_face + 0.03), ny * (r_face + 0.03), z2 + 0.55, 0.26, 0.06, 0.42, rot_euler=(0, 0, rot_z))
    add_tier_roof(B, 4.75, 2.28, z2 + 2.14, 0.96, horn_scale=0.80)

    # ── 4. TẦNG 3: THÂN GẠCH NHỎ + 4 Ô VÒM BÁT QUÁI + MÁI RÊU (Z = 8.85 .. 11.45m) ──
    z3 = 8.85
    w3 = 2.18
    B["brick"].add_box(0.0, 0.0, z3, w3, w3, 1.62, bevel=0.03)
    B["plaster"].add_box(0.0, 0.0, z3, w3 + 0.14, w3 + 0.14, 0.14, bevel=0.02)
    B["plaster"].add_box(0.0, 0.0, z3 + 1.50, w3 + 0.16, w3 + 0.16, 0.12, bevel=0.02)
    for rot_z in (0.0, math.pi / 2, math.pi, -math.pi / 2):
        nx, ny = math.sin(rot_z), -math.cos(rot_z)
        r_face = w3 * 0.5
        B["dark_recess"].add_box(nx * (r_face + 0.01), ny * (r_face + 0.01), z3 + 0.32, 0.66, 0.08, 0.88, rot_euler=(0, 0, rot_z))
        B["plaster"].add_arch_ring(nx * (r_face + 0.05), ny * (r_face + 0.05), z3 + 0.92, 0.32, 0.44, 0.10, rot_z=rot_z, segs=10)
    add_tier_roof(B, 3.40, 0.72, z3 + 1.58, 1.02, horn_scale=0.65)

    # ── 5. ĐÀI SEN & BẦU HỒ LÔ ĐỈNH THÁP (Z = 11.40 .. 12.75m) ────────────────
    zf = z3 + 2.55
    B["plaster"].add_lathe(
        [
            (0.46, zf),
            (0.56, zf + 0.14),
            (0.40, zf + 0.28),
            (0.24, zf + 0.38),
            (0.42, zf + 0.58),
            (0.36, zf + 0.76),
            (0.18, zf + 0.88),
            (0.28, zf + 1.04),
            (0.20, zf + 1.18),
            (0.07, zf + 1.32),
            (0.0, zf + 1.52),
        ],
        sides=16,
        smooth=True,
    )

    for bucket in B.values():
        bucket.finalize(col)
    return scene, col


def render_preview_sheet(scene: bpy.types.Scene, col: bpy.types.Collection):
    """Render 4 góc kiểm duyệt Tháp Hòa Phong (3/4 Mặt chính, Cận cảnh vòm gạch thông & đèn lồng, Góc nghiêng, Từ trên xuống)."""
    prev_col = bpy.data.collections.new("PreviewStudio")
    scene.collection.children.link(prev_col)

    bpy.ops.mesh.primitive_plane_add(size=80, location=(0, 0, -0.005))
    ground = bpy.context.active_object
    ground.name = "PreviewGround"
    for c in list(ground.users_collection):
        c.objects.unlink(ground)
    prev_col.objects.link(ground)
    gmat = bpy.data.materials.new("PreviewGroundMat")
    gmat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.40, 0.43, 0.36, 1.0)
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
    sun_data.color = (1.0, 0.96, 0.89)
    sun_data.angle = math.radians(1.5)
    sun_obj = bpy.data.objects.new("Sun", sun_data)
    sun_obj.rotation_euler = (math.radians(48), math.radians(10), math.radians(-35))
    prev_col.objects.link(sun_obj)

    fill_data = bpy.data.lights.new("SkyFill", type="SUN")
    fill_data.energy = 0.95
    fill_data.color = (0.82, 0.90, 1.0)
    fill_data.angle = math.radians(12.0)
    fill_obj = bpy.data.objects.new("SkyFill", fill_data)
    fill_obj.rotation_euler = (math.radians(55), math.radians(-10), math.radians(145))
    prev_col.objects.link(fill_obj)

    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_data.clip_end = 250.0
    cam = bpy.data.objects.new("PreviewCam", cam_data)
    prev_col.objects.link(cam)
    scene.camera = cam

    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 960
    scene.render.resolution_y = 600
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"

    views = [
        ("front_hero", (10.5, -14.5, 7.5), (0.0, 0.0, 5.8), 36.0),
        ("arch_closeup", (4.5, -9.2, 3.6), (0.0, 0.0, 3.2), 42.0),
        ("side_view", (-13.5, -7.5, 8.2), (0.0, 0.0, 6.2), 38.0),
        ("top_aerial", (-11.5, 11.5, 16.5), (0.0, 0.0, 5.2), 34.0),
    ]
    tiles = []
    tmp_dir = os.path.join(ROOT, "design", "landmarks")
    for tag, loc, target, lens in views:
        cam.location = Vector(loc)
        cam.data.lens = lens
        cam.rotation_euler = (Vector(target) - cam.location).to_track_quat("-Z", "Y").to_euler()
        tmp_path = os.path.join(tmp_dir, f"_tmp_thp_{tag}.png")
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
    print(f"THAP_HOA_PHONG_DONE: meshes={meshes}, tris={tris}, glb={size_kb:.1f} KB")
    print(f"GLTF_BBOX: X=[{min_v.x:.2f}, {max_v.x:.2f}] Y(up)=[{min_v.z:.2f}, {max_v.z:.2f}] Z(front)=[{-max_v.y:.2f}, {-min_v.y:.2f}]")


if __name__ == "__main__":
    scene, col = build_thap_hoa_phong()
    render_preview_sheet(scene, col)
    export_assets(scene, col)
