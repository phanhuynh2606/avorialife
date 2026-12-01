"""Build Tháp Rùa in Blender. Usage: blender -b -P scripts/build-thap-rua.py -- OUTPUT.glb."""

import math
import sys
from pathlib import Path

import bpy


def build(output):
    scene = bpy.data.scenes.new("Tháp Rùa")
    bpy.context.window.scene = scene
    vertices, faces, colors = [], [], []
    stone = (0.68, 0.63, 0.50)
    trim = (0.59, 0.55, 0.43)
    moss = (0.41, 0.43, 0.30)
    roof = (0.36, 0.31, 0.24)
    recess = (0.48, 0.44, 0.34)

    def face(points, color):
        first = len(vertices)
        vertices.extend(points)
        faces.append(tuple(range(first, len(vertices))))
        colors.append(color)

    def bands(rings, color, caps=True):
        corners = [
            [(-w / 2, -d / 2, z), (w / 2, -d / 2, z), (w / 2, d / 2, z), (-w / 2, d / 2, z)]
            for w, d, z in rings
        ]
        for lower, upper in zip(corners, corners[1:]):
            for i in range(4):
                j = (i + 1) % 4
                face((lower[i], lower[j], upper[j], upper[i]), color)
        if caps:
            face(corners[-1], color)
            face(corners[0][::-1], color)

    def pier(x, y, w, d, bottom, top, color):
        for i, j in zip(
            [(-1, -1), (1, -1), (1, 1), (-1, 1)],
            [(1, -1), (1, 1), (-1, 1), (-1, -1)],
        ):
            a = (x + i[0] * w / 2, y + i[1] * d / 2)
            b = (x + j[0] * w / 2, y + j[1] * d / 2)
            face(((*a, bottom), (*b, bottom), (*b, top), (*a, top)), color)
        face([(x + i * w / 2, y + j * d / 2, top) for i, j in [(-1,-1),(1,-1),(1,1),(-1,1)]], color)

    def sides(w, d):
        return [
            (d, (w / 2, 0), (0, 1), (1, 0), 3),
            (w, (0, d / 2), (-1, 0), (0, 1), 2),
            (d, (-w / 2, 0), (0, -1), (-1, 0), 3),
            (w, (0, -d / 2), (1, 0), (0, -1), 2),
        ]

    def shell(w, d, z0, height, width, sill, rise):
        for span, origin, tangent, normal, bays in sides(w, d):
            def p(u, z, offset=0):
                if offset < 0:
                    inner = span / 2 + offset
                    u = max(-inner, min(inner, u))
                return (
                    origin[0] + tangent[0] * u + normal[0] * offset,
                    origin[1] + tangent[1] * u + normal[1] * offset,
                    z0 + z,
                )

            def panel(a, b, low, high):
                face((p(a, low), p(b, low), p(b, high), p(a, high)), stone)
                face((p(b, low, -.24), p(a, low, -.24), p(a, high, -.24), p(b, high, -.24)), recess)

            pitch = (span - .34) / bays
            edge = -span / 2
            for bay in range(bays):
                center = (bay - (bays - 1) / 2) * pitch
                half = width / 2
                left, right = center - half, center + half
                spring = height - rise - .24
                panel(edge, left, 0, height)
                if sill:
                    panel(left, right, 0, sill)
                arch = [(left, sill)]
                trim_arch = [(left - .075, sill)]
                for i in range(7):
                    u = i / 3 - 1
                    curve = (math.sqrt(1.38 ** 2 - (abs(u) + .38) ** 2) if abs(u) < 1 else 0)
                    z = spring + rise * curve / math.sqrt(1.38 ** 2 - .38 ** 2)
                    arch.append((center + u * half, z))
                    trim_arch.append((center + u * (half + .075), z + .055 * (1 - abs(u))))
                arch.append((right, sill))
                trim_arch.append((right + .075, sill))
                for i, ((a, za), (b, zb)) in enumerate(zip(arch, arch[1:])):
                    if a != b:
                        face((p(a, za), p(b, zb), p(b, height), p(a, height)), stone)
                        face((p(b, zb, -.24), p(a, za, -.24), p(a, height, -.24), p(b, height, -.24)), recess)
                    face((p(a, za), p(a, za, -.24), p(b, zb, -.24), p(b, zb)), recess)
                    c, zc = trim_arch[i]
                    e, ze = trim_arch[i + 1]
                    face((p(a, za, .035), p(b, zb, .035), p(e, ze, .035), p(c, zc, .035)), trim)
                    face((p(a, za), p(b, zb), p(b, zb, .035), p(a, za, .035)), trim)
                if sill:
                    face((p(left, sill), p(right, sill), p(right, sill, -.24), p(left, sill, -.24)), trim)
                edge = right
            panel(edge, span / 2, 0, height)

    def parapet(w, d, z):
        for span, origin, tangent, _normal, bays in sides(w, d):
            for i in range(bays * 3 + 1):
                at = (i / (bays * 3) - .5) * (span - .23)
                x = origin[0] + tangent[0] * at
                y = origin[1] + tangent[1] * at
                pier(x, y, .136, .136, z, z + .22, stone)
        bands([(w + .16, d + .16, z + .20), (w + .16, d + .16, z + .28)], trim, False)
        bands([(w - .09, d - .09, z + .28), (w - .09, d - .09, z + .20)], trim, False)
        # Flat cap touches the two thin rail skins at their boundaries.
        for span, origin, tangent, normal, _bays in sides(w, d):
            def end(u, offset):
                return (origin[0] + tangent[0] * u + normal[0] * offset,
                        origin[1] + tangent[1] * u + normal[1] * offset, z + .28)
            face((end(-span / 2 + .045, -.045), end(span / 2 - .045, -.045),
                  end(span / 2 + .08, .08), end(-span / 2 - .08, .08)), trim)

    bands([(5.70, 6.70, 0), (5.70, 6.70, .15), (5.53, 6.53, .25)], moss)
    bands([(5.42, 6.42, .25), (5.32, 6.32, .39)], trim)
    shell(5.17, 6.17, .39, 2.12, 1.16, 0, .56)
    bands([(5.25, 6.25, 2.49), (5.41, 6.41, 2.59), (5.41, 6.41, 2.72)], trim)
    parapet(5.14, 6.14, 2.72)
    shell(3.91, 4.87, 2.72, 1.71, .83, .16, .41)
    bands([(4.00, 4.96, 4.41), (4.21, 5.17, 4.51), (4.21, 5.17, 4.64)], trim)
    parapet(3.96, 4.92, 4.64)
    shell(2.72, 3.36, 4.64, .94, .33, .25, .19)
    bands([(2.76, 3.40, 5.55), (3.02, 3.66, 5.66), (3.02, 3.66, 5.74)], trim)

    # Hip roof with raised corner tips and a short crest along the long axis.
    for side in range(4):
        def tile(u, t):
            x, y = [(1.65, 1.99 * u), (-1.65 * u, 1.99), (-1.65, -1.99 * u), (1.65 * u, -1.99)][side]
            ridge_y = (.61 * u if side == 0 else -.61 * u if side == 2 else .61 if side == 1 else -.61)
            return (x * (1 - t), y * (1 - t) + ridge_y * t,
                    5.73 + .67 * t ** 1.65 + .16 * abs(u) ** 5 * (1 - t) ** 3)

        for row in range(4):
            for col in range(10):
                a, b = col / 5 - 1, (col + 1) / 5 - 1
                c, d = row / 4, (row + 1) / 4
                pts = (tile(a, c), tile(b, c), tile(b, d), tile(a, d))
                shade = .90 + .045 * ((row + col * 3 + side) % 5)
                face(pts[:3] if row == 3 and side % 2 else pts, tuple(v * shade for v in roof))
                if row == 0:
                    face((pts[1], pts[0], (pts[0][0] * .89, pts[0][1] * .89, 5.73),
                          (pts[1][0] * .89, pts[1][1] * .89, 5.73)), roof)
    bands([(.17, 1.38, 6.37), (.15, 1.38, 6.5)], trim)

    mesh = bpy.data.meshes.new("Tháp Rùa masonry")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    # The manually oriented surfaces are kept split for crisp masonry edges.
    pigment = mesh.color_attributes.new(name="Color", type="FLOAT_COLOR", domain="CORNER")
    for poly, color in zip(mesh.polygons, colors):
        for loop in poly.loop_indices:
            x, y, z = mesh.vertices[mesh.loops[loop].vertex_index].co
            grain = .95 + .055 * math.sin(5 * x + 3 * z) * math.cos(4 * y - 2 * z)
            damp = max(0, .22 - z * .11) * (.55 + .45 * math.sin(4 * x + y))
            rgb = [(c * (1 - damp) + m * damp) * grain for c, m in zip(color, moss)]
            pigment.data[loop].color_srgb = (*rgb, 1)
    material = bpy.data.materials.new("Weathered limestone and tile")
    material.use_nodes = True
    shader = material.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Roughness"].default_value = .9
    attribute = material.node_tree.nodes.new("ShaderNodeVertexColor")
    attribute.layer_name = pigment.name
    material.node_tree.links.new(attribute.outputs["Color"], shader.inputs["Base Color"])
    mesh.materials.append(material)
    tower = bpy.data.objects.new("Tháp Rùa", mesh)
    scene.collection.objects.link(tower)
    tower.select_set(True)
    bpy.context.view_layer.objects.active = tower
    mesh.calc_loop_triangles()
    assert 0 < len(mesh.loop_triangles) < 4000
    assert all(tri.area > 1e-7 for tri in mesh.loop_triangles)
    bounds = [max(v.co[i] for v in mesh.vertices) - min(v.co[i] for v in mesh.vertices) for i in range(3)]
    assert abs(bounds[0] - 5.7) < .001 and abs(bounds[1] - 6.7) < .001 and abs(bounds[2] - 6.5) < .001
    export = bpy.ops.export_scene.gltf(
        filepath=str(output), export_format="GLB", use_selection=True, use_active_scene=True,
        export_vertex_color="MATERIAL"
    )
    assert "FINISHED" in export
    return {"triangles": len(mesh.loop_triangles), "bounds_m": bounds, "output": str(output)}


if __name__ == "__main__":
    print(build(Path(sys.argv[sys.argv.index("--") + 1])))
