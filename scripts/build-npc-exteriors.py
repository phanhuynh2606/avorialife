"""Build the street NPC exteriors from the compiled Hanoi layout into a staging directory."""

import argparse
import json
import math
import os
from pathlib import Path
from random import Random
import subprocess
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[1]
SIGN_FONT = Path(os.environ.get("WINDIR", "C:/Windows")) / "Fonts/arialbd.ttf"
STOREFRONTS = {
    "thu_y": ("PHÒNG KHÁM THÚ Y", "BÁC SĨ TÂM", "dfe8dd", "307568", "bc8356"),
    "tiem_may": ("TIỆM MAY CHỊ LAN", "HÀNG GAI · TƠ LỤA", "e5bd81", "275e56", "aa4f3e"),
    "cho_troi": ("CHỢ TRỜI HOA SỮA", "LỐI VÀO · KHU SẠP HÀNG", "e7c38e", "475b46", "a84e37"),
    "nha_van_hoa": ("NHÀ VĂN HÓA PHƯỜNG", "TRÀNG THI", "f0d8a3", "8c3437", "b15136"),
    "quan_an_vat": ("QUÁN ĂN VẶT DÌ ÚT", "BÁNH NÓNG · CHÈ NHÀ NẤU", "e7b178", "324f42", "a9503c"),
    "tiem_tien_loi": ("TIỆM TIỆN LỢI CÔ MAI", "HÀNG TRỐNG · 24H", "e9d3ac", "236956", "923d35"),
    "tiem_goi_dau": ("GỘI ĐẦU CHỊ NGÂN", "THẢO MỘC · THƯ GIÃN", "e8ceae", "427257", "b35768"),
}


def linear_color(hex_rgb):
    srgb = [int(hex_rgb[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4 for v in srgb)


def material(name, color, roughness, metallic=0, alpha=1):
    mat = bpy.data.materials.new(f"MAT_{name}")
    rgba = (*linear_color(color), alpha)
    mat.diffuse_color = rgba
    mat.use_nodes = True
    mat.use_backface_culling = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    for key, value in (("Base Color", rgba), ("Roughness", roughness), ("Metallic", metallic), ("Alpha", alpha)):
        bsdf.inputs[key].default_value = value
    return mat


def make_sign(mat, title, subtitle, background, path, *, split=False):
    # Pillow runs in the Python used by the city optimizer. Blender needs no extra packages.
    subprocess.run(["python", "-c", """
from PIL import Image, ImageDraw, ImageFont
import sys
path, font, title, subtitle, background, split = sys.argv[1:]
im = Image.new("RGB", (2048, 512), "#" + background)
d = ImageDraw.Draw(im)
if split == "1":
    # Top half for the canopy, bottom centre for the smaller doorway plaque.
    for left, top, right in [(12, 12, 2036), (524, 268, 1524)]:
        d.rectangle((left, top, right, top + 232), outline="#e8bd77", width=7)
    lines = [(title, 128, 180, 1960, "#fffbea"), (subtitle, 384, 150, 920, "#ffdf99")]
else:
    d.rounded_rectangle((32, 32, 2012, 476), radius=52, outline="#d4ad72", width=10)
    d.line((400, 316, 1648, 316), fill="#d4ad72", width=5)
    lines = [(title, 188, 156, 1864, "#fff3d5"), (subtitle, 392, 84, 1600, "#f0cb94")]
for line, y, size, width, fill in lines:
    while d.textlength(line, font=(f := ImageFont.truetype(font, size))) > width:
        size -= 1
    if split == "1":
        _, top, _, bottom = d.textbbox((0, 0), line, font=f, anchor="mm")
        assert bottom - top <= 218, "Vietnamese accents must fit inside the plaque border"
        y -= (top + bottom) // 2
    d.text((1024, y), line, font=f, fill=fill, anchor="mm")
im.save(path)
""", str(path), str(SIGN_FONT), title, subtitle, background, str(int(split))], check=True)
    tree = mat.node_tree
    tex = tree.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(str(path))
    tree.links.new(tex.outputs["Color"], tree.nodes.get("Principled BSDF").inputs["Base Color"])


def stucco_texture(mat, tint):
    rng = Random(122)
    image = bpy.data.images.new("Stucco grain", 64, 64)
    pixels = []
    color = linear_color(tint)
    for _ in range(64 * 64):
        value = rng.uniform(.91, 1.06)
        pixels.extend((*(min(1, c * value) for c in color), 1))
    image.pixels.foreach_set(pixels)
    image.pack()
    tree = mat.node_tree
    tex = tree.nodes.new("ShaderNodeTexImage")
    tex.image = image
    tree.links.new(tex.outputs["Color"], tree.nodes.get("Principled BSDF").inputs["Base Color"])


def frost_texture(mat):
    image = bpy.data.images.new("Frosted glazing", 64, 64)
    dark, light = linear_color("4e7b83"), linear_color("b9d7d0")
    pixels = []
    for y in range(64):
        for x in range(64):
            reflection = max(0, 1 - abs(x - y - 12) / 28)
            blend = .33 + .37 * y / 63 + .16 * reflection
            pixels.extend((*(a + (b - a) * blend for a, b in zip(dark, light)), 1))
    image.pixels.foreach_set(pixels)
    image.pack()
    tree = mat.node_tree
    tex = tree.nodes.new("ShaderNodeTexImage")
    tex.image = image
    tree.links.new(tex.outputs["Color"], tree.nodes.get("Principled BSDF").inputs["Base Color"])


class Exterior:
    def __init__(self, spec, sign_path):
        self.spec = spec
        self.w, self.d, self.h = (spec[k] for k in ("w", "d", "h"))
        self.front = spec["inset"]
        title, subtitle, wall, accent, tile = STOREFRONTS[spec["code"]]
        self.mats = {
            "wall": material("Stucco", wall, .88),
            "trim": material("Limewash", "f4dfb5", .73),
            "accent": material("Painted_Joinery", accent, .54),
            "tile": material("Terracotta", tile, .79),
            "ridge": material("Terracotta_Ridges", "884b3e", .75),
            "stone": material("Granite", "b0a697", .91),
            "wood": material("Teak", "9d643e", .72),
            "shade": material("Charcoal", "394140", .69),
            "metal": material("Hardware", "e2ba77", .34, .62),
            "glass": material("Glazing", "a2d8dd", .25, 0, .34),
            "frost": material("Frosted_Glazing", "ffffff", .29, .13),
            "green": material("Foliage", "647c4a", .84),
            "red": material("Paint_And_Produce", "c75a49", .66),
            "yellow": material("Ochre", "e3a948", .71),
            "sign": material("Sign_Atlas", "ffffff", .68),
        }
        make_sign(self.mats["sign"], title, subtitle, accent, sign_path, split=spec["code"] == "nha_van_hoa")
        stucco_texture(self.mats["wall"], wall)
        if spec["code"] == "thu_y":
            frost_texture(self.mats["frost"])
        self.meshes = {key: bmesh.new() for key in self.mats}

    def box(self, key, x, y, z, width, depth, height, rx=0, ry=0):
        transform = Matrix.Translation((x, y, z)) @ Matrix.Rotation(rx, 4, "X") @ Matrix.Rotation(ry, 4, "Y")
        transform @= Matrix.Diagonal((width, depth, height, 1))
        bmesh.ops.create_cube(self.meshes[key], size=1, matrix=transform)

    def cylinder(self, key, x, y, z, radius, height, top=None, count=10):
        bmesh.ops.create_cone(
            self.meshes[key], cap_ends=True, cap_tris=False, segments=count,
            radius1=radius, radius2=radius if top is None else top, depth=height,
            matrix=Matrix.Translation((x, y, z)),
        )

    def beam(self, key, start, end, width):
        a, b = Vector(start), Vector(end)
        t = Matrix.Translation((a + b) / 2) @ (b - a).to_track_quat("Z", "Y").to_matrix().to_4x4()
        t @= Matrix.Diagonal((width, width, (a - b).length, 1))
        bmesh.ops.create_cube(self.meshes[key], size=1, matrix=t)

    def sign(self, width, y, z, height=.7, *, region=None):
        self.box("trim", 0, y + .03, z, width + .10, .12, height + .11)
        self.box("accent", 0, y - .016, z, width + .04, .06, height + .04)
        self.panel("sign", 0, y - .05, z, width, height, region=region)

    def panel(self, key, x, y, z, width, height, *, region=None):
        mesh = self.meshes[key]
        face = mesh.faces.new([mesh.verts.new((x + u * width, y, z + v * height))
                               for u, v in ((-.5, -.5), (.5, -.5), (.5, .5), (-.5, .5))])
        uv = mesh.loops.layers.uv.verify()
        u0, v0, u1, v1 = region or (.002, .002, .998, .998)
        for loop, coords in zip(face.loops, ((u0, v0), (u1, v0), (u1, v1), (u0, v1))):
            loop[uv].uv = coords

    def floor(self):
        self.box("stone", 0, self.d / 2, .035, self.w, self.d, .07)
        for x in (-.32 * self.w, 0, .32 * self.w):
            self.box("trim", x, self.front / 2, .071, .023, self.front, .008)

    def shell(self, height):
        w, d, f = self.w, self.d, self.front
        for x in (-w / 2 + .20, w / 2 - .20):
            self.box("wall", x, (f + d) / 2, height / 2, .28, d - f, height)
            self.box("stone", x, (f + d) / 2, .24, .33, d - f, .38)
        self.box("wall", 0, d - .15, height / 2, w - .4, .30, height)

    def pilaster(self, x, y, h, width, skin="trim"):
        self.box("stone", x, y, .14, width + .09, width + .09, .28)
        self.box(skin, x, y, h / 2, width, width, h)
        self.box("trim", x, y, h - .03, width + .07, width + .07, .11)

    def ledge(self, key, z, thick, y=None):
        f = self.front if y is None else y
        self.box(key, 0, f + .005, z, self.w - .035, .15, thick)

    def awning(self, y_end, z, stripes, depth=None):
        depth = y_end - .04 if depth is None else depth
        pitch = math.atan2(.22, depth)
        width = self.w - .10
        for i in range(stripes):
            x = width * ((i + .5) / stripes - .5)
            key = "tile" if i % 2 == 0 else "trim"
            self.box(key, x, y_end - depth / 2, z, width / stripes, math.hypot(depth, .22), .065, pitch)
            self.box(key, x, y_end - depth, z - .15, width / stripes, .05, .13)

    def roof(self, start, eave, rise, ridges=True):
        span = self.d - start - .045
        pitch = math.atan2(2 * rise, span)
        mesh = self.meshes["wall"]
        for x in (-self.w / 2 + .15, self.w / 2 - .15):
            verts = [mesh.verts.new((x + offset, y, z)) for offset in (-.045, .045) for y, z in (
                (start, eave - .03), (start + span, eave - .03), (start + span / 2, eave + rise),
            )]
            for indices in ((0, 1, 2), (5, 4, 3), (0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)):
                mesh.faces.new([verts[i] for i in indices])
        for side in (0, 1):
            mid = start + span * (.25 + .5 * side)
            sign = 1 if side == 0 else -1
            self.box("tile", 0, mid, eave + rise / 2, self.w - .015, math.hypot(span / 2, rise), .085, pitch * sign)
            if ridges:
                for i in range(round(self.w / .3)):
                    x = (self.w - .24) * ((i + .5) / round(self.w / .3) - .5)
                    self.box("ridge", x, mid, eave + rise / 2 + .065, .052, math.hypot(span / 2, rise) - .08, .065, pitch * sign)
        self.box("ridge", 0, start + span / 2, eave + rise + .025, self.w - .02, .15, .13)

    def plant(self, x, y, base=0):
        self.cylinder("tile", x, y, .20 + base, .16, .27, .22, 8)
        for i in range(5):
            angle = i * math.tau / 5
            self.beam("green", (x, y, .29 + base),
                      (x + .19 * math.cos(angle), y + .19 * math.sin(angle), .57 + base + .08 * (i % 2)), .085)

    def finish(self, output):
        count = 0
        vertices = []
        for key, mesh in self.meshes.items():
            if not mesh.verts:
                mesh.free()
                continue
            for vert in mesh.verts:
                x, y, z = vert.co
                if rear := self.spec.get("rear"):
                    t = y / self.d
                    u = x / self.w + .5
                    x = x * (1 - t) + (rear[0] * (1 - u) + rear[1] * u) * t
                vert.co = (x, y - self.d / 2, z)
                vertices.append(vert.co.copy())
            if key not in {"sign", "glass", "frost"}:
                bmesh.ops.recalc_face_normals(mesh, faces=mesh.faces)
            if key == "wall":
                uv = mesh.loops.layers.uv.verify()
                for face in mesh.faces:
                    across_x = abs(face.normal.y) > abs(face.normal.x)
                    for loop in face.loops:
                        x, y, z = loop.vert.co
                        loop[uv].uv = (x * .50, z * .50) if across_x else (y * .50, z * .50)
            data = bpy.data.meshes.new(key)
            mesh.to_mesh(data)
            mesh.free()
            data.calc_loop_triangles()
            count += len(data.loop_triangles)
            obj = bpy.data.objects.new(f"SM_{self.spec['code']}_{key}_LOD0", data)
            obj.data.materials.append(self.mats[key])
            bpy.context.collection.objects.link(obj)
        assert 0 < count <= 8000, (output.name, count)
        assert len([m for m in self.mats.values() if m.users]) > 6, "Raw palette must enter the standard atlas pass"
        assert max(abs(v.x) for v in vertices) <= self.w / 2 + .001, output.name
        assert max(abs(v.y) for v in vertices) <= self.d / 2 + .015, output.name
        assert min(v.z for v in vertices) >= -.001 and max(v.z for v in vertices) <= self.h + .001, output.name
        bpy.ops.export_scene.gltf(filepath=str(output), export_apply=True, export_yup=True)
        print(f"{output.name}: {count} raw triangles", flush=True)


def upper_windows(house, y, z, width, height, shutters):
    for x in (-width / 3, 0, width / 3):
        w = min(width / 4.1, 1.24)
        house.box("trim", x, y, z, w + .13, .17, height + .16)
        house.box("shade", x, y - .09, z, w, .035, height)
        house.box("accent", x, y - .12, z, .045, .05, height)
        house.box("trim", x, y - .14, z - height / 2, w + .23, .24, .075)
        if shutters:
            for s in (-1, 1):
                house.box("accent", x + s * w * .43, y - .12, z, w * .27, .05, height * .94)
                for i in range(5):
                    house.box("wood", x + s * w * .43, y - .15, z + (i - 2) * height / 6, w * .19, .02, .025)


def glazed_shop(house):
    b = house
    w, d, f, h = b.w, b.d, b.front, b.h
    code = b.spec["code"]
    boutique = code == "tiem_may"
    door = b.spec["doorWidth"]
    b.floor()
    b.shell(h - .8)
    b.box("wall", 0, f + .12, (3.02 + h - .5) / 2, w - .28, .24, h - 3.52)
    b.box("shade", 0, f + .96, 1.55, w - .44, .12, 2.86)
    for side in (-1, 1):
        left, right = door / 2, w / 2 - .18
        span = right - left
        x = side * (left + right) / 2
        b.box("accent", x, f + .03, .28, span, .24, .46)
        b.panel("glass", x, f + .023, 1.61, span - .20, 2.10)
        for u in (side * left, side * right):
            b.box("accent", u, f, 1.56, .075, .16, 2.94)
        b.box("accent", x, f, 2.76, span, .16, .12)
        b.box("trim", x, f + .56, .62, span - .24, .47, .08)
        for j in range(3):
            u = x + (j - 1) * span / 3.7
            key = ("yellow", "red", "trim")[j]
            if boutique:
                b.cylinder(key, u, f + .58, .96, .16, .64, .09, 8)
            else:
                b.box(key, u, f + .61, .83 + .06 * j, min(.23, span / 4), .21, .30 + .12 * j)
    b.box("metal", -door / 2, f - .107, 1.22, .038, .055, .30)
    b.box("accent", 0, f, 2.79, door, .21, .14)
    b.ledge("trim", 3.14, .18)
    b.sign(w * .77, f - .10, 3.66, .70)
    for x in (-w / 2 + .15, w / 2 - .15):
        b.pilaster(x, f + .12, 3.19, .18)
    upper_windows(b, f + .04, 5.17, w * .88, 1.26, True)
    b.ledge("trim", 6.12, .15)
    b.awning(f + .03, 2.93, 11 if boutique else 9)
    b.roof(.11, h - 1.09, .86)
    if boutique:
        b.ledge("wood", 4.37, .11)
        for i in range(13):
            x = (i - 6) * w / 17
            b.box("accent", x, f - .18, 4.60, .045, .065, .45)
        b.box("wood", 0, f - .18, 4.84, w * .78, .08, .075)
    else:
        b.plant(w / 2 - .44, .34)


def vet_clinic(b):
    f, d, door = b.front, b.d, b.spec["doorWidth"]
    b.floor()
    b.shell(4.20)
    b.box("stone", 0, (f + d) / 2, 4.22, 16.98, d - f, .18)
    for side in (-1, 1):
        wing = side * 5.55
        b.box("wall", wing, f + .15, 2.15, 5.86, .30, 4.3)
        b.box("accent", wing, f - .04, .32, 5.74, .13, .44)
        b.box("trim", wing, f - .07, 3.86, 5.79, .17, .14)
        b.box("accent", wing, (f + d) / 2, 4.49, 5.82, d - f - .03, .38)
        b.box("stone", wing, (f + d) / 2 - .01, 4.73, 5.90, d - f + .02, .14)
        b.pilaster(side * 8.24, f + .075, 4.14, .26)
        for x in (wing - 1.77, wing, wing + 1.77):
            b.box("trim", x, f - .005, 1.77, 1.43, .16, 2.06)
            b.box("accent", x, f - .091, 1.77, 1.30, .044, 1.94)
            b.panel("frost", x, f - .119, 1.77, 1.17, 1.79)
            b.box("stone", x, f - .11, .71, 1.49, .23, .13)
        x = side * (door / 2 + 2.63) / 2
        b.box("wall", x, f + .12, 1.49, 2.63 - door / 2, .24, 2.88)
        b.box("accent", side * (door / 2 + .05), f - .015, 1.53, .10, .17, 2.98)
        b.pilaster(side * 1.68, .27, 3.05, .28, "accent")
        b.box("metal", side * 2.34, f - .04, 2.64, .12, .17, .25)
    b.box("wood", 0, f + .98, 1.54, door + .14, .16, 2.94)
    b.box("shade", 0, f + .883, 1.53, door - .20, .032, 2.88)
    b.box("trim", 0, f + .11, 3.86, 5.22, .28, 1.87)
    b.box("accent", 0, 1.14, 3.09, 4.35, 2.19, .27)
    b.box("stone", 0, 1.13, 3.26, 4.47, 2.22, .10)
    b.sign(4.65, f - .12, 4.24, .77)
    b.box("accent", 0, 3.31, 4.94, 5.15, 4.58, .46)
    b.box("stone", 0, 3.27, 5.23, 5.38, 4.73, .14)
    b.box("accent", 0, .88, 5.35, .56, .10, .51)
    b.box("trim", 0, .819, 5.35, .41, .022, .12)
    b.box("trim", 0, .815, 5.35, .12, .022, .41)


def public_hall(b):
    w, f = b.w, b.front
    fixtures = b.spec["fixtures"]
    door, passage = b.spec["doorWidth"], b.spec["passageDepth"]
    opening = door + .2
    floor = b.spec["steps"][0][2]
    head = floor + 3.1
    wing = (w - .15 - opening) / 2
    eave, roof_rise = b.h - 2.9, 2.8
    b.floor()
    for width, first, top in b.spec["steps"]:
        b.box("stone", 0, (first + f) / 2, top / 2, width, f - first, top)
    b.shell(eave)
    b.box("wall", 0, f + .20, (eave + head) / 2, opening, .4, eave - head)
    b.box("trim", 0, f - .15, head + .09, opening + .36, .26, .18)
    b.box("stone", 0, f + passage / 2, floor / 2, opening, passage, floor)
    b.box("wall", 0, f + passage + .1, (floor + head) / 2, opening + .2, .2, head - floor)
    for side in (-1, 1):
        wing_x = side * (opening + wing) / 2
        jamb_x = side * (opening / 2 + .08)
        b.box("wall", wing_x, f + .20, eave / 2, wing, .4, eave)
        b.box("stone", wing_x, f + .005, .44, wing, .15, .30)
        b.box("trim", jamb_x, f - .15, (floor + head) / 2, .16, .28, head - floor)
        b.box("accent", side * (door / 2 + .038), f + .67, floor + 1.52, .065, 1.28, 3.02)
        b.box("metal", side * (door / 2 + .020), f + 1.17, floor + 1.34, .04, .065, .24)
        b.box("wall", side * (opening / 2 + .11), f + passage / 2 + .24,
              (floor + head) / 2, .18, passage - .48, head - floor)
        for x in (4.34, 6.24):
            b.box("trim", side * x, f - .048, 2.57, 1.54, .19, 2.28)
            b.box("green", side * x, f - .163, 2.59, 1.32, .036, 2.04)
            b.box("wood", side * x, f - .19, 2.57, .07, .026, 1.95)
            b.box("trim", side * x, f - .191, 1.48, 1.66, .24, .095)
        b.pilaster(side * 7.22, f + .01, 5.12, .20)
        b.pilaster(side * 3.23, f + .063, 4.83, .35)
    # Nhịp cửa tầng hai và gờ ngang làm rõ quy mô mà vẫn giữ mép lô cũ.
    for x in (-5.85, -3.0, 0, 3.0, 5.85):
        b.box("trim", x, f - .055, 7.82, 1.94, .18, 2.45)
        b.box("green", x, f - .162, 7.82, 1.67, .035, 2.18)
        for offset in (-.53, 0, .53):
            b.box("wood", x + offset, f - .185, 7.82, .05, .033, 2.17)
        b.box("trim", x, f - .155, 6.61, 2.08, .26, .15)
    for l, r, first, end in fixtures[:2]:
        x, y = (l + r) / 2, (first + end) / 2
        b.cylinder("stone", x, y, .59, .275, .16, count=12)
        b.cylinder("trim", x, y, 2.76, .224, 4.19, .18, 12)
        b.cylinder("stone", x, y, 4.91, .27, .12, count=12)
    for l, r, first, end in fixtures[2:]:
        x, y = (l + r) / 2, (first + end) / 2
        b.box("stone", x, y, .30, r - l, end - first, .52)
        b.box("wood", x, y, .58, r - l - .22, end - first - .22, .06)
        b.plant(x - .32, y, .43)
        b.plant(x + .32, y, .43)
    b.ledge("trim", 5.94, .22)
    b.ledge("tile", 6.15, .14)
    b.box("stone", 0, 3.03, 4.98, 7.19, 2.5, .22)
    b.box("trim", 0, 2.16, 5.52, 7.01, .22, 1.04)
    b.box("tile", 0, 3.07, 6.22, 7.31, 2.52, .12, .12)
    b.sign(6.88, 2.02, 5.52, .95, region=(.002, .502, .998, .998))
    b.sign(2.36, f - .11, 4.29, .59, region=(.252, .002, .748, .498))
    b.ledge("trim", eave - .19, .25)
    b.roof(f - .22, eave, roof_rise)
    for y in (5.0, 7.6, 10.2, 12.8, 15.4):
        for x in (-w / 2 + .046, w / 2 - .046):
            b.box("accent", x, y, 2.86, .055, 1.18, 1.78)
            b.box("trim", x, y, 1.88, .076, 1.26, .12)
            b.box("accent", x, y, 7.78, .055, 1.29, 1.98)
            b.box("trim", x, y, 6.73, .076, 1.42, .12)
    for x in (-6.7, -4.1, -2.1, 2.1, 4.1, 6.7):
        b.box("trim", x, 1.16, .077, .018, 2.28, .012)


def market(b):
    w, f, d = b.w, b.front, b.d
    b.floor()
    b.shell(3.70)
    run, eave, rise = w / 2 - .06, 3.73, 1.36
    roof_depth = d - .10
    for side in (-1, 1):
        b.box("tile", side * run / 2, d / 2, eave + rise / 2,
              math.hypot(run, rise), roof_depth, .095, ry=side * math.atan2(rise, run))
        for y in (.20, 1.60, 3.19, 4.96):
            b.beam("accent", (side * (run - .16), y, eave - .07), (0, y, eave + rise - .10), .14)
    b.box("ridge", 0, d / 2, eave + rise + .04, .18, roof_depth + .03, .14)
    b.box("wood", 0, f, 3.54, w - .06, .25, .61)
    b.sign(w * .87, .43, 3.48, .66)
    for x in (-2.49, 2.45):
        b.pilaster(x, .44, 3.25, .32, "accent")
        b.box("wall", x * .82, f + .18, 1.56, .73, .33, 2.95)
        b.box("trim", x * .82, f - .012, 2.38, .61, .062, .79)
        for i in range(3):
            b.box("wood", x * .82 + (i - 1) * .155, f - .052, 2.39, .045, .044, .65)
    b.box("stone", 0, (d + .03) / 2, .093, 2.73, d - .03, .045)
    for y in (1.10, 1.82, 2.54, 3.26, 3.98, 4.70, 5.42):
        b.box("trim", 0, y, .119, 2.60, .021, .012)
    for y in (1.22, 2.6, 3.98):
        b.box("wood", 0, y, 2.96, w - .57, .25, .22)
        for x in (-1.21, 1.21):
            b.cylinder("red", x, y, 2.57, .13, .31, .15, 9)
    b.box("accent", 0, d - .35, 1.76, 2.35, .26, 3.28)


def snack_shop(b):
    f, w, d = b.front, b.w, b.d
    b.floor()
    b.box("wall", 0, d - .12, 1.80, w - .18, .23, 3.6)
    b.box("wood", 0, f + .20, .53, w - .25, .37, 1.01)
    b.box("accent", 0, f + .20, 1.08, w - .18, .37, .09)
    for x in (-w * .45, w * .45):
        for y in (.59, 3.56):
            b.pilaster(x, y, 2.94, .19, "accent")
        b.cylinder("wood", x, 1.65, .39, .11, .64)
        b.cylinder("trim", x, 1.65, .73, .39, .10)
        for y in (1.04, 2.27, 3.03):
            b.box("red", x, y, .25, .33, .32, .39)
            b.box("tile", x, y, .46, .36, .36, .06)
    for i in range(9):
        x = (i - 4) * w / 10
        b.box("yellow" if i % 2 else "red", x, d - .245, 2.08, .48, .045, .49)
        b.box("trim", x, d - .275, 2.10, .29, .025, .04)
    b.awning(d - .12, 3.0, 15)
    b.roof(.18, 3.17, .74, False)
    b.sign(w * .65, .16, 3.58, .66)


def convenience(b):
    # The old shop supplies the furniture, dynamic doors and central walk-in opening.
    w, d = b.w, b.d
    for x, start in ((-w / 2 + .22, 1.66), (w / 2 - .22, 1.04)):
        b.box("wall", x, (d + start) / 2, 1.74, .44, d - start, 3.48)
        b.box("stone", x, (d + start) / 2, .22, .44, d - start, .38)
    b.box("wall", 0, d - .055, 1.74, w, .11, 3.48)
    b.box("wood", 0, .82, 3.53, w - .12, .50, .38)
    b.box("tile", 0, (1.13 + d) / 2, 3.95, w - .04, d - 1.13, .22)
    b.box("trim", 0, .56, 3.80, w - .12, .21, .12)
    b.box("accent", 0, .55, 3.12, w - .14, .22, .23)
    b.awning(.97, 2.96, 13)
    b.sign(w * .91, .43, 3.48, .64)
    for x in (-w * .42, w * .42):
        b.box("metal", x, .44, 3.92, .07, .12, .16)
        b.box("trim", x, .40, 3.85, .16, .15, .08)


def render_preview(output, house):
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x, scene.render.resolution_y = 640, 440
    scene.render.resolution_percentage = 100
    scene.world = bpy.data.worlds.new("Preview world")
    scene.world.color = (.24, .24, .24)
    target = Vector((0, -.8, house.h * .43))
    distance = max(house.w, house.h, min(house.d, 8))
    bpy.ops.object.camera_add(location=(distance * .68, -distance * 1.40 - house.d / 3, distance * .70 + .9))
    cam = bpy.context.object
    cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
    cam.data.type, cam.data.ortho_scale = "ORTHO", max(distance * 1.42, house.d * .95)
    scene.camera = cam
    for position, power in (((-5, -10, 12), 2400), ((8, -3, 8), 1700)):
        bpy.ops.object.light_add(type="AREA", location=position)
        light = bpy.context.object
        light.data.energy, light.data.shape, light.data.size = power, "DISK", 8
        light.rotation_euler = (target - light.location).to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = str(output)
    bpy.ops.render.render(write_still=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output-dir", type=Path, required=True)
    parser.add_argument("--preview-dir", type=Path)
    parser.add_argument("--only", choices=STOREFRONTS)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    output = args.output_dir.resolve()
    if output == ROOT / "apps/web/public/models/city":
        parser.error("Use a staging directory, then run optimize-city-glbs.py before promotion")
    output.mkdir(parents=True, exist_ok=True)
    if args.preview_dir:
        args.preview_dir.mkdir(parents=True, exist_ok=True)
    specs = json.loads(subprocess.check_output([
        "node", "-e", "console.log(JSON.stringify(require('./packages/game-config/dist/hanoi-layout').NPC_EXTERIORS))",
    ], cwd=ROOT, encoding="utf-8"))
    builders = {"thu_y": vet_clinic, "cho_troi": market, "nha_van_hoa": public_hall, "quan_an_vat": snack_shop,
                "tiem_tien_loi": convenience}
    for spec in specs:
        code = spec["code"]
        if args.only and code != args.only:
            continue
        if code in ("tiem_xe_dap", "trung_tam_sat_hach"):
            continue  # These models have dedicated build scripts.
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.context.scene.unit_settings.system = "METRIC"
        sign_path = output / f"sign_{code}.png"
        house = Exterior(spec, sign_path)
        builders.get(code, glazed_shop)(house)
        house.finish(output / f"npc_{code}.glb")
        if args.preview_dir:
            render_preview(args.preview_dir.resolve() / f"{code}.png", house)
        sign_path.unlink()


if __name__ == "__main__":
    main()
