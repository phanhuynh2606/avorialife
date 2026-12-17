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
    # Hinge X sits on the outer skin at the door's front edge: further out, the edge pulls away from the painted hinges.
    "jeep": (("Body",), ((.86,.55),(-.35,.55),(-.43,1.24),(-.48,1.77),(.54,1.77),(.90,1.24)), (.78,.67,1.00)),
    "muscle": (("Body",), ((.89,.30),(-.73,.30),(-.61,.84),(-.42,1.30),(.94,.88)), (.72,.56,.91)),
    "fullsize-suv": (("SUV Body_Body_0","SUV Body_Glass_0","SUV Body_Optics_0"),
        ((0.885,0.4), (-0.2,0.4), (-0.2,1.2), (-0.18,1.65), (0.3,1.625), (0.415,1.6), (0.88,1.22), (0.905,1.1), (0.935,0.885), (0.925,0.69)), (.72,.64,.855)),
    "sedan_ev": (("Object_2",), ((0.87,0.255), (-0.22,0.275), (-0.285,1.345), (-0.08,1.34), (0.15,1.295), (0.4,1.2), (0.62,1.09), (0.8,0.965), (0.86,0.9), (0.895,0.75), (0.895,0.62)), (.78,.58,.935)),
    # Traced on the painted shut lines with check-door-seams.py; the old box overshot by up to 11 cm.
    "suv": (("Object_2",), ((.880,.543),(-.050,.543),(-.075,.790),(-.075,1.835),(.575,1.835),(.905,1.270),(.905,.810)), (.69,.64,.80)),
    "sport": (("Wheel_H_Car Color_0",), ((.83,.27),(-.62,.27),(-.72,.71),(-.26,1.09),(.43,1.08),(.92,.77)), (.72,.54,.91)),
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


def hinge(shell, door, pivot, sign, bottom, top, slot, model, back):
    # Measured from the pivot in mm: lower/upper skin X on each panel and reach past the sloping seam.
    shared = model == "fullsize-suv" and back
    mounts = {
        "car_hatchback": ((-16, -17, 27), (16, 16, 26)),
        "coupe": ((-33, -40, 86), (-32, -38, 58)),
        "fullsize-suv": ((-59, -43, 22), (-59, -26, 22)) if shared else ((-12, -43, 50), (-24, -37, 25)),
        "jeep": ((10, 10, 50), (9, 9, 34)),
        "muscle": ((40, 36, 58), (41, 40, 40)),
        "sedan_ev": ((-21, -22, 34), (-10, -12, 23)),
        "sport": ((42, 33, 92), (40, 36, 60)),
        "supercar": ((-66, -68, 169), (-66, -68, 98)),
        "supercar_ev": ((-21, -11, 32), (-21, -11, 32)),
        "suv": ((-15, -18, 30), (-19, -20, 23)),
    }[model]
    def mount(target, a, b, start, end, low, high):
        x0, x1 = sorted(pivot.x + sign * v / 1000 for v in (a, b))
        box(target, (x0, pivot.y + start / 1000, low), (x1, pivot.y + end / 1000, high), slot)

    belt = bottom + (top - bottom) * .44
    if shared:
        # The two cutouts meet: anchor both leaves to the sill inside the 6 mm seam.
        mount(shell, -62, -44, -1, 1, bottom - .01, bottom + (belt - bottom) * .75)
    if model == "supercar":
        mount(shell, -65, -50, -32, -6, bottom + (belt - bottom) * .25, belt + .025)
    for t, (fixed, moving, reach) in zip((.25, .75), mounts):
        z = bottom + (belt - bottom) * t
        radius = 7.5 if model == "jeep" else 6.5
        if model == "sedan_ev" and t == .75:
            radius = 3.5
        ring = [Vector((pivot.x + radius * math.cos(i * math.tau / 8) / 1000,
                        pivot.y + radius * math.sin(i * math.tau / 8) / 1000, z - .020)) for i in range(8)]
        if shared:
            # The front door sweeps across the forward half of the rear pin.
            for p in ring:
                p.y = max(p.y, pivot.y - .0015)
        cap = [p + Vector((0, 0, .040)) for p in ring]
        shell.flat(ring[::-1], slot)
        shell.flat(cap, slot)
        for i in range(8):
            shell.flat((ring[i-1], ring[i], cap[i], cap[i-1]), slot)
        if shared:
            mount(shell, fixed, 0, -1, 1, z - .012, z + .012)
        else:
            mount(shell, -2, 2, -34, -2, z - .012, z + .012)
            mount(shell, fixed, 0, -33, -29, z - .011, z + .011)
        x, start = (8.5, 3.75) if model == "jeep" else (0, radius + .05)
        mount(door, x - 2, x + 2, start, reach, z - .012, z + .012)
        mount(door, -3 if x else moving, x, reach - 5, reach - 1, z - .011, z + .011)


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
    rebuilt = driver if finish and not back and not classic else None
    sources = body + [rebuilt] if rebuilt else body
    materials = list(dict.fromkeys(m for obj in sources for m in obj.data.materials)) + [trim]
    trim_slot = len(materials) - 1
    # The hatchback GLB has no cabin trim material; its dark trim reads the same.
    hinge_slot = next(i for i, m in enumerate(materials) if m.name == "Car_Trim_Dark") if hatchback else trim_slot
    hinged = (finish or back) and not classic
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
                        if (classic or min(a.z, b.z) > bottom + .05) and any(abs(edge(a)) < .0001 and abs(edge(b)) < .0001 for edge in edges):
                            shell.flat((a, b, b + inset, a + inset), trim_slot)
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
        if classic and not finish:
            # Fixed leaves reach forward into the jamb, moving leaves reach into the door.
            for height, door_edge in ((.50, .201), (.63, .161)):
                y = pivot.y
                box(shell, (hinge_x-.021, y-.06, height-.018), (hinge_x-.004, y+.009, height+.018), trim_slot)
                box(door, (hinge_x-.011, y-.009, height-.012), (hinge_x+.009, -door_edge+.032, height+.012), trim_slot)
        if hinged and obj is body[0]:
            for at, s in [(pivot, sign)] + ([(rebuilt.location, 1)] if rebuilt else []):
                hinge(shell, Surface(), at, s, bottom, top, hinge_slot, source.stem, back)
        obj.data = shell.mesh(mesh.name, materials, Vector())
        obj.matrix_world.identity()
    assert len(door.faces) > 12, source
    if hinged:
        hinge(Surface(), door, pivot, sign, bottom, top, hinge_slot, source.stem, back)
    if rebuilt:
        # Pass one left the driver door without hinges, so reload it into a surface and add them.
        mesh, matrix = rebuilt.data, rebuilt.matrix_world.copy()
        normals, uv, leaf = matrix.to_3x3().inverted().transposed(), rebuilt.data.uv_layers.active, Surface()
        for face in mesh.polygons:
            leaf.add([(matrix @ mesh.vertices[mesh.loops[i].vertex_index].co,
                       (normals @ mesh.corner_normals[i].vector).normalized(),
                       tuple(uv.data[i].uv) if uv else (0, 0)) for i in face.loop_indices],
                     materials.index(mesh.materials[face.material_index]))
        hinge(Surface(), leaf, rebuilt.location, 1, bottom, top, hinge_slot, source.stem, back)
        rebuilt.data = leaf.mesh(mesh.name, materials, rebuilt.location)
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
        panels += ["door_driver"] if rebuilt else []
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

