import json
import math
import re
from pathlib import Path

import bpy
from mathutils import Vector


folder = Path(__file__).resolve().parent
repo = folder.parents[2]
config = (repo / "packages/game-config/src/interiors.ts").read_text(encoding="utf-8")
vehicles = repo / "apps/web/public/models/vehicles"
slots = re.findall(
    r'car: "(\w+)", x: ([\d.]+), y: ([\d.]+), yaw: (-?[\d.]+)(, spin: true)?',
    config,
)
assert len(slots) == 9
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
ceiling = []


def finish(name, hex_color, roughness=0.6, metallic=0, emission=0):
    color = tuple(int(hex_color[i:i + 2], 16) / 255 for i in (0, 2, 4))
    color = tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in color)
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metallic
    shader.inputs["Emission Color"].default_value = (*color, 1)
    shader.inputs["Emission Strength"].default_value = emission
    return mat


stone = finish("Đá xám ấm", "8c8275", 0.46)
carpet = finish("Thảm đỏ rượu", "672632", 0.92)
walnut = finish("Gỗ nâu", "744633", 0.62)
charcoal = finish("Than", "292729", 0.34)
plaster = finish("Thạch cao", "bbb0a1")
ceiling_finish = finish("Trần màu khói", "4c4140", 0.76)
brass = finish("Đồng xước", "c69c65", 0.4, 0.45)
diffuser = finish("Tán sáng", "fff2d8", emission=2.5)
strip = finish("Hắt sáng đồng", "e9b984", emission=1.4)
zone = finish("Sàn khu xe", "aaa098")
hero_floor = finish("Bệ đá xe cổ", "584047")
floor_joint = finish("Mạch đá", "7d7267", 0.52)
stage_height = 0.26
hero_height = 0.48
glass = finish("Kính cửa", "cbdbe1", 0.12)
glass.node_tree.nodes.get("Principled BSDF").inputs["Alpha"].default_value = 0.24


def style(obj, name, mat):
    obj.name = name
    obj.data.materials.append(mat)
    return obj


def box(name, x, y, z, width, depth, height, mat):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, -y, z))
    obj = style(bpy.context.object, name, mat)
    obj.scale = (width, depth, height)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return obj


def disc(name, x, y, z, radius, depth, mat):
    bpy.ops.mesh.primitive_cylinder_add(vertices=56, radius=radius, depth=depth, location=(x, -y, z))
    return style(bpy.context.object, name, mat)


def ring(name, x, y, z, radius, tube, mat):
    bpy.ops.mesh.primitive_torus_add(major_radius=radius, minor_radius=tube, major_segments=56, minor_segments=8, location=(x, -y, z))
    return style(bpy.context.object, name, mat)


def light(name, kind, x, y, z, power, color):
    data = bpy.data.lights.new(name, kind)
    data.energy = power
    data.color = color
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    obj.location = (x, -y, z)
    return obj


def aim(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()


box("Sàn", 22, 15, -0.1, 44, 30, 0.2, stone)
for x in range(4, 44, 4):
    box("Mạch đá dọc", x, 15, 0.001, 0.022, 30, 0.002, floor_joint)
for y in range(4, 30, 4):
    box("Mạch đá ngang", 22, y, 0.0015, 44, 0.022, 0.002, floor_joint)
box("Tường sau", 22, -0.1, 3.5, 44, 0.2, 7, plaster)
for x in (-0.1, 44.1):
    box("Tường hông", x, 15, 3.5, 0.2, 30, 7, plaster)
    box("Ốp chân tường", x + (0.12 if x < 0 else -0.12), 15, 0.7, 0.06, 30, 1.4, walnut)
ceiling.append(box("Trần", 22, 15, 7.1, 44, 30, 0.2, ceiling_finish))
front = box("Mặt kính có ô cửa", 22, 30.05, 3.5, 44, 0.12, 7, glass)
cutter = box("Ô cửa 3,2 × 3,33 m", 22, 30.05, 1.65, 3.2, 0.45, 3.36, charcoal)
modifier = front.modifiers.new("Ô cửa", "BOOLEAN")
modifier.operation = "DIFFERENCE"
modifier.solver = "EXACT"
modifier.object = cutter
bpy.context.view_layer.objects.active = front
bpy.ops.object.modifier_apply(modifier=modifier.name)
bpy.data.objects.remove(cutter, do_unlink=True)
for x in [0, 4, 8, 12, 16, 20.4, 23.6, 28, 32, 36, 40, 44]:
    box("Khung kính", x, 30.05, 3.5, 0.12, 0.14, 7, charcoal)
box("Đà cửa", 22, 30.05, 3.25, 3.36, 0.2, 0.16, charcoal)
for x in (21.22, 22.78):
    box("Cánh kính", x, 30.05, 1.6, 1.5, 0.05, 3.1, glass)
    box("Tay nắm", x + (0.6 if x < 22 else -0.6), 29.97, 1.6, 0.05, 0.05, 0.9, brass)

box("Lối chính", 22, 24.75, 0.003, 3.2, 10.5, 0.006, carpet)
for edge in (-1.58, 1.58):
    box("Chỉ đồng dọc lối chính", 22 + edge, 24.75, 0.008, 0.048, 10.5, 0.002, brass)
box("Thảm cửa", 22, 29.2, 0.008, 3, 1.6, 0.012, carpet)
box("Khu Phổ thông", 9.5, 17.75, -0.02, 16, 13.5, 0.05, zone)
box("Khu Sang trọng", 37.25, 17.75, -0.02, 10.5, 13.5, 0.05, zone)
box("Khu Huyền thoại", 22, 16, 0.017, 7, 7, 0.05, hero_floor)
box("Sân khấu", 22, 5.5, stage_height / 2, 30, 9, stage_height, charcoal)
box("Nẹp sân khấu", 22, 9.95, stage_height + 0.02, 30, 0.1, 0.04, brass)
box("Vách sân khấu", 22, 0.18, 3.5, 30, 0.36, 7, charcoal)
center_bay = finish("Ốp giữa màu than tím", "2d2b34", 0.76)
side_bay = finish("Ốp bên màu đất nung", "663d35", 0.76)
for bay in (-1, 0, 1):
    x = 22 + bay * 10
    box("Hốc ốp sân khấu", x, 0.5, 3.12, 9.2, 0.30, 5.75, side_bay if bay else center_bay)
    box("Chỉ sáng ngang", x, 0.67, 5.79, 8.5, 0.035, 0.045, strip)
    for side in (-1, 1):
        box("Trụ ốp gỗ", x + side * 4.36, 0.68, 3.12, 0.29, 0.23, 5.75, walnut)
        box("Chỉ sáng dọc", x + side * 4.3, 0.804, 3.12, 0.036, 0.016, 5.4, strip)
for side in (-1, 1):
    for i in range(5):
        box("Lam gỗ cạnh vách", 22 + side * (14.62 + i * 0.24), 0.34, 3.12, 0.12, 0.3, 5.75, walnut)
box("Quầy lễ tân", 8, 26.5, 0.55, 5, 1.2, 1.1, walnut)
box("Mặt quầy", 8, 26.5, 1.12, 5.1, 1.3, 0.05, stone)
leather = finish("Da nâu", "6e4b3a")
green = finish("Lá xanh trầm", "596847", 0.82)
for x in (34.8, 39.3):
    box("Sofa", x, 26, 0.25, 3.6, 1, 0.5, leather)
    box("Tựa sofa", x, 26.36, 0.73, 3.52, 0.22, 0.64, leather)
box("Bàn chờ", 36.5, 27.7, 0.25, 1.8, 1, 0.5, stone)
for x, y in [(2, 28.5), (42, 28.5), (17.5, 28.5), (26.5, 28.5), (2, 11), (42, 11)]:
    disc("Chậu cây", x, y, 0.35, 0.35, 0.7, stone)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.51, location=(x, -y, 1.02))
    style(bpy.context.object, "Tán cây", green)

for car, sx, sy, syaw, spin in slots:
    x, y, yaw = float(sx), float(sy), float(syaw)
    base = stage_height if y < 10 else 0
    hero = car == "classic"
    platform_height = hero_height if hero else (0.2 if spin else 0.16)
    if spin:
        disc("Bệ xoay " + car, x, y, base + platform_height / 2, 3 if hero else 2.7, platform_height, charcoal)
    else:
        platform = box("Bệ " + car, x, y, base + 0.08, 3, 5.4, 0.16, stone)
        platform.rotation_euler.z = yaw
    if hero:
        ring("Viền đồng xe cổ", x, y, hero_height + 0.004, 2.937, 0.027, brass)
        ring("Nẹp chân bệ", x, y, 0.12, 3.005, 0.026, brass)
    source = vehicles / ("car_hatchback.glb" if car == "car" else car + ".glb")
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(source))
    imported = set(bpy.data.objects) - before
    meshes = [obj for obj in imported if obj.type == "MESH"]
    assert meshes, source
    for material in {mat for obj in meshes for mat in obj.data.materials if mat}:
        shader = next((node for node in material.node_tree.nodes if node.type == "BSDF_PRINCIPLED"), None)
        if shader is None:
            continue
        roughness = shader.inputs["Roughness"]
        metalness = shader.inputs["Metallic"]
        if material.name.split(".")[0] == "Glass" and shader.inputs["Base Color"].is_linked:
            tree = material.node_tree
            base_color = shader.inputs["Base Color"]
            source = base_color.links[0].from_socket
            tint = tree.nodes.new("ShaderNodeMixRGB")
            tint.blend_type = "MULTIPLY"
            tint.inputs[0].default_value = 1
            tint.inputs[2].default_value = (0.13, 0.22, 0.25, 1)
            tree.links.new(source, tint.inputs[1])
            tree.links.new(tint.outputs[0], base_color)
            roughness.default_value = 0.22
        if shader.inputs["Base Color"].is_linked and not roughness.is_linked and roughness.default_value > 0.82:
            roughness.default_value = max(0.58, roughness.default_value * 0.65)
            if not metalness.is_linked:
                metalness.default_value = min(metalness.default_value, 0.28)
        shader.inputs["Emission Strength"].default_value *= 0.28
    model_bottom = min((obj.matrix_world @ Vector(corner)).z for obj in meshes for corner in obj.bound_box)
    anchor = bpy.data.objects.new(car, None)
    scene.collection.objects.link(anchor)
    for obj in imported:
        if obj.parent is None:
            obj.parent = anchor
    anchor.location = (x, -y, base + platform_height - model_bottom)
    anchor.rotation_euler.z = 0.9 if hero else yaw
    offset = 3.65 if base else 3.3
    bx = x + (2.45 if hero else (1.55 if base else offset * math.sin(yaw)))
    by = y + offset * math.cos(yaw)
    stand = box("Chân bảng " + car, bx, by, base + 0.33, 0.16, 0.16, 0.66, charcoal)
    board = box("Mặt bảng " + car, bx, by, base + 0.74, 1.35, 0.055, 0.85, charcoal)
    board.rotation_euler = (0.38, 0, yaw)
    foot = box("Đế bảng " + car, bx, by, base + 0.025, 0.68, 0.44, 0.05, charcoal)
    foot.rotation_euler.z = yaw

for side in (0.22, 0.78):
    for depth in (0.22, 0.68):
        x, y = 44 * side, 30 * depth
        ceiling.append(box("Thân đèn", x, y, 6.94, 0.42, 7, 0.12, charcoal))
        ceiling.append(box("Tán đèn", x, y, 6.876, 0.29, 6.8, 0.008, diffuser))
        fill = light("Đèn khu xe", "AREA", x, y, 6.83, 900, (1, 0.93, 0.84))
        fill.data.shape = "RECTANGLE"
        fill.data.size = 0.5
        fill.data.size_y = 6.5
ceiling.append(ring("Đèn vòng xe cổ", 22, 16, 6.88, 2.2, 0.12, charcoal))
ceiling.append(ring("Tán đèn vòng", 22, 16, 6.755, 2.2, 0.032, diffuser))
ceiling.append(box("Thân đèn cửa", 22, 28, 6.91, 3.1, 0.28, 0.18, charcoal))
ceiling.append(box("Tán đèn cửa", 22, 28, 6.815, 2.92, 0.16, 0.008, diffuser))
entry_fill = light("Đèn chiếu lối vào", "AREA", 22, 28, 6.77, 620, (1, 0.88, 0.78))
entry_fill.data.shape = "RECTANGLE"
entry_fill.data.size = 2.92
entry_fill.data.size_y = 0.16
spot = light("Đèn rọi xe cổ", "SPOT", 20.4, 17.5, 6.73, 2650, (1, 0.92, 0.82))
spot.data.spot_size = 1.02
spot.data.spot_blend = 0.64
spot.data.shadow_soft_size = 0.55
aim(spot, (22, -16, 0))
rim = light("Đèn viền xe cổ", "AREA", 24.1, 14.2, 3.8, 115, (0.68, 0.79, 1))
rim.data.size = 1.2
aim(rim, (22, -16, 0.85))

world = bpy.data.worlds.new("Ánh sáng nền")
world.use_nodes = True
world.node_tree.nodes.get("Background").inputs[0].default_value = (0.65, 0.71, 0.78, 1)
world.node_tree.nodes.get("Background").inputs[1].default_value = 0.32
scene.world = world

bpy.ops.object.camera_add(location=(22, -28.4, 1.85))
camera = bpy.context.object
camera.name = "Góc nhìn từ cửa"
camera.data.lens = 24
aim(camera, (22, -14, 1.9))
scene.camera = camera
scene.render.engine = "CYCLES"
scene.cycles.samples = 12
scene.cycles.use_denoising = True
scene.render.resolution_x = 900
scene.render.resolution_y = 560
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "PNG"
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=str(folder / "showroom-anh-khoa.blend"))
scene.render.filepath = str(folder / "renders" / "tu-cua-vao.png")
bpy.ops.render.render(write_still=True)

scene.render.engine = "BLENDER_WORKBENCH"
shading = scene.display.shading
shading.light = "FLAT"
shading.color_type = "SINGLE"
shading.single_color = (0.6, 0.6, 0.6)
shading.show_object_outline = True
shading.show_shadows = False
shading.show_cavity = True
camera.data.type = "ORTHO"
camera.data.ortho_scale = 46
camera.location = (22, -15, 36)
camera.rotation_euler = (0, 0, 0)
scene.render.resolution_y = 650
for obj in ceiling:
    obj.hide_render = True
scene.render.filepath = str(folder / "plans" / "mat-bang.png")
bpy.ops.render.render(write_still=True)

# The reflected ceiling plan contains only the overhead assemblies and room outline.
for obj in scene.objects:
    if obj.type == "MESH":
        obj.hide_render = obj not in ceiling or obj.name == "Trần"
scene.render.filepath = str(folder / "plans" / "tran-phan-chieu.png")
bpy.ops.render.render(write_still=True)
print(json.dumps({"cars": len(slots), "objects": len(scene.objects)}))
