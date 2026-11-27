"""Build Tượng đài Vua Lý Thái Tổ (Vườn hoa Lý Thái Tổ, Hoàn Kiếm) GLB PBR.

Run headless:
  blender -b --factory-startup --python scripts/build-tuong-dai-ly-thai-to.py

Coordinate convention:
  - 1 unit = 1 metre, Z-up in Blender, footprint centered at (0, 0, 0), Z = 0 ground.
  - -Y in Blender = front (+Z in glTF/Three.js), facing West toward Hoan Kiem Lake.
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
BLEND_OUT = os.path.join(ROOT, "design", "landmarks", "tuong_dai_ly_thai_to.blend")
PREVIEW_OUT = os.path.join(ROOT, "design", "landmarks", "tuong_dai_ly_thai_to_preview.png")
GLB_OUT = os.path.join(ROOT, "apps", "web", "public", "models", "city", "tuong_dai_ly_thai_to.glb")
FONT_PATH = r"C:\Windows\Fonts\arialbd.ttf"

os.makedirs(os.path.dirname(BLEND_OUT), exist_ok=True)
os.makedirs(os.path.dirname(GLB_OUT), exist_ok=True)

# ---------------------------------------------------------------------------
# Procedural PBR texture helpers (Blender 5.3 safe save-before-pack)
# ---------------------------------------------------------------------------

def _noise2d(h, w, scale, seed):
    rng = np.random.default_rng(seed)
    gh = max(2, int(h // scale) + 2)
    gw = max(2, int(w // scale) + 2)
    grid = rng.random((gh, gw), dtype=np.float32)
    ys = np.linspace(0, gh - 2, h, dtype=np.float32)
    xs = np.linspace(0, gw - 2, w, dtype=np.float32)
    yi = np.floor(ys).astype(np.int32)
    xi = np.floor(xs).astype(np.int32)
    fy = (ys - yi)[:, None]
    fx = (xs - xi)[None, :]
    fy = fy * fy * (3 - 2 * fy)
    fx = fx * fx * (3 - 2 * fx)
    v00 = grid[yi[:, None], xi[None, :]]
    v10 = grid[yi[:, None], xi[None, :] + 1]
    v01 = grid[yi[:, None] + 1, xi[None, :]]
    v11 = grid[yi[:, None] + 1, xi[None, :] + 1]
    return (v00 * (1 - fx) + v10 * fx) * (1 - fy) + (v01 * (1 - fx) + v11 * fx) * fy


def fbm(size, seed, octaves=(16, 8, 4)):
    acc = np.zeros((size, size), dtype=np.float32)
    amp = 1.0
    tot = 0.0
    for i, sc in enumerate(octaves):
        acc += _noise2d(size, size, sc, seed + i * 31) * amp
        tot += amp
        amp *= 0.5
    return acc / tot


def pack_image(name, rgba_u8, is_data=False):
    h, w, _ = rgba_u8.shape
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=False, float_buffer=False)
    img.colorspace_settings.name = "Non-Color" if is_data else "sRGB"
    # Blender expects bottom-to-top float array (contiguous)
    arr = np.ascontiguousarray(rgba_u8[::-1, :, :], dtype=np.float32) / 255.0
    img.pixels.foreach_set(arr.ravel())
    tmp = os.path.join(ROOT, "design", "landmarks", f"_tmp_ltt_{name}.png")
    try:
        img.filepath_raw = tmp
        img.file_format = "PNG"
        img.save()
        img.pack()
        img.colorspace_settings.name = "Non-Color" if is_data else "sRGB"
        assert img.packed_file is not None and len(img.packed_file.data) > 100, f"Pack failed for {name}"
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)
    return img


def height_to_normal(h_map, strength=2.0):
    gy, gx = np.gradient(h_map.astype(np.float32))
    nx = -gx * strength
    ny = -gy * strength
    nz = np.ones_like(nx)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    r = np.clip((nx * inv * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    g = np.clip((ny * inv * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    b = np.clip((nz * inv * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    a = np.full_like(r, 255)
    return np.stack([r, g, b, a], axis=-1)


def make_pbr_mat(name, base_rgb, roughness, metallic=0.0, seed=1, size=256,
                 var=0.08, speckle=0.04, normal_str=1.6, tile_grid=0,
                 emissive_rgb=None, emissive_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    bsdf.inputs["Metallic"].default_value = metallic
    if emissive_rgb is not None and emissive_strength > 0:
        bsdf.inputs["Emission Color"].default_value = (*emissive_rgb, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emissive_strength

    if size > 0:
        n1 = fbm(size, seed, (max(4, size // 8), max(2, size // 16), max(2, size // 32)))
        rng = np.random.default_rng(seed + 99)
        sp = rng.random((size, size), dtype=np.float32) - 0.5
        h_map = n1 * 0.8 + (sp + 0.5) * 0.2

        if tile_grid > 0:
            step = size // tile_grid
            mask = np.zeros((size, size), dtype=np.float32)
            for k in range(0, size, step):
                mask[k:k + 2, :] = 1.0
                mask[:, k:k + 2] = 1.0
            h_map = np.clip(h_map - mask * 0.35, 0.0, 1.0)

        albedo = np.zeros((size, size, 4), dtype=np.uint8)
        for c in range(3):
            v = base_rgb[c] + (n1 - 0.5) * var * 2.0 + sp * speckle * 2.0
            if tile_grid > 0:
                v -= mask * 0.06
            albedo[:, :, c] = np.clip(v * 255.0, 0, 255).astype(np.uint8)
        albedo[:, :, 3] = 255

        rough_arr = np.clip((roughness + (n1 - 0.5) * 0.16) * 255.0, 10, 250).astype(np.uint8)
        rough_rgba = np.stack([rough_arr, rough_arr, rough_arr, np.full_like(rough_arr, 255)], axis=-1)
        norm_rgba = height_to_normal(h_map, strength=normal_str)

        img_a = pack_image(f"{name}_albedo", albedo, is_data=False)
        img_r = pack_image(f"{name}_rough", rough_rgba, is_data=True)
        img_n = pack_image(f"{name}_norm", norm_rgba, is_data=True)

        tex_a = nt.nodes.new("ShaderNodeTexImage")
        tex_a.image = img_a
        nt.links.new(tex_a.outputs["Color"], bsdf.inputs["Base Color"])

        tex_r = nt.nodes.new("ShaderNodeTexImage")
        tex_r.image = img_r
        nt.links.new(tex_r.outputs["Color"], bsdf.inputs["Roughness"])

        tex_n = nt.nodes.new("ShaderNodeTexImage")
        tex_n.image = img_n
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = 0.65
        nt.links.new(tex_n.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    else:
        bsdf.inputs["Base Color"].default_value = (*base_rgb, 1.0)
        bsdf.inputs["Roughness"].default_value = roughness

    return mat


# ---------------------------------------------------------------------------
# BMesh geometry builders
# ---------------------------------------------------------------------------

class Collector:
    """Collects geometry per material bucket so final GLB stays <= 10 meshes."""

    def __init__(self, materials):
        self.materials = materials
        self.bms = {k: bmesh.new() for k in materials}

    def bm(self, key):
        return self.bms[key]

    def add_box(self, key, cx, cy, z0, sx, sy, sz, rot_z=0.0, bevel=0.0):
        bm = self.bms[key]
        mat = Matrix.Translation((cx, cy, z0 + sz * 0.5)) @ Matrix.Rotation(rot_z, 4, "Z") @ Matrix.Diagonal((sx, sy, sz, 1.0))
        res = bmesh.ops.create_cube(bm, size=1.0, matrix=mat)
        if bevel > 0.0:
            verts = set(res["verts"])
            edges = [e for e in bm.edges if e.verts[0] in verts and e.verts[1] in verts]
            bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=1, affect="EDGES", clamp_overlap=True)

    def add_cyl(self, key, cx, cy, z0, r_bot, r_top, h, segs=16, rot_z=0.0, smooth=False):
        bm = self.bms[key]
        mat = Matrix.Translation((cx, cy, z0 + h * 0.5)) @ Matrix.Rotation(rot_z, 4, "Z")
        res = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs,
                                    radius1=r_bot, radius2=r_top, depth=h, matrix=mat)
        if smooth:
            vset = set(res["verts"])
            for f in bm.faces:
                if all(v in vset for v in f.verts):
                    f.smooth = True

    def add_sphere(self, key, cx, cy, cz, rx, ry, rz, u=14, v=10, smooth=True):
        bm = self.bms[key]
        mat = Matrix.Translation((cx, cy, cz)) @ Matrix.Diagonal((rx, ry, rz, 1.0))
        res = bmesh.ops.create_uvsphere(bm, u_segments=u, v_segments=v, radius=1.0, matrix=mat)
        if smooth:
            vset = set(res["verts"])
            for f in bm.faces:
                if all(v in vset for v in f.verts):
                    f.smooth = True

    def add_lathe(self, key, cx, cy, profile, segs=24, smooth=True, cap_bottom=True, cap_top=True,
                  fold_fn=None):
        """profile = list of (z, rx, ry) rings."""
        bm = self.bms[key]
        rings = []
        for idx, (z, rx, ry) in enumerate(profile):
            ring = []
            for s in range(segs):
                a = (s / segs) * math.tau
                r_mod = 1.0 + (fold_fn(idx, a, z) if fold_fn else 0.0)
                x = cx + math.cos(a) * rx * r_mod
                y = cy + math.sin(a) * ry * r_mod
                ring.append(bm.verts.new((x, y, z)))
            rings.append(ring)
        for i in range(len(rings) - 1):
            r0, r1 = rings[i], rings[i + 1]
            for s in range(segs):
                s2 = (s + 1) % segs
                f = bm.faces.new((r0[s], r0[s2], r1[s2], r1[s]))
                f.smooth = smooth
        if cap_bottom and len(rings[0]) >= 3:
            f = bm.faces.new(list(reversed(rings[0])))
            f.smooth = False
        if cap_top and len(rings[-1]) >= 3:
            f = bm.faces.new(rings[-1])
            f.smooth = False

    def add_tube(self, key, pts, radii, segs=12, smooth=True, cap_ends=True):
        """Sweep a circular cross-section along 3D polyline pts with per-point radius."""
        bm = self.bms[key]
        rings = []
        n = len(pts)
        for i, p in enumerate(pts):
            p = Vector(p)
            if i == 0:
                t = (Vector(pts[1]) - p).normalized()
            elif i == n - 1:
                t = (p - Vector(pts[i - 1])).normalized()
            else:
                t = (Vector(pts[i + 1]) - Vector(pts[i - 1])).normalized()
            up = Vector((0, 0, 1)) if abs(t.z) < 0.92 else Vector((1, 0, 0))
            side = t.cross(up).normalized()
            binorm = side.cross(t).normalized()
            r = radii[i]
            ring = []
            for s in range(segs):
                a = (s / segs) * math.tau
                pos = p + (side * math.cos(a) + binorm * math.sin(a)) * r
                ring.append(bm.verts.new(pos))
            rings.append(ring)
        for i in range(n - 1):
            r0, r1 = rings[i], rings[i + 1]
            for s in range(segs):
                s2 = (s + 1) % segs
                f = bm.faces.new((r0[s], r0[s2], r1[s2], r1[s]))
                f.smooth = smooth
        if cap_ends:
            bm.faces.new(list(reversed(rings[0]))).smooth = smooth
            bm.faces.new(rings[-1]).smooth = smooth

    def finalize_objects(self):
        objs = []
        for key, bm in self.bms.items():
            if len(bm.verts) == 0:
                bm.free()
                continue
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            # Box-projected UVs for clean PBR mapping without stretching
            uv_layer = bm.loops.layers.uv.verify()
            scale_uv = 0.45 if "granite" in key or "stone" in key else 0.7
            for f in bm.faces:
                n = f.normal
                ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
                for loop in f.loops:
                    co = loop.vert.co
                    if az >= ax and az >= ay:
                        u, v = co.x * scale_uv, co.y * scale_uv
                    elif ax >= ay:
                        u, v = co.y * scale_uv, co.z * scale_uv
                    else:
                        u, v = co.x * scale_uv, co.z * scale_uv
                    loop[uv_layer].uv = (u, v)

            mesh = bpy.data.meshes.new(f"LyThaiTo_{key}")
            bm.to_mesh(mesh)
            bm.free()
            obj = bpy.data.objects.new(f"LyThaiTo_{key}", mesh)
            bpy.context.collection.objects.link(obj)
            obj.data.materials.append(self.materials[key])
            objs.append(obj)
        return objs


# ---------------------------------------------------------------------------
# Monument architecture & sculpture builders
# ---------------------------------------------------------------------------

def build_platform(col):
    # 3 stepped octagonal granite tiers: total height 1.05 m
    tiers = [(7.6, 0.35, 0.0), (6.4, 0.35, 0.35), (5.2, 0.35, 0.70)]
    for r, h, z0 in tiers:
        col.add_cyl("granite_light", 0, 0, z0, r, r - 0.12, h, segs=8, rot_z=math.pi / 8)
        # Subtle chamfered top stone nosing ring
        col.add_cyl("stone_trim", 0, 0, z0 + h - 0.05, r - 0.06, r - 0.08, 0.06, segs=8, rot_z=math.pi / 8)

    # 4 cardinal staircases (+X, -X, +Y, -Y)
    for k in range(4):
        ang = k * math.pi * 0.5
        ca, sa = math.cos(ang), math.sin(ang)
        for step in range(3):
            dist = 7.45 - step * 0.58
            sh = 0.35 * (step + 1)
            cx = sa * dist
            cy = -ca * dist
            col.add_box("granite_light", cx, cy, 0.0, 2.8, 0.62, sh, rot_z=ang, bevel=0.02)
        # Cheek walls flanking stairs
        for side in (-1.52, 1.52):
            dist = 6.75
            cx = sa * dist + ca * side
            cy = -ca * dist + sa * side
            col.add_box("stone_trim", cx, cy, 0.0, 0.26, 2.1, 1.12, rot_z=ang, bevel=0.02)

    # 8 octagonal corner bollards + ceremonial bronze chains on diagonal faces
    bollard_pts = []
    for i in range(8):
        a = (i / 8.0) * math.tau + math.pi / 8.0
        bx, by = math.cos(a) * 6.95, math.sin(a) * 6.95
        bollard_pts.append((bx, by))
        col.add_cyl("stone_trim", bx, by, 0.35, 0.30, 0.25, 0.18, segs=8, rot_z=a)
        col.add_cyl("granite_light", bx, by, 0.53, 0.22, 0.19, 0.78, segs=8, rot_z=a)
        col.add_cyl("stone_trim", bx, by, 1.31, 0.24, 0.20, 0.09, segs=8, rot_z=a)
        col.add_sphere("stone_trim", bx, by, 1.54, 0.17, 0.17, 0.21, u=10, v=8)

    # Low stone perimeter curb & bronze catenary chains on the 4 diagonal sides
    for i in range(8):
        if i % 2 == 0:
            continue  # leave cardinal staircase approaches open
        p0 = Vector((bollard_pts[i][0], bollard_pts[i][1], 1.12))
        p1 = Vector((bollard_pts[(i + 1) % 8][0], bollard_pts[(i + 1) % 8][1], 1.12))
        pts = []
        rads = []
        for t_i in range(9):
            t = t_i / 8.0
            p = p0.lerp(p1, t)
            p.z -= 0.28 * 4.0 * t * (1.0 - t)
            pts.append(p)
            rads.append(0.032)
        col.add_tube("bronze_dark", pts, rads, segs=6, smooth=True)


def build_pedestal(col):
    # Stepped granite lower plinth (Z = 1.05 to 1.75 m)
    col.add_box("stone_trim", 0, 0, 1.05, 4.15, 4.15, 0.35, bevel=0.04)
    col.add_box("granite_dark", 0, 0, 1.40, 3.65, 3.65, 0.35, bevel=0.03)

    # Main dark polished granite shaft (Z = 1.75 to 5.35 m)
    col.add_box("granite_dark", 0, 0, 1.75, 3.15, 3.15, 3.60, bevel=0.04)

    # Corner stone pilasters with subtle vertical fluting
    for sx in (-1.52, 1.52):
        for sy in (-1.52, 1.52):
            col.add_box("stone_trim", sx, sy, 1.75, 0.34, 0.34, 3.60, bevel=0.02)

    # 4 faces of pedestal: front (-Y, k=0) is a clean dark-granite inscription tablet;
    # sides & rear (k=1..3) have bronze bas-relief plaques
    for k in range(4):
        ang = k * math.pi * 0.5
        ca, sa = math.cos(ang), math.sin(ang)
        px, py = sa * 1.60, -ca * 1.60
        col.add_box("bronze_gold", px, py, 2.20, 2.38, 0.12, 2.35, rot_z=ang, bevel=0.02)
        if k == 0:
            # Flat dark polished granite tablet for crisp, high-contrast gold lettering
            col.add_box("granite_dark", px + sa * 0.04, py - ca * 0.04, 2.32, 2.16, 0.09, 2.10, rot_z=ang)
        else:
            col.add_box("bronze_relief", px + sa * 0.05, py - ca * 0.05, 2.32, 2.14, 0.08, 2.10, rot_z=ang)
            for ox in (-0.72, -0.36, 0.0, 0.36, 0.72):
                rx = px + sa * 0.09 + ca * ox
                ry = py - ca * 0.09 + sa * ox
                col.add_box("bronze_gold", rx, ry, 2.52, 0.09, 0.05, 1.68, rot_z=ang)
        # Upper & lower gold cornice bars
        col.add_box("bronze_gold", px + sa * 0.04, py - ca * 0.04, 4.65, 2.55, 0.16, 0.14, rot_z=ang)
        col.add_box("bronze_gold", px + sa * 0.04, py - ca * 0.04, 2.05, 2.55, 0.16, 0.12, rot_z=ang)

    # Upper stepped granite cornice & statue base (Z = 5.35 to 6.25 m)
    col.add_box("stone_trim", 0, 0, 5.35, 3.65, 3.65, 0.30, bevel=0.04)
    col.add_box("granite_dark", 0, 0, 5.65, 3.25, 3.25, 0.32, bevel=0.03)
    col.add_box("bronze_dark", 0, 0, 5.97, 2.65, 2.65, 0.28, bevel=0.03)

    # 4 corner warm uplights on the granite base for night illumination
    for sx in (-2.05, 2.05):
        for sy in (-2.05, 2.05):
            col.add_cyl("bronze_dark", sx, sy, 1.05, 0.16, 0.14, 0.22, segs=10)
            col.add_cyl("uplight_glow", sx, sy, 1.26, 0.11, 0.11, 0.04, segs=10)


def build_cauldrons(col):
    """Two ornate 3-legged Vietnamese bronze incense cauldrons (đỉnh đồng) at X = ±5.0 m."""
    for sx in (-4.95, 4.95):
        z0 = 1.05
        # Circular stone base pad
        col.add_cyl("stone_trim", sx, 0.0, z0, 0.92, 0.85, 0.16, segs=16)
        zb = z0 + 0.16
        # 3 cabriole bronze legs
        for k in range(3):
            a = (k / 3.0) * math.tau + math.pi / 6.0
            p0 = (sx + math.cos(a) * 0.56, math.sin(a) * 0.56, zb + 0.04)
            p1 = (sx + math.cos(a) * 0.62, math.sin(a) * 0.62, zb + 0.38)
            p2 = (sx + math.cos(a) * 0.44, math.sin(a) * 0.44, zb + 0.72)
            col.add_tube("bronze_dark", [p0, p1, p2], [0.11, 0.095, 0.085], segs=8)
            col.add_sphere("bronze_gold", p0[0], p0[1], zb + 0.06, 0.12, 0.12, 0.07, u=8, v=6)

        # Lathe-revolved cauldron belly + neck + flared rim + domed lid
        prof = [
            (zb + 0.58, 0.32, 0.32),
            (zb + 0.72, 0.62, 0.62),
            (zb + 0.98, 0.74, 0.74),
            (zb + 1.26, 0.66, 0.66),
            (zb + 1.42, 0.52, 0.52),
            (zb + 1.54, 0.64, 0.64),
            (zb + 1.62, 0.60, 0.60),
            (zb + 1.88, 0.48, 0.48),
            (zb + 2.08, 0.24, 0.24),
            (zb + 2.18, 0.12, 0.12),
        ]
        col.add_lathe("bronze_dark", sx, 0.0, prof, segs=20, smooth=True)
        # Embossed bronze belly band + lotus lid finial
        col.add_cyl("bronze_gold", sx, 0.0, zb + 0.94, 0.76, 0.76, 0.14, segs=20, smooth=True)
        col.add_sphere("bronze_gold", sx, 0.0, zb + 2.30, 0.16, 0.16, 0.22, u=10, v=8)

        # Twin curved dragon-ear handles along X
        for side in (-1.0, 1.0):
            pts = [
                (sx + side * 0.64, 0.0, zb + 1.15),
                (sx + side * 0.92, 0.0, zb + 1.38),
                (sx + side * 0.88, 0.0, zb + 1.72),
                (sx + side * 0.62, 0.0, zb + 1.60),
            ]
            col.add_tube("bronze_gold", pts, [0.07, 0.075, 0.07, 0.06], segs=8)


def build_king_statue(col):
    """Sculpted monumental bronze statue of King Lý Thái Tổ (Z = 6.25 to 11.75 m)."""
    z0 = 6.25

    # Bronze statue plinth pad
    col.add_cyl("bronze_dark", 0.0, 0.0, z0, 1.12, 1.05, 0.18, segs=20, smooth=True)
    zb = z0 + 0.18  # 6.43 m

    # 1. Flowing imperial dragon robe (Long bào) from hem to shoulders with vertical drapery folds
    robe_profile = [
        (zb + 0.00, 1.02, 0.86),
        (zb + 0.45, 0.96, 0.80),
        (zb + 1.05, 0.88, 0.72),
        (zb + 1.65, 0.80, 0.64),
        (zb + 2.25, 0.72, 0.56),
        (zb + 2.70, 0.66, 0.50),  # waist
        (zb + 3.15, 0.74, 0.54),  # ribcage
        (zb + 3.60, 0.86, 0.56),  # broad regal chest
        (zb + 3.92, 0.78, 0.46),  # upper shoulder mantle
        (zb + 4.10, 0.42, 0.34),  # collar base
    ]

    def robe_folds(idx, angle, z):
        # Deeper pleats on lower skirt, smoother on chest
        weight = max(0.0, 1.0 - idx / 7.5)
        return weight * (0.055 * math.cos(7.0 * angle) + 0.03 * math.sin(11.0 * angle + 0.6))

    col.add_lathe("bronze_statue", 0.0, 0.0, robe_profile, segs=28, smooth=True, fold_fn=robe_folds)

    # Front ceremonial imperial apron panel (tế phục) & jade belt (ngọc đai)
    col.add_box("bronze_gold", 0.0, -0.58, zb + 0.12, 0.62, 0.16, 2.55, bevel=0.04)
    col.add_cyl("bronze_gold", 0.0, 0.0, zb + 2.58, 0.70, 0.69, 0.22, segs=24, smooth=True)
    col.add_box("bronze_gold", 0.0, -0.71, zb + 2.56, 0.34, 0.14, 0.26, bevel=0.03)
    # Shoulder royal mantle / collar rim
    col.add_cyl("bronze_gold", 0.0, 0.0, zb + 3.84, 0.82, 0.52, 0.20, segs=24, smooth=True)

    # 2. Left arm & wide hanging sleeve holding the rolled Chiếu Dời Đô scroll
    left_arm_pts = [
        (0.74, -0.02, zb + 3.72),
        (0.92, -0.18, zb + 3.22),
        (0.76, -0.52, zb + 2.86),
        (0.32, -0.72, zb + 2.94),
    ]
    col.add_tube("bronze_statue", left_arm_pts, [0.28, 0.32, 0.28, 0.18], segs=12)
    # Hanging drapery under left elbow
    col.add_sphere("bronze_statue", 0.78, -0.34, zb + 2.66, 0.26, 0.24, 0.46, u=12, v=8)
    # Rolled Chiếu Dời Đô scroll held diagonally across left chest/waist
    scroll_pts = [
        (0.06, -0.84, zb + 2.74),
        (0.46, -0.80, zb + 3.16),
    ]
    col.add_tube("bronze_gold", scroll_pts, [0.105, 0.105], segs=12)
    for ep in scroll_pts:
        col.add_sphere("bronze_gold", ep[0], ep[1], ep[2], 0.125, 0.125, 0.125, u=10, v=8)

    # 3. Right arm raised forward-outward (-Y) pointing toward Thăng Long / Hồ Gươm
    # Smooth shoulder cap bridging torso & raised arm
    col.add_sphere("bronze_statue", -0.76, -0.04, zb + 3.68, 0.34, 0.32, 0.32, u=12, v=8)
    col.add_sphere("bronze_statue", 0.74, -0.04, zb + 3.68, 0.34, 0.32, 0.32, u=12, v=8)
    right_arm_pts = [
        (-0.74, -0.02, zb + 3.72),
        (-0.98, -0.26, zb + 3.45),
        (-0.96, -0.78, zb + 3.68),
        (-0.82, -1.28, zb + 3.92),
    ]
    col.add_tube("bronze_statue", right_arm_pts, [0.28, 0.30, 0.23, 0.13], segs=12)
    # Flowing draped sleeve hanging beneath right forearm
    col.add_sphere("bronze_statue", -0.94, -0.52, zb + 3.18, 0.22, 0.36, 0.48, u=12, v=8)
    # Pointing hand
    col.add_sphere("bronze_statue", -0.79, -1.38, zb + 3.96, 0.11, 0.16, 0.10, u=10, v=8)

    # 4. Neck, sculpted royal head, flowing beard & Bình Thiên crown
    col.add_cyl("bronze_statue", 0.0, -0.04, zb + 4.02, 0.24, 0.21, 0.30, segs=14, smooth=True)
    head_z = zb + 4.56
    # Head cranium & jaw
    col.add_sphere("bronze_statue", 0.0, -0.06, head_z, 0.30, 0.33, 0.38, u=16, v=12)
    # Nose bridge & brow
    col.add_box("bronze_statue", 0.0, -0.36, head_z - 0.06, 0.09, 0.12, 0.16, bevel=0.02)
    col.add_box("bronze_statue", 0.0, -0.33, head_z + 0.08, 0.34, 0.10, 0.08, bevel=0.02)
    # Ears
    for sx in (-0.30, 0.30):
        col.add_sphere("bronze_statue", sx, -0.04, head_z - 0.02, 0.06, 0.08, 0.13, u=8, v=6)
    # Long flowing imperial beard draping onto chest
    beard_pts = [
        (0.0, -0.32, head_z - 0.22),
        (0.0, -0.44, head_z - 0.50),
        (0.0, -0.50, head_z - 0.80),
    ]
    col.add_tube("bronze_statue", beard_pts, [0.16, 0.13, 0.06], segs=10)

    # Imperial Bình Thiên Crown (Mũ Bình Thiên)
    crown_z = head_z + 0.24
    col.add_cyl("bronze_gold", 0.0, -0.05, crown_z, 0.34, 0.32, 0.20, segs=18, smooth=True)
    col.add_cyl("bronze_statue", 0.0, -0.05, crown_z + 0.18, 0.28, 0.24, 0.18, segs=16, smooth=True)
    # Flat rectangular ceremonial mortarboard canopy on top of crown
    col.add_box("bronze_gold", 0.0, -0.08, crown_z + 0.34, 0.68, 0.96, 0.07, bevel=0.02)
    # Front & rear royal bead fringe pendants
    for bx in (-0.24, -0.12, 0.0, 0.12, 0.24):
        col.add_cyl("bronze_gold", bx, -0.53, crown_z + 0.10, 0.016, 0.016, 0.24, segs=6)
        col.add_cyl("bronze_gold", bx, 0.37, crown_z + 0.14, 0.016, 0.016, 0.20, segs=6)


def add_inscription_text(mat_gold):
    """3D extruded Vietnamese gold lettering centered on front (-Y) granite tablet."""
    objs = []
    if not os.path.exists(FONT_PATH):
        return objs
    font = bpy.data.fonts.load(FONT_PATH)
    lines = [
        ("VUA", 0.28, 3.92),
        ("LÝ THÁI TỔ", 0.34, 3.40),
        ("974 - 1028", 0.25, 2.86),
    ]
    for text_str, size, z_pos in lines:
        curve = bpy.data.curves.new(name=f"Txt_{text_str}", type="FONT")
        curve.body = text_str
        curve.font = font
        curve.size = size
        curve.space_character = 1.06
        curve.align_x = "CENTER"
        curve.align_y = "CENTER"
        curve.extrude = 0.022
        curve.bevel_depth = 0.003
        curve.resolution_u = 4
        obj = bpy.data.objects.new(f"Txt_{text_str}", curve)
        bpy.context.collection.objects.link(obj)
        # Flush against front (-Y) dark granite tablet surface at Y = -1.685 m
        obj.location = (0.0, -1.70, z_pos)
        obj.rotation_euler = (math.pi * 0.5, 0.0, 0.0)
        bpy.context.view_layer.objects.active = obj
        obj.select_set(True)
        bpy.ops.object.convert(target="MESH")
        obj.select_set(False)
        obj.data.materials.clear()
        obj.data.materials.append(mat_gold)
        objs.append(obj)
    return objs


def join_into(target, extras):
    if not extras:
        return target
    bpy.ops.object.select_all(action="DESELECT")
    target.select_set(True)
    for e in extras:
        e.select_set(True)
    bpy.context.view_layer.objects.active = target
    bpy.ops.object.join()
    bpy.ops.object.select_all(action="DESELECT")
    return target


# ---------------------------------------------------------------------------
# Preview rendering (4-angle 2x2 grid with Blender 5.3 EEVEE)
# ---------------------------------------------------------------------------

def render_preview(out_path):
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 960
    scene.render.resolution_y = 720
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"

    world = bpy.data.worlds.new("PreviewWorld")
    scene.world = world
    nt = world.node_tree
    nt.nodes.clear()
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Color"].default_value = (0.56, 0.65, 0.76, 1.0)
    bg.inputs["Strength"].default_value = 0.85
    out = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    # Key sun + soft fill (balanced daylight exposure)
    sun_data = bpy.data.lights.new("KeySun", type="SUN")
    sun_data.energy = 2.8
    sun_data.color = (1.0, 0.96, 0.90)
    sun = bpy.data.objects.new("KeySun", sun_data)
    scene.collection.objects.link(sun)
    sun.rotation_euler = (math.radians(48), math.radians(15), math.radians(-35))

    fill_data = bpy.data.lights.new("SkyFill", type="AREA")
    fill_data.energy = 380.0
    fill_data.size = 18.0
    fill_data.color = (0.84, 0.91, 1.0)
    fill = bpy.data.objects.new("SkyFill", fill_data)
    scene.collection.objects.link(fill)
    fill.location = (-16.0, -14.0, 14.0)
    fill.rotation_euler = (math.radians(55), 0, math.radians(-45))

    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_data.lens = 42.0
    cam = bpy.data.objects.new("PreviewCam", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam

    views = [
        # (cam_pos, target)
        ((16.0, -18.0, 9.8), (0.0, 0.0, 5.4)),     # Front-right 3/4
        ((2.2, -13.5, 8.2), (0.0, -0.2, 7.6)),     # Front close-up statue + pedestal
        ((-16.0, -17.0, 9.2), (0.0, 0.0, 5.4)),    # Front-left 3/4
        ((15.5, 19.0, 15.0), (0.0, 0.0, 5.6)),     # Rear-top 3/4 (full crown visible)
    ]

    imgs = []
    tmp_files = []
    for idx, (pos, tgt) in enumerate(views):
        cam.location = pos
        direction = Vector(tgt) - Vector(pos)
        cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        fd, tmp = tempfile.mkstemp(suffix=".png", prefix=f"lythaito_v{idx}_")
        os.close(fd)
        tmp_files.append(tmp)
        scene.render.filepath = tmp
        bpy.ops.render.render(write_still=True)
        im = bpy.data.images.load(tmp)
        w, h = im.size
        buf = np.empty(w * h * 4, dtype=np.float32)
        im.pixels.foreach_get(buf)
        imgs.append(buf.reshape((h, w, 4)))
        bpy.data.images.remove(im)

    # Compose 2x2 grid (top row: 0, 1; bottom row: 2, 3)
    top = np.concatenate([imgs[0], imgs[1]], axis=1)
    bot = np.concatenate([imgs[2], imgs[3]], axis=1)
    grid = np.concatenate([bot, top], axis=0)  # Blender image origin is bottom-left
    gh, gw, _ = grid.shape
    out_img = bpy.data.images.new("GridPreview", width=gw, height=gh, alpha=True)
    out_img.pixels.foreach_set(grid.ravel())
    out_img.filepath_raw = out_path
    out_img.file_format = "PNG"
    out_img.save()
    bpy.data.images.remove(out_img)

    for f in tmp_files:
        if os.path.exists(f):
            os.remove(f)
    # Remove preview lights & camera so GLB only contains monument geometry
    for o in (sun, fill, cam):
        bpy.data.objects.remove(o, do_unlink=True)


# ---------------------------------------------------------------------------
# Main build pipeline
# ---------------------------------------------------------------------------

def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)

    materials = {
        "granite_light": make_pbr_mat("GraniteLight", (0.64, 0.62, 0.58), 0.72, 0.0, seed=11, size=256, var=0.07, tile_grid=4),
        "stone_trim":    make_pbr_mat("StoneTrim",    (0.55, 0.53, 0.49), 0.68, 0.0, seed=22, size=256, var=0.06),
        "granite_dark":  make_pbr_mat("GraniteDark",  (0.24, 0.23, 0.22), 0.36, 0.05, seed=33, size=256, var=0.05, speckle=0.04),
        "bronze_statue": make_pbr_mat("BronzeStatue", (0.24, 0.28, 0.22), 0.38, 0.82, seed=44, size=512, var=0.08, speckle=0.03, normal_str=1.2),
        "bronze_dark":   make_pbr_mat("BronzeDark",   (0.18, 0.20, 0.16), 0.42, 0.80, seed=55, size=256, var=0.06),
        "bronze_relief": make_pbr_mat("BronzeRelief", (0.32, 0.28, 0.20), 0.40, 0.78, seed=66, size=256, var=0.07, normal_str=2.2),
        "bronze_gold":   make_pbr_mat("BronzeGold",   (0.72, 0.56, 0.24), 0.28, 0.90, seed=77, size=256, var=0.05),
        "uplight_glow":  make_pbr_mat("UplightGlow",  (1.0, 0.88, 0.62), 0.2, 0.0, size=0, emissive_rgb=(1.0, 0.84, 0.52), emissive_strength=1.4),
    }

    col = Collector(materials)
    build_platform(col)
    build_pedestal(col)
    build_cauldrons(col)
    build_king_statue(col)

    objs = col.finalize_objects()
    gold_obj = next(o for o in objs if o.name.endswith("_bronze_gold"))
    txt_objs = add_inscription_text(materials["bronze_gold"])
    join_into(gold_obj, txt_objs)

    # Save .blend source without creating .blend1 backup
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)

    # Render 4-angle preview
    render_preview(PREVIEW_OUT)

    # Export compressed Meshopt + WebP GLB
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=GLB_OUT,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_image_format="WEBP",
        export_image_quality=78,
        export_meshopt_compression_enable=True,
        export_draco_mesh_compression_enable=False,
    )

    # Print exact stats
    total_tris = sum(len(o.data.loop_triangles) for o in bpy.data.objects if o.type == "MESH" and (o.data.calc_loop_triangles() or True))
    mesh_count = sum(1 for o in bpy.data.objects if o.type == "MESH")
    raw = open(GLB_OUT, "rb").read()
    gz = len(gzip.compress(raw, compresslevel=6))
    print(f"DONE tuong_dai_ly_thai_to: meshes={mesh_count} tris={total_tris} disk={len(raw)/1024:.1f}KB gz={gz/1024:.1f}KB")


if __name__ == "__main__":
    main()
