"""Run in Blender with -- <source-dir> <output-dir> [model ...].

Use the fused models from apps/web/public/models/vehicles at revision a4503832.
For the second pass use -- <driver-dir> <output-dir> --finish [model ...]
with the driver-door GLBs from a4f8d200, including car_hatchback.
For rear doors use -- <game-dir> <output-dir> --rear [model ...] on the finished GLBs.
"""
import math
from pathlib import Path
import runpy
import sys

import bpy
from mathutils import Vector

pipeline = runpy.run_path(str(Path(__file__).with_name("split-hatchback-driver-door.py")))
Surface, split_at, box, cockpit = (pipeline[name] for name in ("Surface", "split_at", "box", "cockpit"))

# Points are (forward, height) in metres measured in the +X side view.
# The first point is the lower front seam; the last is the front edge of the window.
# Each row gives the source body nodes, contour, side limits at sill and roof, and hinge X.
DOORS = {
    # Keep the pivot near the outer skin so the leading edge clears the jamb during rotation.
    "jeep": (("Body",), ((.86,.55),(-.35,.55),(-.43,1.24),(-.48,1.77),(.54,1.77),(.90,1.24)), (.78,.67,1.00)),
    "muscle": (("Body",), ((.89,.30),(-.73,.30),(-.61,.84),(-.42,1.30),(.94,.88)), (.72,.56,.947)),
    "fullsize-suv": (("SUV Body_Body_0","SUV Body_Glass_0","SUV Body_Optics_0"),
        ((0.885,0.4), (-0.2,0.4), (-0.2,1.2), (-0.18,1.65), (0.3,1.625), (0.415,1.6), (0.88,1.22), (0.905,1.1), (0.935,0.885), (0.925,0.69)), (.72,.64,.855)),
    "sedan_ev": (("Object_2",), ((0.87,0.255), (-0.22,0.275), (-0.285,1.345), (-0.08,1.34), (0.15,1.295), (0.4,1.2), (0.62,1.09), (0.8,0.965), (0.86,0.9), (0.895,0.75), (0.895,0.62)), (.78,.58,.935)),
    # Traced on the painted shut lines with check-door-seams.py; the old box overshot by up to 11 cm.
    "suv": (("Object_2",), ((.880,.543),(-.050,.543),(-.075,.790),(-.075,1.835),(.575,1.835),(.905,1.270),(.905,.810)), (.69,.64,.80)),
    "sport": (("Wheel_H_Car Color_0",), ((.83,.27),(-.62,.27),(-.72,.71),(-.26,1.09),(.43,1.08),(.92,.77)), (.72,.54,.95)),
    "supercar": (("Cube_0",), ((.89,.24),(-.87,.24),(-.66,.79),(-.29,1.07),(.34,1.09),(1.00,.80)), (.70,.56,.90)),
    "supercar_ev": (("Body",), ((.91,.23),(-.99,.23),(-.88,.69),(-.53,1.18),(.47,1.16),(1.03,.77)), (.70,.54,.94)),
    "coupe": (("Object_2",), ((0.225,0.38), (-0.61,0.42), (-0.695,0.43), (-0.795,0.47), (-0.88,0.55), (-0.985,0.69), (-1.035,0.8), (-0.985,1.225), (-0.76,1.245), (-0.42,1.225), (-0.23,1.18), (0.31,0.925)), (.69,.53,.94)),
    "classic": (("Object_2",), ((.09,.385),(-.43,.385),(-.49,.407),(-.53,.51),(-.55,.75),
        (-.53,.82),(-.10,1.00),(.06,.81),(.16,.66),(.20,.555),(.205,.50),(.17,.44)), (.40,.41,.506)),
}

# Rear doors of four-door cars, same layout; the hinge sits on the B-pillar seam.
REAR = {
    "suv": (("Object_2",), ((-.130,.790),(-.160,.543),(-.690,.543),(-.985,.980),(-.985,1.200),(-.925,1.835),(-.130,1.835)), (.69,.64,.80)),
    "fullsize-suv": (("SUV Body_Body_0","SUV Body_Glass_0","SUV Body_Optics_0"),
        ((-.2,.4),(-.565,.4),(-1.095,1.045),(-1.075,1.205),(-.91,1.66),(-.2,1.65)), (.72,.64,.83)),
}


def partition(corners, planes):
    if any(all(distance(p) < 0 for p, _, _ in corners) for distance in planes):
        return [], [corners]
    outside = []
    for distance in planes:
        corners, remainder = split_at(corners, distance)
        if len(remainder) >= 3:
            outside.append(remainder)
        if len(corners) < 3:
            return [], outside
    return corners, outside


# Shared by the seat geometry and the IK targets in build-car-transitions.py.
# (hip drop, cushion drop, floor drop, steering wheel drop, ankle advance, forward pitch)
SEATS = {
    "sedan_ev": (.13, .13, .015, .12, .055, 7),
    "muscle": (.22, .21, .055, .20, .085, 16),
    "coupe": (.26, .24, .075, .23, .125, 18),
    "supercar_ev": (.27, .25, .065, .24, .125, 18),
    "sport": (.34, .31, .11, .31, .107, 51),
    "supercar": (.33, .30, .10, .30, .107, 48),
}

# Height interval occupied by the old decorative floor or dashboard inside the new footwell.
INTERIOR = {
    "sport": (.07, .96),
    "supercar": (.065, .45),
    "supercar_ev": (.075, .32),
    "muscle": (.13, .40),
    "coupe": (.105, .40),
    "fullsize-suv": (.55, 1.22),
}


# Box or tilted plates the face rule misses: (x, height, forward) bounds in metres.
PLATE_BOXES = {
    "classic": [((-.215, .215), (.465, .585), (-1.905, -1.82))],
    "jeep": [((-.22, .22), (.59, .71), (2.305, 2.33)), ((-.825, -.505), (.61, .73), (-1.725, -1.70))],
    "muscle": [((-.22, .22), (.30, .415), (2.415, 2.44)), ((-.22, .22), (.32, .435), (-2.435, -2.41))],
}


def baked_plate(stem, matrix, mesh, face):
    # The game mounts its own plates; cd4c49fd removed these baked quads (some folded) by hand.
    points = [matrix @ mesh.vertices[i].co for i in face.vertices]
    if any(all(all(lo <= v <= hi for v, (lo, hi) in zip((p.x, p.z, -p.y), box)) for p in points)
           for box in PLATE_BOXES.get(stem, ())):
        return True
    zs = [p.z for p in points]
    normal = (matrix.to_3x3() @ face.normal).normalized()
    return (abs(normal.y) > .95 and all(abs(p.x) < .25 and abs(p.y) > 1.8 for p in points)
            and .10 < max(zs) - min(zs) < .14)


def hinge(shell, point, sign, slot):
    # The animation pivot can be outside the paint. Seat the barrel on the cut instead.
    x, y, z = point
    x -= sign * .023
    y -= .016
    ring = [Vector((x + .003 * math.cos(i * math.tau / 8),
                    y - .003 + .003 * math.sin(i * math.tau / 8), z - .012)) for i in range(8)]
    cap = [p + Vector((0, 0, .024)) for p in ring]
    shell.flat(ring[::-1], slot)
    shell.flat(cap, slot)
    for i in range(8):
        shell.flat((ring[i-1], ring[i], cap[i], cap[i-1]), slot)
    box(shell, (x-.007, y-.005, z-.007), (x+.007, y+.001, z+.007), slot)


def split_car(source, output, finish=False, back=None):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(source))
    scene = bpy.context.scene
    hatchback = source.stem == "car_hatchback"
    driver = scene.objects.get("door_driver")
    name = f"door_rear_{back}" if back else "door_passenger" if finish else "door_driver"
    done = scene.objects.get("door_passenger")
    if (bool(done) != bool(back) if back else bool(driver) != finish or done) or scene.objects.get(name):
        raise ValueError("Wrong input pass or door already split")
    sign = -1 if finish or back == "passenger" else 1
    if hatchback:
        assert finish
        names, outline = ("Body",), [(-y, z) for y, z in pipeline["LOWER"]]
        hinge_x = pipeline["HINGE"].x
    else:
        names, outline, (sill_x, roof_x, hinge_x) = (REAR if back else DOORS)[source.stem]
    classic = source.stem == "classic"
    body = [scene.objects[name] for name in names]
    bottom, top = min(y for _, y in outline), max(y for _, y in outline)
    front, rear = max(z for z, _ in outline), min(z for z, _ in outline)
    pivot = Vector((hinge_x, -front, bottom + (top - bottom) * .43))
    if finish or back == "passenger":
        pivot = scene.objects["door_rear_driver" if back else "door_driver"].location.copy()
        pivot.x *= -1
    contour = [(-z, y) for z, y in outline]
    edges = []
    for (y, z), (end_y, end_z) in zip(contour, contour[1:] + contour[:1]):
        dy, dz = end_y - y, end_z - z
        length = math.hypot(dy, dz)
        edges.append(lambda p, y=y, z=z, dy=dy/length, dz=dz/length:
                     dy * (p.z - z) - dz * (p.y - y))
    def side(p):
        return sign * p.x - sill_x - (roof_x - sill_x) * (p.z - bottom) / (top - bottom)

    trim = bpy.data.materials.new("Cabin trim")
    trim.diffuse_color = (.028, .025, .023, 1)
    trim.use_nodes = True
    shader = trim.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = trim.diffuse_color
    shader.inputs["Roughness"].default_value = .83
    materials = list(dict.fromkeys(m for obj in body for m in obj.data.materials)) + [trim]
    trim_slot = len(materials) - 1
    mounts = {}
    door = Surface()
    planes = [side, *edges]
    for obj in body:
        obj_matrix = obj.matrix_world.copy()
        normal_matrix = obj_matrix.to_3x3().inverted().transposed()
        mesh = obj.data
        uv = mesh.uv_layers.active
        shell = Surface()
        for face in mesh.polygons:
            if not finish and not back and baked_plate(source.stem, obj_matrix, mesh, face):
                continue
            slot = materials.index(mesh.materials[face.material_index])
            corners = [(obj_matrix @ mesh.vertices[mesh.loops[i].vertex_index].co,
                        (normal_matrix @ mesh.corner_normals[i].vector).normalized(),
                        tuple(uv.data[i].uv) if uv else (0, 0)) for i in face.loop_indices]
            if hatchback:
                pipeline["cut_door"](corners, shell, door, slot, sign)
                continue
            panel, remainder = partition(corners, planes)
            outward = (normal_matrix @ face.normal).normalized()
            for patch in remainder:
                # Clear the solid beltline found inside some closed decorative cabin shells.
                if finish and not back and source.stem in INTERIOR:
                    low, high = INTERIOR[source.stem]
                    _, patches = partition(patch, [
                        lambda p: sill_x - .055 - p.x, lambda p: p.x + sill_x - .055,
                        lambda p: .76 - .28 * p.z - p.x, lambda p: p.x + .76 - .28 * p.z,
                        lambda p: p.y + front - .15, lambda p: -rear + .08 - p.y,
                        lambda p: p.z - low, lambda p: high - p.z,
                    ])
                elif not finish and not back and source.stem in {"jeep", "muscle", "supercar_ev"} and abs(outward.z) > .85:
                    _, patches = partition(patch, [
                        lambda p: p.x + sill_x, lambda p: side(p) * -1 + .008,
                        lambda p: p.y + front - .10, lambda p: -rear - .05 - p.y,
                        lambda p: p.z - bottom - .015, lambda p: bottom + (top - bottom) * .55 - p.z,
                    ])
                else:
                    patches = [patch]
                for part in patches:
                    shell.add(part, slot)
            if panel:
                if sign * outward.x > .25:
                    # Face the cut edge inward to form the door jamb, or the opening shows a paper-thin skin.
                    inset = Vector((-.04 * sign, 0, 0))
                    for i, (a, _, _) in enumerate(panel):
                        b = panel[(i + 1) % len(panel)][0]
                        # The sill stays bare: the door's lower cap sweeps over it while opening.
                        if any(abs(edge(a)) < .0001 and abs(edge(b)) < .0001 for edge in edges):
                            if not classic and min(a.z, b.z) <= bottom + .05:
                                if back and source.stem == "fullsize-suv":
                                    continue
                                if max(a.z, b.z) <= bottom + .05 or max(a.y, b.y) >= -(front + rear) / 2:
                                    continue
                                cut = a.lerp(b, (bottom + .05 - a.z) / (b.z - a.z))
                                if a.z < b.z:
                                    a = cut
                                else:
                                    b = cut
                            shell.flat((a, b, b + inset, a + inset), trim_slot)
                            for fraction in (.11, .33):
                                height = bottom + (top - bottom) * fraction
                                if min(a.z, b.z) <= height < max(a.z, b.z):
                                    point = a.lerp(b, (height - a.z) / (b.z - a.z))
                                    if point.y < -(front + rear) / 2 and (height not in mounts or point.y < mounts[height].y):
                                        mounts[height] = point
                for edge in edges:
                    panel, _ = split_at(panel, lambda p: edge(p) - .003)
                    if len(panel) < 3:
                        break
                if len(panel) >= 3:
                    door.add(panel, slot)
                    # Give the lower panel an inner face and cap the cut perimeter.
                    belt = top if classic else bottom + (top - bottom) * .44
                    inner, _ = partition(panel, [lambda p: belt - p.z])
                    if inner and sign * outward.x > .25:
                        inset = Vector((-.052 * sign,0,0))
                        door.flat(tuple(p + inset for p, _, _ in reversed(inner)), trim_slot)
                        for i, (a, _, _) in enumerate(inner):
                            b = inner[(i+1) % len(inner)][0]
                            if any(abs(edge(a)-.003)<.0001 and abs(edge(b)-.003)<.0001 for edge in edges) or (abs(a.z-belt)<.0001 and abs(b.z-belt)<.0001):
                                door.flat((b,a,a+inset,b+inset), trim_slot)
        if obj is body[0]:
            if hatchback:
                # The driver's side is already cut in the source mesh.
                slot = next(i for i, m in enumerate(materials) if m.name == "Car_Trim_Dark")
                # Allow the passenger window to clear the back of the beltline.
                for i, (x, y, z) in enumerate(door.positions):
                    if y > .401 and .88 < z < .90:
                        door.positions[i] = (x, .401, z)
                for s in (-1, 1):
                    for x, y, z in ((.932, -.838, .433), (.964, -.823, .737)):
                        hinge(shell, (s*x, y, z), s, slot)
            else:
                if source.stem in {"sport", "muscle"}:
                    x = sign * .78
                    box(shell, (x-.008, -front-.02, bottom), (x+.008, -front+.205, bottom+.435), trim_slot)
                if source.stem == "coupe":
                    # Back the sloped seam so the opposite sill cannot show through it.
                    x = sign * .795
                    box(shell, (x-.008, -.325, .38), (x+.008, -.05, .845), trim_slot)
                if source.stem == "supercar":
                    # The arch replaces the vertical cut here. Close the wheel well behind the door.
                    x = sign * .545
                    box(shell, (x-.012, -.975, .235), (x+.012, -.48, .69), trim_slot)
                    x = sign * .745
                    box(shell, (x-.012, -.975, .224), (x+.012, -.565, .482), trim_slot)
                    for height in (.34, .44):
                        hinge(shell, (x+sign*.036, -.822, height), sign, trim_slot)
                if back and source.stem == "fullsize-suv":
                    # Both doors share this seam; the front leaf sweeps across the rear post.
                    x = sign * .775
                    box(shell, (x-.009, .199, bottom), (x+.009, .201, .84), trim_slot)
                    mounts.clear()
                for point in mounts.values():
                    point.x = sign * min(abs(point.x), hinge_x)
                    hinge(shell, point, sign, trim_slot)
        obj.data = shell.mesh(mesh.name, materials, Vector())
        obj.matrix_world.identity()
    assert len(door.faces) > 12, source
    door_obj = bpy.data.objects.new(name, door.mesh("SM_" + name, materials, pivot))
    scene.collection.objects.link(door_obj)
    door_obj.location = pivot
    if not classic and not back and (not finish or source.stem in SEATS):
        drop, cushion, footwell, steering, advance, _ = SEATS.get(source.stem, (0,) * 6) if finish else (0,) * 6
        offset_z = (front + rear) / 2 - .23
        floor = max(.19, bottom - .075) - footwell
        seat_rise = (bottom - .28) * .65
        floor_mesh = Surface()
        box(floor_mesh, (-sill_x+.03,-front+.12,floor-.06),
            (sill_x-.025,-rear+.15,floor), trim_slot)
        interior = Surface()
        cockpit(interior, trim_slot, cushion, steering, .245 if drop > .3 else advance)
        shift = Vector((0, -offset_z, seat_rise))
        for corners, slot in interior.corners:
            floor_mesh.add([(point + shift, normal, uv) for point, normal, uv in corners], slot)
        cabin_mesh = floor_mesh.mesh("SM_driver_cabin", materials, Vector())
        if finish:
            scene.objects["driver_cabin"].data = cabin_mesh
        else:
            scene.collection.objects.link(bpy.data.objects.new("driver_cabin", cabin_mesh))
    bpy.ops.export_scene.gltf(filepath=str(output), export_format="GLB",
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
        export_draco_position_quantization=16, export_draco_normal_quantization=12,
        export_draco_texcoord_quantization=14)
    if finish or back:
        panels = [*names, "driver_cabin"] if finish and not back and source.stem in SEATS else [*names]
        pipeline["merge_glb"](source, output, output, panels, name)
    print(f"{source.stem}: {len(door.faces)} door faces", flush=True)


if __name__ == "__main__":
    source_dir, output_dir, *models = sys.argv[sys.argv.index("--") + 1:]
    source, output = Path(source_dir), Path(output_dir)
    if source.resolve() == output.resolve():
        raise ValueError("Use a separate output directory to preserve the fused source files")
    output.mkdir(parents=True, exist_ok=True)
    finish = models[:1] == ["--finish"]
    if models[:1] == ["--rear"]:
        for model in models[1:] or REAR:
            target = output / f"{model}.glb"
            split_car(source / f"{model}.glb", target, back="driver")
            # The passenger pass merges into its own source, so write it beside and swap.
            split_car(target, output / f"{model}.rear.glb", back="passenger")
            (output / f"{model}.rear.glb").replace(target)
        sys.exit()
    if finish:
        models = models[1:] or [*DOORS, "car_hatchback"]
    for model in models or DOORS:
        split_car(source / f"{model}.glb", output / f"{model}.glb", finish)

