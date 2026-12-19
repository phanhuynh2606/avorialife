"""Blender 5.3: blender -b --python-exit-code 1 -P scripts/build-trung-tam-sat-hach.py

Use -- --preview-dir <directory> to render QA views or -- --icons to render map
art (requires Python with Pillow). Metres, ground-centre origin and Blender -Y
frontage (glTF +Z). The repo's Meshopt codec preserves glyph vertex positions.
"""

import argparse
import math
import os
from pathlib import Path
import subprocess
import sys
import tempfile

import bmesh
import bpy
from mathutils import Matrix, Vector


ROOT = Path(__file__).resolve().parents[1]
DESTINATION = ROOT / "apps/web/public/models/city/npc_trung_tam_sat_hach.glb"
WIDTH, DEPTH, HEIGHT = 17.4, 8.9, 8.58
FRONT = -DEPTH / 2
FACADE = FRONT + .88
ARCH_X, ARCH_RADIUS, SPRING = 4.0, 2.25, 2.65
FONT = Path(os.environ.get("SAT_HACH_FONT", "C:/Windows/Fonts/arialbd.ttf"))
PALETTE = {
    "Ochre": "dca568", "Cream": "f0d7a5", "Teal": "244c48", "Tile": "a66147",
    "Terracotta": "894735", "Stone": "a38a6e", "Iron": "343d3a", "Brass": "d7a961",
    "Glass": "729394", "GlassLight": "a5b9aa", "Yard": "9a9286", "Red": "b44332",
    "White": "f4e6cb", "Paper": "e8cd9c", "Sign": "f0d7a5",
}


def linear_rgb(hex_color):
    def linear(c):
        return c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4

    return tuple(linear(int(hex_color[i:i + 2], 16) / 255) for i in (0, 2, 4))


def surface(name, roughness, warm_emission=0):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    material.use_backface_culling = True
    tree = material.node_tree
    shader = tree.nodes.get("Principled BSDF")
    color = tree.nodes.new("ShaderNodeVertexColor")
    color.layer_name = "COLOR_0"
    tree.links.new(color.outputs["Color"], shader.inputs["Base Color"])
    shader.inputs["Roughness"].default_value = roughness
    if warm_emission:
        shader.inputs["Emission Color"].default_value = (*linear_rgb("ffd299"), 1)
        shader.inputs["Emission Strength"].default_value = warm_emission
    return material


class Model:
    def __init__(self):
        self.parts = {key: bmesh.new() for key in PALETTE}
        self.letters = []

    def box(self, key, at, size, tilt=0):
        matrix = Matrix.Translation(at) @ Matrix.Rotation(tilt, 4, "X") @ Matrix.Diagonal((*size, 1))
        bmesh.ops.create_cube(self.parts[key], size=1, matrix=matrix)

    def prism(self, key, profile, front, rear):
        mesh = self.parts[key]
        near = [mesh.verts.new((x, front, z)) for x, z in profile]
        far = [mesh.verts.new((x, rear, z)) for x, z in profile]
        mesh.faces.new(near)
        mesh.faces.new(far[::-1])
        for i in range(len(near)):
            mesh.faces.new((near[i - 1], far[i - 1], far[i], near[i]))

    def lettering(self, body, at, width, height, key="Cream"):
        curve = bpy.data.curves.new(body, "FONT")
        curve.font = bpy.data.fonts.load(str(FONT), check_existing=True)
        curve.body, curve.align_x, curve.align_y = body, "CENTER", "CENTER"
        curve.resolution_u = 4
        obj = bpy.data.objects.new(body, curve)
        bpy.context.collection.objects.link(obj)
        mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        left, bottom = (min(v.co[i] for v in mesh.vertices) for i in (0, 1))
        right, top = (max(v.co[i] for v in mesh.vertices) for i in (0, 1))
        scale = min(width / (right - left), height / (top - bottom))
        x, y, z = at
        for vert in mesh.vertices:
            u, v, _ = vert.co
            vert.co = (x + (u - (left + right) / 2) * scale, y, z + (v - (bottom + top) / 2) * scale)
        glyphs = bmesh.new()
        glyphs.from_mesh(mesh)
        glyphs.normal_update()
        # These open glyphs all face the street; outward recalculation is ambiguous on a plane.
        bmesh.ops.reverse_faces(glyphs, faces=[face for face in glyphs.faces if face.normal.y > 0])
        glyphs.normal_update()
        assert glyphs.faces and all(face.normal.y < -.999 for face in glyphs.faces), body
        self.letters.append((key, glyphs))
        bpy.data.objects.remove(obj, do_unlink=True)
        bpy.data.meshes.remove(mesh)

    def finish(self):
        obj = bpy.data.objects.new("SM_TrungTamSatHach", bpy.data.meshes.new("TrungTamSatHach"))
        bpy.context.collection.objects.link(obj)
        obj.data.materials.append(surface("SatHach_Paint", .78))
        obj.data.materials.append(surface("SatHach_Glass", .24, warm_emission=.15))
        obj.data.materials.append(surface("SatHach_Sign", .78, warm_emission=.25))
        combined = bmesh.new()
        color_layer = combined.loops.layers.float_color.new("COLOR_0")
        for source in self.parts.values():
            bmesh.ops.recalc_face_normals(source, faces=list(source.faces))
        for name, source in [*self.parts.items(), *self.letters]:
            index = 2 if name == "Sign" else 1 if name in ("Glass", "GlassLight") else 0
            rgba = (*linear_rgb(PALETTE[name]), 1)
            vertices = {v: combined.verts.new(v.co) for v in source.verts}
            for face in source.faces:
                target = combined.faces.new([vertices[v] for v in face.verts])
                target.material_index = index
                for loop in target.loops:
                    loop[color_layer] = rgba
            source.free()
        combined.to_mesh(obj.data)
        combined.free()
        obj.data.color_attributes.active_color = obj.data.color_attributes["COLOR_0"]
        return obj


def ground_floor(model):
    box = model.box
    y = FACADE
    box("Stone", (0, 0, .012), (WIDTH, DEPTH, .024))
    # The side walls start behind the facade so their outside faces do not overlap.
    side_front = y + .32
    for x in (-8.48, 8.48):
        box("Ochre", (x, (side_front + 4.45) / 2, 3.58), (.44, 4.45 - side_front, 7.16))
    box("Ochre", (0, 4.32, 3.58), (16.54, .26, 7.16))
    box("Ochre", (-3.475, y + .16, 2.45), (10.45, .32, 4.90))
    box("Ochre", (7.475, y + .16, 2.45), (2.45, .32, 4.90))
    for x in (-7.95, .97, 7.95):
        box("Cream", (x, y - .09, 2.37), (.42, .2, 4.74))
        for z in (.19, .42, 3.9):
            box("Cream", (x, y - .12, z), (.56, .29, .16))

    # Keep the driving lane clear up to the rear doors.
    for i in range(20):
        a, b = (math.pi * j / 20 for j in (i, i + 1))

        def arc(angle, radius):
            return (ARCH_X + radius * math.cos(angle), SPRING + radius * math.sin(angle))

        p, q = arc(a, ARCH_RADIUS), arc(b, ARCH_RADIUS)
        model.prism("Ochre", (p, (p[0], 5.12), (q[0], 5.12), q), y+.02, y+.37)
        model.prism("Cream" if i % 2 else "Paper",
                    (p, arc(a, ARCH_RADIUS + .29), arc(b, ARCH_RADIUS + .29), q), y-.14, y+.015)
    for x in (ARCH_X - ARCH_RADIUS - .145, ARCH_X + ARCH_RADIUS + .145):
        box("Cream", (x, y - .064, SPRING / 2), (.29, .15, SPRING))

    # Recessed-looking glazing with transoms, mullions and reflected sky.
    box("Teal", (-4.65, y-.19, 1.99), (5.75, .14, 3.26))
    for col in range(5):
        x = -7.0 + col * 1.17
        box("Glass", (x, y-.27, 1.55), (1.09, .04, 2.27))
        box("GlassLight", (x, y-.27, 3.10), (1.09, .04, .77))
        box("Brass", (x, y-.295, .53), (1.03, .015, .07))
    box("Brass", (-4.28, y-.315, 1.37), (.042, .035, .33))
    box("Brass", (-5.02, y-.315, 1.37), (.042, .035, .33))
    model.lettering("VĂN PHÒNG LÝ THUYẾT", (-4.65, y-.299, 3.10), 3.9, .19, "Teal")
    box("Teal", (-.43, y-.07, 1.85), (1.62, .17, 1.79))
    box("Stone", (-.43, y-.167, 1.68), (1.4, .035, 1.31))
    model.lettering("BẢNG TIN", (-.43, y-.164, 2.57), 1.22, .2)
    for x, z, h in ((-.77, 1.88, .62), (-.12, 1.94, .49), (-.12, 1.37, .36)):
        box("Paper", (x, y-.191, z), (.47, .014, h))
        for row in range(3):
            box("Stone", (x, y-.201, z+.07-row*.072), (.32, .006, .02))

    box("Yard", (4.0, 0, .029), (4.47, DEPTH-.035, .011))
    for side in (-1, 1):
        x = ARCH_X + side * 2.39
        for i in range(8):
            box(("Red", "White")[i % 2], (x, -2.64 + i * .9, .086), (.24, .9, .12))
    # Cửa kính chia ô, lam gỗ, biển chỉ dẫn và đèn dưới vòm
    box("Cream", (4, 4.17, 2.25), (8.35, .04, 4.48))
    for i in range(-3,4):
        x = 4+i*1.09
        box("Teal", (x,4.11,1.09),(1.08,.08,2.16))
        box("GlassLight" if abs(i)>1 else "Glass", (x,4.055,1.28),(.98,.04,1.49))
        box("Brass",(x,4.015,.51),(.98,.025,.06))
        box("Cream",(x,4.015,1.78),(.98,.025,.04))
        for j in range(4):
            box("Tile",(x-.4+j*.26,4.055,3.72),(.165,.08,1.24))
    for side in (-1,1):
        x = 4+side*2.42
        box("Teal",(x,4.06,2.61),(.52,.14,.85))
        box("Sign", (x,3.97,2.61),(.27,.06,.58))
        box("Brass",(4+side*.47,3.99,1.13),(.04,.07,.55))
        box("Cream",(x,0,1.55),(.22,7.65,3.1))
        for z in (.38,1.04):
            box("Teal",(x-side*.12,0,z),(.06,7.65,.12))
        for yp in (-3,-.9,1.2,3.3):
            box("Teal",(x,yp,1.55),(.35,.25,3.1))
            box("Brass",(x,yp,2.94),(.41,.32,.13))
            box("Sign", (x-side*.2,yp,2.45),(.1,.23,.46))
            box("White",(4+side*1.86,yp,.044),(.095,1.92,.015))
    for yp in (-2,0,2):
        box("Cream",(4,yp,4.48),(3.2,.31,.13))
        box("Sign", (4,yp,4.38),(2.86,.19,.08))
    for yp in (-2.6,-.25,2.1):
        model.prism("White",[(3.46,.052),(4.54,.052),(4,.06)],yp,yp+.08)
    # Tầm mắt ở vạch xanh nhìn vào trong vòm, thấp hơn biển chính ngoài phố.
    box("Teal", (ARCH_X, 4.03, 2.6), (4.25, .05, .84))
    model.lettering("TRUNG TÂM SÁT HẠCH", (ARCH_X, 3.99, 2.78), 3.95, .32, "Sign")
    model.lettering("LỐI VÀO SA HÌNH A1 · B", (ARCH_X, 3.99, 2.41), 3.95, .30, "Sign")


def upper_floor(model):
    box = model.box
    y = FACADE
    box("Ochre", (0, y+.19, 6.03), (16.53, .42, 2.26))
    for z, h, thickness in ((4.94, .16, .54), (5.18, .12, .58), (7.17, .21, .7)):
        box("Cream", (0, y-.13, z), (17.25, thickness, h))
    box("Teal", (0, y-.39, 4.79), (16.0, .18, .82))
    for z in (4.42, 5.16):
        box("Brass", (0, y-.489, z), (15.8, .021, .026))
    model.lettering("TRUNG TÂM SÁT HẠCH", (0, y-.503, 4.79), 11.8, .54, "Sign")
    for x in (-6.19, -3.1, 0, 3.1, 6.19):
        box("Cream", (x, y-.04, 6.26), (1.67, .22, 1.66))
        box("Teal", (x, y-.166, 6.26), (1.38, .09, 1.43))
        for dx in (-.35, .35):
            for row in range(12):
                box("Teal", (x+dx, y-.23, 5.68+row*.105), (.63, .075, .059), -.38)
        for dx in (-.69, 0, .69):
            box("Iron", (x+dx, y-.261, 6.26), (.035, .05, 1.44))
        box("Cream", (x, y-.17, 7.04), (1.88, .45, .095))
        box("Cream", (x, y-.44, 5.49), (2.32, .87, .156))
        for z in (5.67, 6.27):
            box("Iron", (x, y-.835, z), (2.17, .044, .047))
            for side in (-1, 1):
                box("Iron", (x+side*1.07, y-.455, z), (.044, .78, .047))
        for i in range(11):
            xx = x + (i-5)*.212
            box("Iron", (xx, y-.835, 5.97), (.033, .043, .64))
            if i % 2 == 1:
                box("Iron", (xx, y-.835, 5.97), (.09, .041, .098))
        for side in (-1, 1):
            for offset in (.25, .49):
                box("Iron", (x+side*1.07, y-.835+offset, 5.97), (.042, .037, .64))
    for x in (-7.95, -4.65, -1.55, 1.55, 4.65, 7.95):
        box("Cream", (x, y-.058, 6.22), (.17, .17, 1.8))


def roof(model):
    roof_front = FRONT
    rear = DEPTH / 2
    ridge = (roof_front+rear)/2
    eave_z, ridge_z = 7.22, 8.48
    # The roof slope runs across depth, with closed side gables.
    for x in (-8.44, 8.19):
        mesh = model.parts["Ochre"]
        corners = [(roof_front+.06, eave_z), (rear-.02, eave_z), (ridge, ridge_z)]
        left = [mesh.verts.new((x, y, z)) for y, z in corners]
        right = [mesh.verts.new((x+.25, y, z)) for y, z in corners]
        mesh.faces.new(left)
        mesh.faces.new(right[::-1])
        for i in range(3):
            mesh.faces.new((left[i-1], right[i-1], right[i], left[i]))
    for edge in (roof_front, rear):
        rise = (ridge_z-eave_z)/(ridge-edge)
        angle = math.atan(rise)
        model.box("Terracotta", (0, (edge+ridge)/2, (ridge_z+eave_z)/2-.045),
                  (WIDTH, math.hypot(ridge-edge, ridge_z-eave_z)-.04, .074), angle)
        for row in range(9):
            y = edge + (ridge-edge)*(row+.5)/9
            z = eave_z+rise*(y-edge)
            for col in range(36):
                x = (col-17.5)*.476 + (.105 if row % 2 else -.105)
                color = "Terracotta" if (row*7+col*3+col//4) % 13 < 2 else "Tile"
                model.box(color, (x, y, z), (.458, .478, .077), angle)
    for col in range(36):
        model.box("Tile", ((col-17.5)*.48, ridge, 8.52), (.47, .26, .12))


def render_views(directory, icons):
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.render.resolution_x, scene.render.resolution_y = 1360, 880
    scene.render.resolution_percentage = 100
    shading = scene.display.shading
    shading.light, shading.color_type = "STUDIO", "VERTEX"
    shading.show_shadows, shading.show_cavity = True, True
    shading.cavity_type = "BOTH"
    shading.background_type, shading.background_color = "WORLD", (.2, .2, .2)
    scene.world = bpy.data.worlds.new("QA neutral")
    scene.world.color = (.22, .25, .28)
    bpy.ops.object.camera_add()
    camera = bpy.context.object
    scene.camera = camera
    camera.data.type = "ORTHO"
    def pose(position, target, scale):
        camera.location = position
        camera.rotation_euler = (Vector(target)-camera.location).to_track_quat("-Z", "Y").to_euler()
        camera.data.ortho_scale = scale

    if icons:
        scene.render.resolution_x = scene.render.resolution_y = 768
        scene.render.film_transparent = True
        scene.render.image_settings.color_mode = "RGBA"
        scene.view_settings.exposure = .55
        pose((19, -28, 20), (0, 0, 3.13), 22.6)
        with tempfile.TemporaryDirectory() as folder:
            image = Path(folder) / "poi.png"
            scene.render.filepath = str(image)
            bpy.ops.render.render(write_still=True)
            subprocess.run([os.environ.get("SAT_HACH_PYTHON", "python"), "-c", """
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageOps

source, public = map(Path, sys.argv[1:])
name = "trung_tam_sat_hach.webp"
with Image.open(source) as image:
    art = image.convert("RGBA")
art = art.crop(art.getbbox())
poi = Image.new("RGBA", (256, 256))
portrait = ImageOps.contain(art, (248, 248), Image.Resampling.LANCZOS)
poi.alpha_composite(portrait, ((256 - portrait.width) // 2, (256 - portrait.height) // 2))
poi.save(public / "icons/poi" / name, quality=94)

pin = Image.new("RGBA", (384, 384))
draw = ImageDraw.Draw(pin)
draw.ellipse((3, 3, 380, 380), fill="#513322")
draw.ellipse((15, 15, 368, 368), fill="#ca935c")
draw.ellipse((23, 23, 360, 360), fill="#f5dfaf")
building = ImageOps.contain(art, (290, 260), Image.Resampling.LANCZOS)
pin.alpha_composite(building, ((384 - building.width) // 2, (384 - building.height) // 2))
pin.resize((96, 96), Image.Resampling.LANCZOS).save(public / "icons/map" / name, quality=94)
""", str(image), str(ROOT / "apps/web/public")], check=True)

    if not directory:
        return
    scene.render.resolution_x, scene.render.resolution_y = 1360, 880
    scene.render.film_transparent = False
    scene.view_settings.exposure = 0
    bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, -.01))
    ground = bpy.context.object.data.color_attributes.new(name="COLOR_0", type="FLOAT_COLOR", domain="CORNER")
    for corner in ground.data:
        corner.color = (*linear_rgb("b6ada0"), 1)
    directory.mkdir(parents=True, exist_ok=True)
    for name, position, target, scale in (
        ("hero", (21, -30, 17), (0, 0, 3.4), 23),
        ("front", (0, -28, 4.27), (0, 0, 4.27), 20.8),
        ("gate", (2.45, -22, 4.5), (3, -.3, 2.4), 13.5),
    ):
        pose(position, target, scale)
        scene.render.filepath = str(directory / f"{name}.png")
        bpy.ops.render.render(write_still=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--preview-dir", type=Path)
    parser.add_argument("--icons", action="store_true")
    args = parser.parse_args(sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else [])
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = "METRIC"
    model = Model()
    ground_floor(model)
    upper_floor(model)
    roof(model)
    building = model.finish()
    assert not building.data.validate(), "Invalid mesh"
    building.data.calc_loop_triangles()
    triangles = len(building.data.loop_triangles)
    assert triangles <= 24_000, triangles
    assert len(building.data.materials) <= 3
    assert all(abs(actual-expected) < .002 for actual, expected in
               zip(building.dimensions, (WIDTH, DEPTH, HEIGHT))), building.dimensions
    assert abs(min(v.co.z for v in building.data.vertices)) < .001
    building.select_set(True)
    # Preserve the small glyph triangles through compression instead of quantizing positions.
    with tempfile.TemporaryDirectory(prefix=".sat-hach-", dir=DESTINATION.parent) as folder:
        raw = Path(folder) / "raw.glb"
        compressed = Path(folder) / DESTINATION.name
        bpy.ops.export_scene.gltf(filepath=str(raw), export_format="GLB", use_selection=True,
                                  export_yup=True, export_vertex_color="MATERIAL")
        subprocess.run(["node", str(ROOT / "scripts/city-glb-meshopt.mjs"),
                        "encode", str(raw), str(compressed)], check=True)
        compressed.replace(DESTINATION)
    print(f"{DESTINATION.name}: {triangles} triangles, {len(building.data.materials)} materials, "
          f"{DESTINATION.stat().st_size} bytes")
    if args.preview_dir or args.icons:
        render_views(args.preview_dir, args.icons)


if __name__ == "__main__":
    main()
