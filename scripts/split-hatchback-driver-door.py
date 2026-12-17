"""Run in local Blender MCP with runpy.run_path(PATH, run_name='__main__')."""

from collections import defaultdict
import json
import math
from pathlib import Path
import struct
import subprocess
import tempfile

import bpy
from mathutils import Vector


ROOT = Path(__file__).resolve().parents[1]
CAR = ROOT / 'apps/web/public/models/vehicles/car_hatchback.glb'
REVIEW = ROOT / 'docs/handoff/vehicles/car-transitions-review'
# Pin the original fused model so another build never cuts the generated model twice.
SOURCE_BLOB = '35d8a7540f6842b3f73da63111671f93f8def91e'
HINGE = Vector((0.948, -0.836, 0.810))
# Lower stamped seams and the original trapezoid of the driver's window, in Blender Y/Z.
# The shared beltline edge has no gap between the metal panel and the window.
LOWER = ((-0.845, 0.281), (0.376, 0.281), (0.409, 0.889), (-0.815, 0.889))
UPPER = ((-0.943, 0.889), (0.420, 0.889), (0.719, 1.527), (0.358, 1.527))
SEAM = 0.004


class Surface:
    def __init__(self):
        self.positions = []
        self.faces = []
        self.corners = []
        self.indices = {}

    def add(self, corners, material):
        face = []
        for point, _, _ in corners:
            key = tuple(round(value, 6) for value in point)
            if key not in self.indices:
                self.indices[key] = len(self.positions)
                self.positions.append(point.to_tuple())
            face.append(self.indices[key])
        if len(set(face)) != len(face) or len(face) < 3:
            return
        origin = corners[0][0]
        area = sum((corners[i][0] - origin).cross(corners[i + 1][0] - origin).length
                   for i in range(1, len(corners) - 1))
        if area < 1e-8:
            return
        self.faces.append(face)
        self.corners.append((corners, material))

    def flat(self, points, material):
        positions = list(map(Vector, points))
        normal = (positions[1] - positions[0]).cross(positions[2] - positions[0]).normalized()
        self.add([(p, normal, (0, 0)) for p in positions], material)

    def mesh(self, name, materials, pivot):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata([Vector(point) - pivot for point in self.positions], [], self.faces)
        for material in materials:
            mesh.materials.append(material)
        uv = mesh.uv_layers.new(name='Surface')
        normals = []
        for face, (corners, material) in zip(mesh.polygons, self.corners):
            face.material_index = material
            face.use_smooth = True
            for i, (_, normal, coords) in zip(face.loop_indices, corners):
                normals.append(normal)
                uv.data[i].uv = coords
        mesh.normals_split_custom_set(normals)
        mesh.update()
        return mesh


def face_components(mesh):
    linked = defaultdict(list)
    positions = [tuple(v.co) for v in mesh.vertices]
    for face in mesh.polygons:
        for vertex in face.vertices:
            linked[positions[vertex]].append(face.index)
    remaining = set(range(len(mesh.polygons)))
    while remaining:
        queue = [remaining.pop()]
        members = []
        points = set()
        while queue:
            face = mesh.polygons[queue.pop()]
            members.append(face)
            for vertex in face.vertices:
                point = positions[vertex]
                if point in points:
                    continue
                points.add(point)
                for index in linked[point]:
                    if index in remaining:
                        remaining.remove(index)
                        queue.append(index)
        yield members, [tuple(fn(p[axis] for p in points) for axis in range(3)) for fn in (min, max)]


def split_at(corners, distance):
    inside, outside = [], []
    previous = corners[-1]
    last = distance(previous[0])
    for corner in corners:
        current = distance(corner[0])
        if (last >= 0) != (current >= 0):
            t = last / (last - current)
            pos = previous[0].lerp(corner[0], t)
            normal = previous[1].lerp(corner[1], t).normalized()
            uv = tuple(a + (b - a) * t for a, b in zip(previous[2], corner[2]))
            inside.append((pos, normal, uv))
            outside.append((pos, normal, uv))
        (inside if current >= 0 else outside).append(corner)
        previous, last = corner, current
    return inside, outside


def cut_door(corners, shell, door, material, side=1):
    def edge_distance(a, b, gap):
        dy, dz = b[0] - a[0], b[1] - a[1]
        return lambda p: (dy * (p.z - a[1]) - dz * (p.y - a[0])) / math.hypot(dy, dz) - gap

    pieces = [corners]
    for outline, join, min_x in ((LOWER, 2, 0.755), (UPPER, 0, 0.602)):
        sides = list(zip(outline, outline[1:] + outline[:1]))
        planes = [lambda p: side * p.x - min_x] + [edge_distance(a, b, 0) for a, b in sides]
        retained = []
        for patch in pieces:
            if any(all(distance(p) < 0 for p, _, _ in patch) for distance in planes):
                retained.append(patch)
                continue
            for distance in planes:
                patch, outside = split_at(patch, distance)
                if len(outside) >= 3:
                    retained.append(outside)
                if not patch:
                    break
            if patch:
                for index, (a, b) in enumerate(sides):
                    if index != join:
                        patch, _ = split_at(patch, edge_distance(a, b, SEAM))
                        if not patch:
                            break
                door.add(patch, material)
        pieces = retained
    for patch in pieces:
        shell.add(patch, material)


def clear_cabin(corners, name):
    # The source car has a filled beltline beneath its decorative cabin shell.
    if name == 'Car_Roof':
        return [] if all(point.z < 0.95 for point, _, _ in corners) else [corners]
    if name != 'Car_Paint':
        return [corners]
    planes = (lambda p: p.x + 0.75, lambda p: 0.79 - p.x, lambda p: p.y + 0.87,
              lambda p: 1.56 - p.y, lambda p: p.z - 0.825)
    if any(all(distance(p) < 0 for p, _, _ in corners) for distance in planes):
        return [corners]
    retained = []
    for distance in planes:
        corners, outside = split_at(corners, distance)
        if len(outside) >= 3:
            retained.append(outside)
        if not corners:
            break
    return retained


def classify(slot, low, high):
    x0, y0, z0 = low
    x1, y1, z1 = high
    if x0 < -0.5 and x1 > 0.5 and slot in ('Car_Paint', 'Car_Roof') and y1 - y0 > 2.5:
        return 'cut'
    if x0 < 0.6 or x1 < 0.8:
        return 'shell'
    front_window = z1 > 1.48 and y0 < -0.8 and y1 > 0
    handle = 0.08 < y0 < 0.18 and y1 < 0.27 and 0.74 < z0 < 0.81
    mirror = -0.9 < y0 < -0.7 and y1 < -0.69 and 0.85 < z0 < 0.96
    seam = slot == 'Car_Trim_Dark' and y1 - y0 < 0.05 and 0.27 < z0 < 0.29 and 0.78 < z1 < 0.83
    if seam and (-0.86 < y0 < -0.80 or 0.35 < y0 < 0.40):
        return 'discard'
    return 'door' if front_window or handle or mirror else 'shell'


def cabin_floor(surface, directory, trim):
    # A recessed floor closes the bottom behind the sill without blocking the side opening.
    recipe = directory / 'hatchback-floor.json'
    mesh = directory / 'hatchback-floor.obj'
    recipe.write_text(json.dumps({'commands': [{'command': 'solid.box', 'params': {
        'length': 1660, 'width': 1390, 'height': 37, 'center': [0, -240, 257],
    }}]}), encoding='utf-8')
    subprocess.run(['solidcraft-cli', 'run', str(recipe), '--out', str(mesh), '--quiet'], check=True)
    points = []
    for line in mesh.read_text(encoding='utf-8').splitlines():
        kind, *entries = line.split() or ['']
        if kind == 'v':
            points.append(tuple(float(v) / 1000 for v in entries[:3]))
    assert points
    (x0, y0, z0), (x1, y1, z1) = [tuple(fn(p[i] for p in points) for i in range(3)) for fn in (min, max)]
    # SolidCraft tessellates the six planes densely. The game needs only one quad per plane.
    box(surface, (x0, y0, z0), (x1, y1, z1), trim)


def box(surface, low, high, material, rake=0):
    x0, y0, z0 = low
    x1, y1, z1 = high
    corners = ((x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0),
               (x0, y0 + rake, z1), (x1, y0 + rake, z1), (x1, y1 + rake, z1), (x0, y1 + rake, z1))
    for face in ((3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
        surface.flat([corners[i] for i in face], material)


def cockpit(surface, trim, cushion=0, steering=0, reach=0):
    # Blender coordinates. The wheel rim and seat align with the transition's contact points.
    top = .424 - cushion
    box(surface, (0.12, 0.06, max(.06, top - .104)), (0.75, 0.60, top), trim)
    box(surface, (0.12, 0.43, top - .004), (0.54, 0.53, 1.02 - cushion), trim, rake=0.15)
    box(surface, (0.27, -0.62, 0.955 - steering), (0.39, -0.06 - reach, 1.035 - steering), trim)
    ring = []
    for i in range(12):
        angle = i * math.tau / 12
        ring.append([(0.33 + math.cos(angle) * radius, -0.07 - reach + depth - math.sin(angle) * 0.037,
                      1.00 - steering + math.sin(angle) * radius)
                     for radius, depth in ((0.137, -0.008), (0.162, -0.008), (0.162, 0.016), (0.137, 0.016))])
    for previous, current in zip(ring, ring[1:] + ring[:1]):
        for i in range(4):
            j = (i + 1) % 4
            surface.flat((previous[i], current[i], current[j], previous[j]), trim)
    box(surface, (0.19, -0.08 - reach, 0.985 - steering), (0.47, -0.055 - reach, 1.015 - steering), trim)


def lining(shell, door, directory, trim):
    cabin_floor(shell, directory, trim)
    cockpit(shell, trim)
    outer = ((0.908, -0.827, 0.290), (0.909, 0.362, 0.290),
             (0.922, 0.392, 0.814), (0.912, -0.808, 0.842))
    inner = tuple((x - 0.025, y, z) for x, y, z in outer)
    shell.flat((outer[0], outer[1], inner[1], inner[0]), trim)
    shell.flat((outer[1], outer[2], inner[2], inner[1]), trim)
    shell.flat((outer[3], outer[0], inner[0], inner[3]), trim)
    door.flat(tuple(reversed(inner)), trim)
    for i in range(4):
        j = (i + 1) % 4
        door.flat((inner[i], inner[j], outer[j], outer[i]), trim)
    box(door, (0.846, -0.12, 0.802), (0.881, 0.025, 0.851), trim)


def split_body(body, scene, directory):
    mesh = body.data
    slots = [m.name.split('.')[0] for m in mesh.materials]
    shell, door = Surface(), Surface()
    cut_count = 0
    for faces, (low, high) in face_components(mesh):
        placement = classify(slots[faces[0].material_index], low, high)
        if placement == 'discard':
            continue
        cut_count += placement == 'cut'
        for face in faces:
            corners = [(mesh.vertices[mesh.loops[i].vertex_index].co.copy(), mesh.corner_normals[i].vector.copy(),
                        tuple(mesh.uv_layers.active.data[i].uv)) for i in face.loop_indices]
            if placement == 'cut':
                for patch in clear_cabin(corners, slots[face.material_index]):
                    cut_door(patch, shell, door, face.material_index)
            else:
                (door if placement == 'door' else shell).add(corners, face.material_index)
    assert cut_count == 2 and len(door.faces) > 100, (cut_count, len(door.faces))
    lining(shell, door, directory, slots.index('Car_Trim_Dark'))
    materials = list(mesh.materials)
    body.data = shell.mesh('SM_Body', materials, Vector((0, 0, 0)))
    pivot = bpy.data.objects.new('door_driver', door.mesh('SM_driver_door', materials, HINGE))
    scene.collection.objects.link(pivot)
    pivot.location = HINGE
    assert not body.data.validate() and not pivot.data.validate()


def gltf(path):
    data = path.read_bytes()
    length = struct.unpack_from('<I', data, 12)[0]
    return json.loads(data[20:20 + length]), data[28 + length:]


def merge_glb(source, split, target, panels=(), door_name=None):
    # Keep existing node transforms, wheels, materials and textures byte-for-byte.
    original, original_data = gltf(source)
    revised, revised_data = gltf(split)
    original_accessors, original_views = original['accessors'], original['bufferViews']
    original['accessors'], original['bufferViews'] = [], []
    payload = bytearray()
    materials = {m['name']: i for i, m in enumerate(original['materials'])}
    draco = 'KHR_draco_mesh_compression'
    mapped_views = {}

    def view(index, views, data):
        key = (data is revised_data, index)
        if key not in mapped_views:
            source_view = views[index]
            offset = source_view.get('byteOffset', 0)
            payload.extend(b'\0' * (-len(payload) % 4))
            mapped_views[key] = len(original['bufferViews'])
            original['bufferViews'].append(dict(source_view, byteOffset=len(payload)))
            payload.extend(data[offset:offset + source_view['byteLength']])
        return mapped_views[key]

    def remap(primitive, accessors, views, data):
        def accessor(index):
            item = dict(accessors[index])
            if 'bufferView' in item:
                item['bufferView'] = view(item['bufferView'], views, data)
            original['accessors'].append(item)
            return len(original['accessors']) - 1

        extension = primitive['extensions'][draco]
        primitive['extensions'][draco] = dict(extension, bufferView=view(extension['bufferView'], views, data))
        primitive['attributes'] = {name: accessor(index) for name, index in primitive['attributes'].items()}
        primitive['indices'] = accessor(primitive['indices'])

    new_nodes = {node['name']: node for node in revised['nodes']}
    door_name = door_name or ('door_passenger' if panels else 'door_driver')
    new_door = revised['meshes'][new_nodes[door_name]['mesh']]
    new_door['name'] = 'SM_' + door_name
    def by_material(primitive):
        name = revised['materials'][primitive['material']]['name']
        return name if name in materials else name.rsplit('.', 1)[0]

    updates = {}
    replacements = {}
    if panels:
        for node in original['nodes']:
            if node['name'] in panels:
                replacements[node['mesh']] = revised['meshes'][new_nodes[node['name']]['mesh']]
        assert len(replacements) == len(panels)
    else:
        new_body = revised['meshes'][new_nodes['Body']['mesh']]
        changed = {by_material(p) for p in new_door['primitives']}
        updates = {by_material(p): p for p in new_body['primitives'] if by_material(p) in changed}
    for index, mesh in enumerate(original['meshes']):
        if index in replacements:
            mesh['primitives'] = replacements[index]['primitives']
            for primitive in mesh['primitives']:
                primitive['material'] = materials[by_material(primitive)]
                remap(primitive, revised['accessors'], revised['bufferViews'], revised_data)
            continue
        for primitive in mesh['primitives']:
            material = original['materials'][primitive['material']]['name']
            if mesh['name'] == 'SM_Body' and material in updates:
                primitive.update(updates[material], material=materials[material])
                remap(primitive, revised['accessors'], revised['bufferViews'], revised_data)
            else:
                remap(primitive, original_accessors, original_views, original_data)
    for primitive in new_door['primitives']:
        primitive['material'] = materials[by_material(primitive)]
        remap(primitive, revised['accessors'], revised['bufferViews'], revised_data)
    for image in original['images']:
        image['bufferView'] = view(image['bufferView'], original_views, original_data)
    original['scenes'][original['scene']]['nodes'].append(len(original['nodes']))
    original['nodes'].append(dict(new_nodes[door_name], mesh=len(original['meshes'])))
    original['meshes'].append(new_door)
    original['buffers'] = [{'byteLength': len(payload)}]
    encoded = json.dumps(original, separators=(',', ':')).encode('utf-8')
    encoded += b' ' * (-len(encoded) % 4)
    payload.extend(b'\0' * (-len(payload) % 4))
    target.write_bytes(struct.pack('<4sIII4s', b'glTF', 2, 28 + len(encoded) + len(payload),
                                   len(encoded), b'JSON') + encoded +
                       struct.pack('<I4s', len(payload), b'BIN\0') + payload)


def render_comparison(source, revised):
    previous = bpy.context.window.scene
    scene = bpy.data.scenes.new('Hatchback seam review')
    bpy.context.window.scene = scene
    existing = set(bpy.data.objects)
    try:
        scene.world = bpy.data.worlds.new('Seam studio')
        scene.world.color = (0.45, 0.45, 0.45)
        for name, loc, power, size in (('Key', (4, -2, 6), 1050, 4), ('Fill', (3, 4, 4), 850, 6)):
            light = bpy.data.objects.new(name, bpy.data.lights.new(name, 'AREA'))
            scene.collection.objects.link(light)
            light.location = loc
            light.rotation_euler = (-light.location).to_track_quat('-Z', 'Y').to_euler()
            light.data.energy, light.data.size = power, size
        camera = bpy.data.objects.new('Seam camera', bpy.data.cameras.new('Seam camera'))
        scene.collection.objects.link(camera)
        camera.data.type = 'ORTHO'
        scene.camera = camera
        scene.render.engine = 'CYCLES'
        scene.cycles.samples = 16
        scene.cycles.use_denoising = True
        scene.render.resolution_x, scene.render.resolution_y = 900, 580
        scene.render.image_settings.file_format = 'PNG'
        REVIEW.mkdir(parents=True, exist_ok=True)
        shots = (
            (source, 'door-closed-before', 0, (5.6, 0.58, 2.25), (0.3, 0, 0.78), 4.82),
            (revised, 'door-closed-after', 0, (5.6, 0.58, 2.25), (0.3, 0, 0.78), 4.82),
            (revised, 'door-open', -57, (5.6, 1.55, 2.35), (0.3, 0, 0.78), 4.82),
            (revised, 'door-sill', -57, (3.5, 1.0, 1.30), (0.96, -0.15, 0.37), 2.15),
        )
        for model, name, angle, at, aim, scale in shots:
            old = set(bpy.data.objects)
            assert bpy.ops.import_scene.gltf(filepath=str(model)) == {'FINISHED'}
            nodes = set(bpy.data.objects) - old
            door = next((obj for obj in nodes if obj.name.split('.')[0] == 'door_driver'), None)
            if door is not None:
                door.rotation_mode = 'XYZ'
                door.rotation_euler.z = math.radians(angle)
            camera.location = at
            camera.rotation_euler = (Vector(aim) - camera.location).to_track_quat('-Z', 'Y').to_euler()
            camera.data.ortho_scale = scale
            scene.render.filepath = str(REVIEW / (name + '.png'))
            assert bpy.ops.render.render(write_still=True) == {'FINISHED'}
            for obj in nodes:
                bpy.data.objects.remove(obj, do_unlink=True)
    finally:
        bpy.context.window.scene = previous
        for obj in set(bpy.data.objects) - existing:
            bpy.data.objects.remove(obj, do_unlink=True)
        bpy.data.scenes.remove(scene)


def main():
    with tempfile.TemporaryDirectory(prefix='avoria-driver-door-') as folder:
        directory = Path(folder)
        source = directory / 'original.glb'
        source.write_bytes(subprocess.check_output(['git', 'cat-file', 'blob', SOURCE_BLOB], cwd=ROOT))
        target = directory / 'hatchback.glb'
        staging = directory / 'split.glb'
        previous = bpy.context.window.scene
        scene = bpy.data.scenes.new('Hatchback driver door export')
        bpy.context.window.scene = scene
        existing = set(bpy.data.objects)
        try:
            assert bpy.ops.import_scene.gltf(filepath=str(source), import_scene_as_collection=False) == {'FINISHED'}
            body = next(obj for obj in scene.objects if obj.name.split('.')[0] == 'Body')
            split_body(body, scene, directory)
            for obj in scene.objects:
                obj.select_set(obj.type == 'MESH' and obj.name in ('Body', 'door_driver'))
            assert bpy.ops.export_scene.gltf(filepath=str(staging), export_format='GLB', use_selection=True,
                                            use_active_scene=True, export_animations=False,
                                            export_draco_mesh_compression_enable=True,
                                            export_draco_mesh_compression_level=6,
                                            export_draco_position_quantization=13,
                                            export_draco_normal_quantization=10) == {'FINISHED'}
            merge_glb(source, staging, target)
            before, _ = gltf(source)
            after, _ = gltf(target)
            nodes = {n['name']: n for n in after['nodes']}
            assert set(nodes) == {n['name'] for n in before['nodes']} | {'door_driver'}, nodes.keys()
            for old in before['nodes']:
                assert nodes[old['name']] == old
            assert 'animations' not in after
            assert target.stat().st_size <= source.stat().st_size * 1.10, target.stat().st_size
            CAR.write_bytes(target.read_bytes())
            print(f'{source.stat().st_size} -> {CAR.stat().st_size} bytes; nodes: {list(nodes)}')
        finally:
            bpy.context.window.scene = previous
            for obj in set(bpy.data.objects) - existing:
                bpy.data.objects.remove(obj, do_unlink=True)
            bpy.data.scenes.remove(scene)
        render_comparison(source, target)


if __name__ == '__main__':
    main()
