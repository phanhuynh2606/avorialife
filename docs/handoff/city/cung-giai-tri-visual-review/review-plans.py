"""Project evaluated Blender meshes into monochrome review drawings."""

from pathlib import Path

import bpy

ROOT = Path(bpy.data.filepath).parent
PLAN = ROOT / "plans"


def project(filename, viewbox, objects, axes, depth, direction):
    graph = bpy.context.evaluated_depsgraph_get()
    faces = []
    for source in objects:
        obj = source.evaluated_get(graph)
        mesh = obj.to_mesh()
        try:
            vertices = [obj.matrix_world @ vertex.co for vertex in mesh.vertices]
            for poly in mesh.polygons:
                normal = obj.matrix_world.to_3x3() @ poly.normal
                if normal[depth] * direction <= 0.01:
                    continue
                points = [vertices[i] for i in poly.vertices]
                height = sum(v[depth] for v in points) / len(points)
                outline = " ".join(f"{v[axes[0]]:.3f},{-v[axes[1]]:.3f}" for v in points)
                faces.append((height * direction, outline))
        finally:
            obj.to_mesh_clear()
    body = "\n".join(
        f'<polygon points="{outline}"/>' for _, outline in sorted(faces)
    )
    (PLAN / filename).write_text(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{viewbox}">'
        f'<rect x="-100" y="-100" width="200" height="200" fill="white"/>'
        f'<g fill="white" stroke="#292929" stroke-width="0.025">{body}</g></svg>',
        encoding="utf-8",
    )


ceiling = ("Trần kết cấu", "Dầm", "Dây đèn", "Chụp đồng", "Mặt opal")
floor_scenes = sorted((scene for scene in bpy.data.scenes if scene.name.startswith("Tầng ")), key=lambda scene: scene.name)
outputs = []
for room, scene in enumerate(floor_scenes or [bpy.context.scene], 1):
    bpy.context.window.scene = scene
    meshes = [obj for obj in scene.objects if obj.type == "MESH"]
    lower_objects = [obj for obj in meshes if not obj.name.startswith(ceiling)]
    ceiling_objects = [obj for obj in meshes if obj.name.startswith(ceiling)]
    lower = f"tang-{room}.svg" if floor_scenes else "lower-room.svg"
    reflected = f"tang-{room}-tran.svg" if floor_scenes else "reflected-ceiling.svg"
    project(lower, "-21 -31 42 34", lower_objects, (0, 1), 2, 1)
    project(reflected, "-21 -31 42 32", ceiling_objects, (0, 1), 2, -1)
    outputs.extend((lower, reflected))
    if not floor_scenes:
        project("front-elevation.svg", "-21 -7.5 42 8", [
            obj for obj in meshes if obj.name.startswith(("Tường mặt tiền", "Trụ gỗ cửa", "Đà cửa"))
        ], (0, 2), 1, -1)
        outputs.append("front-elevation.svg")
assert all((PLAN / name).read_text(encoding="utf-8").count("<polygon ") > 2 for name in outputs)
