"""Blender -b --factory-startup -P scripts/split-sedan-doors.py (from repo root)."""

import runpy
import subprocess
import tempfile
from pathlib import Path

import bpy
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt

pipeline = runpy.run_path(
    str(Path(__file__).with_name("split-hatchback-driver-door.py"))
)
Surface = pipeline["Surface"]
models = Path("apps/web/public/models/vehicles")
source = subprocess.check_output(
    ["git", "show", f"a4503832:{models.as_posix()}/sedan_ev.glb"]
)
bpy.ops.wm.read_factory_settings(use_empty=True)
with tempfile.TemporaryDirectory() as folder:
    path = Path(folder) / "sedan.glb"
    path.write_bytes(source)
    bpy.ops.import_scene.gltf(filepath=str(path))
body = bpy.data.objects["Object_2"]
mesh = body.data
uv = mesh.uv_layers.active.data

# Pixel coordinates in the original 1024 atlas, shared by both flanks.
# Follow the painted shut lines up to the belt, then the black glass surround.
divider = [(595, 804), (594, 890), (595, 910), (598, 926), (601, 934), (617, 1000)]
front = [
    (580, 1000),
    (537, 992),
    (508, 982),
    (434, 950),
    (408, 934),
    (400, 926),
    (396, 918),
    (392, 902),
    (391, 887),
    (396, 800),
]
rear = [
    (636, 1004),
    (690, 1001),
    (736, 994),
    (752, 958),
    (757, 951),
    (765, 946),
    (786, 944),
    (795, 935),
    (791, 926),
    (697, 806),
]

def smooth(points):
    # Limit corner cuts to keep long straight spans on the atlas seams.
    path = list(map(Vector, points))
    result = [path[0]]
    for a, b, c in zip(path, path[1:], path[2:]):
        if abs((b - a).normalized().cross((c - b).normalized())) < 0.12:
            result.append(b)
        else:
            result.extend(b.lerp(p, min(0.28, 7 / (p - b).length)) for p in (a, c))
    return result + [path[-1]]


divider = smooth(divider)
front = divider + smooth([divider[-1], *front, divider[0]])[1:-1]
rear = divider + smooth([divider[-1], *rear, divider[0]])[1:-1]
shell = Surface()
shell_accents = {}
METAL = (0.46, 0.48, 0.51)
RUBBER = (0.014, 0.016, 0.021)

trim = bpy.data.materials.new("Door lining")
shader = trim.node_tree.nodes.get("Principled BSDF")
shader.inputs["Roughness"].default_value = 0.82
colors = trim.node_tree.nodes.new("ShaderNodeVertexColor")
colors.layer_name = "Lining"
trim.node_tree.links.new(colors.outputs["Color"], shader.inputs["Base Color"])
materials = [mesh.materials[0], trim]
mirrors = {}
for group, (low, high) in pipeline["face_components"](mesh):
    if low[0] > 0.8 or high[0] < -0.8:
        mirrors.update(dict.fromkeys((f.index for f in group), 1 if low[0] > 0 else -1))


def lined_mesh(surface, name, pivot, accents=None):
    data = surface.mesh(name, materials, pivot)
    color = data.color_attributes.new(name="Lining", type="BYTE_COLOR", domain="CORNER")
    for face in data.polygons:
        tone = (1, 1, 1)
        if face.material_index:
            tone = RUBBER
            if accents and face.index in accents:
                tone = accents[face.index]
            elif face.normal.x * (face.center.x + pivot.x) < -0.6:
                tone = (
                    (0.034, 0.061, 0.125)
                    if face.center.z + pivot.z > 0.96
                    else (0.17, 0.154, 0.166)
                )
        for i in face.loop_indices:
            color.data[i].color = (*tone, 1)
    return data


def painted(surface, points):
    # Sample clean door enamel so the lab finish shader also repaints the returns.
    normal = (points[1] - points[0]).cross(points[-1] - points[0]).normalized()
    surface.add([(p, normal, (500 / 1024, 159 / 1024)) for p in points], 0)


def armrest(door, sign, rear):
    mid = 0.58 if rear else -0.33
    accents = {}
    leather = (0.092, 0.079, 0.076)

    def panel(profile, tone):
        # Each section tapers back into the lining at both ends.
        rows = [
            [Vector((sign * x, mid + y, z)) for y in (left, right)]
            for x, z, left, right in profile
        ]
        for i, (a, b) in enumerate(zip(rows, rows[1:])):
            points = [a[1], a[0], b[0], b[1]]
            accents[len(door.faces)] = tone[i]
            door.flat(points if sign > 0 else points[::-1], 1)
        for j in (0, 1):
            points = [row[j] for row in rows]
            accents[len(door.faces)] = tone[0]
            door.flat(points if j == (sign > 0) else points[::-1], 1)

    span = 0.33 if rear else 0.435
    panel([
        (0.867, 0.76, -span, span),
        (0.819, 0.78, -span + 0.02, span - 0.02),
        (0.807, 0.89, -span + 0.05, span - 0.03),
        (0.854, 0.91, -span + 0.06, span - 0.03),
    ], [RUBBER, leather, leather])
    panel([
        (0.89, 0.49, -0.30, 0.28),
        (0.775, 0.58, -0.21, 0.19),
        (0.766, 0.625, -0.23, 0.20),
        (0.782, 0.64, -0.24, 0.21),
        (0.89, 0.65, -0.31, 0.28),
    ], [(0.105, 0.1, 0.1), leather, leather, leather])
    panel([
        (0.88, 0.695, -0.21, 0.015),
        (0.817, 0.707, -0.2, 0),
        (0.808, 0.716, -0.19, -0.01),
        (0.812, 0.74, -0.18, 0.005),
        (0.88, 0.757, -0.18, 0.02),
    ], [RUBBER, leather, METAL, RUBBER])
    panel([
        (0.89, 0.335, -0.27, 0.14),
        (0.792, 0.36, -0.22, 0.11),
        (0.779, 0.46, -0.255, 0.15),
        (0.792, 0.46, -0.255, 0.15),
        (0.82, 0.39, -0.22, 0.11),
        (0.89, 0.39, -0.22, 0.11),
    ], [leather, (0.115, 0.11, 0.11), leather, RUBBER, RUBBER])
    return accents


def cut(side, faces, doors):
    # Constrain triangulation to BOTH original triangle edges and seam curves.
    # A resulting cell inherits its source triangle and optionally one door.
    points, polygons = [], []
    for coords in [*[row[0] for row in faces], front, rear[::-1]]:
        indices = list(range(len(points), len(points) + len(coords)))
        if len(coords) == 3:
            a, b, c = coords
            if (b - a).cross(c - a) < 0:
                indices.reverse()
        polygons.append(indices)
        points.extend(Vector(p) for p in coords)
    vertices, _, cells, _, _, owners = delaunay_2d_cdt(points, [], polygons, 0, 0.0001)

    # Taper from the armrest to the thin window reveal.
    def inside(p, center):
        thickness = 0.085 - 0.052 * min(1, max(0, (p.z - 0.85) / 0.12))
        # Set the trailing edge back to clear the next panel as it swings.
        setback = 0.015 * min(1, max(0, (p.y - center.y) / 0.1))
        return p + Vector((-side * thickness, -setback, 0))

    edges = [{}, {}]
    centers = [Vector((side * 0.86, -0.33, 0.75)), Vector((side * 0.86, 0.66, 0.75))]
    for cell, ids in zip(cells, owners):
        src = [i for i in ids if i < len(faces)]
        if not src:
            continue
        assert len(src) == 1, src
        (a, b, c), corners = faces[src[0]]
        ab, ac = b - a, c - a
        det = ab.cross(ac)
        panel = next((i - len(faces) for i in ids if i >= len(faces)), None)
        result = []
        for idx in cell:
            p = vertices[idx]
            u, v = (p - a).cross(ac) / det, ab.cross(p - a) / det

            position, normal = [
                corners[0][k] * (1 - u - v) + corners[1][k] * u + corners[2][k] * v
                for k in (0, 1)
            ]
            result.append(
                (
                    position,
                    normal.normalized(),
                    (p.x / 1024, 1 - p.y / 1024),
                )
            )
        if det < 0:
            result.reverse()
            cell = cell[::-1]
        if panel is None:
            shell.add(result, 0)
            continue
        center = centers[panel]
        door = doors[panel]
        skin = [(p.lerp(center, 0.004), n, t) for p, n, t in result]
        door.add(skin, 0)

        door.flat([inside(p, center) for p, _, _ in reversed(skin)], 1)
        for k, j in enumerate(cell):
            key = tuple(sorted((cell[k - 1], j)))
            if key in edges[panel]:
                del edges[panel][key]
            else:
                edges[panel][key] = (skin[k - 1][0], skin[k][0])
    for rim, door, center in zip(edges, doors, centers):
        # Each door boundary must be one closed loop, including the shared B-pillar seam.
        assert len({i for pair in rim for i in pair}) == len(rim)
        assert len(rim) > 15 and edges[0].keys() & edges[1].keys()
        for key, (a, b) in rim.items():
            # Chamfered folded lip, recessed seal and stationary jamb.
            def lip(p, center=center):
                return p.lerp(center, 0.012) - Vector((side * 0.02, 0, 0))

            painted(door, [b, a, lip(a), lip(b)])
            door.flat([lip(b), lip(a), inside(a, center), inside(b, center)], 1)
            if key in edges[0] and key in edges[1]:
                continue
            # Recess the painted jamb away from the moving door, then turn the seal inward.
            x, y = a.lerp(center, -0.004), b.lerp(center, -0.004)
            offset = Vector((side * 0.107, 0, 0))
            u, v = [p.lerp(center, -0.026) - offset for p in (x, y)]
            bevel = Vector((side * 0.021, 0, 0))
            r, s = [p.lerp(center, -0.018) - bevel for p in (x, y)]
            painted(shell, [x, y, s, r])
            painted(shell, [r, s, v, u])
            seal = Vector((side * 0.012, 0, 0))
            inner = [p + (center - p).normalized() * 0.013 - seal for p in (v, u)]
            shell.flat([u, v, *inner], 1)

    for y, length in [(-0.72, 0.73), (0.34, 0.35)]:
        start = len(shell.faces)
        # The cabin carpet rises to 0.30 m, leaving only the bevel and insert exposed.
        def plate(width, z):
            return [
                Vector((side * 0.782 + dx, end, z))
                for dx, end in [(-width, y), (width, y), (width, y + length), (-width, y + length)]
            ]

        base, rim, top = plate(0.031, 0.254), plate(0.031, 0.30), plate(0.023, 0.306)
        for lower, upper in [(base, rim), (rim, top)]:
            for i in range(4):
                shell.flat([lower[i - 1], lower[i], upper[i], upper[i - 1]], 1)
        shell_accents.update(dict.fromkeys(range(start + 4, len(shell.faces)), METAL))
        shell_accents[len(shell.faces)] = (0.21, 0.225, 0.25)
        shell.flat(top, 1)


def export():
    sides = {s: [Surface(), Surface()] for s in (1, -1)}
    regions = {1: [], -1: []}
    for f in mesh.polygons:
        corners = [
            (
                mesh.vertices[mesh.loops[i].vertex_index].co.copy(),
                mesh.corner_normals[i].vector.copy(),
                uv[i].uv.copy(),
            )
            for i in f.loop_indices
        ]
        if f.index in mirrors:
            sides[mirrors[f.index]][0].add(corners, 0)
            continue
        pixels = [Vector((t.x * 1024, (1 - t.y) * 1024)) for _, _, t in corners]
        if (
            abs(f.center.x) > 0.55
            and min(p.y for p in pixels) > 760
            and min(p.x for p in pixels) < 800
            and max(p.x for p in pixels) > 380
            and abs(f.normal.x) > 0.1
            and f.center.z > 0.2
        ):
            regions[1 if f.center.x > 0 else -1].append((pixels, corners))
        else:
            shell.add(corners, 0)
    for sign, suffix in [(1, "driver"), (-1, "passenger")]:
        doors = sides[sign]
        # Isolate the continuous side UV island from wheel wells in the same rectangle.
        region = regions[sign]
        seed = min(
            (p for row, _ in region for p in row),
            key=lambda p: (p.x - 600) ** 2 + (p.y - 900) ** 2,
        )
        linked = {tuple(seed)}
        selected = []
        while True:
            more = [row for row in region if any(tuple(p) in linked for p in row[0])]
            if not more:
                break
            for row in more:
                region.remove(row)
                selected.append(row)
                linked.update(tuple(p) for p in row[0])
        for _, corners in region:
            shell.add(corners, 0)
        cut(sign, selected, doors)
        for door, prefix in zip(doors, ["door_", "door_rear_"]):
            # Hinge on the front edge at the outer skin: every point then swings outward, never into the body.
            y = min(p[1] for p in door.positions)
            x = max(sign * p[0] for p in door.positions if p[1] < y + 0.05)
            pivot = Vector((sign * x, y, 0.65))
            name = prefix + suffix
            accents = armrest(door, sign, y > 0)
            obj = bpy.data.objects.new(name, lined_mesh(door, name, pivot, accents))
            obj.location = pivot
            bpy.context.collection.objects.link(obj)
    body.data = lined_mesh(shell, "shell", Vector(), shell_accents)
    bpy.ops.export_scene.gltf(
        filepath=str((models / "lab/sedan-four.glb").resolve()),
        export_format="GLB",
        export_draco_mesh_compression_enable=True,
        export_draco_position_quantization=14,
        export_draco_texcoord_quantization=14,
    )


export()
