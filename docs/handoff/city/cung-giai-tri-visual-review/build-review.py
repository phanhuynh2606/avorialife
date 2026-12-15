"""Build the editable level-one Cung Giải Trí concept with Blender in background mode."""

from pathlib import Path
import json
import os
import re
from runpy import run_path
from math import cos, pi, sin

import bpy
import bmesh
from mathutils import Vector

ROOT = Path(__file__).resolve().parent
SOURCE = ROOT.parents[3] / "packages/game-config/src/interiors.ts"
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"


def material(name, rgb, metal=0, glow=0):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*rgb, 1)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*rgb, 1)
    shader.inputs["Roughness"].default_value = 0.55
    shader.inputs["Metallic"].default_value = metal
    shader.inputs["Emission Color"].default_value = (*rgb, 1)
    shader.inputs["Emission Strength"].default_value = glow
    return mat


cream = material("Vôi kem", (0.67, 0.46, 0.27))
wood = material("Gỗ nâu", (0.12, 0.044, 0.023))
brass = material("Đồng xước", (0.58, 0.29, 0.082), 0.44)
red = material("Gạch đỏ trầm", (0.27, 0.055, 0.036))
oxblood = material("Sơn đỏ rượu vang", (0.18, 0.020, 0.035))
featured_wood = material("Gỗ nhuộm sẫm", (0.048, 0.019, 0.016))
letter_brass = material("Đồng sáng chữ nổi", (0.82, 0.46, 0.15), 0.28, 0.16)
floor = material("Đất nung", (0.30, 0.15, 0.085))
floor_nodes = floor.node_tree.nodes
tile = floor_nodes.new("ShaderNodeTexBrick")
tile.inputs["Scale"].default_value = 1
tile.inputs["Brick Width"].default_value = 0.86
tile.inputs["Row Height"].default_value = 0.58
tile.inputs["Mortar Size"].default_value = 0.012
tile.inputs["Color1"].default_value = (0.28, 0.12, 0.058, 1)
tile.inputs["Color2"].default_value = (0.20, 0.071, 0.030, 1)
tile.inputs["Mortar"].default_value = (0.095, 0.051, 0.033, 1)
floor.node_tree.links.new(floor_nodes.new("ShaderNodeTexCoord").outputs["Object"], tile.inputs["Vector"])
floor.node_tree.links.new(tile.outputs["Color"], floor_nodes.get("Principled BSDF").inputs["Base Color"])
runner = material("Thảm rượu vang", (0.21, 0.026, 0.047))
green = material("Nỉ xanh", (0.041, 0.17, 0.091))
paper = material("Ô bàn cờ", (0.73, 0.58, 0.35))
bulb = material("Kính opal", (1, 0.70, 0.35), glow=1.7)


def finish(name, mat):
    obj = bpy.context.object
    obj.name = name
    obj.data.materials.append(mat)
    return obj


def box(name, at, size, mat):
    bpy.ops.mesh.primitive_cube_add(size=1, location=at)
    obj = finish(name, mat)
    obj.dimensions = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return obj


def cylinder(name, at, radius, depth, mat, tip=None, vertices=20):
    bpy.ops.mesh.primitive_cone_add(
        vertices=vertices, radius1=radius, radius2=radius if tip is None else tip,
        depth=depth, location=at,
    )
    return finish(name, mat)


def aim(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()


def area(name, at, target, energy, size, color):
    data = bpy.data.lights.new(name, "AREA")
    data.energy, data.size, data.color = energy, size, color
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    obj.location = at
    aim(obj, target)


def volume(obj):
    mesh = bmesh.new()
    mesh.from_mesh(obj.data)
    value = mesh.calc_volume()
    assert all(edge.is_manifold for edge in mesh.edges), obj.name
    mesh.free()
    return value


box("Sàn kết cấu", (0, 15, -0.11), (40.4, 30.4, 0.22), floor)
box("Trần kết cấu", (0, 15, 7.12), (40.4, 30.4, 0.24), cream)
for x in (-20.1, 20.1):
    box("Tường hông", (x, 15, 3.5), (0.2, 30.4, 7), cream)
    box("Ốp chân tường", (x * 0.992, 15, 0.7), (0.12, 30, 1.4), wood)
box("Tường cuối", (0, 30.1, 3.5), (40.4, 0.2, 7), cream)
front = box("Tường mặt tiền", (0, -0.13, 3.5), (40.4, 0.3, 7), cream)
# The wood frame defines the 3.04 × 3.17 m opening. Recess plaster by 1 cm.
cutter = box("Cutter cửa chính", (0, -0.13, 1.49), (3.06, 0.6, 3.38), cream)
before = volume(front)
bpy.context.view_layer.objects.active = front
mod = front.modifiers.new("Cửa chính 3,04 m", "BOOLEAN")
mod.operation, mod.solver, mod.object = "DIFFERENCE", "EXACT", cutter
bpy.ops.object.modifier_apply(modifier=mod.name)
bpy.data.objects.remove(cutter, do_unlink=True)
removed = before - volume(front)
assert abs(removed - 3.06 * 0.30 * 3.18) < 0.001
box("Sân vào", (0, -1.35, -0.11), (6, 2.4, 0.22), floor)
for x in (-1.63, 1.63):
    box("Trụ gỗ cửa", (x, -0.10, 1.585), (0.22, 0.44, 3.17), wood)
    box("Viền đồng lối đi", (x, 10.32, 0.012), (0.045, 20.14, 0.009), brass)
box("Đà cửa", (0, -0.10, 3.29), (3.48, 0.44, 0.24), wood)
box("Thảm trục giữa", (0, 10.2, 0.006), (3.5, 20.4, 0.012), runner)
box("Ốp gỗ chân tường cuối", (0, 29.92, 0.65), (40, 0.16, 1.3), wood)
box("Đế mảng Tỷ Phú", (0, 29.79, 2.66), (11, 0.38, 5.32), featured_wood)
box("Mảng sơn đỏ Tỷ Phú", (0, 29.52, 2.65), (10.68, 0.18, 5.04), oxblood)
box("Nền chữ Tỷ Phú", (0, 29.37, 3.11), (7.8, 0.14, 2.13), featured_wood)
for x in (-5.26, 5.26):
    box("Nẹp đồng đứng", (x, 29.4, 2.65), (0.06, 0.085, 5), brass)
for z in (0.2, 5.1):
    box("Nẹp đồng ngang", (0, 29.4, z), (10.52, 0.085, 0.06), brass)
for side in (-1, 1):
    for i in range(5):
        height = 2.8 + 0.36 * i
        box("Nan gỗ mảng Tỷ Phú", (side * (4.02 + 0.24 * i), 29.33, 2.65),
            (0.10, 0.22, height), wood)
    box("Chỉ đồng biển Tỷ Phú", (0, 29.28, 3.11 + side * 0.97), (7.6, 0.06, 0.044), letter_brass)

font_path = Path(os.environ.get("WINDIR", "C:/Windows")) / "Fonts/timesbd.ttf"
font = bpy.data.fonts.load(str(font_path))
bpy.ops.object.text_add(location=(0, 29.23, 3.13), rotation=(pi / 2, 0, 0))
sign = finish("Biển Tỷ Phú", letter_brass)
sign.data.body = "TỶ PHÚ"
sign.data.font = font
sign.data.align_x = "CENTER"
sign.data.align_y = "CENTER"
sign.data.size = 1.86
sign.data.space_character = 1.15
sign.data.extrude = 0.035
sign.data.bevel_depth = 0.009
bpy.ops.object.convert(target="MESH")
sign = bpy.context.object
assert 3 < sign.dimensions.x < 7.5 and len(sign.data.polygons) > 100
bpy.data.fonts.remove(font)

for x in (-12.0, 12.0):
    box("Dầm dọc trần", (x, 15, 6.81), (0.34, 30, 0.38), wood)
for y in (3, 9, 15, 21, 27):
    box("Dầm ngang trần", (0, y, 6.73), (40, 0.36, 0.26), wood)


def chair(x, y, angle):
    for u, v in ((-0.17, -0.17), (-0.17, 0.17), (0.17, -0.17), (0.17, 0.17)):
        leg = box("Ghế · chân gỗ", (x + u * cos(angle) - v * sin(angle), y + u * sin(angle) + v * cos(angle), 0.23),
                  (0.06, 0.06, 0.46), wood)
        leg.rotation_euler.z = angle
    cushion = box("Ghế · đệm", (x, y, 0.48), (0.48, 0.48, 0.06), red)
    cushion.rotation_euler.z = angle
    back = box("Ghế · tựa", (x + 0.19 * cos(angle), y + 0.19 * sin(angle), 0.73), (0.06, 0.44, 0.47), wood)
    back.rotation_euler.z = angle


def pendant(x, y, radius, h):
    cylinder("Dây đèn", (x, y, (h + 7) / 2), 0.016, 7 - h, wood, vertices=8)
    cylinder("Chụp đồng", (x, y, h), radius, 0.32, brass, tip=radius * 0.36)
    cylinder("Mặt opal", (x, y, h - 0.165), radius * 0.91, 0.035, bulb)


table_rows = re.findall(
    r'\{ game: "(\w+)", x: ([\d.]+), y: ([\d.]+), kind: "(\w+)" \}',
    SOURCE.read_text(encoding="utf-8"),
)
assert len(table_rows) == 16
for game, sx, sy, kind in table_rows:
    x, y = float(sx) - 20, 30 - float(sy)
    hero = kind == "big"
    top = 3.3 if hero else 1.65
    if kind == "round":
        cylinder(game, (x, y, 0.77), 1.06, 0.12, wood)
        cylinder("Mặt nỉ", (x, y, 0.839), 0.97, 0.018, green)
    else:
        box(game, (x, y, 0.77), (top, top * 0.78, 0.12), wood)
        box("Mặt bàn", (x, y, 0.839), (top * 0.9, top * 0.68, 0.018), paper)
        for row in range(4):
            for column in range(4):
                if (row + column) % 2:
                    box("Ô cờ", (x + (row - 1.5) * top * 0.20, y + (column - 1.5) * top * 0.15, 0.851),
                        (top * 0.19, top * 0.14, 0.006), red if hero else wood)
    cylinder("Chân bàn", (x, y, 0.36), 0.37, 0.72, wood, tip=0.20, vertices=12)
    for i in range(4):
        angle = i * pi / 2
        reach = 2.0 if hero else 1.35
        chair(x + reach * cos(angle), y + reach * sin(angle), angle)
    pendant(x, y, 0.9 if hero else 0.39, 4.15 if hero else 4.7)

run_path(str(ROOT / "table-finishes.py"))["apply_table_finishes"](scene)

box("Quầy anh Phúc", (-12, 3, 0.55), (5, 1.2, 1.1), wood)
box("Mặt quầy", (-12, 3, 1.15), (5.12, 1.32, 0.10), paper)
for x in (7.3, 11.8):
    box("Ghế chờ", (x, 3, 0.25), (3.6, 1, 0.50), wood)
    box("Tựa ghế chờ", (x, 2.55, 0.66), (3.6, 0.10, 0.55), wood)
for i in range(16):
    height = (i + 1) * 3.5 / 16
    box("Bậc thang tầng hai", (19.1, 2 + (i + 0.5) * 5.5 / 16, height / 2), (1.8, 5.5 / 16, height), wood)
for y in (6, 15, 23):
    for x in (-10, 10):
        area("Ánh sáng nền", (x, y, 6.5), (x, y, 0.1), 720, 7, (1, 0.94, 0.89))
area("Đèn chính bàn Tỷ Phú", (0, 24.5, 5.8), (0, 24.5, 0), 980, 2.7, (1, 0.82, 0.61))
for side in (-1, 1):
    area("Rọi vân gỗ Tỷ Phú", (side * 4.2, 27.6, 5.0), (side * 4.1, 29.25, 2.75), 200, 1.7, (1, 0.76, 0.57))
area("Sáng từ cửa", (0, 0.5, 4.2), (0, 12, 1), 900, 5, (1, 0.94, 0.88))
scene.world = bpy.data.worlds.new("Ánh sáng môi trường")
scene.world.use_nodes = True
scene.world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.20
scene.render.engine = "CYCLES"
scene.view_settings.look = "AgX - Medium High Contrast"
scene.view_settings.exposure = -0.25
scene.cycles.samples = 16
scene.cycles.use_denoising = True
scene.render.resolution_x, scene.render.resolution_y = 1120, 630
scene.render.resolution_percentage = 100
bpy.ops.object.camera_add(location=(0, 0.95, 1.85))
camera = bpy.context.object
camera.data.lens = 26
aim(camera, (0, 24.5, 2.15))
scene.camera = camera
scene.render.filepath = str(ROOT / "renders/entrance.png")
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "cung-giai-tri-review.blend"))
bpy.ops.render.render(write_still=True)
camera.location = (10, 8, 3.4)
aim(camera, (0.5, 23, 2.1))
scene.render.filepath = str(ROOT / "renders/overview.png")
bpy.ops.render.render(write_still=True)
camera.location = (5.8, 18.7, 2.3)
camera.data.lens = 32
aim(camera, (0.1, 27.4, 2.26))
scene.render.filepath = str(ROOT / "renders/ty-phu-detail.png")
bpy.ops.render.render(write_still=True)
(ROOT / "renders" / "model-check.json").write_text(json.dumps({
    "tableSlots": len(table_rows),
    "arrivalClearWidthMeters": 3.04,
    "arrivalClearHeightMeters": 3.17,
    "frontWallRemovedCubicMeters": round(removed, 4),
    "frontWallManifold": True,
    "featuredSignWidthMeters": round(sign.dimensions.x, 3),
}), encoding="utf-8")
