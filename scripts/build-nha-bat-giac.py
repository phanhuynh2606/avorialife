# Dựng Nhà Bát Giác (Nhà Kèn, Vườn hoa Lý Thái Tổ — 1901) trong Blender 5.3 đúng kiến trúc Pháp cổ thực tế.
# Xuất: design/landmarks/nha_bat_giac.blend, design/landmarks/nha_bat_giac_preview.png, apps/web/public/models/city/nha_bat_giac.glb.
# Chạy: blender -b --factory-startup --python scripts/build-nha-bat-giac.py
import bpy
import bmesh
import math
import os
import numpy as np
from mathutils import Vector, Matrix

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BLEND_OUT = os.path.join(ROOT, "design", "landmarks", "nha_bat_giac.blend")
PREVIEW_OUT = os.path.join(ROOT, "design", "landmarks", "nha_bat_giac_preview.png")
GLB_OUT = os.path.join(ROOT, "apps", "web", "public", "models", "city", "nha_bat_giac.glb")

# Khớp EXTRA_LANDMARKS (nha_bat_giac: x=388, y=85, rotY=0): bán kính nền R=6.5m, bậc thang mở về -Y (+Z glTF)
R_PLINTH = 6.5
H_PLINTH = 1.25
R_COL = 5.95
H_COL = 4.35
Z_EAVE = H_PLINTH + H_COL  # 5.60m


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


def height_to_normal(h: np.ndarray, strength: float = 2.0) -> np.ndarray:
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
    tmp_png = os.path.join(ROOT, "design", "landmarks", f"_tmp_nbg_{name}.png")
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
    base_color: tuple[float, float, float] = (0.7, 0.7, 0.7),
    metallic: float = 0.0,
    roughness: float = 0.75,
    emission_color: tuple[float, float, float] | None = None,
    emission_strength: float = 0.0,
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
    """Bộ vật liệu PBR Nhà Bát Giác (Nhà Kèn): đá nền, vữa kem, gang đúc xanh cổ, sắt uốn đen, mái đá phiến Pháp, đồng vàng."""
    S = 512
    mats: dict[str, bpy.types.Material] = {}

    # 1. Đá khối nền bát giác & bậc thang granite ấm
    ns = fbm(S, [(6, 0.45), (18, 0.35), (48, 0.20)], seed=13)
    seam = np.zeros((S, S), dtype=np.float32)
    for r_idx, r in enumerate(range(0, S, 64)):
        seam[r : r + 2, :] = 1.0
        off = 64 if r_idx % 2 else 0
        for c in range(off, S, 128):
            seam[r : r + 64, c : c + 2] = 0.85
    sv = np.clip(0.58 + (ns - 0.5) * 0.16 - seam * 0.10, 0.34, 0.76)
    stone_rgb = np.stack([sv * 1.00, sv * 0.96, sv * 0.88], axis=-1)
    mats["stone"] = build_pbr_material(
        "NBG_StonePlinth",
        albedo_rgb=stone_rgb[::2, ::2],
        rough_arr=np.clip(0.76 + (ns[::2, ::2] - 0.5) * 0.14, 0.60, 0.94),
        normal_rgb=height_to_normal(np.clip(ns[::2, ::2] - seam[::2, ::2] * 0.4, 0, 1), 1.8),
        normal_strength=0.48,
    )

    # 2. Vữa kem Pháp (sàn lát gạch bông cổ, diềm cổ mái, trần bát giác)
    nc = fbm(S, [(4, 0.5), (16, 0.3), (48, 0.2)], seed=29)
    cv = np.clip(0.84 + (nc - 0.5) * 0.12, 0.68, 0.95)
    cream_rgb = np.stack([cv * 0.98, cv * 0.94, cv * 0.83], axis=-1)
    mats["cream"] = build_pbr_material(
        "NBG_CreamTrim",
        albedo_rgb=cream_rgb[::2, ::2],
        rough_arr=np.clip(0.72 + (nc[::2, ::2] - 0.5) * 0.14, 0.58, 0.90),
        normal_rgb=height_to_normal(nc[::2, ::2], 1.2),
        normal_strength=0.35,
    )

    # 3. Gang đúc sơn xanh ngọc nhạt cổ điển Pháp (8 cột + diềm ren kèo sắt)
    ni = fbm(256, [(6, 0.5), (24, 0.5)], seed=47)
    iv = np.clip(0.56 + (ni - 0.5) * 0.10, 0.42, 0.70)
    iron_col_rgb = np.stack([iv * 0.78, iv * 0.98, iv * 0.84], axis=-1)
    mats["iron_column"] = build_pbr_material(
        "NBG_IronColumn",
        albedo_rgb=iron_col_rgb,
        metallic=0.62,
        roughness=0.40,
        normal_rgb=height_to_normal(ni, 1.0),
        normal_strength=0.25,
    )

    # 4. Sắt rèn đen (lan can hoa văn + tay vịn bậc thang)
    mats["wrought_iron"] = build_pbr_material(
        "NBG_WroughtIron", base_color=(0.11, 0.13, 0.14), metallic=0.84, roughness=0.36
    )

    # 5. Mái ngói đá phiến (slate) kiểu Pháp xanh xám đậm có vảy đá
    nr = fbm(S, [(8, 0.4), (24, 0.35), (64, 0.25)], seed=79)
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    cy = (yy % 32.0) / 32.0
    tx = ((xx + ((yy // 32.0) % 2) * 16.0) % 32.0) / 32.0
    sl_edge = ((cy < 0.12) | (tx < 0.08)).astype(np.float32)
    sl_h = np.clip(0.45 + cy * 0.30 - sl_edge * 0.40 + (nr - 0.5) * 0.16, 0.0, 1.0)
    sl_v = np.clip(0.24 + (nr - 0.5) * 0.09 - sl_edge * 0.06, 0.12, 0.38)
    slate_rgb = np.stack([sl_v * 0.92, sl_v * 1.00, sl_v * 1.12], axis=-1)
    mats["slate"] = build_pbr_material(
        "NBG_SlateRoof",
        albedo_rgb=slate_rgb[::2, ::2],
        rough_arr=np.clip(0.62 + (nr[::2, ::2] - 0.5) * 0.18, 0.45, 0.86),
        normal_rgb=height_to_normal(sl_h[::2, ::2], 2.2),
        normal_strength=0.58,
    )

    # 6. Nẹp kẽm sống mái & diềm mái lượn sóng
    mats["zinc"] = build_pbr_material("NBG_ZincRib", base_color=(0.56, 0.59, 0.62), metallic=0.78, roughness=0.38)

    # 7. Đèn chùm bát giác & kính cổ mái phát sáng vàng ấm (rất đẹp khi ?night=1)
    mats["lantern"] = build_pbr_material(
        "NBG_LanternGlow",
        base_color=(0.98, 0.90, 0.72),
        roughness=0.18,
        emission_color=(1.0, 0.84, 0.52),
        emission_strength=0.95,
    )

    # 8. Đồng vàng cổ điển (chóp đỉnh mái & vòng cổ cột)
    mats["brass"] = build_pbr_material("NBG_BrassFinial", base_color=(0.82, 0.64, 0.24), metallic=0.90, roughness=0.25)
    return mats


class MeshBucket:
    def __init__(self, name: str, material: bpy.types.Material, uv_scale: float = 0.25):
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
        bmesh.ops.transform(self.bm, matrix=m, verts=verts)
        if smooth:
            vset = set(verts)
            for f in self.bm.faces:
                if len(f.verts) == 4 and all(v in vset for v in f.verts):
                    f.smooth = True

    def add_sphere(self, cx: float, cy: float, cz: float, r: float, segs: int = 12):
        ret = bmesh.ops.create_uvsphere(self.bm, u_segments=segs, v_segments=max(6, segs // 2), radius=r)
        verts = ret["verts"]
        bmesh.ops.transform(self.bm, matrix=Matrix.Translation((cx, cy, cz)), verts=verts)
        vset = set(verts)
        for f in self.bm.faces:
            if all(v in vset for v in f.verts):
                f.smooth = True

    def add_lathe_oct(self, profile_rz: list[tuple[float, float]], sides: int = 8, rot_offset: float = math.pi / 8, smooth: bool = False):
        """Quay biên dạng (r, z) thành khối bát giác cong mềm (dùng cho mái 2 tầng, chóp đồng & cổ mái)."""
        rings = []
        for r, z in profile_rz:
            if r <= 1e-4:
                rings.append([self.bm.verts.new((0.0, 0.0, z))])
            else:
                ring = []
                for i in range(sides):
                    a = rot_offset + (i / sides) * 2.0 * math.pi
                    ring.append(self.bm.verts.new((r * math.cos(a), r * math.sin(a), z)))
                rings.append(ring)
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
        # Đậy nắp đáy & đỉnh nếu r > 0
        if len(rings[0]) > 2:
            self.bm.faces.new(list(reversed(rings[0])))
        if len(rings[-1]) > 2:
            self.bm.faces.new(rings[-1])

    def add_ring_bar(self, cx: float, cy: float, cz: float, r_in: float, r_out: float, thick_y: float, rot_z: float, segs: int = 16):
        """Vòng tròn hoa văn sắt uốn nằm trên mặt phẳng lan can."""
        m = Matrix.Translation((cx, cy, cz)) @ Matrix.Rotation(rot_z, 4, "Z")
        half = thick_y * 0.5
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


def build_nha_bat_giac():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    col = bpy.data.collections.new("NhaBatGiac")
    scene.collection.children.link(col)

    mats = create_materials()
    B = {
        "stone": MeshBucket("NBG_Stone", mats["stone"], uv_scale=0.35),
        "cream": MeshBucket("NBG_Cream", mats["cream"], uv_scale=0.30),
        "iron_column": MeshBucket("NBG_IronColumn", mats["iron_column"], uv_scale=0.5),
        "wrought_iron": MeshBucket("NBG_WroughtIron", mats["wrought_iron"], uv_scale=0.8),
        "slate": MeshBucket("NBG_Slate", mats["slate"], uv_scale=0.45),
        "zinc": MeshBucket("NBG_Zinc", mats["zinc"], uv_scale=0.6),
        "lantern": MeshBucket("NBG_Lantern", mats["lantern"], uv_scale=0.8),
        "brass": MeshBucket("NBG_Brass", mats["brass"], uv_scale=0.8),
    }

    # ── 1. NỀN BÁT GIÁC ĐÁ KHỐI + BẬC TAM CẤP MẶT TIỀN (-Y) ───────────────────
    B["stone"].add_lathe_oct(
        [
            (R_PLINTH + 0.25, 0.0),
            (R_PLINTH + 0.25, 0.24),
            (R_PLINTH, 0.30),
            (R_PLINTH, H_PLINTH - 0.16),
            (R_PLINTH + 0.20, H_PLINTH - 0.12),
            (R_PLINTH + 0.20, H_PLINTH),
        ],
        sides=8,
    )
    # Sàn gạch lát kem bát giác sáng phía trên nền
    B["cream"].add_lathe_oct([(R_PLINTH - 0.25, H_PLINTH - 0.01), (R_PLINTH - 0.25, H_PLINTH + 0.03)], sides=8)
    # 8 trụ ốp góc nền đá + chỉ chìm trang trí 8 cạnh
    apoth = R_PLINTH * math.cos(math.pi / 8.0)  # ~6.005m
    side_len = 2.0 * R_PLINTH * math.sin(math.pi / 8.0)  # ~4.975m
    for i in range(8):
        a_v = math.pi / 8.0 + i * (math.pi / 4.0)
        vx, vy = R_PLINTH * math.cos(a_v), R_PLINTH * math.sin(a_v)
        B["cream"].add_box(vx, vy, 0.24, 0.56, 0.56, H_PLINTH - 0.36, bevel=0.03, rot_euler=(0, 0, a_v))

    # Cầu thang 6 bậc lên từ hướng -Y (phía trước Nhà Kèn) + 2 má bậc đá + tay vịn sắt
    stair_w = 2.85
    for s in range(6):
        sh = H_PLINTH * (6 - s) / 6.0
        B["stone"].add_box(0.0, -(apoth + 0.28 + s * 0.36), 0.0, stair_w, 0.40, sh, bevel=0.02)
    for sx in (-1, 1):
        cx_w = sx * (stair_w * 0.5 + 0.24)
        B["stone"].add_box(cx_w, -(apoth + 1.2), 0.0, 0.44, 2.35, 0.95, bevel=0.03)
        B["cream"].add_box(cx_w, -(apoth + 1.2), 0.95, 0.52, 2.45, 0.14, bevel=0.02)
        # Trụ đá đầu cầu thang + đèn cầu cổ điển
        B["stone"].add_box(cx_w, -(apoth + 2.35), 0.0, 0.58, 0.58, 1.35, bevel=0.03)
        B["cream"].add_box(cx_w, -(apoth + 2.35), 1.35, 0.68, 0.68, 0.14, bevel=0.02)
        B["wrought_iron"].add_cyl(cx_w, -(apoth + 2.35), 1.49, 0.06, 0.04, 0.42, segs=10)
        B["lantern"].add_sphere(cx_w, -(apoth + 2.35), 2.08, 0.20, segs=12)

    # ── 2. 8 CỘT GANG ĐÚC XANH CỔ + DIỀM HOA VĂN REN + LAN CAN SẮT 7 CẠNH ─────
    for i in range(8):
        a_v = math.pi / 8.0 + i * (math.pi / 4.0)
        cx, cy = R_COL * math.cos(a_v), R_COL * math.sin(a_v)
        # Đế cột bát giác đúc nhiều tầng
        B["iron_column"].add_cyl(cx, cy, H_PLINTH, 0.34, 0.30, 0.28, segs=8, smooth=False)
        B["iron_column"].add_cyl(cx, cy, H_PLINTH + 0.28, 0.28, 0.22, 0.42, segs=12)
        B["brass"].add_cyl(cx, cy, H_PLINTH + 0.70, 0.23, 0.23, 0.07, segs=14)
        # Thân cột thanh mảnh có gờ khía
        B["iron_column"].add_cyl(cx, cy, H_PLINTH + 0.77, 0.175, 0.145, H_COL - 1.32, segs=16)
        B["brass"].add_cyl(cx, cy, Z_EAVE - 0.55, 0.18, 0.18, 0.07, segs=14)
        # Đầu cột loe kiểu Pháp + bệ vuông đỡ dầm mái
        B["iron_column"].add_cyl(cx, cy, Z_EAVE - 0.48, 0.15, 0.28, 0.34, segs=12)
        B["cream"].add_box(cx, cy, Z_EAVE - 0.14, 0.56, 0.56, 0.14, bevel=0.02, rot_euler=(0, 0, a_v))

        # Cạnh nối từ góc i sang góc i+1 (cạnh i=5 có góc tâm -90° = hướng -Y là lối cầu thang → bỏ lan can!)
        a_next = a_v + math.pi / 4.0
        a_mid = a_v + math.pi / 8.0
        nx, ny = math.cos(a_mid), math.sin(a_mid)
        # Hướng chuẩn của cạnh (khi a_mid = -pi/2 thì hướng ngoài là (0, -1), rot_z = 0)
        rot_z = a_mid + math.pi / 2.0
        span_r = R_COL * math.cos(math.pi / 8.0)  # ~5.497m
        span_w = 2.0 * R_COL * math.sin(math.pi / 8.0) - 0.34  # ~4.21m
        mx, my = nx * span_r, ny * span_r

        # Dầm diềm mái + vòm sắt ren nghệ thuật (Arch Spandrel) dưới mái trên cả 8 cạnh
        B["cream"].add_box(mx, my, Z_EAVE, span_w + 0.55, 0.38, 0.38, bevel=0.03, rot_euler=(0, 0, rot_z))
        # Thanh ngang dưới diềm + 9 vòng tròn hoa văn ren sắt xanh cổ dưới dầm
        B["iron_column"].add_box(mx, my, Z_EAVE - 0.52, span_w, 0.06, 0.06, rot_euler=(0, 0, rot_z))
        for u in np.linspace(-span_w * 0.42, span_w * 0.42, 9):
            tx, ty = math.cos(rot_z), math.sin(rot_z)
            B["iron_column"].add_ring_bar(mx + tx * float(u), my + ty * float(u), Z_EAVE - 0.26, 0.14, 0.19, 0.05, rot_z, segs=12)
        # Tay cong đỡ góc (brackets) từ cột lên dầm mái
        for s_end in (-1, 1):
            tx, ty = math.cos(rot_z), math.sin(rot_z)
            bx = mx + tx * s_end * (span_w * 0.44)
            by = my + ty * s_end * (span_w * 0.44)
            B["iron_column"].add_ring_bar(bx, by, Z_EAVE - 0.72, 0.18, 0.25, 0.06, rot_z, segs=12)

        # Đèn quả cầu treo nhỏ dưới mỗi cạnh mái
        B["wrought_iron"].add_cyl(mx, my, Z_EAVE - 0.28, 0.025, 0.025, 0.28, segs=8)
        B["lantern"].add_sphere(mx, my, Z_EAVE - 0.38, 0.14, segs=10)

        # Lan can sắt rèn hoa văn Pháp trên 7 cạnh (chừa lối cầu thang hướng -Y: sin(a_mid) < -0.95)
        if ny > -0.95:
            rz_top = H_PLINTH + 0.96
            B["wrought_iron"].add_box(mx, my, rz_top, span_w, 0.09, 0.06, bevel=0.01, rot_euler=(0, 0, rot_z))
            B["wrought_iron"].add_box(mx, my, H_PLINTH + 0.76, span_w, 0.06, 0.04, rot_euler=(0, 0, rot_z))
            B["wrought_iron"].add_box(mx, my, H_PLINTH + 0.12, span_w, 0.07, 0.05, rot_euler=(0, 0, rot_z))
            tx, ty = math.cos(rot_z), math.sin(rot_z)
            for u in np.linspace(-span_w * 0.47, span_w * 0.47, 17):
                B["wrought_iron"].add_box(mx + tx * float(u), my + ty * float(u), H_PLINTH + 0.12, 0.035, 0.035, 0.84, rot_euler=(0, 0, rot_z))
            # 3 vòng hoa văn tròn giữa lan can
            for u in (-span_w * 0.28, 0.0, span_w * 0.28):
                B["wrought_iron"].add_ring_bar(mx + tx * float(u), my + ty * float(u), H_PLINTH + 0.45, 0.19, 0.24, 0.04, rot_z, segs=14)

    # ── 3. TRẦN BÁT GIÁC + ĐÈN CHÙM CỔ ĐIỂN TRUNG TÂM ──────────────────────────
    B["cream"].add_lathe_oct([(R_COL - 0.15, Z_EAVE + 0.12), (R_COL - 0.15, Z_EAVE + 0.24)], sides=8)
    B["wrought_iron"].add_cyl(0.0, 0.0, Z_EAVE - 1.15, 0.035, 0.035, 1.30, segs=10)
    B["brass"].add_cyl(0.0, 0.0, Z_EAVE - 1.22, 0.22, 0.08, 0.16, segs=12)
    B["lantern"].add_sphere(0.0, 0.0, Z_EAVE - 1.38, 0.28, segs=14)

    # ── 4. MÁI BÁT GIÁC 2 TẦNG CONG LÕM KIỂU PHÁP + CỔ MÁI ĐÈN + CHÓP ĐỒNG ────
    # Tầng mái dưới: biên dạng cong lõm (flared bell-curve) mềm mại từ R=7.45m lên R=2.55m
    lower_roof_prof = [
        (7.45, Z_EAVE + 0.12),
        (7.25, Z_EAVE + 0.26),
        (6.20, Z_EAVE + 0.72),
        (5.00, Z_EAVE + 1.32),
        (3.85, Z_EAVE + 2.02),
        (2.85, Z_EAVE + 2.68),
        (2.50, Z_EAVE + 2.86),
    ]
    B["slate"].add_lathe_oct(lower_roof_prof, sides=8, smooth=False)

    # 8 gờ sống mái bằng kẽm chạy dọc 8 góc mái dưới + diềm lượn ở mép mái
    for i in range(8):
        a_v = math.pi / 8.0 + i * (math.pi / 4.0)
        for k in range(len(lower_roof_prof) - 1):
            r0, z0 = lower_roof_prof[k]
            r1, z1 = lower_roof_prof[k + 1]
            rm, zm = (r0 + r1) * 0.5, (z0 + z1) * 0.5
            seg_len = math.hypot(r0 - r1, z1 - z0)
            tilt = math.atan2(r0 - r1, z1 - z0)
            B["zinc"].add_cyl(
                rm * math.cos(a_v),
                rm * math.sin(a_v),
                zm - seg_len * 0.5 * math.cos(tilt),
                0.065,
                0.065,
                seg_len,
                segs=8,
                rot_euler=(0.0, -tilt, a_v),
            )
    # Viền kẽm mép mái dưới
    B["zinc"].add_lathe_oct([(7.52, Z_EAVE + 0.08), (7.52, Z_EAVE + 0.20), (7.38, Z_EAVE + 0.24)], sides=8)

    # Tầng cổ mái bát giác (Lantern Cupola, Z = 8.35 .. 9.65m): 8 trụ trắng + 8 ô kính vàng ấm
    z_cup0 = Z_EAVE + 2.78  # 8.38m
    r_cup = 2.35
    h_cup = 1.25
    B["cream"].add_lathe_oct([(r_cup + 0.14, z_cup0), (r_cup + 0.14, z_cup0 + 0.16)], sides=8)
    B["lantern"].add_lathe_oct([(r_cup - 0.12, z_cup0 + 0.14), (r_cup - 0.12, z_cup0 + h_cup - 0.10)], sides=8)
    for i in range(8):
        a_v = math.pi / 8.0 + i * (math.pi / 4.0)
        B["cream"].add_box(r_cup * math.cos(a_v), r_cup * math.sin(a_v), z_cup0 + 0.14, 0.34, 0.34, h_cup - 0.20, bevel=0.02, rot_euler=(0, 0, a_v))
    B["cream"].add_lathe_oct([(r_cup + 0.22, z_cup0 + h_cup - 0.10), (r_cup + 0.22, z_cup0 + h_cup + 0.08)], sides=8)

    # Tầng mái chóp trên (Z = 9.68 .. 11.35m) cong nhẹ kiểu Pháp + 8 gờ sống kẽm
    z_top0 = z_cup0 + h_cup + 0.06
    upper_roof_prof = [
        (2.85, z_top0),
        (2.35, z_top0 + 0.36),
        (1.65, z_top0 + 0.88),
        (0.92, z_top0 + 1.38),
        (0.32, z_top0 + 1.72),
        (0.0, z_top0 + 1.82),
    ]
    B["slate"].add_lathe_oct(upper_roof_prof, sides=8, smooth=False)
    for i in range(8):
        a_v = math.pi / 8.0 + i * (math.pi / 4.0)
        for k in range(len(upper_roof_prof) - 2):
            r0, z0 = upper_roof_prof[k]
            r1, z1 = upper_roof_prof[k + 1]
            rm, zm = (r0 + r1) * 0.5, (z0 + z1) * 0.5
            seg_len = math.hypot(r0 - r1, z1 - z0)
            tilt = math.atan2(r0 - r1, z1 - z0)
            B["zinc"].add_cyl(
                rm * math.cos(a_v),
                rm * math.sin(a_v),
                zm - seg_len * 0.5 * math.cos(tilt),
                0.045,
                0.045,
                seg_len,
                segs=8,
                rot_euler=(0.0, -tilt, a_v),
            )

    # Chóp đồng vàng tiện tròn cổ điển đỉnh mái (tới Z ≈ 12.7m)
    z_fin = z_top0 + 1.75
    B["brass"].add_lathe_oct(
        [
            (0.32, z_fin),
            (0.26, z_fin + 0.14),
            (0.14, z_fin + 0.28),
            (0.24, z_fin + 0.46),
            (0.10, z_fin + 0.64),
            (0.06, z_fin + 1.05),
            (0.0, z_fin + 1.30),
        ],
        sides=14,
        smooth=True,
    )

    for bucket in B.values():
        bucket.finalize(col)
    return scene, col


def render_preview_sheet(scene: bpy.types.Scene, col: bpy.types.Collection):
    """Render 4 góc kiểm duyệt Nhà Bát Giác (3/4 Mặt cầu thang, Cận cảnh cột/lan can/ren sắt, Góc bên, Nhìn từ trên)."""
    prev_col = bpy.data.collections.new("PreviewStudio")
    scene.collection.children.link(prev_col)

    bpy.ops.mesh.primitive_plane_add(size=100, location=(0, 0, -0.005))
    ground = bpy.context.active_object
    ground.name = "PreviewGround"
    for c in list(ground.users_collection):
        c.objects.unlink(ground)
    prev_col.objects.link(ground)
    gmat = bpy.data.materials.new("PreviewGroundMat")
    gmat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.42, 0.44, 0.39, 1.0)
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
    cam_data.clip_end = 300.0
    cam = bpy.data.objects.new("PreviewCam", cam_data)
    prev_col.objects.link(cam)
    scene.camera = cam

    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 960
    scene.render.resolution_y = 600
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"

    views = [
        ("front_hero", (12.5, -18.5, 7.5), (0.0, -0.5, 5.2), 36.0),
        ("detail_closeup", (6.2, -11.5, 4.2), (0.5, -4.5, 3.6), 44.0),
        ("side_view", (-19.5, -6.5, 6.8), (0.0, 0.0, 5.4), 38.0),
        ("top_aerial", (-14.5, 14.5, 16.5), (0.0, 0.0, 4.8), 34.0),
    ]
    tiles = []
    tmp_dir = os.path.join(ROOT, "design", "landmarks")
    for tag, loc, target, lens in views:
        cam.location = Vector(loc)
        cam.data.lens = lens
        cam.rotation_euler = (Vector(target) - cam.location).to_track_quat("-Z", "Y").to_euler()
        tmp_path = os.path.join(tmp_dir, f"_tmp_nbg_{tag}.png")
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
    print(f"NHA_BAT_GIAC_DONE: meshes={meshes}, tris={tris}, glb={size_kb:.1f} KB")
    print(f"GLTF_BBOX: X=[{min_v.x:.2f}, {max_v.x:.2f}] Y(up)=[{min_v.z:.2f}, {max_v.z:.2f}] Z(front)=[{-max_v.y:.2f}, {-min_v.y:.2f}]")


if __name__ == "__main__":
    scene, col = build_nha_bat_giac()
    render_preview_sheet(scene, col)
    export_assets(scene, col)
