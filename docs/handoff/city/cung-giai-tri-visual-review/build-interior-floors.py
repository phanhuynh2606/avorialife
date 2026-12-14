"""Extend the base Blender review into the three room scenes used by Avoria Life."""

import json
import os
import re
import sys
from math import atan2, pi
from pathlib import Path
from runpy import run_path

import bmesh
import bpy
from mathutils import Vector

ROOT = Path(bpy.data.filepath).parent
CONFIG = (ROOT.parents[3] / "packages/game-config/src/interiors.ts").read_text(encoding="utf-8")
STAIRS = [
    (30 - float(start), 30 - float(end), float(left) - 20, float(right) - 20, float(rise))
    for start, end, left, right, rise in re.findall(
        r'axis: "y", from: ([\d.]+), to: ([\d.]+), c0: ([\d.]+), c1: ([\d.]+), rail: [\d.]+, rise: ([\d.]+)',
        CONFIG,
    )
]
assert len(STAIRS) == 2

base = bpy.context.scene
scenes = [base]
for _ in range(2):
    bpy.context.window.scene = base
    bpy.ops.scene.new(type="FULL_COPY")
    scenes.append(bpy.context.scene)

wood = bpy.data.materials["Gỗ nâu"]
brass = bpy.data.materials["Đồng xước"]
gold = bpy.data.materials["Đồng sáng chữ nổi"]
font_path = Path(os.environ.get("WINDIR", "C:/Windows")) / "Fonts/timesbd.ttf"
font = bpy.data.fonts.load(str(font_path), check_existing=True)


def material(name, color):
    mat = bpy.data.materials["Sơn đỏ rượu vang"].copy()
    mat.name = name
    mat.diffuse_color = (*color, 1)
    mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*color, 1)
    return mat


def box(name, center, size, mat):
    bpy.ops.mesh.primitive_cube_add(size=1, location=center)
    obj = bpy.context.object
    obj.name = name
    obj.scale = size
    obj.data.materials.append(mat)
    return obj


def label(name, center, size, yaw=0):
    bpy.ops.object.text_add(location=center, rotation=(pi / 2, 0, yaw))
    obj = bpy.context.object
    obj.name = name
    obj.data.body = name
    obj.data.font = font
    obj.data.align_x = "CENTER"
    obj.data.align_y = "CENTER"
    obj.data.size = size
    obj.data.extrude = 0.012
    obj.data.materials.append(gold)
    bpy.ops.object.convert(target="MESH")


def volume(obj):
    mesh = bmesh.new()
    mesh.from_mesh(obj.data)
    assert all(edge.is_manifold for edge in mesh.edges)
    value = mesh.calc_volume()
    mesh.free()
    return value


def upper_landing(end, left, right, rise, accent, target_floor):
    """Carry the player from the final tread into a supported upper corridor."""
    landing_depth, passage_depth = 1.8, 3.2
    opening_width, opening_height, wall_depth = 1.54, 2.35, 0.20
    mid, width = (left + right) / 2, right - left
    opening_y = end + landing_depth
    far_y = opening_y + passage_depth

    box("Chiếu tới bằng phẳng", (mid, end + landing_depth / 2, rise - 0.12),
        (width, landing_depth, 0.24), wood)
    box("Sàn hành lang tầng trên", (mid, (opening_y + far_y) / 2, rise - 0.12),
        (width, passage_depth, 0.24), wood)
    box("Dầm đỡ chiếu tới và hành lang", (right - 0.20, (end + far_y) / 2, rise - 0.38),
        (0.40, far_y - end, 0.28), wood)
    box("Dầm biên dưới sàn", (left + 0.12, (end + far_y) / 2, rise - 0.30),
        (0.24, far_y - end, 0.12), wood)
    for offset in (0.45, 1.32, 2.45, 3.58, 4.70):
        box("Tay chống đỡ sàn trên tường", (right - width / 2, end + offset, rise - 0.37),
            (width - 0.04, 0.19, 0.28), wood)

    # The sloping rail already has a post at the landing.
    rail_length = landing_depth - wall_depth / 2 - 0.09
    for offset in (0.52, 1.04, rail_length - 0.04):
        box("Cột lan can chiếu tới", (left + 0.07, end + offset, rise + 0.50),
            (0.064, 0.064, 1.0), brass)
    box("Lan can ngang nối tay vịn thang", (left + 0.07, end + rail_length / 2, rise + 0.98),
        (0.12, rail_length, 0.10), wood)
    box("Thanh dưới lan can chiếu tới", (left + 0.07, end + rail_length / 2, rise + 0.40),
        (0.055, rail_length, 0.055), brass)

    wall = box("Vách ngang lối vào hành lang", (mid, opening_y, rise + 1.29),
               (width, wall_depth, 2.58), accent)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    before = volume(wall)
    cutter = box("Cutter cửa hành lang trên", (mid, opening_y, rise + (opening_height - 0.06) / 2),
                 (opening_width, wall_depth + 0.20, opening_height + 0.06), wood)
    bpy.context.view_layer.objects.active = wall
    modifier = wall.modifiers.new("Cửa xuyên vách", "BOOLEAN")
    modifier.operation, modifier.solver, modifier.object = "DIFFERENCE", "EXACT", cutter
    bpy.ops.object.modifier_apply(modifier=modifier.name)
    bpy.data.objects.remove(cutter, do_unlink=True)
    assert abs(before - volume(wall) - opening_width * opening_height * wall_depth) < 0.002

    # Mount the trim on the wall face, clear of the door reveal and handrails.
    for side in (-1, 1):
        box("Nẹp đứng cửa hành lang", (mid + side * (opening_width / 2 + 0.031), opening_y - 0.145, rise + opening_height / 2),
            (0.062, 0.09, opening_height), brass)
    box("Nẹp ngang cửa hành lang", (mid, opening_y - 0.145, rise + opening_height + 0.035),
        (opening_width + 0.124, 0.09, 0.07), brass)

    turn_width = 1.65
    box("Vách trái hành lang", (left + 0.056, (opening_y + far_y - turn_width) / 2, rise + 1.29),
        (0.112, passage_depth - turn_width, 2.58), accent)
    box("Sàn hành lang rẽ trái", (left - 0.90, far_y - turn_width / 2, rise - 0.12),
        (1.8, turn_width, 0.24), wood)
    box("Vách cuối hành lang", (mid - 0.90, far_y, rise + 1.29),
        (width + 1.8, 0.15, 2.58), accent)
    box("Nền biển rẽ trái", (mid, far_y - 0.12, rise + 1.73), (1.38, 0.095, 0.36), wood)
    label(f"TẦNG {target_floor}", (mid + 0.15, far_y - 0.176, rise + 1.73), 0.25)
    arrow = bpy.data.meshes.new("Mũi tên rẽ trái")
    points = [(-0.61, 0), (-0.45, -0.092), (-0.45, -0.038), (-0.32, -0.038),
              (-0.32, 0.038), (-0.45, 0.038), (-0.45, 0.092)]
    arrow.from_pydata([(mid + x, far_y - 0.178, rise + 1.73 + z) for x, z in points], [], [tuple(range(7))])
    arrow.materials.append(gold)
    bpy.context.scene.collection.objects.link(bpy.data.objects.new("Mũi tên rẽ trái", arrow))
    box("Tay vịn hành lang rẽ", (left - 0.90, far_y - turn_width + 0.06, rise + 0.98),
        (1.80, 0.10, 0.10), wood)
    for x in (left - 1.72, left - 1.15, left - 0.58, left - 0.04):
        box("Cột bảo vệ hành lang rẽ", (x, far_y - turn_width + 0.06, rise + 0.5),
            (0.064, 0.064, 1.0), brass)
    box("Sảnh tầng trên sau lối rẽ", (left - 2.995, far_y - 0.9, rise - 0.12),
        (2.39, 3.0, 0.24), wood)
    for x, y, span_x, span_y in (
        (left - 4.14, far_y - 0.9, 0.10, 3.0),
        (left - 2.99, far_y - 2.35, 2.4, 0.10),
        (left - 2.99, far_y + 0.55, 2.4, 0.10),
    ):
        box("Lan can sảnh tầng trên", (x, y, rise + 0.50), (span_x, span_y, 1.0), accent)
        box("Tay vịn sảnh tầng trên", (x, y, rise + 0.99), (span_x + 0.04, span_y + 0.04, 0.1), wood)
    for x in (left - 4.03, left - 1.92):
        box("Thanh treo đỡ sảnh tầng trên", (x, far_y - 1.83, (rise + 7) / 2),
            (0.095, 0.095, 7 - rise), brass)

    fixture = bpy.data.materials["Kính opal"]
    box("Đèn trần hành lang tầng trên", (mid, opening_y + 1.3, 6.75), (0.95, 0.32, 0.12), fixture)
    light = bpy.data.lights.new("Sáng trong hành lang", "POINT")
    light.energy, light.color, light.shadow_soft_size = 155, (1, 0.85, 0.69), 0.3
    lamp = bpy.data.objects.new("Sáng trong hành lang", light)
    bpy.context.scene.collection.objects.link(lamp)
    lamp.location = (mid, opening_y + 1.32, 6.35)
    bpy.context.view_layer.update()
    scene, graph = bpy.context.scene, bpy.context.evaluated_depsgraph_get()
    for y in (end + 0.14, opening_y - 0.12, opening_y, opening_y + 0.8, far_y - 0.25):
        hit, point, *_ = scene.ray_cast(graph, Vector((mid, y, rise + 1)), Vector((0, 0, -1)))
        assert hit and abs(point.z - rise) < 0.006, (y, point)
    hit, *_ = scene.ray_cast(graph, Vector((mid, end + 0.04, rise + 1.55)),
                            Vector((0, 1, 0)), distance=landing_depth + 1)
    assert not hit, "Lối đi qua cửa phải thông ở cao độ người chơi."
    for x in (left - 0.08, left - 1.77, left - 2.1):
        hit, point, *_ = scene.ray_cast(graph, Vector((x, far_y - 0.76, rise + 1)), Vector((0, 0, -1)))
        assert hit and abs(point.z - rise) < 0.006, (x, point)
    hit, *_ = scene.ray_cast(graph, Vector((mid, far_y - 0.76, rise + 1.55)),
                            Vector((-1, 0, 0)), distance=3.25)
    assert not hit, "Lối rẽ vào sảnh tầng trên phải thông."
    return {"landingDepth": landing_depth, "opening": [opening_width, opening_height],
            "passageDepth": passage_depth, "sameLevelWalkThrough": True}


def flight(index, up, accent):
    start, end, left, right, rise = STAIRS[index]
    length, width = end - start, right - left
    mid = (left + right) / 2
    steps = round(length / 0.35)
    bottom = 0 if up else -rise - 0.2
    if not up:
        floor = next(obj for obj in bpy.context.scene.objects if obj.name.startswith("Sàn kết cấu"))
        floor.data = floor.data.copy()
        before = volume(floor)
        cut = box("Cutter giếng thang", (mid + 0.11, (start + end) / 2, -0.11),
                  (width + 0.22, length, 0.6), wood)
        bpy.context.view_layer.objects.active = floor
        modifier = floor.modifiers.new("Lỗ thang xuống", "BOOLEAN")
        modifier.operation, modifier.solver, modifier.object = "DIFFERENCE", "EXACT", cut
        bpy.ops.object.modifier_apply(modifier=modifier.name)
        bpy.data.objects.remove(cut, do_unlink=True)
        assert abs(before - volume(floor) - (width + 0.20) * length * 0.22) < 0.002
        for x in (left - 0.06, right + 0.06):
            ceiling = -0.22 if x < left else 0
            box("Vách giếng thang", (x, (start + end) / 2, (bottom + ceiling) / 2),
                (0.12, length, ceiling - bottom), accent)
    for i in range(steps):
        a, b = i / steps, (i + 1) / steps
        top = rise * (b if up else b - 1)
        y = start + length * (a + b) / 2
        box("Bậc gỗ", (mid, y, (top + bottom) / 2), (width, length / steps, top - bottom), wood)
        box("Nẹp mũi bậc", (mid, y - length / steps / 2 + 0.03, top + 0.014),
            (width - 0.07, 0.047, 0.028), brass)
    rail_start = start + (0.4 if up else 0)
    rail_x = left + 0.07 if up else left - 0.09
    rail_rise = rise * (end - rail_start) / length if up else 0
    for i in range(7):
        t = i / 6
        y = rail_start + t * (end - rail_start)
        z = rise * (y - start) / length if up else 0
        box("Cột lan can", (rail_x, y, z + 0.48), (0.065, 0.065, 0.96), brass)
    rail = box("Tay vịn", (rail_x, (rail_start + end) / 2, 0.98 + (rise - rail_rise / 2 if up else 0)),
               (0.11, ((end - rail_start) ** 2 + rail_rise ** 2) ** 0.5, 0.10), wood)
    rail.rotation_euler.x = atan2(rail_rise, end - rail_start)
    result = {"direction": "up" if up else "down", "y": [start, end], "width": round(width, 3), "rise": rise}
    if up:
        result["arrival"] = upper_landing(end, left, right, rise, accent, index + 2)
    else:
        box("Lan can đầu giếng thang", (mid, start - 0.03, 0.95), (width, 0.10, 0.08), wood)
        for x in (left, mid, right - 0.05):
            box("Cột lan can đầu giếng", (x, start - 0.03, 0.46), (0.06, 0.06, 0.92), brass)
    return result


palettes = [
    ("Tầng 1 · Đỏ rượu vang", (0.18, 0.020, 0.035), (0.21, 0.026, 0.047)),
    ("Tầng 2 · Xanh ngọc", (0.022, 0.158, 0.112), (0.030, 0.14, 0.105)),
    ("Tầng 3 · Xanh chàm", (0.025, 0.064, 0.175), (0.045, 0.067, 0.166)),
]
report = []
jobs = []
for index, scene in enumerate(scenes):
    bpy.context.window.scene = scene
    room = index + 1
    scene.name, wall_color, rug_color = palettes[index]
    accent = material(scene.name, wall_color)
    rug = material(f"Thảm tầng {room}", rug_color)
    original_objects = list(scene.objects)
    for obj in original_objects:
        if obj.name.startswith("Bậc thang tầng hai"):
            bpy.data.objects.remove(obj, do_unlink=True)
        elif obj.type == "MESH" and obj.material_slots:
            slot = obj.material_slots[0]
            if obj.name.startswith(("Mảng sơn đỏ Tỷ Phú", "Ghế · đệm")):
                slot.link, slot.material = "OBJECT", accent
            elif obj.name.startswith("Thảm trục giữa"):
                slot.link, slot.material = "OBJECT", rug

    for x in (-11.9, 11.9):
        box("Mảng ốp phân khu bàn", (x, 29.84, 2.12), (6.5, 0.21, 3.88), accent)
        for i in range(4 + room):
            box("Nan đứng phân khu", (x - 2.8 + i * 5.6 / (3 + room), 29.69, 2.12),
                (0.10, 0.09, 3.38), wood)
        box("Viền ngang phân khu", (x, 29.69, 3.83), (5.75, 0.085, 0.065), gold)
    for x, name in ((-11.9, "GÓC GIA ĐÌNH"), (11.9, "GÓC VUI")):
        box("Biển phân khu", (x, 29.53, 2.65), (4.8, 0.21, 0.87), wood)
        label(name, (x, 29.405, 2.65), 0.48)
    box("Biển khu bàn cạnh tường", (-19.73, 12.2, 2.64), (0.16, 4.85, 0.84), wood)
    label("PHÒNG CỜ", (-19.63, 12.2, 2.64), 0.49, pi / 2)
    box("Biển Sòng Bài treo trên cụm bàn", (11.6, 12.0, 4.25), (3.75, 0.15, 0.73), wood)
    label("SÒNG BÀI", (11.6, 11.91, 4.25), 0.42)
    for x in (10.3, 12.9):
        box("Thanh treo biển", (x, 12.0, 5.81), (0.035, 0.035, 2.4), brass)

    for x in (-13.9, -10.1):
        box("Viền mặt trước quầy", (x, 3.61, 0.58), (0.08, 0.055, 0.90), brass)
    for i in range(15):
        box("Nan mặt trước quầy", (-14.2 + 0.31 * i, 3.63, 0.54), (0.075, 0.065, 0.83), accent)
    box("Biển quầy", (-12, 2.37, 2.35), (4.4, 0.16, 0.74), wood)
    label("QUẦY ANH PHÚC", (-12, 2.28, 2.35), 0.39)
    label("QUẦY ANH PHÚC", (-12, 2.47, 2.35), 0.39, pi)
    for x in (7.3, 11.8):
        box("Đệm băng chờ", (x, 3.05, 0.55), (3.44, 0.82, 0.13), accent)
        box("Đệm tựa băng chờ", (x, 2.63, 0.72), (3.44, 0.12, 0.44), accent)

    transitions = []
    if index > 0:
        transitions.append(flight(index - 1, False, accent))
        start, end, _, _, _ = STAIRS[index - 1]
        y = (start + end) / 2
        box("Biển lối xuống", (19.90, y, 1.65), (0.22, 2.8, 0.64), wood)
        label(f"XUỐNG TẦNG {room - 1}", (19.77, y, 1.65), 0.33, -pi / 2)
    if index < 2:
        transitions.append(flight(index, True, accent))
        start, end, _, _, rise = STAIRS[index]
        y = (start + end) / 2 + 1.0
        box("Biển lối lên", (19.90, y, rise + 0.52), (0.22, 2.8, 0.64), wood)
        label(f"LÊN TẦNG {room + 1}", (19.77, y, rise + 0.52), 0.37, -pi / 2)
    landing = STAIRS[index - 1][1] if index else STAIRS[0][0]
    box("Nền biển tầng", (19.90, landing + 0.7, 2.35), (0.22, 2.7, 0.94), wood)
    label(f"TẦNG {room}", (19.77, landing + 0.7, 2.35), 0.54, -pi / 2)

    # Use a separate camera per room so its review view survives scene selection.
    previous_camera = scene.camera
    camera = previous_camera.copy()
    camera.data = previous_camera.data.copy()
    scene.collection.objects.link(camera)
    scene.camera = camera
    camera.name = f"Camera tầng {room}"
    camera.location = (7.5, 0.25, 2.20) if room == 1 else (16.7, landing + 0.2, 2.15)
    target = Vector((-3.5, 21.0, 1.95)) if room == 1 else Vector((-3, 21.0, 1.8))
    camera.rotation_euler = (target - camera.location).to_track_quat("-Z", "Y").to_euler()
    camera.data.lens = 23 if room == 1 else 24
    scene.cycles.samples = 11
    scene.render.resolution_x, scene.render.resolution_y = 1040, 585
    scene.render.filepath = str(ROOT / f"renders/tang-{room}.png")
    jobs.append(scene)
    report.append({
        "floor": room, "label": scene.name,
        "tableSlots": sum(bool(re.fullmatch(
            r"(?:cotuong|covua|cothu|caro|tienlen|tala|sam|typhu|cangua|oanquan|bantau|baucua)(?:\.\d+)?", obj.name
        )) for obj in scene.objects),
        "stairs": transitions,
    })

assert [item["tableSlots"] for item in report] == [16, 16, 16]
assert [len(item["stairs"]) for item in report] == [1, 2, 1]
finish_tables = run_path(str(ROOT / "table-finishes.py"))["apply_table_finishes"]
for scene in scenes:
    finish_tables(scene)
bpy.data.fonts.remove(font)
bpy.context.window.scene = scenes[0]
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "cung-giai-tri-3-tang.blend"))
stairs_only = "--" in sys.argv and "stairs" in sys.argv[sys.argv.index("--") + 1:]
if not stairs_only:
    for scene in jobs:
        bpy.context.window.scene = scene
        bpy.ops.render.render(write_still=True, scene=scene.name)

middle = scenes[1]
bpy.context.window.scene = middle
middle.camera.location = (15.6, 3.5, 2.55)
middle.camera.rotation_euler = (
    Vector((19, 12.9, 1.32)) - middle.camera.location
).to_track_quat("-Z", "Y").to_euler()
middle.camera.data.lens = 24
middle.render.filepath = str(ROOT / "renders/chieu-nghi-tang-2.png")
bpy.ops.render.render(write_still=True, scene=middle.name)
middle.camera.location = (19.48, 19.14, 5.04)
middle.camera.rotation_euler = (
    Vector((18.0, 21.33, 4.63)) - middle.camera.location
).to_track_quat("-Z", "Y").to_euler()
middle.camera.data.lens = 22
middle.render.filepath = str(ROOT / "renders/dau-thang-tang-3.png")
bpy.ops.render.render(write_still=True, scene=middle.name)
if not stairs_only:
    entrance = scenes[0]
    bpy.context.window.scene = entrance
    entrance.camera.location = (0, 16.75, 3.7)
    entrance.camera.rotation_euler = (
        Vector((0, 2.5, 1.55)) - entrance.camera.location
    ).to_track_quat("-Z", "Y").to_euler()
    entrance.camera.data.lens = 19
    entrance.render.filepath = str(ROOT / "renders/quay-va-ghe-cho.png")
    bpy.ops.render.render(write_still=True, scene=entrance.name)
(ROOT / "renders/kiem-tra-3-tang.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
