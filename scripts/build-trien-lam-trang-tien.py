# Dựng Trung tâm Thông tin Triển lãm 45 Tràng Tiền trong Blender 5.3 — kiến trúc tân cổ điển hàng cột lớn mặt phố Tràng Tiền.
# Xuất: design/landmarks/trien_lam_trang_tien.blend, design/landmarks/trien_lam_trang_tien_preview.png, apps/web/public/models/city/trien_lam_trang_tien.glb.
# Chạy: blender -b --factory-startup --python scripts/build-trien-lam-trang-tien.py
import bpy
import bmesh
import math
import os
import numpy as np
from mathutils import Vector, Matrix

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BLEND_OUT = os.path.join(ROOT, "design", "landmarks", "trien_lam_trang_tien.blend")
PREVIEW_OUT = os.path.join(ROOT, "design", "landmarks", "trien_lam_trang_tien_preview.png")
GLB_OUT = os.path.join(ROOT, "apps", "web", "public", "models", "city", "trien_lam_trang_tien.glb")
FONT_BOLD = r"C:\Windows\Fonts\arialbd.ttf"

# Khớp EXTRA_LANDMARKS (trien_lam_trang_tien: x=278.6, y=289.3, rotY=-1.7, sign dz=24.5): W=52m, D=46m, -Y là mặt tiền (+Z glTF)
W = 52.0
D = 46.0
Y_FRONT = -D * 0.5  # -23.0
H_PLINTH = 0.85
H_PORTICO = 7.15
H_FRIEZE = 8.55
H_MAIN = 15.85
H_PARAPET = 16.95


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
    tmp_png = os.path.join(ROOT, "design", "landmarks", f"_tmp_tl_{name}.png")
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
    """Bộ vật liệu PBR Nhà Triển lãm 45 Tràng Tiền: đá kem tân cổ điển, phào kem đậm, granite, kính sảnh & giếng trời, đồng vàng."""
    S = 512
    mats: dict[str, bpy.types.Material] = {}

    # 1. Đá vôi kem sáng cổ điển (tường & hàng cột)
    nw = fbm(S, [(4, 0.45), (16, 0.35), (48, 0.20)], seed=13)
    seam = np.zeros((S, S), dtype=np.float32)
    for r_idx, r in enumerate(range(0, S, 64)):
        seam[r : r + 2, :] = 1.0
        off = 64 if r_idx % 2 else 0
        for c in range(off, S, 128):
            seam[r : r + 64, c : c + 2] = 0.8
    wv = np.clip(0.82 + (nw - 0.5) * 0.13 - seam * 0.09, 0.56, 0.93)
    mats["limestone"] = build_pbr_material(
        "TL_Limestone",
        albedo_rgb=np.stack([wv * 0.97, wv * 0.91, wv * 0.77], axis=-1),
        rough_arr=np.clip(0.76 + (nw[::2, ::2] - 0.5) * 0.14, 0.60, 0.94),
        normal_rgb=height_to_normal(np.clip(nw[::2, ::2] - seam[::2, ::2] * 0.38, 0, 1), 1.6),
        normal_strength=0.40,
    )

    # 2. Phào chỉ & dải phù điêu kem vàng đậm hơn tường
    nt = fbm(S, [(6, 0.5), (24, 0.5)], seed=31)
    tv = np.clip(0.77 + (nt - 0.5) * 0.12, 0.58, 0.90)
    mats["trim"] = build_pbr_material(
        "TL_StoneTrim",
        albedo_rgb=np.stack([tv * 0.97, tv * 0.90, tv * 0.74], axis=-1)[::2, ::2],
        rough_arr=np.clip(0.72 + (nt[::2, ::2] - 0.5) * 0.14, 0.56, 0.90),
        normal_rgb=height_to_normal(nt[::2, ::2], 1.4),
        normal_strength=0.38,
    )

    # 3. Đá granite chân đế & bậc thềm
    ng = fbm(S, [(8, 0.35), (32, 0.35), (128, 0.30)], seed=53)
    gv = np.clip(0.35 + (ng - 0.5) * 0.14, 0.20, 0.52)
    mats["granite"] = build_pbr_material(
        "TL_Granite",
        albedo_rgb=np.stack([gv * 1.02, gv * 1.00, gv * 0.95], axis=-1)[::2, ::2],
        rough_arr=np.clip(0.55 + (ng[::2, ::2] - 0.5) * 0.16, 0.40, 0.76),
        normal_rgb=height_to_normal(ng[::2, ::2], 1.4),
        normal_strength=0.35,
    )

    # 4. Sàn mái bê tông xám
    nr = fbm(S, [(4, 0.45), (16, 0.35), (64, 0.20)], seed=71)
    rv = np.clip(0.38 + (nr - 0.5) * 0.16, 0.22, 0.56)
    mats["roof"] = build_pbr_material(
        "TL_RoofConcrete",
        albedo_rgb=np.stack([rv, rv * 0.98, rv * 0.94], axis=-1)[::2, ::2],
        roughness=0.86,
        normal_rgb=height_to_normal(nr[::2, ::2], 1.5),
        normal_strength=0.35,
    )

    # 5. Kính sảnh triển lãm tầng trệt (sáng ấm ánh đèn phòng tranh bên trong)
    S2 = 256
    gn = fbm(S2, [(4, 0.5), (16, 0.5)], seed=89)
    yy = np.linspace(0, 1, S2, dtype=np.float32)[:, None]
    lobby_rgb = np.stack(
        [
            np.clip(0.28 + gn * 0.10 + (1.0 - yy) * 0.10, 0.14, 0.55),
            np.clip(0.25 + gn * 0.08 + (1.0 - yy) * 0.08, 0.12, 0.48),
            np.clip(0.19 + gn * 0.06 + (1.0 - yy) * 0.05, 0.09, 0.36),
        ],
        axis=-1,
    )
    mats["glass_lobby"] = build_pbr_material(
        "TL_GlassLobby",
        albedo_rgb=lobby_rgb,
        metallic=0.14,
        roughness=0.09,
        emission_color=(0.98, 0.84, 0.56),
        emission_strength=0.42,
    )

    # 6. Kính cửa sổ tầng trên & mái kính giếng trời
    up_rgb = np.stack(
        [
            np.clip(0.12 + gn * 0.06 + (1.0 - yy) * 0.05, 0.06, 0.26),
            np.clip(0.17 + gn * 0.07 + (1.0 - yy) * 0.06, 0.08, 0.34),
            np.clip(0.21 + gn * 0.07 + (1.0 - yy) * 0.06, 0.10, 0.38),
        ],
        axis=-1,
    )
    mats["glass_upper"] = build_pbr_material(
        "TL_GlassUpper",
        albedo_rgb=up_rgb,
        metallic=0.20,
        roughness=0.10,
        emission_color=(0.55, 0.48, 0.34),
        emission_strength=0.16,
    )

    # 7. Đồng tối (khung cửa sổ, khung giếng trời, chữ nổi chính)
    mats["bronze"] = build_pbr_material("TL_Bronze", base_color=(0.14, 0.11, 0.09), metallic=0.80, roughness=0.34)

    # 8. Đồng vàng sáng (chữ nổi, tay nắm cửa, viền bảng triển lãm)
    mats["gold"] = build_pbr_material(
        "TL_GoldAccent",
        base_color=(0.86, 0.66, 0.22),
        metallic=0.90,
        roughness=0.25,
        emission_color=(0.95, 0.74, 0.24),
        emission_strength=0.15,
    )

    # 9. Pano áp phích triển lãm nghệ thuật (đỏ son & vàng ấm dọc sảnh)
    mats["poster"] = build_pbr_material(
        "TL_ExhibitionBanner",
        base_color=(0.62, 0.16, 0.14),
        roughness=0.45,
        emission_color=(0.75, 0.24, 0.18),
        emission_strength=0.22,
    )
    return mats


class MeshBucket:
    def __init__(self, name: str, material: bpy.types.Material, uv_scale: float = 0.20):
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

    def add_extruded_poly(self, pts_xz: list[tuple[float, float]], depth_y: float, cx: float, cy: float, z0: float):
        half = depth_y * 0.5
        f_vs = [self.bm.verts.new((cx + px, cy - half, z0 + pz)) for px, pz in pts_xz]
        b_vs = [self.bm.verts.new((cx + px, cy + half, z0 + pz)) for px, pz in pts_xz]
        self.bm.faces.new(f_vs)
        self.bm.faces.new(list(reversed(b_vs)))
        n = len(pts_xz)
        for i in range(n):
            j = (i + 1) % n
            self.bm.faces.new((f_vs[i], f_vs[j], b_vs[j], b_vs[i]))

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
    curve.space_character = 1.05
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


def build_trien_lam():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    col = bpy.data.collections.new("TrienLam45TrangTien")
    scene.collection.children.link(col)

    mats = create_materials()
    font_bold = bpy.data.fonts.load(FONT_BOLD)

    B = {
        "limestone": MeshBucket("TL_Limestone", mats["limestone"], uv_scale=0.18),
        "trim": MeshBucket("TL_Trim", mats["trim"], uv_scale=0.22),
        "granite": MeshBucket("TL_Granite", mats["granite"], uv_scale=0.35),
        "roof": MeshBucket("TL_Roof", mats["roof"], uv_scale=0.15),
        "glass_lobby": MeshBucket("TL_GlassLobby", mats["glass_lobby"], uv_scale=0.25),
        "glass_upper": MeshBucket("TL_GlassUpper", mats["glass_upper"], uv_scale=0.28),
        "bronze": MeshBucket("TL_Bronze", mats["bronze"], uv_scale=0.5),
        "gold": MeshBucket("TL_Gold", mats["gold"], uv_scale=0.5),
        "poster": MeshBucket("TL_Poster", mats["poster"], uv_scale=0.4),
    }

    # ── 1. ĐẾ GRANITE & 4 BẬC THỀM MẶT PHỐ TRÀNG TIỀN (-Y) ───────────────────
    B["granite"].add_box(0.0, 0.0, 0.0, W + 0.3, D + 0.3, H_PLINTH, bevel=0.03)
    # Bậc thềm rộng mặt trước gọn trong Y >= -23.75 (chừa khoảng thoáng tới biển ở -24.5)
    for i in range(3):
        B["granite"].add_box(0.0, Y_FRONT - 0.15 - i * 0.25, 0.0, W - 0.6 - i * 0.4, 0.30, H_PLINTH * (3 - i) / 3.0, bevel=0.02)

    # ── 2. TẦNG TRỆT: HÀNG 16 CỘT CỔ ĐIỂN CAO + SẢNH KÍNH LÙI SÂU ─────────────
    # Chỉ tầng trệt lùi sâu 2.8m tạo hành lang cột; 2 tầng trưng bày phía trên vươn đủ chiều sâu D=46m
    B["limestone"].add_box(0.0, 1.5, H_PLINTH, W - 0.4, D - 3.2, H_PORTICO - H_PLINTH, bevel=0.04)
    B["limestone"].add_box(0.0, 0.0, H_PORTICO, W - 0.4, D - 0.4, H_MAIN - H_PORTICO, bevel=0.04)

    # Mặt tiền kính sảnh triển lãm lùi tại Y = -20.25 (đứng trước lõi tầng trệt tại -20.1)
    lobby_y = Y_FRONT + 2.75
    B["glass_lobby"].add_box(0.0, lobby_y, H_PLINTH + 0.05, W - 2.6, 0.16, H_PORTICO - H_PLINTH - 0.25)
    B["bronze"].add_box(0.0, lobby_y - 0.08, H_PLINTH + 3.6, W - 2.6, 0.16, 0.12)
    B["bronze"].add_box(0.0, lobby_y - 0.08, H_PORTICO - 0.22, W - 2.6, 0.18, 0.16)
    for mx in np.linspace(-W * 0.5 + 1.4, W * 0.5 - 1.4, 17):
        B["bronze"].add_box(float(mx), lobby_y - 0.08, H_PLINTH, 0.12, 0.18, H_PORTICO - H_PLINTH - 0.15)
    # 3 cặp cửa kính vào sảnh chính có tay nắm vàng
    for bx in (-6.4, 0.0, 6.4):
        for s in (-0.22, 0.22):
            B["gold"].add_cyl(bx + s, lobby_y - 0.20, H_PLINTH + 1.15, 0.024, 0.024, 0.72, segs=8)

    # 4 pano áp phích triển lãm khung vàng đỏ dọc mặt tiền ngoài cánh
    for px in (-21.0, -14.5, 14.5, 21.0):
        B["gold"].add_box(px, lobby_y - 0.16, H_PLINTH + 0.85, 2.3, 0.12, 3.4, bevel=0.02)
        B["poster"].add_box(px, lobby_y - 0.20, H_PLINTH + 0.98, 2.05, 0.08, 3.12)

    # Hàng 16 cột cổ điển cao dọc mặt tiền (-Y)
    col_xs = np.linspace(-W * 0.5 + 1.1, W * 0.5 - 1.1, 16)
    col_y = Y_FRONT + 0.85
    for cx in col_xs:
        cx = float(cx)
        B["trim"].add_box(cx, col_y, H_PLINTH, 1.05, 1.05, 0.36, bevel=0.03)
        B["trim"].add_cyl(cx, col_y, H_PLINTH + 0.36, 0.44, 0.38, 0.18, segs=16)
        B["limestone"].add_cyl(cx, col_y, H_PLINTH + 0.54, 0.38, 0.34, H_PORTICO - H_PLINTH - 1.08, segs=16)
        B["trim"].add_cyl(cx, col_y, H_PORTICO - 0.54, 0.34, 0.48, 0.24, segs=16)
        B["trim"].add_box(cx, col_y, H_PORTICO - 0.30, 1.08, 1.08, 0.30, bevel=0.03)

    # ── 3. DẢI PHÙ ĐIÊU CỔ ĐIỂN & BIỂN CHỮ NỔI 3D (Z = 7.15 .. 8.55m) ─────────
    B["limestone"].add_box(0.0, Y_FRONT + 1.5, H_PORTICO, W + 0.3, 3.1, H_FRIEZE - H_PORTICO, bevel=0.04)
    B["trim"].add_box(0.0, Y_FRONT - 0.08, H_PORTICO, W + 0.55, 0.42, 0.24, bevel=0.03)
    B["trim"].add_box(0.0, Y_FRONT - 0.12, H_FRIEZE - 0.24, W + 0.70, 0.56, 0.30, bevel=0.03)
    # Ô phù điêu chìm dọc 2 bên bảng tên chính
    for rx in np.linspace(-W * 0.5 + 1.8, W * 0.5 - 1.8, 22):
        if abs(rx) < 13.8:
            continue
        B["trim"].add_box(float(rx), Y_FRONT - 0.04, H_PORTICO + 0.34, 1.65, 0.14, 0.72, bevel=0.02)
    # Nền bảng tên trung tâm + chữ nổi 3D đồng vàng
    B["trim"].add_box(0.0, Y_FRONT - 0.05, H_PORTICO + 0.24, 26.2, 0.16, 0.94, bevel=0.02)
    t1 = add_3d_text("TL_Sign_Main", "TRUNG TÂM THÔNG TIN TRIỂN LÃM HÀ NỘI", 0.74, 0.04, (0.0, Y_FRONT - 0.16, H_PORTICO + 0.84), mats["bronze"], font_bold, col)
    t2 = add_3d_text("TL_Sign_Sub", "45 TRÀNG TIỀN", 0.42, 0.03, (0.0, Y_FRONT - 0.15, H_PORTICO + 0.36), mats["bronze"], font_bold, col)

    # ── 4. HAI TẦNG PHÒNG TRƯNG BÀY PHÍA TRÊN (Z = 8.55 .. 16.95m) ─────────────
    # Gờ tầng & phào mái chạy đủ 4 mặt
    B["trim"].add_box(0.0, 0.0, 12.15, W + 0.45, D + 0.45, 0.28, bevel=0.03)
    B["trim"].add_box(0.0, 0.0, H_MAIN - 0.35, W + 0.95, D + 0.95, 0.48, bevel=0.04)
    # Tường lan can mái (parapet) & mũ parapet
    B["limestone"].add_box(0.0, Y_FRONT + 0.35, H_MAIN, W + 0.2, 0.65, H_PARAPET - H_MAIN, bevel=0.03)
    B["limestone"].add_box(0.0, D * 0.5 - 0.35, H_MAIN, W + 0.2, 0.65, H_PARAPET - H_MAIN, bevel=0.03)
    for side in (-1, 1):
        B["limestone"].add_box(side * (W * 0.5 - 0.35), 0.0, H_MAIN, 0.65, D, H_PARAPET - H_MAIN, bevel=0.03)
    B["trim"].add_box(0.0, Y_FRONT + 0.35, H_PARAPET - 0.14, W + 0.5, 0.82, 0.18, bevel=0.02)
    B["trim"].add_box(0.0, D * 0.5 - 0.35, H_PARAPET - 0.14, W + 0.5, 0.82, 0.18, bevel=0.02)
    for side in (-1, 1):
        B["trim"].add_box(side * (W * 0.5 - 0.35), 0.0, H_PARAPET - 0.14, 0.82, D + 0.3, 0.18, bevel=0.02)

    # Mặt tiền tầng 2 & 3: 15 ô cửa sổ cao + trụ áp tường cổ điển
    win_xs = np.linspace(-W * 0.5 + 2.6, W * 0.5 - 2.6, 15)
    for wy in (9.05, 12.65):
        for wx in win_xs:
            wx = float(wx)
            fy = Y_FRONT + 0.12
            B["glass_upper"].add_box(wx, fy, wy, 1.85, 0.12, 2.55)
            B["trim"].add_box(wx, fy - 0.06, wy - 0.14, 2.25, 0.28, 0.14, bevel=0.02)
            B["trim"].add_box(wx, fy - 0.06, wy + 2.55, 2.25, 0.28, 0.18, bevel=0.02)
            for s in (-1, 1):
                B["bronze"].add_box(wx + s * 0.90, fy - 0.04, wy, 0.08, 0.12, 2.55)
            B["bronze"].add_box(wx, fy - 0.04, wy, 0.07, 0.12, 2.55)
            B["bronze"].add_box(wx, fy - 0.04, wy + 1.55, 1.85, 0.12, 0.07)
    for px in np.linspace(-W * 0.5 + 0.9, W * 0.5 - 0.9, 16):
        B["trim"].add_box(float(px), Y_FRONT + 0.04, H_FRIEZE, 0.52, 0.32, H_MAIN - H_FRIEZE - 0.35, bevel=0.02)

    # Hai mặt hồi (±X) & mặt sau (+Y): cửa sổ nhịp đều 3 tầng + trụ áp tường
    side_ys = np.linspace(Y_FRONT + 4.8, D * 0.5 - 3.0, 12)
    for side in (-1, 1):
        gx = side * (W * 0.5 - 0.18)
        for wy in (2.2, 9.05, 12.65):
            wh = 3.6 if wy < 5 else 2.55
            for sy in side_ys:
                sy = float(sy)
                B["glass_upper"].add_box(gx, sy, wy, 0.12, 1.85, wh)
                B["trim"].add_box(gx + side * 0.06, sy, wy - 0.14, 0.26, 2.20, 0.14, bevel=0.02)
                B["trim"].add_box(gx + side * 0.06, sy, wy + wh, 0.26, 2.20, 0.16, bevel=0.02)
                B["bronze"].add_box(gx + side * 0.04, sy, wy, 0.10, 0.07, wh)
    for rx in np.linspace(-W * 0.5 + 3.2, W * 0.5 - 3.2, 13):
        for wy in (2.2, 9.05, 12.65):
            wh = 3.4 if wy < 5 else 2.45
            B["glass_upper"].add_box(float(rx), D * 0.5 - 0.12, wy, 1.85, 0.16, wh)
            B["trim"].add_box(float(rx), D * 0.5 - 0.04, wy + wh, 2.15, 0.28, 0.16, bevel=0.02)
            B["trim"].add_box(float(rx), D * 0.5 - 0.04, wy - 0.14, 2.15, 0.28, 0.14, bevel=0.02)

    # ── 5. SÀN MÁI & MÁI KÍNH GIẾNG TRỜI TRUNG TÂM (Z = 15.85 .. 18.45m) ──────
    roof_z = H_MAIN + 0.08
    B["roof"].add_box(0.0, 0.0, H_MAIN - 0.10, W - 0.8, D - 0.8, 0.20)
    # Giếng trời mái kính lớn trung tâm phòng triển lãm
    B["trim"].add_box(0.0, 1.5, roof_z, 24.0, 18.0, 0.85, bevel=0.03)
    B["glass_upper"].add_extruded_poly([(-11.6, 0.0), (11.6, 0.0), (0.0, 2.1)], 17.4, 0.0, 1.5, roof_z + 0.85)
    for sx in np.linspace(-11.4, 11.4, 9):
        B["bronze"].add_box(float(sx), 1.5, roof_z + 0.82, 0.14, 17.6, 0.14)
    B["bronze"].add_box(0.0, 1.5, roof_z + 2.88, 0.24, 17.7, 0.20)
    # 2 cụm máy lạnh kỹ thuật trên mái sau
    for hx in (-16.5, 16.5):
        B["trim"].add_box(hx, 15.5, roof_z, 5.2, 3.2, 1.65, bevel=0.03)

    for bucket in B.values():
        bucket.finalize(col)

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
        ("front_hero", (44.0, -64.0, 22.0), (0.0, -4.0, 8.5), 35.0),
        ("portico_closeup", (12.0, -44.0, 8.0), (0.0, -23.0, 6.8), 44.0),
        ("side_view", (-56.0, -34.0, 18.0), (0.0, 0.0, 8.5), 36.0),
        ("rear_aerial", (-46.0, 56.0, 38.0), (0.0, 0.0, 8.0), 34.0),
    ]
    tiles = []
    tmp_dir = os.path.join(ROOT, "design", "landmarks")
    for tag, loc, target, lens in views:
        cam.location = Vector(loc)
        cam.data.lens = lens
        cam.rotation_euler = (Vector(target) - cam.location).to_track_quat("-Z", "Y").to_euler()
        tmp_path = os.path.join(tmp_dir, f"_tmp_tl_{tag}.png")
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
    print(f"TRIEN_LAM_DONE: meshes={meshes}, tris={tris}, glb={size_kb:.1f} KB")
    print(f"GLTF_BBOX: X=[{min_v.x:.2f}, {max_v.x:.2f}] Y(up)=[{min_v.z:.2f}, {max_v.z:.2f}] Z(front)=[{-max_v.y:.2f}, {-min_v.y:.2f}]")


if __name__ == "__main__":
    scene, col = build_trien_lam()
    render_preview_sheet(scene, col)
    export_assets(scene, col)
