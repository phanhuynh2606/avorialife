"""Blender 5.3: blender -b --factory-startup --python-exit-code 1 -P scripts/build-raincoats.py."""

import math
from pathlib import Path
import tempfile

import bpy
from mathutils import Matrix, Vector


ROOT = Path(__file__).resolve().parents[1]
MODELS = ROOT / "apps/web/public/models"


class Coat:
    def __init__(self):
        self.vertices = []
        self.weights = []
        self.colors = []
        self.faces = []
        self.lift = []

    def vertex(self, point, weights, shade, lift=0):
        index = len(self.vertices)
        self.vertices.append(Vector(point))
        self.weights.append(weights)
        self.colors.append(shade)
        self.lift.append(lift)
        return index

    def rows(self, rings, closed=True):
        for previous, current in zip(rings, rings[1:]):
            for i in range(len(current) if closed else len(current) - 1):
                j = (i + 1) % len(current)
                self.faces.append((previous[i], current[i], current[j], previous[j]))

    def export_mesh(self, name, rig, material, posed):
        mesh = bpy.data.meshes.new(name)
        # Store the cape in rest space so the shared driving clip opens it out.
        deltas = {b.name: b.matrix @ b.bone.matrix_local.inverted() for b in rig.pose.bones}
        base, raised = [], []
        for point, weights, lift in zip(self.vertices, self.weights, self.lift):
            transform = Matrix.Identity(4)
            if posed:
                transform = sum((deltas[key] * weight for key, weight in weights.items()), Matrix(((0, 0, 0, 0),) * 4)).inverted()
            base.append(transform @ point)
            raised.append(transform @ (point + Vector((0, 0, lift))))
        mesh.from_pydata(base, [], self.faces)
        mesh.update()
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        obj.parent = rig
        obj.data.materials.append(material)
        for polygon in mesh.polygons:
            polygon.use_smooth = True
        colors = mesh.color_attributes.new(name="Color", type="FLOAT_COLOR", domain="POINT")
        for item, shade in zip(colors.data, self.colors):
            item.color = (.27 * shade, .64 * shade, min(1, .92 * shade), 1)
        groups = {}
        for index, weights in enumerate(self.weights):
            assert abs(1 - sum(weights.values())) < .00001
            for bone, weight in weights.items():
                if bone not in groups:
                    groups[bone] = obj.vertex_groups.new(name=bone)
                groups[bone].add([index], weight, "REPLACE")
        armature = obj.modifiers.new("Mixamo", "ARMATURE")
        armature.object = rig
        if posed:
            obj.shape_key_add(name="Basis")
            bar_fit = obj.shape_key_add(name="RaisedHandlebar")
            for vertex, point in zip(bar_fit.data, raised):
                vertex.co = point
        mesh.calc_loop_triangles()
        return obj


def joint(name):
    return f"mixamorig:{name}"


def body(coat, riding):
    # Stand-up collar, shoulder weld, body and rolled lower edge.
    levels = (
        (1.31, .142, .128, .005, "Spine2", 1.0),
        (1.26, .264, .201, -.015, "Spine2", .80),
        (1.13, .295, .228, -.027, "Spine2", .62),
        (1.00, .306, .234, -.017, "Spine1", .60),
        *(((.81, .326, .244, -.016, "Hips", .70),
          (.46, .390, .279, -.012, "Hips", .62),
          (.443, .393, .282, -.012, "Hips", .62)) if not riding else ()),
    )
    rings = []
    for row, (z, rx, ry, y, main, blend) in enumerate(levels):
        ring = []
        for i in range(28):
            angle = math.tau * i / 28
            sin, cos = math.sin(angle), math.cos(angle)
            flute = 1 + .06 * math.cos(angle * 7)
            side = "Left" if cos > 0 else "Right"
            if row <= 3:
                second = "Spine1" if main == "Spine2" else "Hips"
            else:
                second = f"{side}UpLeg"
            weights = {joint(main): blend}
            if blend < 1:
                weights[joint(second)] = 1 - blend
            shade = (.68 if row in (0, len(levels) - 1) else 1.0) + .12 * math.cos(angle * 7)
            ring.append(coat.vertex((rx * cos * flute, y + ry * sin * flute, z), weights, shade))
        rings.append(ring)
    coat.rows(rings)


def hood(coat, head):
    # Rings are open at the face and close at the back.
    rings = []
    anchor = head + Vector((0, 0, .19))
    for row, (y, rx, rz, z) in enumerate((
        (-.245, .154, .181, -.022), (-.224, .162, .186, -.006),
        (-.151, .213, .211, .012), (.007, .227, .225, .021),
        (.143, .184, .210, .004), (.219, .102, .148, -.008),
        (.245, .022, .060, -.011),
    )):
        ring = []
        for i in range(24):
            angle = math.tau * i / 24
            shade = .60 if row == 0 else .86 + .20 * max(0, math.sin(angle))
            ring.append(coat.vertex(anchor + Vector((rx * math.cos(angle), y, z + rz * math.sin(angle))),
                                    {joint("Head"): 1}, shade))
        rings.append(ring)
    coat.rows(rings)
    coat.faces.append(tuple(reversed(rings[-1])))


def sleeves(coat, rig):
    for side in ("Left", "Right"):
        names = [joint(side + key) for key in ("Arm", "ForeArm", "Hand")]
        a, b, c = [rig.pose.bones[key].head.copy() for key in names]
        a.z += .015
        first = a.lerp(b, .36)
        last = b.lerp(c, .95)
        rings = []
        for row, (centre, axis, radius, weights) in enumerate((
            (a, first - a, .130, {joint("Spine2"): .38, names[0]: .62}),
            (first, b - a, .122, {names[0]: 1}),
            (b, c - a, .111, {names[0]: .43, names[1]: .57}),
            (last, c - b, .087, {names[1]: .92, names[2]: .08}),
            (last.lerp(c, .31), c - b, .085, {names[1]: .92, names[2]: .08}),
        )):
            right = axis.normalized().cross(Vector((0, 1, 0))).normalized()
            forward = axis.normalized().cross(right)
            ring = []
            for i in range(12):
                angle = math.tau * i / 12
                point = centre + radius * (right * math.cos(angle) + forward * math.sin(angle))
                ring.append(coat.vertex(point, weights, .65 if row == 4 else .92 + .12 * math.cos(angle * 3)))
            rings.append(ring)
        coat.rows([list(reversed(ring)) for ring in rings])


def drape(coat):
    # Broad front wings over hands and thighs, with a separate longer rear flap.
    for front in (True, False):
        rings = []
        for row in range(11):
            t = row / 10
            ring = []
            for col in range(21):
                u = (col - 10) / 10
                edge = abs(u)
                width = .19 + (.31 if front else .20) * math.sin(t * math.pi / 2)
                x = u * width
                if front:
                    y = -.152 - .452 * t + .076 * edge * t
                    z = 1.29 - .309 * t + .116 * edge * t + .018 * math.cos(u * 14) * t
                    hand = .30 * t * edge ** 2
                    hips = .51 * t
                    lift = .19 * t ** 2
                else:
                    y = .158 + .29 * t - .070 * edge * t
                    z = 1.29 - .49 * t - .14 * edge * t ** 2 + .018 * math.cos(u * 14) * t
                    hand, hips, lift = 0, t, 0
                weights = {joint("Spine2"): 1 - hand - hips}
                if hips:
                    weights[joint("Hips")] = hips
                if hand:
                    weights[joint(("Left" if u > 0 else "Right") + "Hand")] = hand
                shade = .56 if row == 10 or col in (0, 20) else .99 + .16 * math.cos(u * 14)
                ring.append(coat.vertex((x, y, z), weights, shade, lift))
            rings.append(ring)
        coat.rows(rings if front else [list(reversed(ring)) for ring in rings], closed=False)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(MODELS / "characters/anims.glb"))
    rig = next(o for o in bpy.context.scene.objects if o.type == "ARMATURE")
    rig.animation_data_clear()
    for bone in rig.pose.bones:
        bone.matrix_basis = Matrix.Identity(4)
    bpy.context.view_layer.update()
    material = bpy.data.materials.new("MAT_RaincoatWetVinyl")
    material.use_nodes = True
    material.surface_render_method = "BLENDED"
    bsdf = material.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Roughness"].default_value = .24
    bsdf.inputs["Alpha"].default_value = .83
    bsdf.inputs["Coat Weight"].default_value = .28
    bsdf.inputs["Coat Roughness"].default_value = .16
    tint = material.node_tree.nodes.new("ShaderNodeVertexColor")
    tint.layer_name = "Color"
    material.node_tree.links.new(tint.outputs["Color"], bsdf.inputs["Base Color"])

    coat = Coat()
    body(coat, riding=False)
    hood(coat, rig.pose.bones[joint("Head")].head.copy())
    sleeves(coat, rig)
    walk = coat.export_mesh("RaincoatWalk", rig, material, posed=False)

    rig.animation_data_create()
    rig.animation_data.action = bpy.data.actions["driving"]
    rig.animation_data.action_slot = rig.animation_data.action.slots[0]
    bpy.context.scene.frame_set(30)
    cape = Coat()
    body(cape, riding=True)
    hood(cape, rig.pose.bones[joint("Head")].head.copy())
    drape(cape)
    ride = cape.export_mesh("RaincoatRide", rig, material, posed=True)

    rig.animation_data_clear()
    for bone in rig.pose.bones:
        bone.matrix_basis = Matrix.Identity(4)
    bpy.context.view_layer.update()
    triangles = sum(len(o.data.loop_triangles) for o in (walk, ride))
    assert triangles <= 4000, triangles
    bpy.ops.object.select_all(action="DESELECT")
    for obj in (rig, walk, ride):
        obj.select_set(True)
    destination = MODELS / "outfits/raincoats.glb"
    destination.parent.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix=".raincoat-", dir=destination.parent) as folder:
        output = Path(folder) / destination.name
        bpy.ops.export_scene.gltf(filepath=str(output), use_selection=True, export_yup=True,
                                  export_animations=False, export_format="GLB")
        output.replace(destination)
    print(f"{destination.name}: {triangles} triangles, one material")


if __name__ == "__main__":
    main()
