"""Build the Crab half shell around the same head envelope as HelmetHair."""
import json
import math
import struct
import sys
import tempfile
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree


FIT = json.loads(Path(__file__).with_name("shipper-helmet-fit.json").read_text())
CX, CY, CZ = FIT["center"]
RX, RY, RZ = [radius + FIT["clearance"] for radius in FIT["radii"]]
CENTER = Vector((CX, -CZ, CY))
SEGMENTS, RINGS = 32, 8


def rim_height(angle):
    rim = FIT["rim"]
    cosine = math.cos(angle)
    return rim["side"] + cosine * (rim["front"] - rim["side"] if cosine > 0 else rim["side"] - rim["back"])


def shell_point(angle, elevation):
    return CENTER + Vector((
        RX * math.sin(angle) * math.cos(elevation),
        -RZ * math.cos(angle) * math.cos(elevation),
        RY * math.sin(elevation),
    ))


def rim_point(angle):
    return shell_point(angle, math.asin((rim_height(angle) - CY) / RY))


def material(name, color, roughness):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    diffuse = (*color, 1)
    mat.diffuse_color = diffuse
    shader = next(node for node in mat.node_tree.nodes if node.type == "BSDF_PRINCIPLED")
    shader.inputs["Base Color"].default_value = diffuse
    shader.inputs["Roughness"].default_value = roughness
    return mat, shader


def mesh_object(mat, points, faces, smooth=True, uvs=None):
    name = mat.name.replace("MAT_", "SM_Helmet_")
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(points, [], faces)
    mesh.update()
    if uvs is not None:
        uv = mesh.uv_layers.new()
        for loop in mesh.loops:
            uv.data[loop.index].uv = uvs[loop.vertex_index]
    for face in mesh.polygons:
        face.use_smooth = smooth
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    mesh.materials.append(mat)
    return obj


def solidify(obj, thickness):
    modifier = obj.modifiers.new("Wall thickness", "SOLIDIFY")
    modifier.thickness = thickness
    modifier.offset = -1
    modifier.use_even_offset = True


def build_shell(mat):
    points = [CENTER + Vector((0, 0, RY))]
    faces = []
    for i in range(SEGMENTS):
        angle = math.tau * i / SEGMENTS
        end = math.asin((rim_height(angle) - CY) / RY)
        for ring in range(1, RINGS + 1):
            fraction = ring / RINGS
            points.append(shell_point(angle, math.pi / 2 * (1 - fraction) + end * fraction))
        start = 1 + i * RINGS
        neighbor = 1 + ((i + 1) % SEGMENTS) * RINGS
        faces.append((0, start, neighbor))
        for ring in range(RINGS - 1):
            faces.append((start + ring, start + ring + 1, neighbor + ring + 1, neighbor + ring))
    shell = mesh_object(mat, points, faces)
    solidify(shell, FIT["thickness"])
    return shell, BVHTree.FromPolygons(points, faces)


def build_visor(mat):
    points = []
    faces = []
    span, sections = math.radians(59), 12
    for i in range(sections + 1):
        angle = span * (2 * i / sections - 1)
        reach = max(0, math.cos(angle * math.pi / (2 * span))) ** 0.8
        anchor = rim_point(angle) + Vector((0, 0, 0.010))
        outward = Vector((math.sin(angle), -math.cos(angle), 0))
        points.extend((
            anchor - 0.006 * outward,
            anchor + (0.005 + 0.022 * reach) * outward - Vector((0, 0, 0.003 + 0.004 * reach)),
            anchor + (0.006 + 0.038 * reach) * outward - Vector((0, 0, 0.006 + 0.008 * reach)),
        ))
        if i < sections:
            for row in range(2):
                j = 3 * i + row
                faces.append((j, j + 1, j + 4, j + 3))
    visor = mesh_object(mat, points, faces)
    solidify(visor, 0.004)
    return visor


def build_strap(mat):
    path = [rim_point(math.radians(-65)) + Vector((0.002, 0.003, 0.005))]
    path.extend(Vector(point) for point in (
        (-0.126, -0.090, 0.094), (-0.108, -0.102, 0.050), (-0.084, -0.118, 0.007),
        (-0.057, -0.130, -0.024), (-0.030, -0.132, -0.039), (0, -0.132, -0.044),
    ))
    path += [Vector((-p.x, p.y, p.z)) for p in reversed(path[:-1])]
    points = []
    for step in range(17):
        progress = (len(path) - 1) * step / 16
        segment = min(int(progress), len(path) - 2)
        t = progress - segment
        p0, p1, p2, p3 = (path[max(0, min(i, len(path) - 1))] for i in range(segment - 1, segment + 3))
        points.append(0.5 * (
            2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t**2
            + (3 * p1 - p0 - 3 * p2 + p3) * t**3
        ))
    vertices, faces = [], []
    for i, p in enumerate(points):
        along = (points[min(i + 1, len(points) - 1)] - points[max(0, i - 1)]).normalized()
        outward = Vector((p.x, -0.095, p.z - 0.060))
        across = along.cross(outward).normalized() * 0.0065
        vertices.extend((p - across, p + across))
        if i < len(points) - 1:
            j = 2 * i
            faces.append((j, j + 1, j + 3, j + 2))
    strap = mesh_object(mat, vertices, faces)
    solidify(strap, 0.003)
    return strap


def build_buckle(mat):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, -0.136, -0.044))
    buckle = bpy.context.object
    buckle.name = buckle.data.name = "SM_Helmet_Hardware"
    buckle.dimensions = (0.026, 0.012, 0.009)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    buckle.data.materials.append(mat)
    bevel = buckle.modifiers.new("Rounded buckle edges", "BEVEL")
    bevel.width = 0.0017
    return buckle


def decal_material(source):
    data = source.read_bytes()
    json_size = struct.unpack_from("<I", data, 12)[0]
    gltf = json.loads(data[20:20 + json_size])
    previous = next(mat for mat in gltf["materials"] if mat["name"] == "MAT_CrabDecal")
    texture = gltf["textures"][previous["pbrMetallicRoughness"]["baseColorTexture"]["index"]]
    image = gltf["images"][texture["source"]]
    view = gltf["bufferViews"][image["bufferView"]]
    start = 28 + json_size + view.get("byteOffset", 0)
    with tempfile.TemporaryDirectory() as tmp:
        png = Path(tmp) / "crab-helmet-decal.png"
        png.write_bytes(data[start:start + view["byteLength"]])
        logo = bpy.data.images.load(str(png))
        logo.pack()
    mat, shader = material("MAT_CrabDecal", (1, 1, 1), 0.43)
    tex = mat.node_tree.nodes.new("ShaderNodeTexImage")
    tex.image = logo
    mat.node_tree.links.new(tex.outputs["Color"], shader.inputs["Base Color"])
    mat.node_tree.links.new(tex.outputs["Alpha"], shader.inputs["Alpha"])
    return mat


def build_decals(mat, surface):
    points, faces, uvs = [], [], []
    columns, rows = 6, 6
    for angle in (-1.30, 1.30):
        base = len(points)
        for row in range(rows + 1):
            for col in range(columns + 1):
                u, v = col / columns, row / rows
                ray = (shell_point(angle + (u - 0.5) * 0.72, 0.40 + (v - 0.5) * 0.51) - CENTER).normalized()
                hit, normal, _, _ = surface.ray_cast(CENTER + ray, -ray)
                assert hit is not None and normal.dot(ray) > 0
                points.append(hit + normal * 0.0018)
                uvs.append((u, v))
                if row < rows and col < columns:
                    i = base + row * (columns + 1) + col
                    faces.append((i, i + 1, i + columns + 2, i + columns + 1))
    return mesh_object(mat, points, faces, uvs=uvs)


def validate(parts):
    scene = bpy.context.evaluated_depsgraph_get()
    triangles = 0
    for obj in parts:
        evaluated = obj.evaluated_get(scene)
        mesh = evaluated.to_mesh()
        mesh.calc_loop_triangles()
        triangles += len(mesh.loop_triangles)
        topology = bmesh.new()
        topology.from_mesh(mesh)
        assert all(face.calc_area() > 1e-9 for face in topology.faces), obj.name
        if obj.name != "SM_Helmet_CrabDecal":
            assert all(edge.is_manifold and edge.is_contiguous for edge in topology.edges), obj.name
        topology.free()
        evaluated.to_mesh_clear()
    assert triangles <= 1500, triangles
    print(f"Validated {triangles} triangles")


source, output = (Path(arg).resolve() for arg in sys.argv[sys.argv.index("--") + 1:])
bpy.ops.wm.read_factory_settings(use_empty=True)
decal = decal_material(source)
shell, surface = build_shell(material("MAT_CrabTint", (0.83, 0.17, 0.045), 0.32)[0])
parts = [
    shell,
    build_visor(material("MAT_Smoke", (0.054, 0.061, 0.069), 0.62)[0]),
    build_strap(material("MAT_Webbing", (0.019, 0.018, 0.019), 0.88)[0]),
    build_buckle(material("MAT_Hardware", (0.032, 0.031, 0.034), 0.44)[0]),
    build_decals(decal, surface),
]
validate(parts)
bpy.ops.object.select_all(action="DESELECT")
for part in parts:
    part.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(output), use_selection=True, export_format="GLB", export_yup=True, export_apply=True)
