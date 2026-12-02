"""Author and review the shared Blender table finishes."""

from pathlib import Path
import json
import re

import bmesh
import bpy
from mathutils import Vector

TABLE = re.compile(r"(?:cotuong|covua|cothu|caro|tienlen|tala|sam|typhu|cangua|oanquan|bantau|baucua)(?:\.\d+)?")


def grain_finish(name, scale, colors, roughness, bump_distance, specular, sheen=0):
    mat = bpy.data.materials.get(name)
    if mat:
        return mat
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*colors[1], 1)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    shader = nodes["Principled BSDF"]
    shader.inputs["Specular IOR Level"].default_value = specular
    shader.inputs["Sheen Weight"].default_value = sheen

    tex_coord = nodes.new("ShaderNodeTexCoord")
    mapping = nodes.new("ShaderNodeVectorMath")
    mapping.operation = "MULTIPLY"
    mapping.inputs[1].default_value = scale
    links.new(tex_coord.outputs["Object"], mapping.inputs[0])
    grain = nodes.new("ShaderNodeTexNoise")
    grain.inputs["Scale"].default_value = 1
    grain.inputs["Detail"].default_value = 2.2
    grain.inputs["Roughness"].default_value = 0.57
    links.new(mapping.outputs["Vector"], grain.inputs["Vector"])

    tone = nodes.new("ShaderNodeValToRGB")
    for node, at, color in zip(
        (tone.color_ramp.elements[0], tone.color_ramp.elements.new(0.50), tone.color_ramp.elements[-1]),
        (0.23, 0.50, 0.78), colors,
    ):
        node.position, node.color = at, (*color, 1)
    links.new(grain.outputs["Fac"], tone.inputs["Fac"])
    links.new(tone.outputs["Color"], shader.inputs["Base Color"])

    finish = nodes.new("ShaderNodeMapRange")
    finish.inputs["To Min"].default_value, finish.inputs["To Max"].default_value = roughness
    links.new(grain.outputs["Fac"], finish.inputs["Value"])
    links.new(finish.outputs["Result"], shader.inputs["Roughness"])

    relief = nodes.new("ShaderNodeBump")
    relief.inputs["Distance"].default_value = bump_distance
    relief.inputs["Strength"].default_value = 0.30
    links.new(grain.outputs["Fac"], relief.inputs["Height"])
    links.new(relief.outputs["Normal"], shader.inputs["Normal"])
    return mat


def apply_table_finishes(scene):
    walnut = grain_finish("Gỗ óc chó · dầu lau", (3.4, 86, 54),
                          ((0.080, 0.031, 0.012), (0.18, 0.073, 0.029), (0.29, 0.133, 0.055)),
                          (0.40, 0.58), 0.0020, 0.36)
    end_grain = grain_finish("Gỗ chân bàn · vân dọc", (68, 68, 2.8),
                             ((0.045, 0.017, 0.008), (0.12, 0.045, 0.019), (0.22, 0.091, 0.040)),
                             (0.48, 0.64), 0.0021, 0.34)
    maple = grain_finish("Gỗ sáng khảm mặt bàn", (2.8, 52, 43),
                         ((0.36, 0.197, 0.088), (0.54, 0.348, 0.177), (0.72, 0.526, 0.301)),
                         (0.45, 0.60), 0.0012, 0.33)
    inlay = grain_finish("Gỗ sẫm khảm ô", (3.4, 70, 38),
                         ((0.09, 0.026, 0.013), (0.21, 0.069, 0.030), (0.32, 0.13, 0.060)),
                         (0.48, 0.63), 0.0010, 0.34)
    cloth = grain_finish("Nỉ len xanh · lì", (170, 170, 190),
                         ((0.016, 0.064, 0.036), (0.026, 0.097, 0.057), (0.044, 0.138, 0.091)),
                         (0.78, 0.96), 0.0010, 0.22, sheen=0.24)

    counts = {"tables": 0, "feltTops": 0, "inlaidTops": 0}
    for obj in scene.objects:
        if obj.type != "MESH":
            continue
        if TABLE.fullmatch(obj.name):
            mat, width = walnut, 0.021
            counts["tables"] += 1
        elif obj.name.startswith("Chân bàn"):
            mat, width = end_grain, 0.017
        elif obj.name.startswith("Mặt nỉ"):
            mat, width = cloth, 0.003
            counts["feltTops"] += 1
        elif obj.name.startswith("Mặt bàn"):
            mat, width = maple, 0.004
            counts["inlaidTops"] += 1
        elif obj.name.startswith("Ô cờ"):
            mat, width = inlay, 0
        else:
            continue
        if len(obj.data.vertices) == 40 and (mat == walnut or mat == cloth):
            # Use the existing radius and thickness while removing obvious facets in close shots.
            radius = max(vertex.co.xy.length for vertex in obj.data.vertices)
            depth = max(vertex.co.z for vertex in obj.data.vertices) * 2
            mesh = bmesh.new()
            bmesh.ops.create_cone(mesh, cap_ends=True, cap_tris=False, segments=48,
                                  radius1=radius, radius2=radius, depth=depth)
            mesh.normal_update()
            for face in mesh.faces:
                face.smooth = abs(face.normal.z) < 0.1
            mesh.to_mesh(obj.data)
            mesh.free()
            obj.data.update()
            assert len(obj.data.vertices) == 96
        obj.material_slots[0].link = "OBJECT"
        obj.material_slots[0].material = mat
        if width and not obj.modifiers.get("Bo mép hoàn thiện bàn"):
            bevel = obj.modifiers.new("Bo mép hoàn thiện bàn", "BEVEL")
            bevel.width, bevel.segments = width, 3
            bevel.limit_method = "ANGLE"
            bevel.harden_normals = True
    assert counts["tables"] == 16
    assert counts["feltTops"] + counts["inlaidTops"] == 16
    return counts


def render_detail(scene, root, filename, eye, target, lens):
    bpy.context.window.scene = scene
    camera = scene.camera
    camera.location, camera.data.lens = eye, lens
    camera.rotation_euler = (Vector(target) - camera.location).to_track_quat("-Z", "Y").to_euler()
    scene.cycles.samples = 18
    scene.render.resolution_x, scene.render.resolution_y = 1120, 630
    scene.render.filepath = str(root / "renders" / filename)
    bpy.ops.render.render(write_still=True, scene=scene.name)


def main():
    base = Path(bpy.data.filepath)
    root = base.parent
    scenes = sorted(bpy.data.scenes, key=lambda scene: scene.name)
    assert len(scenes) == 3
    report = [{"scene": scene.name, **apply_table_finishes(scene)} for scene in scenes]
    bpy.context.window.scene = scenes[0]
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(base))
    render_detail(scenes[0], root, "ban-go-can-canh.png", (3.35, 21.6, 2.12), (0.15, 24.58, 0.75), 36)
    render_detail(scenes[1], root, "ban-ni-can-canh.png", (5.1, 7.2, 1.80), (3, 9.58, 0.78), 41)
    (root / "renders" / "kiem-tra-vat-lieu-ban.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
