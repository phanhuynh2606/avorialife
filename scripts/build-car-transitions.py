"""Run in local Blender MCP with runpy.run_path(PATH, run_name='__main__')."""

import json
import math
import runpy
from pathlib import Path
import struct
import sys
import tempfile

import bpy
import numpy as np
from mathutils import Quaternion, Vector


ROOT = Path(__file__).resolve().parents[1]
MODELS = ROOT / 'apps/web/public/models'
CHARACTERS = MODELS / 'characters'
REVIEW = ROOT / 'docs/handoff/vehicles/car-transitions-review'
HATCHBACK = MODELS / 'vehicles/car_hatchback.glb'
PRESETS = ('female_01', 'female_02', 'male_01', 'male_02')
FPS = 30
LAST_FRAME = 72
SCALE = 1.6 / 1.7
SEAT_Y = 0.03
SEATED_HIPS = Vector((0.33, 0.67, -0.31))
WHEEL_CENTER = Vector((0.33, 1.00, 0.07))
STAND_X = 1.32
STAND_Z = -0.64
HANDLE = Vector((0.023, -0.028, -1.017))  # Existing exterior handle, relative to door_driver.
PULL = Vector((-0.080, 0.015, -0.786))  # Inner grab bar, relative to door_driver.
UP = Vector((0, 1, 0))
PREFIX = 'mixamorig:'
FLOOR_Y = 0.2755  # Top of the footwell in split-hatchback-driver-door.py.
ROOF_LINER = 0.025  # Reserve for headliner below the exterior mesh.

# Frame, hips XYZ in vehicle metres, yaw, bow.
BODY = (
    (0, STAND_X, 0.882, STAND_Z, 0, 0),
    (8, 1.34, 0.856, -0.72, -9, 0),
    (13, 1.39, 0.842, -0.88, 5, -12),
    (17, 1.31, 0.852, -0.68, 25, 4),
    (22, 1.20, 0.787, -0.23, 67, 18),
    (27, 0.94, 0.674, -0.08, 86, 28),
    (31, 0.72, 0.603, -0.06, 86, 28),
    (33, 0.68, 0.618, -0.065, 81, 19),
    (37, 0.63, 0.615, -0.07, 65, 22),
    (44, 0.48, 0.650, -0.16, 27, 13),
    (50, 0.34, 0.669, -0.31, 3, 2),
    (54, *SEATED_HIPS, 0, 0),
)
# Keep the contact phase in the original 0..54 coordinate system.
ENTER_PHASE = ((0, 0), (10, 7), (24, 17), (39, 31), (44, 33), (54, 41), (66, 51), (72, 54))
EXIT_PHASE = ((0, 54), (7, 51), (21, 41), (29, 37), (36, 31), (45, 22),
              (53, 17), (65, 7), (72, 0))
EXIT_BODY = (
    (0, *SEATED_HIPS, 0, 0),
    (7, .34, .66, -.30, 6, 5),
    (17, .44, .65, -.20, 30, 13),
    (26, .61, .62, -.08, 63, 20),
    (32, .73, .60, -.06, 79, 29),
    (36, .81, .60, -.06, 85, 34),
    (41, 1.06, .73, -.13, 81, 24),
    (47, 1.23, .85, -.32, 54, 9),
    (53, 1.33, .87, -.69, 13, 2),
    (59, 1.35, .85, -.84, -8, 5),
    (65, 1.33, .87, -.72, -14, 2),
    (72, STAND_X, .882, STAND_Z, 0, 0),
)

# Frame, planted and swing ankle targets in car XYZ, then shoe yaw and seated sole blend.
FOOTWORK = (
    ((5, None, 0, 0), (8, (1.38, 0.205, -0.83), 0, 0), (12, (1.38, 0.162, -0.87), 0, 0),
     (15, (1.38, 0.185, -0.81), 19, 0), (19, (1.29, 0.28, -0.44), 51, 0), (23, (1.20, 0.171, -0.22), 75, 0),
     (37, (1.20, 0.171, -0.22), 75, 0), (40, (1.11, 0.450, -0.12), 65, 0.30),
     (43, (0.93, 0.505, -0.04), 48, 0.67),
     (47, (0.67, 0.489, 0.02), 15, 0.96), (54, None, 0, 1)),
    ((18, None, 0, 0), (22, (1.15, 0.265, -0.20), 41, 0), (26, (1.08, 0.170, -0.04), 80, 0),
     (31, (1.08, 0.170, -0.04), 80, 0), (34, (1.04, 0.475, 0.01), 75, 0.32),
     (38, (0.84, 0.505, 0.09), 46, 0.78), (43, (0.52, 0.467, 0.28), 14, 0.98),
     (49, (0.205, 0.430, 0.30), 0, 1), (54, None, 0, 1)),
)


def load_glb(path):
    content = path.read_bytes()
    size = struct.unpack_from('<I', content, 12)[0]
    return json.loads(content[20:20 + size]), content[28 + size:]


def write_glb(path, gltf, binary):
    gltf['buffers'] = [{'byteLength': len(binary)}]
    encoded = json.dumps(gltf, separators=(',', ':')).encode('utf-8')
    encoded += b' ' * (-len(encoded) % 4)
    binary += b'\0' * (-len(binary) % 4)
    path.write_bytes(struct.pack('<4sIII4s', b'glTF', 2, 28 + len(encoded) + len(binary),
                                 len(encoded), b'JSON') + encoded +
                     struct.pack('<I4s', len(binary), b'BIN\0') + binary)


def channel(bone, path, values):
    return (PREFIX + bone, path, values)


def first_pose(gltf, binary, name):
    pose = {}
    animation = next(a for a in gltf['animations'] if a['name'] == name)
    for entry in animation['channels']:
        target = entry['target']
        node = gltf['nodes'][target['node']]['name']
        kind = target['path']
        sampler = animation['samplers'][entry['sampler']]
        assert sampler.get('interpolation', 'LINEAR') in ('LINEAR', 'STEP')
        accessor = gltf['accessors'][sampler['output']]
        view = gltf['bufferViews'][accessor['bufferView']]
        offset = view.get('byteOffset', 0) + accessor.get('byteOffset', 0)
        pose[node, kind] = struct.unpack_from('<' + 'f' * int(accessor['type'][-1]), binary, offset)
    return pose


def quat(xyzw):
    x, y, z, w = xyzw
    return Quaternion((w, x, y, z)).normalized()


def curve(frame, keys):
    for (start, *a), (end, *b) in zip(keys, keys[1:]):
        if frame <= end:
            t = (frame - start) / (end - start)
            t = t * t * (3 - 2 * t)
            return tuple(x + (y - x) * t for x, y in zip(a, b))
    return tuple(keys[-1][1:])


def door_angle(tick, exiting):
    a, b, c, d = (7, 21, 53, 65) if exiting else (10, 24, 54, 66)
    opened, = curve(tick, ((0, 0), (a, 0), (b, 1)))
    closed, = curve(tick, ((0, 0), (c, 0), (d, 1)))
    return -57 * opened ** 1.4 * (1 - closed ** 2)


def authored_point(point):
    return (Vector(point) - Vector((0, SEAT_Y, 0))) / SCALE


def bow_spine(skeleton, rotations, hips, degrees, axis=(1, 0, 0)):
    for name, part in (('Spine', 0.35), ('Spine1', 0.35), ('Spine2', 0.30)):
        parent = skeleton.world(skeleton.parents[name], rotations, hips)[1]
        pitch = parent.inverted() @ Vector(axis)
        rotations[name] = Quaternion(pitch, math.radians(degrees * part)) @ rotations[name]


class Skeleton:
    def __init__(self, nodes):
        self.nodes = {node['name'].removeprefix(PREFIX): node for node in nodes if node['name'].startswith(PREFIX)}
        self.parents = {}
        for name, node in self.nodes.items():
            for index in node.get('children', []):
                self.parents[nodes[index]['name'].removeprefix(PREFIX)] = name
        self.offset = {name: Vector(node['translation']) for name, node in self.nodes.items()}

    def world(self, name, rotations, hips):
        if name == 'Hips':
            return hips, rotations[name]
        base, parent = self.world(self.parents[name], rotations, hips)
        local = rotations.get(name) or quat(self.nodes[name].get('rotation', (0, 0, 0, 1)))
        return base + parent @ self.offset[name], parent @ local

    def aim(self, name, child, target, rotations, hips):
        base, world = self.world(name, rotations, hips)
        _, parent = self.world(self.parents[name], rotations, hips)
        direction = world @ self.offset[child]
        swing = direction.rotation_difference(target - base)
        rotations[name] = (parent.inverted() @ swing @ world).normalized()

    def plant(self, chain, target, pole, weight, rotations, hips, foot_rotation=None):
        upper, lower, end = chain
        base, _ = self.world(upper, rotations, hips)
        current, _ = self.world(end, rotations, hips)
        ray = current.lerp(target, weight) - base
        a, b = self.offset[lower].length, self.offset[end].length
        distance = min(a + b - 0.0001, max(abs(a - b) + 0.0001, ray.length))
        direction = ray.normalized()
        bend = (pole - direction * pole.dot(direction)).normalized()
        along = (a*a - b*b + distance*distance) / (2 * distance)
        joint = base + direction * along + bend * math.sqrt(max(0, a*a - along*along))
        before = {name: rotations[name].copy() for name in chain}
        self.aim(upper, lower, joint, rotations, hips)
        self.aim(lower, end, base + direction * distance, rotations, hips)
        # Blend toward the unmodified pose when the foot or hand releases its contact.
        for name in (upper, lower):
            rotations[name] = before[name].slerp(rotations[name], weight)
        if foot_rotation is not None:
            _, parent = self.world(lower, rotations, hips)
            rotations[end] = before[end].slerp(parent.inverted() @ foot_rotation, weight)


def build_tracks(template, library, original, hinge, seat=(0,) * 6, exiting=False, moto=False):
    drop, _, footwell, steering, advance, pitch = seat
    idle = first_pose(library, original, 'idle')
    driving = first_pose(library, original, 'driving')
    node_names = [node['name'] for node in template['nodes']]
    names = [node_names[c['target']['node']].removeprefix(PREFIX)
             for c in template['animations'][0]['channels'] if c['target']['path'] == 'rotation']
    skeleton = Skeleton(template['nodes'])
    start_values = {n: idle.get((PREFIX + n, 'rotation'), skeleton.nodes[n].get('rotation', (0, 0, 0, 1)))
                    for n in names}
    start = {n: quat(value) for n, value in start_values.items()}
    finish = {n: quat(driving[PREFIX + n, 'rotation']) for n in names}
    hips_idle = Vector(idle[PREFIX + 'Hips', 'translation'])
    start_hips = hips_idle + authored_point((STAND_X, 0.024, STAND_Z))
    forward = .085 if drop > .3 else 0
    finish_hips = authored_point(SEATED_HIPS + Vector((0, -drop, forward)))
    leg_chains = [(s + 'UpLeg', s + 'Leg', s + 'Foot') for s in ('Left', 'Right')]
    idle_feet = [skeleton.world(chain[-1], start, start_hips) for chain in leg_chains]
    toe_up = Quaternion((1, 0, 0), math.radians(-18))
    sole_roll = Quaternion((0, 0, 1), math.radians(21))
    seated_feet = ((authored_point((0.455, 0.4185, 0.26)), sole_roll @ toe_up @ idle_feet[0][1]),
                   (authored_point((0.205, 0.413, 0.30)), toe_up @ idle_feet[1][1]))
    feet_shift = Vector((0, -footwell + (.085 if drop > .3 else 0), advance)) / SCALE
    seated_feet = [(p + feet_shift, r) for p, r in seated_feet]
    bow_spine(skeleton, finish, finish_hips, pitch - 12)
    if drop > .3:
        parent = skeleton.world(skeleton.parents['Head'], finish, finish_hips)[1]
        finish['Head'] = Quaternion(parent.inverted() @ Vector((1, 0, 0)), math.radians(-24)) @ finish['Head']
    for i, side in enumerate(('Left', 'Right')):
        sign = 1 if i == 0 else -1
        target, flat = seated_feet[i]
        skeleton.plant(leg_chains[i], target, Vector((0.12 * sign, 0.76, 1)), 1, finish, finish_hips, flat)
        reach = .245 if drop > .3 else advance
        hand = WHEEL_CENTER + Vector((0.145 * sign, -0.012 - steering, reach - .062))
        skeleton.plant((side + 'Arm', side + 'ForeArm', side + 'Hand'), authored_point(hand),
                       Vector((sign * 0.65, -1, 0.12)), 1, finish, finish_hips)
    tracks = {name: [] for name in names}
    hips_track = []
    foot_keys = []
    for i, steps in enumerate(FOOTWORK):
        start_foot, _ = idle_feet[i]
        seated_foot, _ = seated_feet[i]
        foot_keys.append([(0, *start_foot, 0, 0)] + [
            (f, *(authored_point(point) if point is not None else seated_foot if weight else start_foot), yaw, weight)
            for f, point, yaw, weight in steps
        ])
    phases = EXIT_PHASE if exiting else ENTER_PHASE
    for tick in range(LAST_FRAME + 1):
        frame = np.interp(tick, *zip(*phases))
        if moto:
            # Cub Classic, in vehicle metres. Keep the support foot down through the swing.
            u = (LAST_FRAME - tick if exiting else tick) / LAST_FRAME
            if exiting:
                u, = curve(u, ((0, 0), (.23, .27), (.56, .51), (.82, .74), (1, 1)))
            x, y, z, lean, twist = curve(u, (
                (0, .908, .882, 0, 0, 0), (.22, .51, .85, -.08, 12, -22),
                (.38, .365, .89, -.12, 22, -16), (.55, .24, .95, -.14, 30, -9),
                (.72, .11, .92, -.13, 19, 0), (1, 0, .84, -.09, 7, 0)))
            hips = Vector((x, y, z)) / SCALE
            reach, = curve(u, ((0, 0), (.28, 1), (1, 1)))
            rotations = {n: start[n].slerp(finish[n], reach) for n in names}
            rotations['Hips'] = Quaternion(UP, math.radians(twist)) @ rotations['Hips']
            bow_spine(skeleton, rotations, hips, lean)
            for i, side in enumerate(('Left', 'Right')):
                sign = 1 if not i else -1
                skeleton.plant((side+'Arm', side+'ForeArm', side+'Hand'),
                               Vector((sign*.344, .956, .17))/SCALE, Vector((sign, -1, -.3)),
                               reach, rotations, hips)
                foot = curve(u, (
                    (0, 1, .16, 0), (.12, .72, .23, -.08), (.26, .36, .16, -.12),
                    (.82, .36, .16, -.12), (1, .29, .16, -.09)) if not i else (
                    (0, .81, .16, 0), (.22, .46, .16, -.24), (.36, .44, .55, -.62),
                    (.51, .16, 1.03, -.72), (.61, -.21, 1.01, -.65),
                    (.78, -.33, .48, -.26), (1, -.23, .34, -.04)))
                weight, = curve(u, ((0, 0), (.12, 1), (1, 1)))
                skeleton.plant(leg_chains[i], Vector(foot)/SCALE, Vector((sign, .3, 1)),
                               weight, rotations, hips, idle_feet[i][1])
            if u == 0:
                hips = hips_idle + Vector((.908, 0, 0))/SCALE
        else:
            door = Quaternion(UP, math.radians(door_angle(tick, exiting)))
            seat_blend = curve(frame, ((0, 0), (15, 0), (31, 0.58), (46, 0.93), (54, 1)))[0]
            x, y, z, yaw, bow = curve(tick, EXIT_BODY) if exiting else curve(frame, BODY)
            y -= drop * curve(frame, ((0, 0), (21, 0), (32, .70), (39, 1), (54, 1)))[0]
            if drop > .3:
                x -= curve(frame, ((0, 0), (33, 0), (44, .13), (49, .05), (54, 0)))[0]
                z += curve(frame, ((0, 0), (40, 0), (51, forward), (54, forward)))[0]
            hips = authored_point((x, y, z))
            rotations = {name: start[name].slerp(finish[name], seat_blend) for name in names}
            turn = Quaternion(UP, math.radians(yaw))
            rotations['Hips'] = turn @ rotations['Hips']
            bow_spine(skeleton, rotations, hips, bow, turn @ Vector((1, 0, 0)))
            glance, = curve(frame, ((0, 0), (8, -24), (18, 18), (32, 7), (45, 14), (54, 0)))
            rotations['Head'] = Quaternion(UP, math.radians(glance)) @ rotations['Head']
            if not exiting:
                nod, = curve(tick, ((0, 0), (24, 0), (31, 19), (39, 15), (45, 0)))
                rotations['Head'] = Quaternion((1, 0, 0), math.radians(nod)) @ rotations['Head']
            clear_pillar = curve(frame, ((0, 0), (30, 0), (34, -20), (38, -20), (43, 0), (54, 0)))[0]
            if clear_pillar:
                bow_spine(skeleton, rotations, hips, clear_pillar)
            if drop > .3:
                tuck = curve(frame, ((0, 0), (28, 0), (37, 23), (42, 32), (48, 15), (54, 0)))[0]
                bow_spine(skeleton, rotations, hips, tuck, turn @ Vector((1, 0, 0)))

            for index, chain in enumerate(leg_chains):
                _, flat = idle_feet[index]
                _, seated_rotation = seated_feet[index]
                fx, fy, fz, shoe_yaw, blend_sole = curve(frame, foot_keys[index])
                weight = curve(frame, ((0, 0), (5, 1), (50, 1), (54, 0)))[0]
                foot_rot = Quaternion(UP, math.radians(shoe_yaw)) @ flat.slerp(seated_rotation, blend_sole)
                knee = Vector((-0.14 if index == 0 else -0.15, 0.55, 1))
                skeleton.plant(chain, Vector((fx, fy, fz)), turn @ knee,
                               weight, rotations, hips, foot_rot)

            grip = curve(frame, ((0, 0), (7, 1), (10, 1), (15, 0), (54, 0)))[0]
            if grip:
                handle = hinge + door @ (HANDLE + Vector((0.068, -0.014, 0)))
                skeleton.plant(('RightArm', 'RightForeArm', 'RightHand'), authored_point(handle),
                               Vector((0.05, -0.6, -1)), grip, rotations, hips)
            brace = curve(frame, ((0, 0), (20, 0), (26, 0.62), (31, 0.62), (36, 0), (54, 0)))[0]
            if brace:
                skeleton.plant(('LeftArm', 'LeftForeArm', 'LeftHand'), authored_point((1.025, 0.84, -0.17)),
                               Vector((0.2, -0.9, -0.5)), brace, rotations, hips)
            pull = curve(frame, ((0, 0), (41, 0), (46, 1), (48, 1), (51, 0), (54, 0)))[0]
            if pull:
                handle = hinge + door @ (PULL + Vector((-0.070, 0, 0)))
                skeleton.plant(('LeftArm', 'LeftForeArm', 'LeftHand'), authored_point(handle),
                               Vector((0.55, -1, 0.20)), pull, rotations, hips)

        hips_track.append(tuple(start_hips if not moto and frame == 0 else hips))
        for name, rotation in rotations.items():
            rotation.normalize()
            value = (rotation.x, rotation.y, rotation.z, rotation.w)
            if frame == 0:
                value = start_values[name]
            if tracks[name] and sum(a * b for a, b in zip(tracks[name][-1], value)) < 0:
                value = tuple(-v for v in value)
            tracks[name].append(value)

    # Smooth IK swings at contact changes while retaining the exact hand-off poses.
    limbs = {name for chain in leg_chains for name in chain}
    limbs.update(side + bone for side in ('Left', 'Right') for bone in ('Arm', 'ForeArm', 'Hand'))
    for name in limbs:
        samples = tracks[name]
        for _ in range(3):
            keys = [quat(sample) for sample in samples]
            for i in range(1, LAST_FRAME):
                averaged = keys[i].slerp(keys[i-1].slerp(keys[i+1], 0.5), 0.5)
                samples[i] = (averaged.x, averaged.y, averaged.z, averaged.w)

    assert len(tracks) == 21 and (moto or (Vector(hips_track[0 if exiting else -1]) - finish_hips).length < 1e-6)
    assert all(math.isfinite(v) for track in [hips_track, *tracks.values()] for sample in track for v in sample)
    return [channel('Hips', 'translation', hips_track)] + [channel(n, 'rotation', v) for n, v in tracks.items()]


def add_clips(gltf, binary, tracks, suffix='', moto=False):
    nodes = {node['name']: i for i, node in enumerate(gltf['nodes'])}
    payload = bytearray(binary)
    payload.extend(b'\0' * (-len(payload) % 4))
    views = gltf.setdefault('bufferViews', [])
    accessors = gltf.setdefault('accessors', [])

    def add_accessor(values, kind, size, **bounds):
        offset = len(payload)
        payload.extend(struct.pack('<' + 'f' * (len(values) * size), *(x for row in values for x in row)))
        views.append({'buffer': 0, 'byteOffset': offset, 'byteLength': len(payload) - offset})
        accessors.append({'bufferView': len(views) - 1, 'componentType': 5126, 'count': len(values), 'type': kind, **bounds})
        return len(accessors) - 1

    fps = 48 if moto else FPS
    times = [(frame / fps,) for frame in range(LAST_FRAME + 1)]
    timeline = add_accessor(times, 'SCALAR', 1, min=[0], max=[LAST_FRAME / fps])
    gltf.setdefault('animations', [])
    clips = ('motorbike_mount', 'motorbike_dismount') if moto else ('car_enter', 'car_exit')
    for clip, take in zip(clips, tracks):
        samplers, channels = [], []
        for bone, path, values in take:
            size = len(values[0])
            target = {'node': nodes[bone], 'path': path}
            channels.append({'sampler': len(samplers), 'target': target})
            samplers.append({'input': timeline, 'output': add_accessor(values, f'VEC{size}', size), 'interpolation': 'LINEAR'})
        gltf['animations'].append({'name': clip + suffix, 'channels': channels, 'samplers': samplers})
    return bytes(payload)


def spawn_mesh(scene, name, vertices, faces, material):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    obj.data.materials.append(material)
    return obj


def paint(name, color):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    principled = material.node_tree.nodes.get('Principled BSDF')
    principled.inputs['Base Color'].default_value = (*color, 1)
    return material


def import_glb(path):
    before = set(bpy.data.objects)
    assert bpy.ops.import_scene.gltf(filepath=str(path)) == {'FINISHED'}
    return set(bpy.data.objects) - before


def preview_preset(directory, name, tracks, clip_index):
    preview = directory / 'preview.glb'
    original, binary = load_glb(CHARACTERS / f'{name}.glb')
    data = add_clips(original, binary[:original['buffers'][0]['byteLength']], tracks)
    original['animations'] = [original['animations'][clip_index]]
    write_glb(preview, original, data)
    avatar = import_glb(preview)
    rig = next(o for o in avatar if o.type == 'ARMATURE')
    rig.scale *= SCALE
    rig.location.z += SEAT_Y
    if rig.animation_data.action is None:
        track = rig.animation_data.nla_tracks[0]
        layer = track.strips[0]
        rig.animation_data.action = layer.action
        rig.animation_data.action_slot = layer.action_slot
        rig.animation_data.nla_tracks.remove(track)
    return avatar, rig, round(rig.animation_data.action.frame_range[0])


def measure_fit(scene, directory, tracks, body):
    # Measure the evaluated skin, including shoes and hair, for the shared seated sample.
    inverse = body.matrix_world.inverted()
    for name in PRESETS:
        avatar, rig, first = preview_preset(directory, name, tracks, 0)
        skin = next(o for o in avatar if o.type == 'MESH' and o.parent == rig)
        scene.frame_set(first + LAST_FRAME)
        evaluated = skin.evaluated_get(bpy.context.evaluated_depsgraph_get())
        xyz = [evaluated.matrix_world @ vert.co for vert in evaluated.data.vertices]
        top = max(p.z for p in xyz)
        gaps = []
        for point in xyz:
            if point.z < top - 0.17:
                continue
            origin = inverse @ Vector((point.x, point.y, 3))
            hit, contact, _, _ = body.ray_cast(origin, inverse.to_3x3() @ Vector((0, 0, -1)))
            assert hit, f'{name}: head vertex outside the roof projection'
            gaps.append((body.matrix_world @ contact).z - point.z - ROOF_LINER)
        soles = []
        for side in ('Left', 'Right'):
            groups = {g.index for g in skin.vertex_groups if side + 'Foot' in g.name or side + 'Toe' in g.name}
            points = [xyz[v.index] for v in skin.data.vertices if any(g.group in groups and g.weight > 0.3 for g in v.groups)]
            assert all(abs(p.x) < 0.83 and -0.93 < p.y < 0.45 for p in points), name
            soles.append(min(point.z for point in points) - FLOOR_Y)
        print(f'{name}: head–liner {min(gaps)*100:.2f} cm; sole–floor left/right {soles[0]*100:.2f}/{soles[1]*100:.2f} cm')
        assert min(gaps) >= 0.03 and min(soles) >= 0, (name, min(gaps), soles)
        for obj in avatar:
            bpy.data.objects.remove(obj, do_unlink=True)


def contact_sheet(scene, directory, first, door, panels, name):
    width, height = 500, 320
    scene.render.resolution_x, scene.render.resolution_y = width, height
    frames = [round(i * LAST_FRAME / 7) for i in range(8)]
    tiles = []
    for panel, materials in panels:
        for i, material in enumerate(materials):
            panel.data.materials[i] = material
    for frame in frames:
        scene.frame_set(first + frame)
        door.rotation_euler.z = math.radians(door_angle(frame, name == 'car_exit'))
        path = directory / f'contact-{frame}.png'
        scene.render.filepath = str(path)
        assert bpy.ops.render.render(write_still=True) == {'FINISHED'}
        tile = bpy.data.images.load(str(path))
        pixels = np.empty(width * height * 4, dtype=np.float32)
        tile.pixels.foreach_get(pixels)
        tiles.append(pixels.reshape(height, width, 4))
        bpy.data.images.remove(tile)
    # Blender pixel buffers start on the bottom row. Read each sheet left to right, top to bottom.
    margin = 8
    grid = np.zeros((height * 2 + margin * 3, width * 4 + margin * 5, 4), dtype=np.float32)
    grid[:, :, :3] = 0.10
    grid[:, :, 3] = 1
    for index, tile in enumerate(tiles):
        row, column = divmod(index, 4)
        y = (1 - row) * (height + margin) + margin
        x = column * (width + margin) + margin
        grid[y:y+height, x:x+width] = tile
    image = bpy.data.images.new(name, width=grid.shape[1], height=grid.shape[0])
    image.pixels.foreach_set(grid.ravel())
    image.file_format = 'PNG'
    image.filepath_raw = str(REVIEW / f'{name}-contact-sheet.png')
    image.save()
    bpy.data.images.remove(image)
    scene.render.resolution_x, scene.render.resolution_y = 900, 580


def render_review(directory, tracks):
    scene = bpy.data.scenes.new('Car transition review')
    previous_scene = bpy.context.window.scene
    bpy.context.window.scene = scene
    existing = set(bpy.data.objects)
    try:
        car = {obj.name.split('.')[0]: obj for obj in import_glb(HATCHBACK)}
        door = car['door_driver']
        door.rotation_mode = 'XYZ'
        panels = [(car[name], list(car[name].data.materials)) for name in ('Body', 'door_driver')]
        ghost = paint('Hatchback translucent', (0.075, 0.29, 0.41))
        ghost.node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value = 0.10
        spawn_mesh(scene, 'Backdrop', ((-200, -200, -0.01), (200, -200, -0.01),
                                       (200, 200, -0.01), (-200, 200, -0.01)), [(0, 1, 2, 3)],
                   paint('Backdrop slate', (0.17, 0.20, 0.25)))
        scene.world = bpy.data.worlds.new('Car review world')
        scene.world.color = (0.23, 0.23, 0.23)
        for name, pos, energy, size in (
            ('Key', (4, -3, 7), 1300, 5), ('Fill', (0, 4, 6), 900, 6), ('Rim', (-3, -2, 5), 650, 4),
        ):
            light = bpy.data.objects.new(name, bpy.data.lights.new(name, 'AREA'))
            scene.collection.objects.link(light)
            light.location = pos
            light.rotation_euler = (-light.location).to_track_quat('-Z', 'Y').to_euler()
            light.data.energy, light.data.size = energy, size
        camera = bpy.data.objects.new('Car review camera', bpy.data.cameras.new('Car review camera'))
        scene.collection.objects.link(camera)
        camera.location = (6.6, 2.2, 3.6)
        camera.rotation_euler = (Vector((0.29, 0, 0.67)) - camera.location).to_track_quat('-Z', 'Y').to_euler()
        camera.data.type = 'ORTHO'
        camera.data.ortho_scale = 5.25
        scene.camera = camera
        scene.render.engine = 'CYCLES'
        scene.cycles.samples = 12
        scene.cycles.use_denoising = True
        scene.render.resolution_x, scene.render.resolution_y = 900, 580
        scene.render.image_settings.file_format = 'PNG'
        scene.render.fps = FPS
        REVIEW.mkdir(parents=True, exist_ok=True)
        measure_fit(scene, directory, tracks, car['Body'])
        for clip_index, name in enumerate(('car_enter', 'car_exit')):
            avatar, _, first = preview_preset(directory, 'female_01', tracks, clip_index)
            for label, offset in (('start', 0), ('middle', LAST_FRAME // 2), ('end', LAST_FRAME)):
                scene.frame_set(first + offset)
                motion_frame = offset if name == 'car_enter' else LAST_FRAME - offset
                door.rotation_euler.z = math.radians(door_angle(offset, name == 'car_exit'))
                bpy.context.view_layer.update()
                assert math.isclose(door.matrix_local.to_euler().z, door.rotation_euler.z, abs_tol=1e-6)
                for panel, materials in panels:
                    for i, material in enumerate(materials):
                        panel.data.materials[i] = ghost if motion_frame == LAST_FRAME else material
                scene.render.filepath = str(REVIEW / f'{name}-{label}.png')
                assert bpy.ops.render.render(write_still=True) == {'FINISHED'}
            contact_sheet(scene, directory, first, door, panels, name)
            if name == 'car_exit':
                scene.frame_set(first)
                door.rotation_euler.z = math.radians(-57)
                for panel, materials in panels:
                    for i, material in enumerate(materials):
                        panel.data.materials[i] = material
                camera.location = (3.35, 0.70, 1.60)
                camera.rotation_euler = (Vector((0.37, 0.02, 0.81)) - camera.location).to_track_quat('-Z', 'Y').to_euler()
                camera.data.ortho_scale = 2.60
                scene.render.filepath = str(REVIEW / 'car_exit-seated-door-open.png')
                assert bpy.ops.render.render(write_still=True) == {'FINISHED'}
            for obj in avatar:
                bpy.data.objects.remove(obj, do_unlink=True)
    finally:
        bpy.context.window.scene = previous_scene
        for obj in set(bpy.data.objects) - existing:
            bpy.data.objects.remove(obj, do_unlink=True)
        bpy.data.scenes.remove(scene)


def main():
    template, _ = load_glb(CHARACTERS / 'bicycle-transitions.glb')
    library, original = load_glb(CHARACTERS / 'anims.glb')
    car, _ = load_glb(HATCHBACK)
    hinge = Vector(next(node['translation'] for node in car['nodes'] if node['name'] == 'door_driver'))
    def takes(**kwargs):
        return [build_tracks(template, library, original, hinge, exiting=e, **kwargs) for e in (False, True)]
    tracks = takes()
    output = {key: template[key] for key in ('asset', 'scenes', 'scene', 'nodes')}
    binary = add_clips(output, b'', tracks)
    binary = add_clips(output, binary, takes(moto=True), moto=True)
    seats = runpy.run_path(str(Path(__file__).with_name("split-car-driver-doors.py")))["SEATS"]
    for model, seat in seats.items():
        fitted = takes(seat=seat)
        binary = add_clips(output, binary, fitted, '_' + model)
    assert all(len(clip['channels']) == 22 for clip in output['animations']) and 'meshes' not in output
    if '--export-only' not in sys.argv:
        with tempfile.TemporaryDirectory(prefix='avoria-car-transitions-') as directory:
            render_review(Path(directory), tracks)
    write_glb(CHARACTERS / 'vehicle-transitions.glb', output, binary)


if __name__ == '__main__':
    main()
