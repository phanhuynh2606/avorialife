"""Build the Hoàn Kiếm civic arch in meters, with +Z facing the street in glTF.

Blender 5.3: blender -b -t 4 -P scripts/build-cong-chao.py -- --output <path.glb>
Then: python scripts/compress-glb-ktx2.py <path.glb>
The atlas uses Pillow in the system Python and Arial Bold (override with --font).
"""

import argparse
import math
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory


OUTPUT = Path(__file__).resolve().parents[1] / "apps/web/public/models/city/cong_chao_ha_noi.glb"
FONT = Path("C:/Windows/Fonts/arialbd.ttf")
# Keep the pier centers, base footprint, and underside in sync with HANOI_WELCOME_ARCH.
PIER = 8.0
BASE_HALF_WIDTH = 0.4
BASE_HALF_DEPTH = 0.63
CLEARANCE = 5.55
SIGN = (0, 0, 2048, 128)
CREST = (8, 248, 256, 496)
ATLAS_SIZE = (2048, 512)
STRUCTURE_BOX = (0, 248, 1024, 504)
LAMP_SWATCH = (400, 320)
PALETTE = {
    "Sandstone": (.57, .40, .22), "Ivory": (.84, .68, .43),
    "Bronze": (.35, .16, .065), "Gilt": (.91, .56, .12),
}
SWATCHES = {name: (420 + 120 * i, 320) for i, name in enumerate(PALETTE)}


def atlas(path, font_path):
    from PIL import Image, ImageDraw, ImageFont

    image = Image.new("RGBA", ATLAS_SIZE, "#f8e9c8")
    draw = ImageDraw.Draw(image)
    red, gold, deep = "#aa202a", "#ffcf57", "#781e22"
    draw.rectangle((0, 0, 2047, 127), fill=deep)
    draw.rectangle((5, 5, 2042, 122), fill=gold)
    draw.rectangle((10, 10, 2037, 117), fill="#f4e0ad")
    for left, right in ((10, 223), (1825, 2037)):
        draw.rectangle((left, 10, right, 117), fill=red)
        draw.rectangle((left + 7, 16, right - 7, 111), outline="#e9aa46", width=2)

    def star(x, y, radius):
        draw.polygon([
            (x + (radius if i % 2 == 0 else radius * .4) * math.sin(i * math.pi / 5),
             y - (radius if i % 2 == 0 else radius * .4) * math.cos(i * math.pi / 5))
            for i in range(10)
        ], fill=gold)

    star(1931, 54, 34)
    draw.arc((88, 24, 145, 81), -103, 127, fill=gold, width=8)
    draw.line([(102, 70), (90, 85)], fill=gold, width=9)
    draw.line([(134, 76), (97, 39)], fill=gold, width=8)
    draw.polygon([(90, 44), (104, 28), (113, 30), (96, 48)], fill=gold)
    words = "THỦ ĐÔ HÀ NỘI  ·  VĂN HIẾN  ·  VĂN MINH  ·  HIỆN ĐẠI"
    font = ImageFont.truetype(str(font_path), 56)
    while draw.textlength(words, font=font) > 1490:
        font = ImageFont.truetype(str(font_path), font.size - 1)
    draw.text((1024, 49), words, font=font, fill=deep, anchor="mm", stroke_width=1)
    draw.text((1024, 92), "HỒ HOÀN KIẾM  ·  HÀ NỘI", font=ImageFont.truetype(str(font_path), 35),
              fill=deep, anchor="mm")

    # Khuê Văn Các over water, drawn as an original, simplified civic medallion.
    draw.rectangle(CREST, fill=red)
    draw.ellipse((16, 256, 248, 488), fill=deep, outline=gold, width=11)
    draw.ellipse((32, 272, 232, 472), outline="#f0ac46", width=3)
    draw.polygon([(52, 350), (81, 337), (132, 305), (184, 337), (212, 350),
                  (167, 344), (132, 326), (96, 344)], fill=gold)
    draw.rectangle((90, 344, 174, 388), outline=gold, width=8)
    draw.ellipse((121, 352, 143, 374), outline=gold, width=5)
    draw.line([(75, 389), (187, 389)], fill=gold, width=9)
    for x in (100, 163):
        draw.line([(x, 389), (x, 426)], fill=gold, width=9)
    for y, width in ((428, 104), (440, 84), (451, 58)):
        draw.line([(132 - width / 2, y), (132 + width / 2, y)], fill=gold, width=4)
    def srgb(linear):
        return round(255 * (12.92 * linear if linear <= .0031308 else 1.055 * linear ** (1 / 2.4) - .055))

    lamp_u, lamp_v = LAMP_SWATCH
    draw.rectangle((lamp_u - 48, lamp_v - 48, lamp_u + 48, lamp_v + 48), fill="#ffca7c")
    image.save(path / "banner.png")
    structure = Image.new("RGB", ATLAS_SIZE, "#f8e9c8")
    palette = ImageDraw.Draw(structure)
    for name, (x, y) in SWATCHES.items():
        rect = (x - 48, y - 48, x + 48, y + 48)
        rgb = tuple(srgb(v) for v in PALETTE[name])
        palette.rectangle(rect, fill=rgb)
    structure.crop(STRUCTURE_BOX).save(path / "structure.png")


def build(args):
    import bmesh
    import bpy
    from mathutils import Vector

    bpy.ops.wm.read_factory_settings(use_empty=True)
    vertices, faces, uvs, slots = [], [], [], []

    def material_with_map(name, base, strength=0):
        material = bpy.data.materials.new(name)
        material.use_nodes = True
        shader = material.node_tree.nodes.get("Principled BSDF")
        shader.inputs["Roughness"].default_value = .75
        node = material.node_tree.nodes.new("ShaderNodeTexImage")
        node.image = bpy.data.images.load(str(base))
        material.node_tree.links.new(node.outputs["Color"], shader.inputs["Base Color"])
        if strength:
            material.node_tree.links.new(node.outputs["Color"], shader.inputs["Emission Color"])
            shader.inputs["Emission Strength"].default_value = strength
        return material

    def structure_uv(x, y):
        _, top, width, bottom = STRUCTURE_BOX
        return (x / width, (bottom - y) / (bottom - top))

    def artwork_uv(x, y):
        return (x / ATLAS_SIZE[0], 1 - y / ATLAS_SIZE[1])

    def add(name, points, polygons):
        start = len(vertices)
        vertices.extend((x, -depth, height) for x, depth, height in points)
        faces.extend(tuple(start + i for i in face) for face in polygons)
        lamp = name == "Lamp"
        uv = artwork_uv(*LAMP_SWATCH) if lamp else structure_uv(*SWATCHES[name])
        uvs.extend([uv] * len(points))
        slots.extend([int(lamp)] * len(polygons))

    def solid(name, profile, depth):
        count = len(profile)
        points = [(x, z, h) for z in (depth, -depth) for x, h in profile]
        sides = [(i, count + i, count + (i + 1) % count, (i + 1) % count)
                 for i in range(count)]
        add(name, points, [tuple(range(count)), tuple(reversed(range(count, 2 * count))), *sides])

    def block(name, x, w, bottom, top, depth):
        solid(name, [(x - w, bottom), (x + w, bottom), (x + w, top), (x - w, top)], depth)

    def sculpt():
        for side in (-1, 1):
            x = side * PIER
            block("Bronze", x, BASE_HALF_WIDTH, 0, .19, BASE_HALF_DEPTH)
            block("Ivory", x, .38, .19, .39, .58)
            block("Sandstone", x, .32, .39, 6.72, .44)
            for shift, tip in ((-.18, 6.92), (0, 7.27), (.17, 7.56)):
                blade = [(shift - .085, .44), (shift + .08, .44), (shift + .09, tip - .70),
                         (shift + .15, tip - .25), (shift + .12, tip),
                         (shift + .015, tip - .31), (shift - .065, tip - .66)]
                solid("Ivory", [(x + side * u, h) for u, h in blade], .485 - shift * .21)
            block("Gilt", x, .37, 4.97, 5.04, .485)
            block("Bronze", x, .37, .38, .45, .53)
            block("Lamp", x, .16, .56, .61, .531)

        block("Bronze", 0, 8.08, CLEARANCE, 6.80, .38)
        block("Ivory", 0, 8.06, 5.64, 6.73, .405)
        block("Gilt", 0, 8.09, 6.68, 6.76, .43)
        block("Lamp", 0, 7.61, 5.63, 5.67, .409)
        crown = [(-2.44, 6.73), (2.44, 6.73), (2.49, 7.28), (1.68, 7.06),
                 (1.36, 7.49), (.93, 7.18), (0, 7.61), (-.93, 7.18),
                 (-1.36, 7.49), (-1.68, 7.06), (-2.49, 7.28)]
        solid("Gilt", crown, .28)
        solid("Bronze", [(math.cos(i * math.tau / 40) * .77,
                          7.54 + math.sin(i * math.tau / 40) * .77)
                         for i in range(40)], .34)

    def add_panels(points, coordinates):
        for sign in (1, -1):
            start = len(vertices)
            vertices.extend((sign * x, -sign * depth, h) for x, h, depth in points)
            uvs.extend(coordinates)
            faces.append(tuple(range(start, len(vertices))))
            slots.append(1)

    def make_mesh(name, materials, solid_faces):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(vertices, [], faces)
        layer = mesh.uv_layers.new()
        for loop in mesh.loops:
            layer.data[loop.index].uv = uvs[loop.vertex_index]
        for material in materials:
            mesh.materials.append(material)
        for face, slot in zip(mesh.polygons, slots):
            face.material_index = slot
        data = bmesh.new()
        data.from_mesh(mesh)
        data.faces.ensure_lookup_table()
        bmesh.ops.recalc_face_normals(data, faces=list(data.faces)[:solid_faces])
        data.to_mesh(mesh)
        data.free()
        bpy.context.collection.objects.link(bpy.data.objects.new(mesh.name, mesh))

    def preview(path):
        scene = bpy.context.scene
        scene.render.engine = "CYCLES"
        scene.cycles.samples = 12
        scene.cycles.use_denoising = True
        scene.world = bpy.data.worlds.new("Daylight")
        scene.world.use_nodes = True
        scene.world.node_tree.nodes["Background"].inputs["Color"].default_value = (.57, .68, .82, 1)
        scene.world.node_tree.nodes["Background"].inputs["Strength"].default_value = .55
        bpy.ops.object.light_add(type="SUN", rotation=(.52, -.43, -.24))
        bpy.context.object.data.energy = 2.7
        bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, -.01))
        bpy.ops.object.camera_add(location=(11, -25, 6.1))
        camera = bpy.context.object
        camera.rotation_euler = (Vector((0, 0, 3.85)) - camera.location).to_track_quat("-Z", "Y").to_euler()
        camera.data.lens = 43
        scene.camera = camera
        scene.render.resolution_x = 1200
        scene.render.resolution_y = 720
        scene.render.resolution_percentage = 100
        scene.render.filepath = str(path)
        bpy.ops.render.render(write_still=True)

    sculpt()
    inner = PIER - BASE_HALF_WIDTH
    for face in faces:
        points = [vertices[index] for index in face]
        if min(p[0] for p in points) < inner and max(p[0] for p in points) > -inner:
            assert min(p[2] for p in points) >= CLEARANCE, "Geometry projects into the drive-through"
    with TemporaryDirectory() as directory:
        texture_path = Path(directory)
        subprocess.run(["python", __file__, "--atlas", str(texture_path), "--font", str(args.font)], check=True)
        solid_faces = len(faces)
        circle = [(math.cos(i * math.tau / 40), math.sin(i * math.tau / 40)) for i in range(40)]
        add_panels([(x * .72, 7.54 + y * .72, .342) for x, y in circle],
                   [artwork_uv(132 + x * 116.56, 372 - y * 116.56) for x, y in circle])
        add_panels([(-7.68, 5.83, .409), (7.68, 5.83, .409), (7.68, 6.58, .409), (-7.68, 6.58, .409)],
                   [artwork_uv(x, y) for x, y in ((0, 128), (2048, 128), (2048, 0), (0, 0))])
        make_mesh("Hanoi civic arch", (
            material_with_map("Civic structure", texture_path / "structure.png"),
            material_with_map("Civic banner", texture_path / "banner.png", .17),
        ), solid_faces)
        args.output.parent.mkdir(parents=True, exist_ok=True)
        bpy.ops.export_scene.gltf(
            filepath=str(args.output), export_format="GLB", export_yup=True,
            export_meshopt_compression_enable=True, export_meshopt_extension="EXT_meshopt_compression",
        )
        if args.render:
            preview(args.render)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--atlas", type=Path)
    parser.add_argument("--font", default=FONT, type=Path)
    parser.add_argument("--output", default=OUTPUT, type=Path)
    parser.add_argument("--render", type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else None)
    if args.atlas:
        atlas(args.atlas, args.font)
    else:
        build(args)

