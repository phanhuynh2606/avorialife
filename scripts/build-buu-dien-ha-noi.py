# Dựng Bưu điện Trung tâm Hà Nội (75 Đinh Tiên Hoàng) trong Blender 5.3 theo design/landmarks/buu_dien_modern_sheet.png.
# Xuất: design/landmarks/buu_dien_ha_noi.blend, design/landmarks/buu_dien_ha_noi_preview.png, apps/web/public/models/city/buu_dien_ha_noi.glb.
# Chạy: blender -b --factory-startup --python scripts/build-buu-dien-ha-noi.py
import bpy
import bmesh
import math
import os
import numpy as np
from mathutils import Vector, Matrix

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BLEND_OUT = os.path.join(ROOT, "design", "landmarks", "buu_dien_ha_noi.blend")
PREVIEW_OUT = os.path.join(ROOT, "design", "landmarks", "buu_dien_ha_noi_preview.png")
GLB_OUT = os.path.join(ROOT, "apps", "web", "public", "models", "city", "buu_dien_ha_noi.glb")
FONT_BOLD = r"C:\Windows\Fonts\arialbd.ttf"

# Kích thước thực (mét): X rộng 62m, Y sâu 20m (-Y là mặt tiền nhìn ra Hồ Gươm → +Z trong glTF), Z cao 28m tới đỉnh cột thu lôi.
W = 62.0
D = 20.0
H_PLINTH = 0.36
H_GROUND = 4.65
H_FLOOR = 4.15
H_MAIN = H_GROUND + 3 * H_FLOOR  # 17.10m
H_PARAPET = 18.25


def tileable_noise(size: int, period: int, seed: int) -> np.ndarray:
    """Sinh nhiễu value-noise tuần hoàn (seamless) cho texture PBR."""
    rng = np.random.default_rng(seed)
    grid = rng.random((period, period), dtype=np.float32)
    y = np.linspace(0, period, size, endpoint=False, dtype=np.float32)
    x = np.linspace(0, period, size, endpoint=False, dtype=np.float32)
    xi = np.floor(x).astype(np.int32)
    yi = np.floor(y).astype(np.int32)
    xf = x - xi
    yf = y - yi
    sx = xf * xf * (3.0 - 2.0 * xf)
    sy = yf * yf * (3.0 - 2.0 * yf)
    x0 = xi % period
    x1 = (xi + 1) % period
    y0 = yi % period
    y1 = (yi + 1) % period
    g00 = grid[np.ix_(y0, x0)]
    g10 = grid[np.ix_(y0, x1)]
    g01 = grid[np.ix_(y1, x0)]
    g11 = grid[np.ix_(y1, x1)]
    top = g00 + (g10 - g00) * sx[None, :]
    bot = g01 + (g11 - g01) * sx[None, :]
    return top + (bot - top) * sy[:, None]


def fbm(size: int, octaves: list[tuple[int, float]], seed: int) -> np.ndarray:
    out = np.zeros((size, size), dtype=np.float32)
    total = 0.0
    for i, (p, w) in enumerate(octaves):
        out += tileable_noise(size, p, seed + i * 37) * w
        total += w
    return out / max(total, 1e-6)


def height_to_normal(h: np.ndarray, strength: float = 2.0) -> np.ndarray:
    """Chuyển heightmap [0..1] sang ảnh normal map RGB [0..1]."""
    dx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * strength
    dy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * strength
    nx, ny, nz = -dx, -dy, np.ones_like(h)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
    rgb = np.stack([(nx * inv) * 0.5 + 0.5, (ny * inv) * 0.5 + 0.5, (nz * inv) * 0.5 + 0.5], axis=-1)
    return np.clip(rgb, 0.0, 1.0)


def make_image(name: str, rgb: np.ndarray, is_color: bool = True) -> bpy.types.Image:
    """Tạo ảnh PBR, ghi tạm PNG rồi pack vào .blend để Blender 5.3 không làm trống buffer ảnh."""
    h, w, _ = rgb.shape
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=False, float_buffer=False)
    img.colorspace_settings.name = "sRGB" if is_color else "Non-Color"
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[:, :, :3] = np.clip(rgb, 0.0, 1.0)
    img.pixels.foreach_set(rgba.ravel())
    tmp_png = os.path.join(ROOT, "design", "landmarks", f"_tmp_tex_{name}.png")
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
    base_color: tuple[float, float, float] = (0.8, 0.8, 0.8),
    metallic: float = 0.0,
    roughness: float = 0.75,
    emission_color: tuple[float, float, float] | None = None,
    emission_strength: float = 0.0,
    normal_strength: float = 0.65,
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
    """Tạo bộ vật liệu PBR đóng gói ảnh WebP-ready cho toàn bộ Bưu điện Hà Nội."""
    S = 512
    mats: dict[str, bpy.types.Material] = {}

    # 1. Bê tông / vữa kem ấm Hà Nội (có vệt mưa nhẹ & mạch tấm bê tông)
    n_base = fbm(S, [(4, 0.45), (12, 0.30), (32, 0.17), (64, 0.08)], seed=11)
    streaks = tileable_noise(S, 16, seed=29)
    # Kéo giãn theo chiều dọc để tạo vết chảy nước mưa rất dịu
    streaks_v = np.repeat(streaks[::4, :], 4, axis=0)
    seam_y = np.zeros((S, S), dtype=np.float32)
    for row in [0, 128, 256, 384]:
        seam_y[row : row + 2, :] = 1.0
    seam_x = np.zeros((S, S), dtype=np.float32)
    for col in [0, 256]:
        seam_x[:, col : col + 2] = 0.65
    seams = np.maximum(seam_y, seam_x)
    c_val = np.clip(0.80 + (n_base - 0.5) * 0.16 - streaks_v * 0.065 - seams * 0.10, 0.46, 0.92)
    concrete_rgb = np.stack([c_val * 0.97, c_val * 0.84, c_val * 0.63], axis=-1)
    concrete_h = np.clip(0.5 + (n_base - 0.5) * 0.35 - seams * 0.4, 0.0, 1.0)
    concrete_rough = np.clip(0.80 + (n_base - 0.5) * 0.14 + seams * 0.10, 0.68, 0.96)
    mats["concrete"] = build_pbr_material(
        "mat_concrete_cream",
        albedo_rgb=concrete_rgb,
        rough_arr=concrete_rough[::2, ::2],
        normal_rgb=height_to_normal(concrete_h[::2, ::2], 1.5),
        normal_strength=0.40,
    )

    # 2. Đá travertine ốp cột tầng trệt, bảng hiệu & bồn hoa
    nt = fbm(S, [(6, 0.4), (18, 0.35), (48, 0.25)], seed=41)
    vein = tileable_noise(S, 8, seed=43)
    vein_h = np.repeat(vein[:, ::4], 4, axis=1)
    t_seam = np.zeros((S, S), dtype=np.float32)
    for r in range(0, S, 64):
        t_seam[r : r + 2, :] = 1.0
    for r_idx, r in enumerate(range(0, S, 64)):
        off = 64 if r_idx % 2 else 0
        for c in range(off, S, 128):
            t_seam[r : r + 64, c : c + 2] = 0.85
    tv = np.clip(0.76 + (nt - 0.5) * 0.14 + (vein_h - 0.5) * 0.08 - t_seam * 0.11, 0.44, 0.90)
    trav_rgb = np.stack([tv * 0.96, tv * 0.82, tv * 0.59], axis=-1)
    trav_h = np.clip(0.55 + (nt - 0.5) * 0.25 - t_seam * 0.45, 0.0, 1.0)
    trav_rough = np.clip(0.70 + (nt - 0.5) * 0.16 + t_seam * 0.16, 0.55, 0.94)
    mats["travertine"] = build_pbr_material(
        "mat_travertine",
        albedo_rgb=trav_rgb,
        rough_arr=trav_rough[::2, ::2],
        normal_rgb=height_to_normal(trav_h[::2, ::2], 1.8),
        normal_strength=0.48,
    )

    # 3. Đá granite chân đế & bậc thềm
    ng = fbm(S, [(8, 0.3), (32, 0.35), (128, 0.35)], seed=59)
    speck = tileable_noise(S, 128, seed=61)
    gv = np.clip(0.32 + (ng - 0.5) * 0.14 + (speck - 0.5) * 0.10, 0.18, 0.54)
    granite_rgb = np.stack([gv * 1.02, gv * 0.99, gv * 0.93], axis=-1)
    granite_rough = np.clip(0.52 + (ng - 0.5) * 0.16, 0.38, 0.75)
    mats["granite"] = build_pbr_material(
        "mat_granite_plinth",
        albedo_rgb=granite_rgb[::2, ::2],
        rough_arr=granite_rough[::2, ::2],
        normal_rgb=height_to_normal(ng[::2, ::2], 1.4),
        normal_strength=0.35,
    )

    # 4. Sàn mái bê tông xám có lưới mạch co giãn
    nr = fbm(S, [(4, 0.45), (16, 0.35), (64, 0.2)], seed=73)
    r_grid = np.zeros((S, S), dtype=np.float32)
    for k in range(0, S, 128):
        r_grid[k : k + 2, :] = 1.0
        r_grid[:, k : k + 2] = 1.0
    rv = np.clip(0.34 + (nr - 0.5) * 0.16 - r_grid * 0.08, 0.18, 0.52)
    roof_rgb = np.stack([rv * 1.0, rv * 0.98, rv * 0.93], axis=-1)
    mats["roof"] = build_pbr_material(
        "mat_roof_concrete",
        albedo_rgb=roof_rgb[::2, ::2],
        rough_arr=np.clip(0.84 + (nr[::2, ::2] - 0.5) * 0.12, 0.70, 0.98),
        normal_rgb=height_to_normal(np.clip(nr[::2, ::2] - r_grid[::2, ::2] * 0.3, 0, 1), 1.6),
        normal_strength=0.4,
    )

    # 5. Kính mặt tiền tầng trên (tối phản chiếu, có độ sâu rèm/phòng rất nhẹ)
    S2 = 256
    win_n = fbm(S2, [(4, 0.5), (16, 0.5)], seed=89)
    yy = np.linspace(0, 1, S2, dtype=np.float32)[:, None]
    # Nửa trên sáng hơn chút (trần phòng phản chiếu), có dải rèm mờ
    blind = 0.04 * np.sin(yy * 40.0 * math.pi)
    glass_rgb = np.stack(
        [
            np.clip(0.11 + win_n * 0.06 + (1.0 - yy) * 0.05 + blind * 0.4, 0.05, 0.28),
            np.clip(0.15 + win_n * 0.07 + (1.0 - yy) * 0.06 + blind * 0.4, 0.07, 0.34),
            np.clip(0.17 + win_n * 0.06 + (1.0 - yy) * 0.05 + blind * 0.3, 0.08, 0.34),
        ],
        axis=-1,
    )
    mats["glass_upper"] = build_pbr_material(
        "mat_glass_upper",
        albedo_rgb=glass_rgb,
        metallic=0.18,
        roughness=0.10,
        emission_color=(0.35, 0.31, 0.22),
        emission_strength=0.10,
    )

    # 6. Kính sảnh tầng trệt (sáng ấm nhẹ nhìn thấy chiều sâu sảnh giao dịch)
    lobby_rgb = np.stack(
        [
            np.clip(0.24 + win_n * 0.08 + (1.0 - yy) * 0.08, 0.12, 0.46),
            np.clip(0.22 + win_n * 0.07 + (1.0 - yy) * 0.06, 0.10, 0.40),
            np.clip(0.17 + win_n * 0.05 + (1.0 - yy) * 0.04, 0.08, 0.32),
        ],
        axis=-1,
    )
    mats["glass_lobby"] = build_pbr_material(
        "mat_glass_lobby",
        albedo_rgb=lobby_rgb,
        metallic=0.12,
        roughness=0.09,
        emission_color=(0.95, 0.78, 0.48),
        emission_strength=0.32,
    )

    # 7. Đồng tối / nhôm anodize (khung cửa, lam gió tháp đồng hồ, chữ nổi, kim đồng hồ)
    mats["bronze"] = build_pbr_material(
        "mat_bronze_dark",
        base_color=(0.11, 0.09, 0.075),
        metallic=0.78,
        roughness=0.36,
    )

    # 8. Vàng đồng bóng (logo cánh chim VNPost & tay nắm cửa sảnh)
    mats["gold"] = build_pbr_material(
        "mat_gold_emblem",
        base_color=(0.90, 0.66, 0.14),
        metallic=0.88,
        roughness=0.25,
        emission_color=(0.95, 0.72, 0.18),
        emission_strength=0.12,
    )

    # 9. Mặt đồng hồ phát sáng trắng kem ấm
    mats["clock_face"] = build_pbr_material(
        "mat_clock_face",
        base_color=(0.94, 0.91, 0.84),
        metallic=0.0,
        roughness=0.35,
        emission_color=(0.98, 0.93, 0.80),
        emission_strength=0.45,
    )

    # 10. Đèn âm trần sảnh đón
    mats["downlight"] = build_pbr_material(
        "mat_soffit_downlight",
        base_color=(1.0, 0.93, 0.76),
        roughness=0.2,
        emission_color=(1.0, 0.88, 0.62),
        emission_strength=1.8,
    )

    # 11. Kim loại mạ kẽm (cửa cuốn sau, HVAC trên mái, cột thu lôi, ống thoát nước)
    mats["metal_hvac"] = build_pbr_material(
        "mat_metal_hvac",
        base_color=(0.56, 0.57, 0.56),
        metallic=0.65,
        roughness=0.44,
    )

    # 12. Cây bụi xanh bồn hoa mặt tiền
    nf = fbm(S2, [(12, 0.35), (32, 0.4), (64, 0.25)], seed=101)
    shrub_rgb = np.stack(
        [
            np.clip(0.17 + nf * 0.14, 0.08, 0.38),
            np.clip(0.28 + nf * 0.22, 0.14, 0.56),
            np.clip(0.11 + nf * 0.08, 0.05, 0.24),
        ],
        axis=-1,
    )
    mats["shrub"] = build_pbr_material(
        "mat_planter_shrub",
        albedo_rgb=shrub_rgb,
        roughness=0.80,
        normal_rgb=height_to_normal(nf, 2.8),
        normal_strength=0.7,
    )
    mats["soil"] = build_pbr_material("mat_planter_soil", base_color=(0.15, 0.11, 0.08), roughness=0.95)

    return mats


class MeshBucket:
    """Gom toàn bộ mảnh cùng một vật liệu vào 1 bmesh để giảm draw call và áp Box-UV chuẩn mét."""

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
        bevel_segs: int = 1,
        rot_z: float = 0.0,
    ):
        """Thêm khối hộp đáy tại z0, tâm ngang (cx, cy), tùy chọn vát cạnh (bevel)."""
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
                segments=bevel_segs,
                affect="EDGES",
                clamp_overlap=True,
            )
            verts = list({v for v in verts if v.is_valid} | set(bev["verts"]))
        m = Matrix.Translation((cx, cy, z0)) @ Matrix.Rotation(rot_z, 4, "Z")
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
    ):
        ret = bmesh.ops.create_cone(
            self.bm,
            cap_ends=True,
            cap_tris=False,
            segments=segs,
            radius1=r1,
            radius2=r2,
            depth=depth,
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

    def add_shrub_clump(self, cx: float, cy: float, z0: float, rx: float, ry: float, rz: float, seed: int):
        """Tạo bụi cây mềm hữu cơ bằng icosphere biến dạng nhẹ theo hạt giống."""
        rng = np.random.default_rng(seed)
        ret = bmesh.ops.create_icosphere(self.bm, subdivisions=2, radius=1.0)
        verts = ret["verts"]
        for v in verts:
            n = 0.84 + 0.30 * float(rng.random())
            # Dẹt nhẹ phần đáy để bám sát mặt đất bồn hoa
            z_mod = max(-0.55, v.co.z)
            v.co.x = cx + v.co.x * rx * n
            v.co.y = cy + v.co.y * ry * n
            v.co.z = z0 + (z_mod + 0.55) * (rz / 1.55) * n
        vset = set(verts)
        for f in self.bm.faces:
            if all(v in vset for v in f.verts):
                f.smooth = True

    def finalize(self, collection: bpy.types.Collection) -> bpy.types.Object:
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        uv_layer = self.bm.loops.layers.uv.verify()
        s = self.uv_scale
        # Box-UV theo mét thật: mỗi mặt chiếu lên cặp trục có pháp tuyến nhỏ nhất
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


def add_3d_text(
    name: str,
    body: str,
    size: float,
    extrude: float,
    location: tuple[float, float, float],
    rot_euler: tuple[float, float, float],
    material: bpy.types.Material,
    font: bpy.types.VectorFont,
    collection: bpy.types.Collection,
    space_character: float = 1.04,
) -> bpy.types.Object:
    """Tạo chữ nổi 3D tiếng Việt sắc nét, chuyển sang mesh có UV để xuất thẳng glTF."""
    curve = bpy.data.curves.new(name=f"{name}_crv", type="FONT")
    curve.body = body
    curve.font = font
    curve.size = size
    curve.align_x = "CENTER"
    curve.align_y = "CENTER"
    curve.extrude = extrude
    curve.bevel_depth = min(0.008, extrude * 0.2)
    curve.bevel_resolution = 1
    curve.resolution_u = 4
    curve.space_character = space_character

    obj = bpy.data.objects.new(name, curve)
    obj.location = location
    obj.rotation_euler = rot_euler
    collection.objects.link(obj)

    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.convert(target="MESH")
    obj.select_set(False)
    obj.data.materials.append(material)
    return obj


def add_vnpost_emblem(
    cx: float, cy: float, cz: float, scale: float, material: bpy.types.Material, collection: bpy.types.Collection
) -> bpy.types.Object:
    """Logo cách điệu cánh chim/phong bì VNPost nổi 3D ở bên trái biển Bưu điện."""
    bm = bmesh.new()
    # Hình chữ V nghiêng cánh chim + vệt gạch chuyển phát phía trên
    wing_pts = [
        (-1.15, 0.35),
        (-0.55, 0.35),
        (-0.08, -0.18),
        (1.05, 0.52),
        (1.22, 0.20),
        (0.02, -0.58),
        (-0.22, -0.58),
    ]
    bar_pts = [
        (-0.42, 0.56),
        (0.45, 0.56),
        (0.32, 0.34),
        (-0.52, 0.34),
    ]
    depth = 0.08
    for pts in (wing_pts, bar_pts):
        front_vs = [bm.verts.new((cx + px * scale, cy - depth, cz + py * scale)) for px, py in pts]
        back_vs = [bm.verts.new((cx + px * scale, cy, cz + py * scale)) for px, py in pts]
        bm.faces.new(front_vs)
        bm.faces.new(list(reversed(back_vs)))
        n = len(pts)
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((front_vs[i], front_vs[j], back_vs[j], back_vs[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.012, segments=1, affect="EDGES", clamp_overlap=True)
    mesh = bpy.data.meshes.new("vnpost_emblem")
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(material)
    obj = bpy.data.objects.new("vnpost_emblem", mesh)
    collection.objects.link(obj)
    return obj


def build_buu_dien():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    col = bpy.data.collections.new("BuuDienHaNoi")
    scene.collection.children.link(col)

    mats = create_materials()
    font_bold = bpy.data.fonts.load(FONT_BOLD)

    B = {
        "concrete": MeshBucket("BD_Concrete", mats["concrete"], uv_scale=0.18),
        "travertine": MeshBucket("BD_Travertine", mats["travertine"], uv_scale=0.25),
        "granite": MeshBucket("BD_Granite", mats["granite"], uv_scale=0.35),
        "roof": MeshBucket("BD_Roof", mats["roof"], uv_scale=0.16),
        "glass_upper": MeshBucket("BD_GlassUpper", mats["glass_upper"], uv_scale=0.32),
        "glass_lobby": MeshBucket("BD_GlassLobby", mats["glass_lobby"], uv_scale=0.28),
        "bronze": MeshBucket("BD_Bronze", mats["bronze"], uv_scale=0.5),
        "gold": MeshBucket("BD_Gold", mats["gold"], uv_scale=0.5),
        "clock_face": MeshBucket("BD_ClockFace", mats["clock_face"], uv_scale=0.25),
        "downlight": MeshBucket("BD_Downlight", mats["downlight"], uv_scale=1.0),
        "metal_hvac": MeshBucket("BD_MetalHVAC", mats["metal_hvac"], uv_scale=0.4),
        "shrub": MeshBucket("BD_Shrubs", mats["shrub"], uv_scale=1.2),
        "soil": MeshBucket("BD_Soil", mats["soil"], uv_scale=1.0),
    }

    # ── 1. NỀN ĐÁ GRANITE & BẬC TAM CẤP SẢNH CHÍNH ─────────────────────────────
    B["granite"].add_box(0.0, 0.0, 0.0, W + 0.3, D + 0.3, H_PLINTH, bevel=0.03)
    # Thềm sảnh rộng trước mặt tiền (-Y)
    B["granite"].add_box(0.0, -D / 2 - 1.35, 0.0, 30.8, 2.8, 0.34, bevel=0.02)
    B["granite"].add_box(0.0, -D / 2 - 2.95, 0.0, 30.0, 0.65, 0.17, bevel=0.02)

    # ── 2. TẦNG TRỆT (Z = 0.36 .. 4.65m) ───────────────────────────────────────
    # Thân lùi tầng trệt
    B["travertine"].add_box(0.0, 0.8, H_PLINTH, W - 0.6, D - 2.6, H_GROUND - H_PLINTH, bevel=0.03)

    # 3 cổng sảnh trung tâm (-13.8..+13.8) + 2 cánh mỗi bên 3 khoang cửa kính
    pier_xs = [-30.35, -25.1, -19.8, -14.2, -4.8, 4.8, 14.2, 19.8, 25.1, 30.35]
    for px in pier_xs:
        is_main = abs(px) <= 14.5
        pw = 1.25 if is_main else 0.96
        pd = 1.65 if is_main else 1.25
        B["travertine"].add_box(px, -D / 2 + pd * 0.5, H_PLINTH, pw, pd, H_GROUND - H_PLINTH, bevel=0.035)
        # Chân ốp granite cao 0.55m quanh trụ
        B["granite"].add_box(px, -D / 2 + pd * 0.5, H_PLINTH, pw + 0.08, pd + 0.08, 0.55, bevel=0.02)

    # Kính & cửa sảnh 3 khoang trung tâm
    center_bays = [(-9.5, 8.1), (0.0, 8.3), (9.5, 8.1)]
    for bx, bw in center_bays:
        gy = -D / 2 + 1.35
        B["glass_lobby"].add_box(bx, gy, H_PLINTH + 0.05, bw, 0.12, H_GROUND - H_PLINTH - 0.15)
        # Khung nhôm đồng chia 4 cánh + ô thoáng trên cao
        B["bronze"].add_box(bx, gy - 0.04, H_PLINTH + 2.85, bw, 0.14, 0.12, bevel=0.01)
        B["bronze"].add_box(bx, gy - 0.04, H_GROUND - 0.14, bw, 0.16, 0.14, bevel=0.01)
        for m in np.linspace(-bw * 0.5, bw * 0.5, 5):
            B["bronze"].add_box(bx + float(m), gy - 0.04, H_PLINTH, 0.11, 0.15, H_GROUND - H_PLINTH, bevel=0.01)
        # Tay nắm vàng đồng cho đôi cửa giữa mỗi khoang
        for s in (-0.18, 0.18):
            B["gold"].add_cyl(bx + s, gy - 0.14, H_PLINTH + 1.12, 0.022, 0.022, 0.62, segs=8)

    # Cửa kính 6 khoang hai cánh + bồn hoa đá travertine & bụi cây mềm phía trước
    side_bays = [(-27.72, 4.3), (-22.45, 4.35), (-17.0, 4.4), (17.0, 4.4), (22.45, 4.35), (27.72, 4.3)]
    for idx, (bx, bw) in enumerate(side_bays):
        gy = -D / 2 + 0.92
        B["glass_lobby"].add_box(bx, gy, H_PLINTH + 0.45, bw, 0.12, H_GROUND - H_PLINTH - 0.55)
        B["travertine"].add_box(bx, gy - 0.05, H_PLINTH, bw + 0.1, 0.35, 0.48, bevel=0.02)
        B["bronze"].add_box(bx, gy - 0.04, H_PLINTH + 2.85, bw, 0.12, 0.10)
        for m in np.linspace(-bw * 0.5, bw * 0.5, 4):
            B["bronze"].add_box(bx + float(m), gy - 0.04, H_PLINTH + 0.45, 0.09, 0.13, H_GROUND - H_PLINTH - 0.55)
        # Bồn hoa đá thấp
        py = -D / 2 - 0.52
        B["travertine"].add_box(bx, py, H_PLINTH, bw - 0.25, 1.05, 0.68, bevel=0.03)
        B["soil"].add_box(bx, py, H_PLINTH + 0.62, bw - 0.48, 0.80, 0.08)
        # 4 cụm bụi cây mềm phủ kín bồn
        for j, ox in enumerate(np.linspace(-bw * 0.34, bw * 0.34, 4)):
            B["shrub"].add_shrub_clump(bx + float(ox), py, H_PLINTH + 0.64, 0.54, 0.44, 0.68 + 0.08 * (j % 2), seed=300 + idx * 17 + j)

    # Hai hồi trái & phải tầng trệt: 2 khoang cửa kính phía trước + tường đặc có rãnh phía sau
    for side in (-1, 1):
        sx = side * (W / 2 - 0.1)
        for j, by in enumerate((-6.8, -1.8)):
            B["glass_lobby"].add_box(sx - side * 0.38, by, H_PLINTH + 0.45, 0.12, 3.8, H_GROUND - H_PLINTH - 0.55)
            for m in (-1.9, -0.63, 0.63, 1.9):
                B["bronze"].add_box(sx - side * 0.34, by + m, H_PLINTH + 0.45, 0.12, 0.09, H_GROUND - H_PLINTH - 0.55)
            B["bronze"].add_box(sx - side * 0.34, by, H_PLINTH + 2.85, 0.12, 3.8, 0.10)
            # Bồn hoa hồi bên
            B["travertine"].add_box(sx + side * 0.42, by, H_PLINTH, 0.95, 3.6, 0.68, bevel=0.03)
            B["soil"].add_box(sx + side * 0.42, by, H_PLINTH + 0.62, 0.72, 3.35, 0.08)
            for k, oy in enumerate((-1.15, 0.0, 1.15)):
                B["shrub"].add_shrub_clump(sx + side * 0.42, by + oy, H_PLINTH + 0.64, 0.40, 0.56, 0.66, seed=500 + (side + 2) * 31 + j * 9 + k)
        # Ống thoát nước đứng mặt hồi sau
        B["metal_hvac"].add_cyl(side * (W / 2 + 0.06), 7.6, H_PLINTH, 0.08, 0.08, H_MAIN - H_PLINTH + 0.6, segs=10)

    # Mặt sau (Y = +D/2) tầng trệt: cửa cuốn kỹ thuật, cửa thép, cửa sổ cao & 2 cục nóng điều hòa
    rear_y = D / 2 - 0.1
    for gx, gw, gh in [(-18.5, 3.8, 3.2), (8.2, 3.6, 3.2)]:
        B["metal_hvac"].add_box(gx, rear_y - 0.05, H_PLINTH, gw, 0.18, gh, bevel=0.02)
        for z_slat in np.linspace(H_PLINTH + 0.25, H_PLINTH + gh - 0.2, 12):
            B["bronze"].add_box(gx, rear_y + 0.04, float(z_slat), gw - 0.15, 0.04, 0.03)
    for dx in (-23.8, -7.2):
        B["metal_hvac"].add_box(dx, rear_y - 0.04, H_PLINTH, 1.75, 0.16, 2.7, bevel=0.02)
    for wx, ww, wz, wh in [(-25.5, 3.0, 3.1, 1.1), (-11.5, 6.2, 3.1, 1.1), (-1.5, 6.2, 3.1, 1.1), (14.2, 4.4, 1.4, 2.8), (25.2, 5.2, 3.1, 1.1)]:
        B["glass_upper"].add_box(wx, rear_y - 0.08, wz, ww, 0.12, wh)
        B["bronze"].add_box(wx, rear_y - 0.04, wz, ww + 0.12, 0.14, 0.08)
        B["bronze"].add_box(wx, rear_y - 0.04, wz + wh, ww + 0.12, 0.14, 0.08)
    for acx in (19.6, 21.1):
        B["metal_hvac"].add_box(acx, rear_y + 0.24, 3.0, 1.05, 0.45, 0.78, bevel=0.02)
        B["bronze"].add_cyl(acx - 0.12, rear_y + 0.47, 3.39, 0.28, 0.28, 0.05, segs=14, rot_euler=(math.pi / 2, 0, 0))

    # ── 3. MÁI ĐUA SẢNH ĐÓN & BẢNG HIỆU TRUNG TÂM ──────────────────────────────
    # Mái đón đua phẳng vát cạnh dài 31.8m, đua sâu 4.1m ra phố (-Y)
    B["concrete"].add_box(0.0, -D / 2 - 2.05, H_GROUND, 31.8, 4.15, 0.52, bevel=0.05)
    # Tấm lót gờ dưới mái đón tạo bậc vát nhẹ thanh mảnh như hình chiếu cạnh
    B["travertine"].add_box(0.0, -D / 2 - 1.55, H_GROUND - 0.18, 30.2, 3.1, 0.20, bevel=0.03)
    # Đèn LED âm trần dưới mái đón
    for lx in np.linspace(-13.5, 13.5, 10):
        for ly in (-D / 2 - 1.2, -D / 2 - 2.9):
            B["downlight"].add_cyl(float(lx), ly, H_GROUND - 0.20, 0.16, 0.16, 0.04, segs=12)

    # Khối bảng hiệu đá kem cao 2.45m trên mái đón (Z = 5.17 .. 7.62m)
    sign_w = 27.6
    sign_z0 = H_GROUND + 0.52
    sign_h = 2.45
    sign_y_front = -D / 2 - 0.62
    B["travertine"].add_box(0.0, -D / 2 - 0.18, sign_z0, sign_w, 0.88, sign_h, bevel=0.04)
    # Gờ chỉ trên & dưới bảng hiệu
    B["concrete"].add_box(0.0, -D / 2 - 0.26, sign_z0 + sign_h - 0.16, sign_w + 0.5, 1.06, 0.22, bevel=0.03)
    B["concrete"].add_box(0.0, -D / 2 - 0.22, sign_z0, sign_w + 0.3, 0.96, 0.14, bevel=0.02)

    # Logo cánh chim vàng VNPost + Chữ nổi 3D tiếng Việt & tiếng Anh
    add_vnpost_emblem(-10.8, sign_y_front - 0.01, sign_z0 + sign_h * 0.52, 0.92, mats["gold"], col)
    add_3d_text(
        "BD_Sign_VN",
        "BƯU ĐIỆN TRUNG TÂM HÀ NỘI",
        size=0.92,
        extrude=0.045,
        location=(0.95, sign_y_front - 0.04, sign_z0 + 1.48),
        rot_euler=(math.pi / 2, 0.0, 0.0),
        material=mats["bronze"],
        font=font_bold,
        collection=col,
        space_character=1.05,
    )
    add_3d_text(
        "BD_Sign_EN",
        "HANOI CENTRAL POST OFFICE",
        size=0.44,
        extrude=0.03,
        location=(0.95, sign_y_front - 0.035, sign_z0 + 0.68),
        rot_euler=(math.pi / 2, 0.0, 0.0),
        material=mats["bronze"],
        font=font_bold,
        collection=col,
        space_character=1.10,
    )

    # ── 4. KHỐI THÂN 3 TẦNG TRÊN (Z = 4.65 .. 18.25m) & LAM CHẮN NẮNG ĐỨNG ────
    # Lõi bê tông tầng 2–4 (lùi nhẹ sau kính)
    B["concrete"].add_box(0.0, 0.0, H_GROUND, W - 0.9, D - 0.9, H_MAIN - H_GROUND, bevel=0.04)

    # Khối thang bộ / kỹ thuật mặt hồi sau (Y ∈ [2.2 .. 10.0]) phẳng có khe co giãn như bản vẽ 2 hồi
    B["concrete"].add_box(0.0, 6.1, H_GROUND, W + 0.04, 7.8, H_PARAPET - H_GROUND - 0.35, bevel=0.04)

    # Gờ sàn ngang bao quanh mỗi tầng (Z = 4.65, 8.80, 12.95, 17.10) + diềm mái parapet
    for fz in [H_GROUND, H_GROUND + H_FLOOR, H_GROUND + 2 * H_FLOOR, H_MAIN]:
        B["concrete"].add_box(0.0, 0.0, fz - 0.16, W + 0.25, D + 0.25, 0.42, bevel=0.03)
    # Tường lan can mái (parapet) & gờ mũ mái vát
    B["concrete"].add_box(0.0, -D / 2 + 0.28, H_MAIN, W + 0.3, 0.56, H_PARAPET - H_MAIN, bevel=0.04)
    B["concrete"].add_box(0.0, D / 2 - 0.28, H_MAIN, W + 0.3, 0.56, H_PARAPET - H_MAIN, bevel=0.04)
    for side in (-1, 1):
        B["concrete"].add_box(side * (W / 2 - 0.28), 0.0, H_MAIN, 0.56, D, H_PARAPET - H_MAIN, bevel=0.04)
    # Viền mũ parapet nhô nhẹ
    B["travertine"].add_box(0.0, -D / 2 + 0.28, H_PARAPET - 0.14, W + 0.55, 0.72, 0.18, bevel=0.025)
    B["travertine"].add_box(0.0, D / 2 - 0.28, H_PARAPET - 0.14, W + 0.55, 0.72, 0.18, bevel=0.025)
    for side in (-1, 1):
        B["travertine"].add_box(side * (W / 2 - 0.28), 0.0, H_PARAPET - 0.14, 0.72, D + 0.3, 0.18, bevel=0.025)

    # Sàn mái bê tông phẳng ở cao độ H_MAIN + 0.15
    B["roof"].add_box(0.0, 0.0, H_MAIN, W - 0.9, D - 0.9, 0.22)

    # Dải cửa sổ kính 3 tầng trên: mặt tiền (-Y), mặt sau (+Y), và phần trước 2 mặt hồi (±X, Y ∈ [-9.4..1.8])
    for fl in range(3):
        wz = H_GROUND + fl * H_FLOOR + 0.62
        wh = H_FLOOR - 1.05
        # Mặt tiền & mặt sau
        for s_y in (-1, 1):
            # The solid rear wing reaches D / 2; seat its glazing against that wall.
            gy = -(D / 2 - 0.36) if s_y < 0 else D / 2 + 0.01
            B["glass_upper"].add_box(0.0, gy, wz, W - 1.2, 0.10, wh)
            # Thanh ngang giữa cửa sổ + khung trên/dưới
            B["bronze"].add_box(0.0, gy + s_y * 0.04, wz + wh * 0.66, W - 1.2, 0.08, 0.06)
            B["bronze"].add_box(0.0, gy + s_y * 0.04, wz, W - 1.2, 0.10, 0.08)
            B["bronze"].add_box(0.0, gy + s_y * 0.04, wz + wh - 0.06, W - 1.2, 0.10, 0.08)
        # Hai mặt hồi (phần trước Y ∈ [-9.4 .. +1.8])
        for s_x in (-1, 1):
            gx = s_x * (W / 2 - 0.36)
            B["glass_upper"].add_box(gx, -3.8, wz, 0.10, 11.2, wh)
            B["bronze"].add_box(gx + s_x * 0.04, -3.8, wz + wh * 0.66, 0.08, 11.2, 0.06)
            B["bronze"].add_box(gx + s_x * 0.04, -3.8, wz, 0.10, 11.2, 0.08)

    # Hàng 49 lam chắn nắng bê tông đứng dọc mặt tiền (-Y) & mặt sau (+Y)
    fin_xs = np.linspace(-W / 2 + 0.35, W / 2 - 0.35, 49)
    for fx in fin_xs:
        fx = float(fx)
        # Mặt tiền: ở vùng bảng hiệu trung tâm thì lam bắt đầu từ đỉnh bảng hiệu (sign_z0 + sign_h)
        in_sign = abs(fx) < (sign_w * 0.5 + 0.15)
        z_start = sign_z0 + sign_h if in_sign else H_GROUND + 0.18
        z_len = H_PARAPET - 0.12 - z_start
        B["concrete"].add_box(fx, -D / 2 - 0.28, z_start, 0.24, 0.88, z_len, bevel=0.025)
        # Đố dọc khung kính khớp giữa 2 lam
        for fl in range(3):
            if in_sign and fl == 0:
                continue
            wz = H_GROUND + fl * H_FLOOR + 0.62
            B["bronze"].add_box(fx + 0.64, -D / 2 + 0.32, wz, 0.06, 0.08, H_FLOOR - 1.05)

        # Mặt sau: đủ 3 tầng trên
        B["concrete"].add_box(fx, D / 2 + 0.24, H_GROUND + 0.18, 0.24, 0.78, H_PARAPET - H_GROUND - 0.30, bevel=0.025)

    # Lam đứng bọc 2 hồi bên (9 lam mỗi bên, Y từ -9.4 tới +1.8)
    side_fin_ys = np.linspace(-9.35, 1.85, 10)
    for side in (-1, 1):
        for fy in side_fin_ys:
            B["concrete"].add_box(side * (W / 2 + 0.26), float(fy), H_GROUND + 0.18, 0.84, 0.24, H_PARAPET - H_GROUND - 0.30, bevel=0.025)

    # ── 5. CHI TIẾT KỸ THUẬT TRÊN MÁI (THEO ROOF PLAN) ─────────────────────────
    roof_z = H_MAIN + 0.22
    # 2 tum thang máy / cầu thang
    B["concrete"].add_box(-16.5, 2.8, roof_z, 7.2, 3.6, 2.15, bevel=0.04)
    B["concrete"].add_box(22.0, 2.2, roof_z, 5.4, 3.4, 2.0, bevel=0.04)
    B["concrete"].add_box(13.8, 1.5, roof_z, 2.2, 2.2, 1.25, bevel=0.03)
    # 2 cụm máy lạnh trung tâm (HVAC chiller) có quạt tròn
    for hx, hy, sx, sy, fans in [(-24.2, -1.6, 3.6, 4.2, [(-0.85, -0.85), (0.85, -0.85), (-0.85, 0.85), (0.85, 0.85)]), (19.0, -2.5, 4.6, 2.1, [(-1.35, 0.0), (0.0, 0.0), (1.35, 0.0)])]:
        B["metal_hvac"].add_box(hx, hy, roof_z, sx, sy, 1.35, bevel=0.03)
        for ox, oy in fans:
            B["bronze"].add_cyl(hx + ox, hy + oy, roof_z + 1.34, 0.56, 0.56, 0.10, segs=16)
            B["metal_hvac"].add_cyl(hx + ox, hy + oy, roof_z + 1.38, 0.14, 0.14, 0.08, segs=10)

    # ── 6. THÁP ĐỒNG HỒ 4 MẶT BIỂU TƯỢNG (Z = 18.22 .. 28.00m) ────────────────
    # Đặt hơi lệch về phía trước mặt hồ (Y = -5.6) khớp đúng Roof Plan trong reference sheet
    ct_y = -5.6
    ct_base_z = roof_z
    # Cổ tháp có cửa chớp thông gió
    neck_w, neck_h = 7.4, 2.45
    B["concrete"].add_box(0.0, ct_y, ct_base_z, neck_w, neck_w, neck_h, bevel=0.04)
    for s_y in (-1, 1):
        B["bronze"].add_box(0.0, ct_y + s_y * (neck_w / 2 - 0.02), ct_base_z + 0.45, 4.6, 0.20, 1.55)
        for lz in np.linspace(ct_base_z + 0.58, ct_base_z + 1.88, 7):
            B["travertine"].add_box(0.0, ct_y + s_y * (neck_w / 2 + 0.05), float(lz), 4.5, 0.14, 0.07)

    # Khối lập phương đồng hồ (Z = 19.77 .. 25.32m)
    cube_z0 = ct_base_z + neck_h
    cube_w = 6.9
    cube_h = 5.45
    B["travertine"].add_box(0.0, ct_y, cube_z0, cube_w, cube_w, cube_h, bevel=0.05)
    # 4 trụ góc vát nhẹ + gờ chân & gờ mũ tháp đồng hồ
    for sx in (-1, 1):
        for sy in (-1, 1):
            B["concrete"].add_box(sx * (cube_w / 2 - 0.25), ct_y + sy * (cube_w / 2 - 0.25), cube_z0, 0.68, 0.68, cube_h + 0.1, bevel=0.03)
    B["concrete"].add_box(0.0, ct_y, cube_z0 - 0.14, cube_w + 0.45, cube_w + 0.45, 0.24, bevel=0.03)
    B["concrete"].add_box(0.0, ct_y, cube_z0 + cube_h - 0.12, cube_w + 0.55, cube_w + 0.55, 0.34, bevel=0.04)
    # Nóc tháp + cột thu lôi chạm đúng Z = 28.00m
    top_z = cube_z0 + cube_h + 0.22
    B["roof"].add_box(0.0, ct_y, top_z - 0.05, cube_w - 0.4, cube_w - 0.4, 0.16)
    B["concrete"].add_cyl(0.0, ct_y, top_z, 0.45, 0.28, 0.32, segs=12)
    B["metal_hvac"].add_cyl(0.0, ct_y, top_z + 0.28, 0.055, 0.018, 28.0 - (top_z + 0.28), segs=10)

    # 4 mặt đồng hồ quay ra 4 hướng (mặt trước -Y, phải +X, sau +Y, trái -X)
    dial_cz = cube_z0 + cube_h * 0.55
    dial_sz = 4.45
    dial_r = 1.62
    for idx, rot_z in enumerate([0.0, math.pi / 2, math.pi, -math.pi / 2]):
        # Vector hướng ngoài từ tâm tháp (khi rot_z=0 hướng về -Y)
        nx = math.sin(rot_z)
        ny = -math.cos(rot_z)
        tx = math.cos(rot_z)
        ty = math.sin(rot_z)
        face_dist = cube_w / 2 + 0.02
        fx = nx * face_dist
        fy = ct_y + ny * face_dist

        # Khung viền đồng quanh ô vuông mặt đồng hồ + mặt kính phát sáng kem ấm
        # Frame only the perimeter so the depth buffer never compares two full dial faces.
        dial_width = dial_sz - 0.04
        dial_bottom = dial_cz - dial_sz * 0.48
        rim = 0.14
        for z in (dial_bottom - rim, dial_bottom + dial_width):
            B["bronze"].add_box(fx, fy, z, dial_width + 2 * rim, 0.16, rim, rot_z=rot_z)
        for side in (-1, 1):
            offset = side * (dial_width + rim) / 2
            B["bronze"].add_box(fx + tx * offset, fy + ty * offset, dial_bottom, rim, 0.16, dial_width, rot_z=rot_z)
        B["clock_face"].add_box(fx + nx * 0.05, fy + ny * 0.05, dial_bottom, dial_width, 0.08, dial_width, rot_z=rot_z)

        # 12 cọc số kim loại nổi
        ring_cz = dial_cz + 0.26
        for h_idx in range(12):
            ang = (h_idx / 12.0) * 2.0 * math.pi
            major = (h_idx % 3) == 0
            tick_len = 0.40 if major else 0.26
            tick_w = 0.13 if major else 0.08
            r_mid = dial_r - tick_len * 0.5
            # Tọa độ trên mặt đồng hồ (ngang = t, đứng = z)
            u = math.sin(ang) * r_mid
            v = math.cos(ang) * r_mid
            # Dựng cọc bằng hộp nhỏ xoay theo góc ang trong mặt phẳng mặt đồng hồ
            # Tận dụng helper bằng transform trực tiếp vào bmesh bronze
            bm = B["bronze"].bm
            ret = bmesh.ops.create_cube(bm, size=1.0)
            vs = ret["verts"]
            for vt in vs:
                vt.co.x *= tick_w
                vt.co.y *= 0.07
                vt.co.z *= tick_len
            m = (
                Matrix.Translation((fx + nx * 0.10 + tx * u, fy + ny * 0.10 + ty * u, ring_cz + v))
                @ Matrix.Rotation(rot_z, 4, "Z")
                @ Matrix.Rotation(ang, 4, "Y")
            )
            bmesh.ops.transform(bm, matrix=m, verts=vs)

        # Trục tâm + Kim giờ (chỉ ~10h) + Kim phút (chỉ ~10p) sắc nét
        B["bronze"].add_cyl(
            fx + nx * 0.12,
            fy + ny * 0.12,
            ring_cz,
            0.14,
            0.11,
            0.12,
            segs=12,
            rot_euler=(math.pi / 2, 0.0, rot_z),
        )
        for hand_ang, hand_len, hand_w, d_off in [(-math.radians(56), 1.08, 0.165, 0.13), (math.radians(52), 1.48, 0.115, 0.16)]:
            bm = B["bronze"].bm
            ret = bmesh.ops.create_cube(bm, size=1.0)
            vs = ret["verts"]
            for vt in vs:
                vt.co.x *= hand_w
                vt.co.y *= 0.055
                vt.co.z = (vt.co.z + 0.42) * hand_len
            m = (
                Matrix.Translation((fx + nx * d_off, fy + ny * d_off, ring_cz))
                @ Matrix.Rotation(rot_z, 4, "Z")
                @ Matrix.Rotation(hand_ang, 4, "Y")
            )
            bmesh.ops.transform(bm, matrix=m, verts=vs)

        # Chữ nổi "HÀ NỘI" dưới mặt đồng hồ (cả 4 mặt đều có cho chân thực)
        add_3d_text(
            f"BD_ClockText_{idx}",
            "HÀ NỘI",
            size=0.46,
            extrude=0.025,
            location=(fx + nx * 0.11, fy + ny * 0.11, dial_cz - 1.68),
            rot_euler=(math.pi / 2, 0.0, rot_z),
            material=mats["bronze"],
            font=font_bold,
            collection=col,
            space_character=1.08,
        )

    # Kết xuất tất cả các bucket thành mesh riêng theo vật liệu (~13 draw call cực nhẹ)
    mesh_objs = [bucket.finalize(col) for bucket in B.values()]
    # Gom các object chữ nổi màu bronze vào chung 1 mesh cho gọn draw call
    bronze_texts = [o for o in col.objects if o.name.startswith("BD_Sign_") or o.name.startswith("BD_ClockText_")]
    if bronze_texts:
        bpy.ops.object.select_all(action="DESELECT")
        for o in bronze_texts:
            o.select_set(True)
        bpy.context.view_layer.objects.active = bronze_texts[0]
        bpy.ops.object.join()
        bronze_texts[0].name = "BD_Typography_Bronze"
        mesh_objs.append(bronze_texts[0])

    # Tạo mặt đất phụ chỉ để render preview (không đưa vào GLB)
    return scene, col


def render_preview_sheet(scene: bpy.types.Scene, col: bpy.types.Collection):
    """Render bảng kiểm duyệt 4 góc (Mặt tiền 3/4, Cận cảnh sảnh & biển, Hồi + Tháp đồng hồ, Hậu & Mái) ghép 2×2."""
    prev_col = bpy.data.collections.new("PreviewStudio")
    scene.collection.children.link(prev_col)

    # Mặt sân vỉa hè trung tính để thấy đổ bóng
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

    # Bầu trời dịu + đèn mặt trời chính + đèn fill mềm để soi đúng chất liệu PBR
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
    wsky.sun_elevation = math.radians(38)
    wsky.sun_rotation = math.radians(35)
    wnt.links.new(wsky.outputs["Color"], wbg.inputs["Color"])
    wnt.links.new(wbg.outputs["Background"], wout.inputs["Surface"])

    sun_data = bpy.data.lights.new("Sun", type="SUN")
    sun_data.energy = 3.2
    sun_data.color = (1.0, 0.96, 0.89)
    sun_data.angle = math.radians(1.5)
    sun_obj = bpy.data.objects.new("Sun", sun_data)
    sun_obj.rotation_euler = (math.radians(48), math.radians(10), math.radians(-32))
    prev_col.objects.link(sun_obj)

    fill_data = bpy.data.lights.new("SkyFill", type="SUN")
    fill_data.energy = 0.85
    fill_data.color = (0.82, 0.90, 1.0)
    fill_data.angle = math.radians(12.0)
    fill_obj = bpy.data.objects.new("SkyFill", fill_data)
    fill_obj.rotation_euler = (math.radians(55), math.radians(-10), math.radians(145))
    prev_col.objects.link(fill_obj)

    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_data.lens = 38.0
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
        ("front_hero", (38.0, -56.0, 22.0), (0.0, -4.0, 11.5), 36.0),
        ("entrance_closeup", (11.0, -33.0, 8.2), (-0.5, -10.0, 6.2), 45.0),
        ("clock_side", (-44.0, -30.0, 20.0), (0.0, -4.0, 14.5), 40.0),
        ("rear_aerial", (-46.0, 52.0, 36.0), (0.0, 0.0, 9.0), 34.0),
    ]

    tiles = []
    tmp_dir = os.path.join(ROOT, "design", "landmarks")
    for tag, loc, target, lens in views:
        cam.location = Vector(loc)
        cam.data.lens = lens
        direction = Vector(target) - cam.location
        cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        tmp_path = os.path.join(tmp_dir, f"_tmp_bd_{tag}.png")
        scene.render.filepath = tmp_path
        bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(tmp_path)
        w, h = img.size
        px = np.array(img.pixels[:], dtype=np.float32).reshape((h, w, 4))
        tiles.append(px)
        bpy.data.images.remove(img)
        os.remove(tmp_path)

    # Ghép 2×2 (Blender image gốc từ dưới lên: hàng trên = tiles[0], tiles[1]; hàng dưới = tiles[2], tiles[3])
    top_row = np.concatenate([tiles[0], tiles[1]], axis=1)
    bot_row = np.concatenate([tiles[2], tiles[3]], axis=1)
    grid = np.concatenate([bot_row, top_row], axis=0)
    gh, gw, _ = grid.shape
    out_img = bpy.data.images.new("PreviewSheet", width=gw, height=gh, alpha=True)
    out_img.pixels.foreach_set(grid.ravel())
    out_img.filepath_raw = PREVIEW_OUT
    out_img.file_format = "PNG"
    out_img.save()
    bpy.data.images.remove(out_img)

    # Xóa studio phụ trước khi lưu .blend sạch và xuất .glb
    for o in list(prev_col.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    bpy.data.collections.remove(prev_col)


def export_assets(scene: bpy.types.Scene, col: bpy.types.Collection):
    os.makedirs(os.path.dirname(BLEND_OUT), exist_ok=True)
    os.makedirs(os.path.dirname(GLB_OUT), exist_ok=True)

    # Thống kê geometry & bounding box trước khi xuất
    tris = 0
    meshes = 0
    min_v = Vector((1e9, 1e9, 1e9))
    max_v = Vector((-1e9, -1e9, -1e9))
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
        # Nén Meshopt (EXT_meshopt_compression) để giảm 5-6x dung lượng hình học; khớp useGLTF(url, false, true)
        export_meshopt_compression_enable=True,
        export_meshopt_extension="EXT_meshopt_compression",
        export_draco_mesh_compression_enable=False,
    )
    size_kb = os.path.getsize(GLB_OUT) / 1024.0
    print(f"BUU_DIEN_DONE: meshes={meshes}, tris={tris}, glb={size_kb:.1f} KB")
    print(
        f"BLENDER_BBOX: X=[{min_v.x:.2f}, {max_v.x:.2f}] Y=[{min_v.y:.2f}, {max_v.y:.2f}] Z=[{min_v.z:.2f}, {max_v.z:.2f}]"
    )
    # glTF Y-up: x'=x, y'=z, z'=-y
    print(
        f"GLTF_BBOX:    X=[{min_v.x:.2f}, {max_v.x:.2f}] Y(up)=[{min_v.z:.2f}, {max_v.z:.2f}] Z(front)=[{-max_v.y:.2f}, {-min_v.y:.2f}]"
    )


if __name__ == "__main__":
    scene, col = build_buu_dien()
    render_preview_sheet(scene, col)
    export_assets(scene, col)
