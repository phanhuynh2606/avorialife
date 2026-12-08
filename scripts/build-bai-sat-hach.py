"""Build Avoria's training-ground architecture with Blender 5.3 in background mode."""

import sys
from pathlib import Path

import bpy


OUT = Path(__file__).resolve().parents[1] / "apps/web/public/models/driving-ground"
PALETTE = {
    "cream": (0.79, 0.66, 0.46), "white": (0.93, 0.85, 0.67),
    "green": (0.06, 0.24, 0.19), "glass": (0.17, 0.42, 0.49),
    "red": (0.55, 0.11, 0.065), "steel": (0.19, 0.22, 0.23),
    "stone": (0.43, 0.45, 0.42), "black": (0.06, 0.08, 0.08),
    "asphalt": (0.145, 0.153, 0.16), "yellow": (0.90, 0.68, 0.16),
}


def box(name, x, y, z, w, d, h, shade):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, -y, z + h / 2))
    obj = bpy.context.object
    obj.name = name
    obj.scale = (w, d, h)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    colors = obj.data.color_attributes.new(name="Paint", type="FLOAT_COLOR", domain="CORNER")
    for entry in colors.data:
        entry.color = (*PALETTE[shade], 1)
    obj.data.materials.append(MATERIAL)
    return obj


def fascia(x, y, z, w, d):
    box("Roof slab", x, y, z, w, d, 0.28, "green")
    box("Pale soffit", x, y, z - 0.11, w - 0.15, d - 0.15, 0.13, "white")


def windows(x, y, floor):
    box("Window recess", x, y, floor, 2.15, 0.13, 1.35, "green")
    for side in (-0.51, 0.51):
        box("Reflective pane", x + side, y + 0.065, floor + 0.1, 0.94, 0.10, 1.14, "glass")
    box("Window sill", x, y + 0.17, floor - 0.08, 2.35, 0.42, 0.12, "white")


def facility():
    box("Office walls", 18, 90, 0.19, 19.2, 9.4, 6.46, "cream")
    box("Office foundation", 18, 90, 0, 20, 10, 0.24, "stone")
    box("Floor string course", 18, 90, 3.23, 19.35, 9.55, 0.19, "white")
    fascia(18, 90, 6.7, 20.3, 10.5)
    box("Inset roof coping", 18, 90, 6.97, 19.5, 9.3, 0.19, "green")
    for x in (10.9, 13.8, 18, 22.2, 25.1):
        windows(x, 94.71, 4.28)
        if x != 18:
            windows(x, 94.71, 1.26)
    box("Reception frame", 18, 94.72, 0.2, 2.65, 0.17, 2.68, "green")
    box("Reception glazing", 18, 94.83, 0.27, 2.37, 0.12, 2.37, "glass")
    box("Central mullion", 18, 94.91, 0.3, 0.1, 0.08, 2.30, "steel")
    fascia(18, 95.1, 2.95, 5.9, 1.5)
    box("Entrance step", 18, 95.27, -0.015, 3.5, 0.9, 0.18, "white")
    for x in (10.9, 13.8, 16.6, 19.4, 22.2, 25.1):
        for bottom in (1.3, 4.2):
            box("Rear window frame", x, 85.28, bottom, 1.9, 0.14, 1.2, "green")
            box("Rear glazing", x, 85.18, bottom + 0.09, 1.67, 0.1, 1.0, "glass")
    for x in (8.37, 27.63):
        for y in (87.4, 91.9):
            box("Side glazing", x, y, 4.35, 0.13, 1.85, 1.2, "glass")
    box("Equipment roof vent", 23.7, 88, 7.1, 1.6, 1.1, 0.6, "steel")

    for x in (39.1, 50.9):
        box("Gate foot", x, 109.02, 0, 1.28, 1.15, 0.28, "stone")
        box("Gate pillar", x, 109.02, 0.18, 0.92, 0.91, 4.38, "cream")
        box("Gate cap", x, 109.02, 4.56, 1.2, 1.1, 0.23, "white")
    box("Gate lintel", 45, 109.02, 3.87, 11.55, 0.59, 0.87, "red")
    box("Gate crown", 45, 109.02, 4.72, 11.9, 0.75, 0.15, "green")

    for x in (34.45, 37.55):
        for y in (83.45, 86.55):
            box("Tower footing", x, y, 0, 0.72, 0.72, 0.3, "stone")
            box("Tower column", x, y, 0.25, 0.26, 0.26, 3.62, "steel")
    box("Tower deck", 36, 85, 3.72, 4, 4, 0.27, "green")
    box("Tower cabin", 36, 85, 4, 3.55, 3.5, 2, "cream")
    box("Control tower front frame", 36, 86.76, 4.43, 2.90, 0.12, 1.29, "green")
    for x in (35.31, 36.69):
        box("Control tower pane", x, 86.84, 4.54, 1.25, 0.09, 1.07, "glass")
    box("Control tower sill", 36, 86.90, 4.38, 3.02, 0.28, 0.1, "white")
    box("Tower side window", 37.8, 85, 4.45, 0.13, 2.7, 1.2, "glass")
    fascia(36, 85, 6.01, 4.18, 4.18)
    for x in (34.1, 34.66):
        box("Ladder rail", x, 83.15, 0.2, 0.09, 0.10, 3.7, "steel")
    for index in range(11):
        box("Ladder rung", 34.38, 83.15, 0.3 + index * 0.32, 0.56, 0.064, 0.07, "steel")

    box("Scoring booth", 48.5, 102.5, 0.06, 2.9, 2.9, 2.65, "cream")
    box("Cabin front glass", 48.5, 103.98, 1, 2.48, 0.09, 1.17, "glass")
    box("Cabin side glass", 49.99, 102.5, 1, 0.09, 2.23, 1.17, "glass")
    fascia(48.5, 102.5, 2.71, 3.32, 3.35)


def barrier():
    box("Barrier plinth", 0, 0, 0, 0.7, 0.68, 0.2, "stone")
    box("Barrier motor", 0, 0, 0.14, 0.44, 0.48, 0.94, "red")
    section = [(-0.07, -0.085), (0.07, -0.085), (0.07, 0.085), (-0.07, 0.085)]
    vertices = [(x, y, 0.97 + ring * 0.38) for ring in range(8) for x, y in section]
    faces = [(3, 2, 1, 0)]
    for ring in range(7):
        for edge in range(4):
            a = ring * 4 + edge
            b = ring * 4 + (edge + 1) % 4
            faces.append((a, b, b + 4, a + 4))
    faces.append((28, 29, 30, 31))
    mesh = bpy.data.meshes.new("Crossing arm")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    colors = mesh.color_attributes.new(name="Paint", type="FLOAT_COLOR", domain="CORNER")
    for face in mesh.polygons:
        stripe = min(6, max(0, (face.index - 1) // 4))
        for loop in face.loop_indices:
            colors.data[loop].color = (*PALETTE["white" if stripe % 2 else "red"], 1)
    obj = bpy.data.objects.new("Raised crossing arm", mesh)
    bpy.context.collection.objects.link(obj)
    mesh.materials.append(MATERIAL)


def ramp():
    # 6 m lên + 3 m bằng + 6 m xuống. Vạch 2,8 m từ tim làn như config B.
    sections = [(-7.5, 0), (-1.5, 0.6), (1.5, 0.6), (7.5, 0)]
    # Sơn là một dải mặt cùng mesh để qua mối nối mà không tạo mặt chồng.
    profile = (-3.35, 3.35, 3.35, 2.85, 2.75, -2.75, -2.85, -3.35)
    count = len(profile)
    verts = [
        (x, y, -0.055 if side < 2 else height)
        for x, height in sections
        for side, y in enumerate(profile)
    ]
    faces = [tuple(reversed(range(count)))]
    for row in range(3):
        for side in range(count):
            a = row * count + side
            b = row * count + (side + 1) % count
            faces.append((a, b, b + count, a + count))
    faces.append(tuple(range(3 * count, 4 * count)))
    mesh = bpy.data.meshes.new("Concrete ramp 10 percent")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    colors = mesh.color_attributes.new(name="Paint", type="FLOAT_COLOR", domain="CORNER")
    for face in mesh.polygons:
        side = (face.index - 1) % count
        if 0 < face.index < len(faces) - 1 and 2 <= side <= 6:
            shade = "white" if side in (3, 5) else "asphalt"
        else:
            shade = "stone"
        for index in face.loop_indices:
            colors.data[index].color = (*PALETTE[shade], 1)
    obj = bpy.data.objects.new("Ramp deck", mesh)
    bpy.context.collection.objects.link(obj)
    mesh.materials.append(MATERIAL)


def shelter():
    for x in (-2.9, 2.9):
        for y in (-1.8, 1.8):
            box("Base", x, y, 0, 0.32, 0.32, 0.15, "stone")
            box("Leg", x, y, 0.14, 0.15, 0.15, 2.95, "steel")
        box("Transverse beam", x, 0, 2.97, 0.22, 3.88, 0.15, "green")
    box("Canopy", 0, 0, 3.105, 6.68, 4.18, 0.19, "green")
    box("Soffit", 0, 0, 3.055, 6.48, 3.99, 0.06, "white")


def export(name):
    bpy.ops.object.select_all(action="SELECT")
    bpy.context.view_layer.objects.active = bpy.context.selected_objects[0]
    bpy.ops.object.join()
    bpy.ops.object.origin_set(type="ORIGIN_GEOMETRY", center="BOUNDS")
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    obj = bpy.context.object
    obj.name = name
    obj.data.calc_loop_triangles()
    print(f"{name}: {len(obj.data.loop_triangles)} triangles, {len(obj.data.materials)} material")
    bpy.ops.export_scene.gltf(
        filepath=str(OUT / f"{name}.glb"), export_format="GLB", use_selection=True,
        export_meshopt_compression_enable=True, export_meshopt_extension="EXT_meshopt_compression",
    )
    bpy.data.objects.remove(obj, do_unlink=True)


if __name__ == "__main__":
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    bpy.context.scene.unit_settings.system = "METRIC"
    OUT.mkdir(parents=True, exist_ok=True)
    MATERIAL = bpy.data.materials.new("Painted surfaces")
    MATERIAL.use_nodes = True
    nodes = MATERIAL.node_tree.nodes
    surface = next(node for node in nodes if node.type == "BSDF_PRINCIPLED")
    surface.inputs["Roughness"].default_value = 0.76
    colors = nodes.new("ShaderNodeVertexColor")
    colors.layer_name = "Paint"
    MATERIAL.node_tree.links.new(colors.outputs["Color"], surface.inputs["Base Color"])
    if "--rooms-only" not in sys.argv:
        facility()
        export("facility")
        barrier()
        export("barrier")
    ramp()
    export("ramp")
    shelter()
    export("shelter")
