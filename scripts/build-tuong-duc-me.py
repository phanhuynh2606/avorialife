"""Build Tượng Đức Mẹ (sân Nhà Thờ Lớn Hà Nội, 40 Nhà Chung) GLB PBR.

Run headless:
  blender -b --factory-startup --python scripts/build-tuong-duc-me.py

Coordinate convention:
  - 1 unit = 1 metre, Z-up in Blender, footprint centered at (0, 0, 0), Z = 0 ground.
  - -Y in Blender = front (+Z in glTF/Three.js).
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
BLEND_OUT = os.path.join(ROOT, "design", "landmarks", "tuong_duc_me.blend")
PREVIEW_OUT = os.path.join(ROOT, "design", "landmarks", "tuong_duc_me_preview.png")
GLB_OUT = os.path.join(ROOT, "apps", "web", "public", "models", "city", "tuong_duc_me.glb")

os.makedirs(os.path.dirname(BLEND_OUT), exist_ok=True)
os.makedirs(os.path.dirname(GLB_OUT), exist_ok=True)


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
    arr = np.ascontiguousarray(rgba_u8[::-1, :, :], dtype=np.float32) / 255.0
    img.pixels.foreach_set(arr.ravel())
    tmp = os.path.join(ROOT, "design", "landmarks", f"_tmp_tdm_{name}.png")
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
                 var=0.06, speckle=0.03, normal_str=1.5,
                 emissive_rgb=None, emissive_strength=0.0):
    mat = bpy.data.materials.new(name=name)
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
        rng = np.random.default_rng(seed + 71)
        sp = rng.random((size, size), dtype=np.float32) - 0.5
        h_map = n1 * 0.8 + (sp + 0.5) * 0.2
        albedo = np.zeros((size, size, 4), dtype=np.uint8)
        for c in range(3):
            v = base_rgb[c] + (n1 - 0.5) * var * 2.0 + sp * speckle * 2.0
            albedo[:, :, c] = np.clip(v * 255.0, 0, 255).astype(np.uint8)
        albedo[:, :, 3] = 255
        rough_arr = np.clip((roughness + (n1 - 0.5) * 0.14) * 255.0, 12, 248).astype(np.uint8)
        rough_rgba = np.stack([rough_arr, rough_arr, rough_arr, np.full_like(rough_arr, 255)], axis=-1)
        norm_rgba = height_to_normal(h_map, strength=normal_str)

        tex_a = nt.nodes.new("ShaderNodeTexImage")
        tex_a.image = pack_image(f"{name}_a", albedo, False)
        nt.links.new(tex_a.outputs["Color"], bsdf.inputs["Base Color"])

        tex_r = nt.nodes.new("ShaderNodeTexImage")
        tex_r.image = pack_image(f"{name}_r", rough_rgba, True)
        nt.links.new(tex_r.outputs["Color"], bsdf.inputs["Roughness"])

        tex_n = nt.nodes.new("ShaderNodeTexImage")
        tex_n.image = pack_image(f"{name}_n", norm_rgba, True)
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = 0.55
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

    def add_lathe(self, key, cx, cy, profile, segs=24, smooth=True, fold_fn=None):
        bm = self.bms[key]
        rings = []
        for idx, (z, rx, ry) in enumerate(profile):
            ring = []
            for s in range(segs):
                a = (s / segs) * math.tau
                rm = 1.0 + (fold_fn(idx, a, z) if fold_fn else 0.0)
                ring.append(bm.verts.new((cx + math.cos(a) * rx * rm, cy + math.sin(a) * ry * rm, z)))
            rings.append(ring)
        for i in range(len(rings) - 1):
            r0, r1 = rings[i], rings[i + 1]
            for s in range(segs):
                s2 = (s + 1) % segs
                f = bm.faces.new((r0[s], r0[s2], r1[s2], r1[s]))
                f.smooth = smooth
        bm.faces.new(list(reversed(rings[0]))).smooth = False
        bm.faces.new(rings[-1]).smooth = False

    def add_tube(self, key, pts, radii, segs=10, smooth=True, closed=False):
        bm = self.bms[key]
        rings = []
        n = len(pts)
        for i, p in enumerate(pts):
            p = Vector(p)
            if closed:
                t = (Vector(pts[(i + 1) % n]) - Vector(pts[(i - 1) % n])).normalized()
            elif i == 0:
                t = (Vector(pts[1]) - p).normalized()
            elif i == n - 1:
                t = (p - Vector(pts[i - 1])).normalized()
            else:
                t = (Vector(pts[i + 1]) - Vector(pts[i - 1])).normalized()
            up = Vector((0, 0, 1)) if abs(t.z) < 0.92 else Vector((1, 0, 0))
            side = t.cross(up).normalized()
            binorm = side.cross(t).normalized()
            r = radii[i]
            ring = [bm.verts.new(p + (side * math.cos((s / segs) * math.tau) + binorm * math.sin((s / segs) * math.tau)) * r)
                    for s in range(segs)]
            rings.append(ring)
        limit = n if closed else n - 1
        for i in range(limit):
            r0, r1 = rings[i], rings[(i + 1) % n]
            for s in range(segs):
                s2 = (s + 1) % segs
                f = bm.faces.new((r0[s], r0[s2], r1[s2], r1[s]))
                f.smooth = smooth
        if not closed:
            bm.faces.new(list(reversed(rings[0]))).smooth = smooth
            bm.faces.new(rings[-1]).smooth = smooth

    def finalize_objects(self):
        objs = []
        for key, bm in self.bms.items():
            if len(bm.verts) == 0:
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
                        loop[uv_layer].uv = (co.x * 0.7, co.y * 0.7)
                    elif ax >= ay:
                        loop[uv_layer].uv = (co.y * 0.7, co.z * 0.7)
                    else:
                        loop[uv_layer].uv = (co.x * 0.7, co.z * 0.7)
            mesh = bpy.data.meshes.new(f"DucMe_{key}")
            bm.to_mesh(mesh)
            bm.free()
            obj = bpy.data.objects.new(f"DucMe_{key}", mesh)
            bpy.context.collection.objects.link(obj)
            obj.data.materials.append(self.materials[key])
            objs.append(obj)
        return objs


def build_planter_and_fence(col):
    # Circular mossy limestone planter curb (r = 2.60 m, h = 0.34 m)
    col.add_cyl("stone_curb", 0, 0, 0.0, 2.65, 2.58, 0.34, segs=32, smooth=True)
    col.add_cyl("stone_curb", 0, 0, 0.30, 2.66, 2.66, 0.06, segs=32, smooth=True)
    # Lush garden turf mound
    col.add_cyl("foliage", 0, 0, 0.30, 2.42, 2.36, 0.08, segs=28, smooth=True)

    # Ring of ornamental flower bushes around the pedestal
    rng = np.random.default_rng(42)
    for i in range(16):
        a = (i / 16.0) * math.tau
        rad = 1.88 + (i % 2) * 0.14
        fx, fy = math.cos(a) * rad, math.sin(a) * rad
        col.add_sphere("foliage", fx, fy, 0.44, 0.28, 0.28, 0.18, u=10, v=7)
        flower_key = "flower_red" if i % 2 == 0 else "flower_gold"
        for k in range(3):
            oa = a + (k - 1) * 0.45
            col.add_sphere(flower_key, fx + math.cos(oa) * 0.14, fy + math.sin(oa) * 0.14,
                           0.56 + (k % 2) * 0.05, 0.10, 0.10, 0.09, u=8, v=6)

    # Wrought-iron circular fence (r = 2.52 m, Z = 0.35 to 1.22 m)
    r_fence = 2.52
    ring_pts_top = [(math.cos((i / 36.0) * math.tau) * r_fence, math.sin((i / 36.0) * math.tau) * r_fence, 1.10) for i in range(36)]
    ring_pts_mid = [(p[0], p[1], 0.94) for p in ring_pts_top]
    ring_pts_bot = [(p[0], p[1], 0.44) for p in ring_pts_top]
    col.add_tube("iron_dark", ring_pts_top, [0.026] * 36, segs=6, closed=True)
    col.add_tube("iron_dark", ring_pts_mid, [0.020] * 36, segs=6, closed=True)
    col.add_tube("iron_dark", ring_pts_bot, [0.024] * 36, segs=6, closed=True)

    for i in range(36):
        a = (i / 36.0) * math.tau
        px, py = math.cos(a) * r_fence, math.sin(a) * r_fence
        is_post = (i % 6 == 0)
        rad = 0.036 if is_post else 0.017
        h = 0.92 if is_post else 0.80
        col.add_cyl("iron_dark", px, py, 0.34, rad, rad, h, segs=6)
        # Spearhead finial
        col.add_cyl("gold_halo", px, py, 0.34 + h, rad * 1.4, 0.004, 0.11 if is_post else 0.08, segs=6)


def build_gothic_pedestal(col):
    # 3 stepped white marble plinth tiers (Z = 0.34 to 1.42 m)
    col.add_box("marble_pedestal", 0, 0, 0.34, 1.80, 1.80, 0.36, bevel=0.03)
    col.add_box("marble_pedestal", 0, 0, 0.70, 1.50, 1.50, 0.36, bevel=0.03)
    col.add_box("marble_pedestal", 0, 0, 1.06, 1.24, 1.24, 0.36, bevel=0.03)

    # Main Gothic shrine die (Z = 1.42 to 2.92 m)
    col.add_box("marble_pedestal", 0, 0, 1.42, 1.06, 1.00, 1.50, bevel=0.025)
    # 4 corner slender colonnettes
    for sx in (-0.52, 0.52):
        for sy in (-0.49, 0.49):
            col.add_cyl("marble_statue", sx, sy, 1.42, 0.065, 0.06, 1.50, segs=10, smooth=True)

    # Front (-Y) recessed Gothic trefoil/pointed niche frame & gold cross
    col.add_box("stone_curb", 0, -0.505, 1.62, 0.58, 0.05, 0.92, bevel=0.01)
    # Pointed arch hood over niche
    for side in (-1.0, 1.0):
        pts = [
            (side * 0.30, -0.53, 2.28),
            (side * 0.24, -0.53, 2.52),
            (0.0, -0.53, 2.74),
        ]
        col.add_tube("marble_statue", pts, [0.045, 0.045, 0.045], segs=8)
    # Gilded Latin cross inside niche
    col.add_box("gold_halo", 0, -0.54, 1.82, 0.06, 0.03, 0.54, bevel=0.008)
    col.add_box("gold_halo", 0, -0.54, 2.16, 0.32, 0.03, 0.06, bevel=0.008)

    # Molded cornice cap & upper statue plinth (Z = 2.92 to 3.24 m)
    col.add_box("marble_statue", 0, 0, 2.92, 1.26, 1.20, 0.16, bevel=0.03)
    col.add_box("marble_pedestal", 0, 0, 3.08, 0.96, 0.92, 0.16, bevel=0.025)

    # 2 subtle devotional warm uplights at front corners
    for sx in (-0.72, 0.72):
        col.add_cyl("iron_dark", sx, -0.78, 0.70, 0.07, 0.06, 0.12, segs=8)
        col.add_cyl("uplight_glow", sx, -0.78, 0.82, 0.05, 0.05, 0.02, segs=8)


def build_virgin_mary_statue(col):
    """Sculpted Carrara marble statue of Our Lady (Z = 3.24 to 5.26 m)."""
    z0 = 3.24
    # Cloud / crescent marble base
    col.add_sphere("marble_statue", 0, 0, z0 + 0.08, 0.38, 0.34, 0.11, u=14, v=8)
    zb = z0 + 0.12  # 3.36 m

    # Flowing white robe (pleated lathe) from feet to shoulders
    robe_prof = [
        (zb + 0.00, 0.34, 0.28),
        (zb + 0.28, 0.31, 0.26),
        (zb + 0.62, 0.27, 0.23),
        (zb + 0.96, 0.23, 0.19),
        (zb + 1.18, 0.19, 0.16),  # waist
        (zb + 1.38, 0.24, 0.18),  # chest
        (zb + 1.54, 0.25, 0.17),  # shoulders
        (zb + 1.62, 0.11, 0.10),  # neck base
    ]

    def folds(idx, a, z):
        w = max(0.0, 1.0 - idx / 6.5)
        return w * (0.06 * math.cos(8.0 * a) + 0.025 * math.sin(13.0 * a))

    col.add_lathe("marble_statue", 0, 0, robe_prof, segs=24, smooth=True, fold_fn=folds)

    # Pale-blue Marian sash at waist (proud of robe) & flowing mantle draped cleanly behind shoulders
    col.add_cyl("marian_blue", 0, 0, zb + 1.13, 0.225, 0.22, 0.09, segs=22, smooth=True)
    # Hanging blue sash ribbons on left front
    col.add_box("marian_blue", 0.07, -0.22, zb + 0.48, 0.075, 0.04, 0.68, rot_z=0.12, bevel=0.01)
    # Draped mantle / cloak over back & shoulders (shifted +Y so it never z-fights front chest)
    mantle_prof = [
        (zb + 0.14, 0.30, 0.22),
        (zb + 0.65, 0.27, 0.20),
        (zb + 1.15, 0.25, 0.19),
        (zb + 1.50, 0.26, 0.18),
    ]
    col.add_lathe("marian_blue", 0, 0.11, mantle_prof, segs=22, smooth=True, fold_fn=folds)

    # Graceful arms open slightly forward-downward (Our Lady of Graces pose)
    for side in (-1.0, 1.0):
        arm_pts = [
            (side * 0.23, 0.0, zb + 1.48),
            (side * 0.32, -0.08, zb + 1.22),
            (side * 0.34, -0.24, zb + 0.98),
            (side * 0.39, -0.34, zb + 0.88),
        ]
        col.add_tube("marble_statue", arm_pts, [0.095, 0.10, 0.08, 0.045], segs=10)
        # Open blessing hand
        col.add_sphere("marble_statue", side * 0.41, -0.37, zb + 0.86, 0.042, 0.06, 0.032, u=8, v=6)

    # Neck, serene head, white flowing veil framing the face
    col.add_cyl("marble_statue", 0, -0.02, zb + 1.58, 0.075, 0.068, 0.12, segs=12, smooth=True)
    head_z = zb + 1.78
    col.add_sphere("marble_statue", 0, -0.05, head_z, 0.115, 0.125, 0.145, u=14, v=10)
    # Flowing veil draped over top & back of head, leaving face clear in -Y
    veil_prof = [
        (zb + 1.38, 0.24, 0.17),
        (zb + 1.62, 0.19, 0.15),
        (head_z + 0.04, 0.14, 0.13),
        (head_z + 0.15, 0.10, 0.10),
    ]
    col.add_lathe("marble_statue", 0, 0.06, veil_prof, segs=18, smooth=True)

    # Golden 12-star halo ring behind head
    halo_r = 0.24
    halo_pts = [(math.cos((i / 24.0) * math.tau) * halo_r, 0.09, head_z + 0.06 + math.sin((i / 24.0) * math.tau) * halo_r)
                for i in range(24)]
    col.add_tube("gold_halo", halo_pts, [0.015] * 24, segs=6, closed=True)
    for i in range(12):
        a = (i / 12.0) * math.tau
        sx = math.cos(a) * (halo_r + 0.035)
        sz = head_z + 0.06 + math.sin(a) * (halo_r + 0.035)
        col.add_sphere("gold_halo", sx, 0.09, sz, 0.022, 0.014, 0.022, u=6, v=5)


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

    sun_data = bpy.data.lights.new("KeySun", type="SUN")
    sun_data.energy = 2.6
    sun_data.color = (1.0, 0.97, 0.92)
    sun = bpy.data.objects.new("KeySun", sun_data)
    scene.collection.objects.link(sun)
    sun.rotation_euler = (math.radians(48), math.radians(15), math.radians(-35))

    fill_data = bpy.data.lights.new("SkyFill", type="AREA")
    fill_data.energy = 180.0
    fill_data.size = 10.0
    fill_data.color = (0.85, 0.92, 1.0)
    fill = bpy.data.objects.new("SkyFill", fill_data)
    scene.collection.objects.link(fill)
    fill.location = (-7.0, -6.0, 6.0)
    fill.rotation_euler = (math.radians(55), 0, math.radians(-45))

    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_data.lens = 45.0
    cam = bpy.data.objects.new("PreviewCam", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam

    views = [
        ((7.2, -8.5, 4.6), (0.0, 0.0, 2.85)),
        ((1.1, -5.8, 4.4), (0.0, 0.0, 4.15)),
        ((-7.2, -8.2, 4.5), (0.0, 0.0, 2.85)),
        ((6.8, 8.2, 6.6), (0.0, 0.0, 2.85)),
    ]

    imgs = []
    tmp_files = []
    for idx, (pos, tgt) in enumerate(views):
        cam.location = pos
        cam.rotation_euler = (Vector(tgt) - Vector(pos)).to_track_quat("-Z", "Y").to_euler()
        fd, tmp = tempfile.mkstemp(suffix=".png", prefix=f"tdm_v{idx}_")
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

    top = np.concatenate([imgs[0], imgs[1]], axis=1)
    bot = np.concatenate([imgs[2], imgs[3]], axis=1)
    grid = np.concatenate([bot, top], axis=0)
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
    for o in (sun, fill, cam):
        bpy.data.objects.remove(o, do_unlink=True)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)

    materials = {
        "stone_curb":      make_pbr_mat("StoneCurb",      (0.56, 0.54, 0.49), 0.76, 0.0, seed=11, size=256, var=0.08),
        "marble_pedestal": make_pbr_mat("MarblePedestal", (0.86, 0.84, 0.80), 0.42, 0.0, seed=22, size=256, var=0.05),
        "marble_statue":   make_pbr_mat("MarbleStatue",   (0.93, 0.92, 0.89), 0.34, 0.0, seed=33, size=256, var=0.03),
        "marian_blue":     make_pbr_mat("MarianBlue",     (0.42, 0.62, 0.82), 0.46, 0.0, seed=44, size=256, var=0.04),
        "iron_dark":       make_pbr_mat("IronDark",       (0.14, 0.15, 0.16), 0.45, 0.85, seed=55, size=128, var=0.04),
        "gold_halo":       make_pbr_mat("GoldHalo",       (0.86, 0.68, 0.24), 0.24, 0.92, seed=66, size=128, var=0.04,
                                        emissive_rgb=(0.95, 0.78, 0.32), emissive_strength=0.45),
        "foliage":         make_pbr_mat("Foliage",        (0.22, 0.44, 0.18), 0.82, 0.0, seed=77, size=128, var=0.08),
        "flower_red":      make_pbr_mat("FlowerRed",      (0.82, 0.22, 0.28), 0.72, 0.0, size=0),
        "flower_gold":     make_pbr_mat("FlowerGold",     (0.92, 0.76, 0.22), 0.72, 0.0, size=0),
        "uplight_glow":    make_pbr_mat("UplightGlow",    (1.0, 0.90, 0.68), 0.2, 0.0, size=0,
                                        emissive_rgb=(1.0, 0.86, 0.56), emissive_strength=1.4),
    }

    col = Collector(materials)
    build_planter_and_fence(col)
    build_gothic_pedestal(col)
    build_virgin_mary_statue(col)
    col.finalize_objects()

    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)
    render_preview(PREVIEW_OUT)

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

    total_tris = sum(len(o.data.loop_triangles) for o in bpy.data.objects if o.type == "MESH" and (o.data.calc_loop_triangles() or True))
    mesh_count = sum(1 for o in bpy.data.objects if o.type == "MESH")
    raw = open(GLB_OUT, "rb").read()
    gz = len(gzip.compress(raw, compresslevel=6))
    print(f"DONE tuong_duc_me: meshes={mesh_count} tris={total_tris} disk={len(raw)/1024:.1f}KB gz={gz/1024:.1f}KB")


if __name__ == "__main__":
    main()
