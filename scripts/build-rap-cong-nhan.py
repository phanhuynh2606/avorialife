# Dựng Rạp Công Nhân (Nhà hát Kịch Hà Nội, 42 Tràng Tiền) trong Blender 5.3 — kiến trúc Art Deco kem-nâu đất đặc trưng.
# Xuất: design/landmarks/rap_cong_nhan.blend, design/landmarks/rap_cong_nhan_preview.png, apps/web/public/models/city/rap_cong_nhan.glb.
# Chạy: blender -b --factory-startup --python scripts/build-rap-cong-nhan.py
import bpy
import bmesh
import math
import os
import numpy as np
from mathutils import Vector, Matrix

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BLEND_OUT = os.path.join(ROOT, "design", "landmarks", "rap_cong_nhan.blend")
PREVIEW_OUT = os.path.join(ROOT, "design", "landmarks", "rap_cong_nhan_preview.png")
GLB_OUT = os.path.join(ROOT, "apps", "web", "public", "models", "city", "rap_cong_nhan.glb")
FONT_BOLD = r"C:\Windows\Fonts\arialbd.ttf"

# Khớp EXTRA_LANDMARKS (rap_cong_nhan: x=397.6, y=327.9, rotY=-0.15, sign dz=23.2): W=32m, D=44m, -Y là mặt tiền (+Z glTF)
W = 32.0
D = 44.0
Y_FRONT = -D * 0.5  # -22.0
H_PLINTH = 0.65
H_LOBBY = 5.45
H_MAIN = 17.0
H_PARAPET = 17.85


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
    tmp_png = os.path.join(ROOT, "design", "landmarks", f"_tmp_rcn_{name}.png")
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
    roughness: float = 0.78,
    emission_color: tuple[float, float, float] | None = None,
    emission_strength: float = 0.0,
    normal_strength: float = 0.50,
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
    """Bộ vật liệu PBR Art Deco Rạp Công Nhân: vữa kem ấm, gờ nâu đất terracotta, đỏ son bảng hiệu, vàng đồng, kính ấm."""
    S = 512
    mats: dict[str, bpy.types.Material] = {}

    # 1. Tường vữa kem vàng ấm Art Deco
    nc = fbm(S, [(4, 0.45), (16, 0.35), (48, 0.20)], seed=17)
    seam = np.zeros((S, S), dtype=np.float32)
    for r in range(0, S, 128):
        seam[r : r + 2, :] = 0.85
    cv = np.clip(0.84 + (nc - 0.5) * 0.13 - seam * 0.07, 0.60, 0.94)
    mats["stucco"] = build_pbr_material(
        "RCN_CreamStucco",
        albedo_rgb=np.stack([cv * 0.96, cv * 0.88, cv * 0.72], axis=-1),
        rough_arr=np.clip(0.78 + (nc[::2, ::2] - 0.5) * 0.14, 0.64, 0.95),
        normal_rgb=height_to_normal(np.clip(nc[::2, ::2] - seam[::2, ::2] * 0.35, 0, 1), 1.5),
        normal_strength=0.40,
    )

    # 2. Gờ nâu đất terracotta (trụ khía Art Deco, mái hắt, gờ mái)
    nt = fbm(S, [(6, 0.5), (24, 0.5)], seed=37)
    tv = np.clip(0.56 + (nt - 0.5) * 0.12, 0.38, 0.70)
    mats["terracotta"] = build_pbr_material(
        "RCN_Terracotta",
        albedo_rgb=np.stack([tv * 1.05, tv * 0.58, tv * 0.40], axis=-1)[::2, ::2],
        rough_arr=np.clip(0.74 + (nt[::2, ::2] - 0.5) * 0.14, 0.58, 0.92),
        normal_rgb=height_to_normal(nt[::2, ::2], 1.5),
        normal_strength=0.42,
    )

    # 3. Đá granite chân đế & bậc thềm
    ng = fbm(S, [(8, 0.35), (32, 0.35), (128, 0.30)], seed=59)
    gv = np.clip(0.32 + (ng - 0.5) * 0.14, 0.18, 0.50)
    mats["granite"] = build_pbr_material(
        "RCN_Granite",
        albedo_rgb=np.stack([gv * 1.02, gv * 1.00, gv * 0.96], axis=-1)[::2, ::2],
        roughness=0.58,
        normal_rgb=height_to_normal(ng[::2, ::2], 1.4),
        normal_strength=0.35,
    )

    # 4. Sàn mái bê tông xám
    nr = fbm(S, [(4, 0.45), (16, 0.35), (64, 0.20)], seed=73)
    rv = np.clip(0.36 + (nr - 0.5) * 0.16, 0.20, 0.54)
    mats["roof"] = build_pbr_material(
        "RCN_Roof",
        albedo_rgb=np.stack([rv, rv * 0.98, rv * 0.94], axis=-1)[::2, ::2],
        roughness=0.86,
        normal_rgb=height_to_normal(nr[::2, ::2], 1.4),
        normal_strength=0.35,
    )

    # 5. Kính sảnh rạp (vàng ấm rực rỡ ánh đèn rạp hát)
    S2 = 256
    gn = fbm(S2, [(4, 0.5), (16, 0.5)], seed=89)
    yy = np.linspace(0, 1, S2, dtype=np.float32)[:, None]
    lobby_rgb = np.stack(
        [
            np.clip(0.34 + gn * 0.10 + (1.0 - yy) * 0.10, 0.16, 0.62),
            np.clip(0.26 + gn * 0.08 + (1.0 - yy) * 0.08, 0.12, 0.50),
            np.clip(0.16 + gn * 0.05 + (1.0 - yy) * 0.04, 0.08, 0.32),
        ],
        axis=-1,
    )
    mats["glass_lobby"] = build_pbr_material(
        "RCN_GlassLobby",
        albedo_rgb=lobby_rgb,
        metallic=0.14,
        roughness=0.09,
        emission_color=(1.0, 0.80, 0.46),
        emission_strength=0.52,
    )

    # 6. Kính cửa sổ tầng trên
    up_rgb = np.stack(
        [
            np.clip(0.12 + gn * 0.06 + (1.0 - yy) * 0.05, 0.06, 0.26),
            np.clip(0.16 + gn * 0.07 + (1.0 - yy) * 0.06, 0.08, 0.32),
            np.clip(0.20 + gn * 0.07 + (1.0 - yy) * 0.06, 0.09, 0.36),
        ],
        axis=-1,
    )
    mats["glass_upper"] = build_pbr_material(
        "RCN_GlassUpper",
        albedo_rgb=up_rgb,
        metallic=0.18,
        roughness=0.10,
        emission_color=(0.60, 0.48, 0.30),
        emission_strength=0.16,
    )

    # 7. Đồng tối (khung cửa sổ, khung vòm sảnh)
    mats["bronze"] = build_pbr_material("RCN_Bronze", base_color=(0.14, 0.10, 0.08), metallic=0.80, roughness=0.34)

    # 8. Đỏ son bảng hiệu rạp hát
    mats["crimson"] = build_pbr_material(
        "RCN_CrimsonSign",
        base_color=(0.64, 0.13, 0.11),
        roughness=0.42,
        emission_color=(0.72, 0.16, 0.12),
        emission_strength=0.22,
    )

    # 9. Vàng đồng Art Deco (chữ nổi, sọc mái hắt, tay nắm cửa)
    mats["gold"] = build_pbr_material(
        "RCN_ArtDecoGold",
        base_color=(0.90, 0.68, 0.22),
        metallic=0.90,
        roughness=0.24,
        emission_color=(0.98, 0.78, 0.28),
        emission_strength=0.25,
    )

    # 10. Đèn âm trần mái hắt marquee
    mats["downlight"] = build_pbr_material(
        "RCN_MarqueeLight",
        base_color=(1.0, 0.94, 0.78),
        roughness=0.2,
        emission_color=(1.0, 0.88, 0.58),
        emission_strength=1.8,
    )
    return mats


class MeshBucket:
    def __init__(self, name: str, material: bpy.types.Material, uv_scale: float = 0.22):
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
        segs: int = 12,
        rot_euler: tuple[float, float, float] = (0.0, 0.0, 0.0),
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

    def add_arch_fill(self, cx: float, cy: float, z0: float, w: float, h_rect: float, depth: float, segs: int = 12):
        r = w * 0.5
        pts = [(-r, 0.0), (r, 0.0)]
        for i in range(segs + 1):
            a = (i / segs) * math.pi
            pts.append((r * math.cos(a), h_rect + r * math.sin(a)))
        half = depth * 0.5
        f_vs = [self.bm.verts.new((cx + px, cy - half, z0 + pz)) for px, pz in pts]
        b_vs = [self.bm.verts.new((cx + px, cy + half, z0 + pz)) for px, pz in pts]
        self.bm.faces.new(f_vs)
        self.bm.faces.new(list(reversed(b_vs)))
        n = len(pts)
        for i in range(n):
            j = (i + 1) % n
            self.bm.faces.new((f_vs[i], f_vs[j], b_vs[j], b_vs[i]))

    def add_arch_ring(self, cx: float, cy: float, z_spring: float, r_in: float, r_out: float, depth: float, segs: int = 12):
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
            f_vs = [self.bm.verts.new((cx + px, cy - half, z_spring + pz)) for px, pz in quad]
            b_vs = [self.bm.verts.new((cx + px, cy + half, z_spring + pz)) for px, pz in quad]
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


def add_3d_text(
    name: str,
    body: str,
    size: float,
    extrude: float,
    location: tuple[float, float, float],
    material: bpy.types.Material,
    font: bpy.types.VectorFont,
    collection: bpy.types.Collection,
) -> bpy.types.Object:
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
    curve.space_character = 1.06
    obj = bpy.data.objects.new(name, curve)
    obj.location = location
    obj.rotation_euler = (math.pi / 2, 0.0, 0.0)
    collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.convert(target="MESH")
    obj.select_set(False)
    obj.data.materials.append(material)
    return obj


def build_rap_cong_nhan():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    col = bpy.data.collections.new("RapCongNhan")
    scene.collection.children.link(col)

    mats = create_materials()
    font_bold = bpy.data.fonts.load(FONT_BOLD)

    B = {
        "stucco": MeshBucket("RCN_Stucco", mats["stucco"], uv_scale=0.18),
        "terracotta": MeshBucket("RCN_Terracotta", mats["terracotta"], uv_scale=0.25),
        "granite": MeshBucket("RCN_Granite", mats["granite"], uv_scale=0.35),
        "roof": MeshBucket("RCN_Roof", mats["roof"], uv_scale=0.16),
        "glass_lobby": MeshBucket("RCN_GlassLobby", mats["glass_lobby"], uv_scale=0.28),
        "glass_upper": MeshBucket("RCN_GlassUpper", mats["glass_upper"], uv_scale=0.28),
        "bronze": MeshBucket("RCN_Bronze", mats["bronze"], uv_scale=0.5),
        "crimson": MeshBucket("RCN_Crimson", mats["crimson"], uv_scale=0.4),
        "gold": MeshBucket("RCN_Gold", mats["gold"], uv_scale=0.5),
        "downlight": MeshBucket("RCN_Downlight", mats["downlight"], uv_scale=1.0),
    }

    # ── 1. NỀN GRANITE & THÂN KHỐI CHÍNH (W=32m, D=44m, Z=0..17.85m) ──────────
    B["granite"].add_box(0.0, 0.0, 0.0, W + 0.3, D + 0.3, H_PLINTH, bevel=0.03)
    # 3 bậc thềm gọn trước sảnh (Y >= -22.75, chừa thoáng trước biển ở -23.2)
    for i in range(3):
        B["granite"].add_box(0.0, Y_FRONT - 0.12 - i * 0.22, 0.0, 26.0 - i * 0.5, 0.26, H_PLINTH * (3 - i) / 3.0, bevel=0.02)

    # Khối thân chính
    B["stucco"].add_box(0.0, 0.0, H_PLINTH, W - 0.3, D - 0.3, H_MAIN - H_PLINTH, bevel=0.04)

    # ── 2. TẦNG TRỆT: 5 CỔNG VÒM SẢNH RẠP + MÁI HẮT ART DECO MARQUEE ──────────
    arch_xs = np.linspace(-10.8, 10.8, 5)
    for ax in arch_xs:
        ax = float(ax)
        B["glass_lobby"].add_arch_fill(ax, Y_FRONT + 0.14, H_PLINTH, 3.2, 3.05, 0.16, segs=12)
        B["terracotta"].add_arch_ring(ax, Y_FRONT - 0.04, H_PLINTH + 3.05, 1.56, 1.84, 0.24, segs=12)
        for s in (-1, 1):
            B["terracotta"].add_box(ax + s * 1.70, Y_FRONT - 0.04, H_PLINTH, 0.28, 0.24, 3.05, bevel=0.02)
        # Khung cửa kính & tay nắm vàng
        B["bronze"].add_box(ax, Y_FRONT + 0.05, H_PLINTH, 0.09, 0.12, 3.05)
        B["bronze"].add_box(ax, Y_FRONT + 0.05, H_PLINTH + 3.00, 3.2, 0.12, 0.10)
        for s in (-0.18, 0.18):
            B["gold"].add_cyl(ax + s, Y_FRONT - 0.02, H_PLINTH + 1.15, 0.022, 0.022, 0.65, segs=8)
    # 2 tủ áp phích vở diễn khung vàng đỏ hai bên cánh
    for px in (-14.1, 14.1):
        B["gold"].add_box(px, Y_FRONT - 0.08, H_PLINTH + 0.9, 2.0, 0.14, 3.1, bevel=0.02)
        B["crimson"].add_box(px, Y_FRONT - 0.12, H_PLINTH + 1.02, 1.76, 0.10, 2.86)

    # Mái hắt marquee Art Deco đua ra Y = -22.80 (chừa 0.4m trước biển tên ở -23.2)
    mq_d = 1.65
    mq_yc = Y_FRONT - mq_d * 0.5 + 0.10
    B["terracotta"].add_box(0.0, mq_yc, H_LOBBY, 29.6, mq_d, 0.78, bevel=0.04)
    # 3 đường chỉ tốc độ vàng đồng chạy ngang mặt tiền mái hắt (đặc trưng Art Deco)
    for gz in (H_LOBBY + 0.14, H_LOBBY + 0.38, H_LOBBY + 0.62):
        B["gold"].add_box(0.0, Y_FRONT - mq_d + 0.06, gz, 29.8, 0.10, 0.08, bevel=0.01)
    # Đèn LED âm trần marquee
    for lx in np.linspace(-12.5, 12.5, 11):
        B["downlight"].add_cyl(float(lx), Y_FRONT - 0.85, H_LOBBY - 0.04, 0.15, 0.15, 0.05, segs=10)

    # ── 3. 3 TẦNG TRÊN ART DECO: 6 TRỤ KHÍA DỌC + CỬA SỔ + GỜ NGANG ──────────
    # 6 trụ đứng Art Deco có 3 sống gân nâu đất chạy xuyên từ mái hắt lên đỉnh mái
    pil_xs = np.linspace(-13.8, 13.8, 6)
    for px in pil_xs:
        px = float(px)
        B["stucco"].add_box(px, Y_FRONT - 0.12, H_LOBBY + 0.78, 1.55, 0.48, H_MAIN - H_LOBBY - 0.78, bevel=0.03)
        for off in (-0.45, 0.0, 0.45):
            B["terracotta"].add_box(px + off, Y_FRONT - 0.36, H_LOBBY + 0.85, 0.15, 0.14, H_MAIN - H_LOBBY - 0.92, bevel=0.02)
        # Mũ trụ giật cấp Art Deco
        B["terracotta"].add_box(px, Y_FRONT - 0.18, H_MAIN - 0.40, 1.75, 0.58, 0.38, bevel=0.02)

    # 5 cột cửa sổ × 3 tầng trên mặt tiền
    win_xs = [(pil_xs[i] + pil_xs[i + 1]) * 0.5 for i in range(5)]
    for wz in (7.15, 10.45, 13.75):
        B["terracotta"].add_box(0.0, Y_FRONT - 0.02, wz - 0.24, W + 0.2, 0.28, 0.20, bevel=0.02)
        for wx in win_xs:
            wx = float(wx)
            B["glass_upper"].add_box(wx, Y_FRONT + 0.10, wz, 2.8, 0.14, 2.35)
            B["terracotta"].add_box(wx, Y_FRONT - 0.02, wz - 0.12, 3.15, 0.24, 0.14, bevel=0.02)
            B["terracotta"].add_box(wx, Y_FRONT - 0.02, wz + 2.35, 3.15, 0.24, 0.16, bevel=0.02)
            for mx in (-0.95, 0.0, 0.95):
                B["bronze"].add_box(wx + mx, Y_FRONT + 0.02, wz, 0.07, 0.12, 2.35)
            B["bronze"].add_box(wx, Y_FRONT + 0.02, wz + 1.45, 2.8, 0.12, 0.07)

    # Hai mặt hồi (±X) & mặt sau (+Y): cửa sổ nhịp đều 4 tầng
    for side in (-1, 1):
        gx = side * (W * 0.5 - 0.10)
        for wz in (1.8, 7.15, 10.45, 13.75):
            wh = 2.8 if wz < 4 else 2.25
            for sy in np.linspace(-17.5, 17.5, 10):
                B["glass_upper"].add_box(gx, float(sy), wz, 0.14, 1.95, wh)
                B["terracotta"].add_box(gx + side * 0.06, float(sy), wz + wh, 0.22, 2.25, 0.15, bevel=0.02)
                B["terracotta"].add_box(gx + side * 0.06, float(sy), wz - 0.12, 0.22, 2.25, 0.12, bevel=0.02)
    for rx in np.linspace(-12.0, 12.0, 7):
        for wz in (7.15, 10.45, 13.75):
            B["glass_upper"].add_box(float(rx), D * 0.5 - 0.10, wz, 2.0, 0.14, 2.2)
            B["terracotta"].add_box(float(rx), D * 0.5 - 0.04, wz + 2.2, 2.3, 0.22, 0.15, bevel=0.02)

    # ── 4. MŨ MÁI GIẬT CẤP ART DECO & BẢNG CHỮ NỔI 3D "RẠP CÔNG NHÂN" ──────────
    B["terracotta"].add_box(0.0, 0.0, H_MAIN, W + 0.55, D + 0.55, 0.45, bevel=0.04)
    # Tường lan can mái quanh chu vi
    B["stucco"].add_box(0.0, Y_FRONT + 0.30, H_MAIN + 0.45, W + 0.1, 0.55, 0.55, bevel=0.02)
    B["stucco"].add_box(0.0, D * 0.5 - 0.30, H_MAIN + 0.45, W + 0.1, 0.55, 0.55, bevel=0.02)
    for side in (-1, 1):
        B["stucco"].add_box(side * (W * 0.5 - 0.30), 0.0, H_MAIN + 0.45, 0.55, D, 0.55, bevel=0.02)

    # Vương miện giật 3 cấp Art Deco mặt tiền (Z = 17.45 .. 20.65m)
    B["stucco"].add_box(0.0, Y_FRONT + 0.35, H_MAIN + 0.45, 18.6, 0.75, 1.95, bevel=0.03)
    B["terracotta"].add_box(0.0, Y_FRONT + 0.35, H_MAIN + 2.38, 19.0, 0.85, 0.18, bevel=0.02)
    B["stucco"].add_box(0.0, Y_FRONT + 0.35, H_MAIN + 2.55, 11.4, 0.70, 0.95, bevel=0.03)
    B["terracotta"].add_box(0.0, Y_FRONT + 0.35, H_MAIN + 3.48, 11.8, 0.80, 0.18, bevel=0.02)
    B["gold"].add_box(0.0, Y_FRONT - 0.04, H_MAIN + 2.95, 5.2, 0.14, 0.22, bevel=0.02)

    # Bảng đỏ son viền vàng + chữ nổi 3D vàng đồng
    B["crimson"].add_box(0.0, Y_FRONT - 0.05, H_MAIN + 0.72, 16.4, 0.18, 1.48, bevel=0.02)
    B["gold"].add_box(0.0, Y_FRONT - 0.08, H_MAIN + 2.18, 16.7, 0.22, 0.12, bevel=0.01)
    B["gold"].add_box(0.0, Y_FRONT - 0.08, H_MAIN + 0.64, 16.7, 0.22, 0.12, bevel=0.01)
    add_3d_text("RCN_Sign_Main", "RẠP CÔNG NHÂN", 0.76, 0.045, (0.0, Y_FRONT - 0.18, H_MAIN + 1.66), mats["gold"], font_bold, col)
    add_3d_text("RCN_Sign_Sub", "NHÀ HÁT KỊCH HÀ NỘI · 42 TRÀNG TIỀN", 0.36, 0.03, (0.0, Y_FRONT - 0.17, H_MAIN + 1.00), mats["gold"], font_bold, col)

    # ── 5. SÀN MÁI, TUM SÂN KHẤU (FLY TOWER) & HVAC ───────────────────────────
    roof_z = H_MAIN + 0.35
    B["roof"].add_box(0.0, 0.0, H_MAIN + 0.15, W - 0.8, D - 0.8, 0.20)
    # Tum hậu trường sân khấu rạp hát phía sau
    B["stucco"].add_box(0.0, 10.5, roof_z, 18.0, 11.5, 3.2, bevel=0.04)
    B["terracotta"].add_box(0.0, 10.5, roof_z + 3.15, 18.5, 12.0, 0.25, bevel=0.02)
    for hx in (-10.0, 10.0):
        B["terracotta"].add_box(hx, -4.5, roof_z, 3.8, 2.6, 1.35, bevel=0.03)

    # Gom 2 object chữ nổi vàng vào chung 1 mesh
    for bucket in B.values():
        bucket.finalize(col)
    texts = [o for o in col.objects if o.name.startswith("RCN_Sign_")]
    if len(texts) > 1:
        bpy.ops.object.select_all(action="DESELECT")
        for o in texts:
            o.select_set(True)
        bpy.context.view_layer.objects.active = texts[0]
        bpy.ops.object.join()
        texts[0].name = "RCN_Typography_Gold"

    return scene, col


def render_preview_sheet(scene: bpy.types.Scene, col: bpy.types.Collection):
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
    fill_data.energy = 0.90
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
        ("front_hero", (36.0, -56.0, 20.0), (0.0, -4.0, 10.0), 36.0),
        ("facade_closeup", (10.0, -42.0, 11.5), (0.0, -22.0, 10.5), 40.0),
        ("side_view", (-48.0, -30.0, 18.0), (0.0, 0.0, 9.5), 36.0),
        ("rear_aerial", (-42.0, 52.0, 36.0), (0.0, 2.0, 9.0), 34.0),
    ]
    tiles = []
    tmp_dir = os.path.join(ROOT, "design", "landmarks")
    for tag, loc, target, lens in views:
        cam.location = Vector(loc)
        cam.data.lens = lens
        cam.rotation_euler = (Vector(target) - cam.location).to_track_quat("-Z", "Y").to_euler()
        tmp_path = os.path.join(tmp_dir, f"_tmp_rcn_{tag}.png")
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
    print(f"RAP_CONG_NHAN_DONE: meshes={meshes}, tris={tris}, glb={size_kb:.1f} KB")
    print(f"GLTF_BBOX: X=[{min_v.x:.2f}, {max_v.x:.2f}] Y(up)=[{min_v.z:.2f}, {max_v.z:.2f}] Z(front)=[{-max_v.y:.2f}, {-min_v.y:.2f}]")


if __name__ == "__main__":
    scene, col = build_rap_cong_nhan()
    render_preview_sheet(scene, col)
    export_assets(scene, col)
