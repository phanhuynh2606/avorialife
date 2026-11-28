"""Build the Hoan Kiem fountain plaza with Blender 5.3 in metre units.

blender -b --factory-startup --python-exit-code 1 --python scripts/build-dong-kinh-nghia-thuc.py
"""

import json
import struct
from math import cos, hypot, pi, sin, tau
from pathlib import Path
from tempfile import TemporaryDirectory

import bpy
import numpy as np
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
NAME = "dong_kinh_nghia_thuc"
SOURCE = Path("D:/Projects/model_game/hoan-kiem-landmarks") / f"{NAME}.blend"
PREVIEW = ROOT / "design/landmarks" / f"{NAME}_preview.png"
GLB = ROOT / "apps/web/public/models/city" / f"{NAME}.glb"
SIZE = 256


def packed_image(name, rgb, directory, space):
    image = bpy.data.images.new(name, width=SIZE, height=SIZE, alpha=False)
    image.colorspace_settings.name = space
    pixels = np.ones((SIZE, SIZE, 4), dtype=np.float32)
    pixels[:, :, :3] = np.clip(rgb, 0, 1)
    image.pixels.foreach_set(pixels.ravel())
    path = directory / f"{name}.png"
    image.filepath_raw = str(path)
    image.file_format = "PNG"
    image.save()
    # Blender 5.3 needs a saved file to pack generated pixels.
    image.pack()
    image.colorspace_settings.name = space
    assert image.packed_file is not None and image.packed_file.size > 0
    path.unlink()
    image.filepath_raw = f"//{path.name}"
    return image


def surface(name, color, roughness, metallic=0):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    shader = material.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metallic
    material.diffuse_color = (*color, 1)
    return material, shader


def texture(material, image, y):
    node = material.node_tree.nodes.new("ShaderNodeTexImage")
    node.image = image
    node.location = (-520, y)
    return node.outputs["Color"]


def normal_map(material, shader, height, strength, directory):
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * strength
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * strength
    n = np.stack((-dx, -dy, np.ones_like(dx)), axis=-1)
    rgb = n / np.linalg.norm(n, axis=-1, keepdims=True) * .5 + .5
    image = packed_image(f"{material.name} Normal", rgb, directory, "Non-Color")
    node = material.node_tree.nodes.new("ShaderNodeNormalMap")
    node.location = (-230, -220)
    links = material.node_tree.links
    links.new(texture(material, image, -220), node.inputs["Color"])
    links.new(node.outputs["Normal"], shader.inputs["Normal"])


def materials(directory):
    rng = np.random.default_rng(1609)
    coords = np.fft.fftfreq(SIZE) * SIZE
    frequency = np.hypot(coords[:, None], coords[None, :])
    noise = np.fft.fft2(rng.normal(size=(SIZE, SIZE)))

    def grain(scale):
        band = np.fft.ifft2(noise * np.exp(-(frequency / scale) ** 2)).real
        return band / band.std()

    clouds, mottling, granular = grain(5), grain(25), grain(130)
    flecks = np.clip(granular * .6 + rng.normal(size=granular.shape) * .4, -2.2, 2.2)
    result = {}
    for key, name, color, rough, metal, contrast in (
        ("paving", "Silver granite", (.61, .57, .51), .78, 0, 1.0),
        ("inlay", "Charcoal granite", (.255, .276, .272), .65, 0, .78),
        ("stone", "Carved honey-grey stone", (.64, .57, .46), .71, 0, .58),
        ("bronze", "Weathered bronze", (.36, .26, .15), .42, .69, .88),
    ):
        material, shader = surface(name, color, rough, metal)
        value = 1 + contrast * (.065*clouds + .048*mottling + .093*flecks)
        rgb = value[:, :, None] * np.array(color)
        if key == "bronze":
            patina = np.clip((clouds + .45*mottling - .05) * .32, 0, .68)[:, :, None]
            rgb = rgb * (1 - patina) + patina * np.array((.13, .32, .25))
        albedo = packed_image(f"{name} Color", rgb, directory, "sRGB")
        material.node_tree.links.new(texture(material, albedo, 140), shader.inputs["Base Color"])
        normal_map(material, shader, .6*mottling + .4*granular, .16*contrast, directory)
        result[key] = material

    material, shader = surface("Jade water", (.035, .26, .234), .235, .12)
    u, v = np.meshgrid(np.arange(SIZE) * tau / SIZE, np.arange(SIZE) * tau / SIZE)
    waves = (.58*np.sin(3*u + 4*v + 1.4*np.sin(u - 2*v))
             + .27*np.sin(6*u - 3*v + 1.2*np.cos(u + 2*v))
             + .11*np.sin(11*u + 7*v + np.cos(2*v)) + .04*mottling)
    water_rgb = np.array((.19, .46, .43)) + (waves*.018 + clouds*.019)[:, :, None]
    albedo = packed_image("Jade water Color", water_rgb, directory, "sRGB")
    material.node_tree.links.new(texture(material, albedo, 140), shader.inputs["Base Color"])
    normal_map(material, shader, waves, .94, directory)
    result["water"] = material

    material, shader = surface("Aerated water", (.50, .83, .80), .22, .08)
    shader.inputs["Alpha"].default_value = .65
    material.surface_render_method = "BLENDED"
    result["spray"] = material

    material, shader = surface("Amber fountain lenses", (1, .61, .22), .27)
    shader.inputs["Emission Color"].default_value = (1, .53, .19, 1)
    shader.inputs["Emission Strength"].default_value = 2.2
    result["lamp"] = material
    result["soil"] = surface("Planter earth", (.067, .045, .027), .99)[0]
    result["leaves"] = surface("Clipped groundcover", (.065, .109, .032), .82)[0]
    return result


class Mesh:
    def __init__(self):
        self.points, self.faces, self.uvs, self.smooth = [], [], [], []

    def face(self, indices, uvs=None, smooth=False):
        self.faces.append(tuple(indices))
        self.uvs.append(uvs)
        self.smooth.append(smooth)

    def strip(self, inner, outer, height, sides, start=0, span=tau, origin=(0, 0, 0)):
        first = len(self.points)
        for step in range(sides + 1):
            angle = start + span*step/sides
            for radius in (outer, inner):
                self.points.append((origin[0]+radius*cos(angle), origin[1]+radius*sin(angle),
                                    origin[2]+height))
        for step in range(sides):
            a = first+step*2
            self.face((a, a+2, a+3, a+1))

    def tile(self, inner, outer, start, span, offset):
        first = len(self.points)
        for inset, height in ((0, .034), (.004, .058)):
            for radius, angle in ((outer-inset, start+inset/outer),
                                  (outer-inset, start+span-inset/outer),
                                  (inner+inset, start+span-inset/inner),
                                  (inner+inset, start+inset/inner)):
                self.points.append((radius*cos(angle), radius*sin(angle), height))
        def tile_face(indices):
            uv = [(self.points[i][0]+offset, self.points[i][1]) for i in indices]
            self.face(indices, uv)
        tile_face(tuple(range(first+4, first+8)))
        for i in range(4):
            next_i = (i+1) % 4
            tile_face((first+i, first+next_i, first+next_i+4, first+i+4))

    def dome(self, rings, top, sides, origin, transform=None):
        first = len(self.points)
        for radius, height in (*rings, (0, top)):
            for side in range(sides if radius else 1):
                angle = tau*side/sides
                point = Vector((radius*cos(angle), radius*sin(angle), height))
                self.points.append(tuple(origin + (transform @ point if transform else point)))
        for ring in range(len(rings)-1):
            for side in range(sides):
                a = first+ring*sides+side
                b = first+ring*sides+(side+1) % sides
                self.face((a, b, b+sides, a+sides), smooth=True)
        top_index = len(self.points)-1
        for side in range(sides):
            self.face((top_index-sides+side, top_index-sides+(side+1) % sides, top_index),
                      smooth=True)

    def sweep(self, profile, sides, start=0, span=tau, smooth=True, origin=(0, 0, 0),
              deform=None, transform=None, planar=False):
        full = span == tau
        first, count = len(self.points), len(profile)
        width = span * max(r for r, _ in profile)
        lengths = [0]
        for (r0, z0), (r1, z1) in zip(profile, (*profile[1:], profile[0])):
            lengths.append(lengths[-1] + hypot(r1-r0, z1-z0))
        for step in range(sides + int(not full)):
            angle = start + span * step / sides
            for index, (radius, z) in enumerate(profile):
                if deform:
                    radius, z = deform(index, radius, z, angle)
                point = Vector((radius*cos(angle), radius*sin(angle), z))
                if transform:
                    point = transform @ point
                self.points.append(tuple(point + Vector(origin)))
        for step in range(sides):
            here, there = first + step*count, first + ((step+1) % sides if full else step+1)*count
            u, next_u = width*step/sides, width*(step+1)/sides
            for index in range(count):
                next_index = (index+1) % count
                v, next_v = lengths[index], lengths[index+1]
                uv = None if planar else ((u, v), (next_u, v), (next_u, next_v), (u, next_v))
                self.face((here+index, there+index, there+next_index, here+next_index), uv, smooth)
        if not full:
            for end, order in ((first, range(count)), (first+sides*count, range(count-1, -1, -1))):
                self.face([end+i for i in order], [profile[i] for i in order])

    def tube(self, path, radii, sides):
        first = len(self.points)
        for index, (point, radius) in enumerate(zip(path, radii)):
            tangent = (path[min(index+1, len(path)-1)] - path[max(0, index-1)]).normalized()
            axis = Vector((0, 1, 0)) if abs(tangent.y) < .85 else Vector((1, 0, 0))
            cross = tangent.cross(axis).normalized()
            up = tangent.cross(cross)
            for side in range(sides):
                angle = tau*side/sides
                self.points.append(tuple(point + radius*(cross*cos(angle) + up*sin(angle))))
        for index in range(len(path)-1):
            for side in range(sides):
                a, b = first+index*sides+side, first+index*sides+(side+1) % sides
                self.face((a, b, b+sides, a+sides), smooth=True)
        self.face(reversed(range(first, first+sides)))
        end = first+(len(path)-1)*sides
        self.face(range(end, end+sides))

    def finish(self, material, collection, uv_scale):
        mesh = bpy.data.meshes.new(material.name)
        mesh.from_pydata(self.points, [], self.faces)
        assert not mesh.validate(), material.name
        uv = mesh.uv_layers.new(name="UVMap")
        for poly, mapping, smooth in zip(mesh.polygons, self.uvs, self.smooth):
            poly.use_smooth = smooth
            for offset, loop in enumerate(poly.loop_indices):
                point = self.points[mesh.loops[loop].vertex_index]
                xy = mapping[offset] if mapping else point[:2]
                uv.data[loop].uv = (xy[0]*uv_scale, xy[1]*uv_scale)
        item = bpy.data.objects.new(material.name, mesh)
        item.data.materials.append(material)
        collection.objects.link(item)
        item.select_set(True)


def rectangle(inner, outer, low, high, bevel=.008):
    return ((outer-bevel, low), (outer, low+bevel), (outer, high-bevel),
            (outer-bevel, high), (inner+bevel, high), (inner, high-bevel),
            (inner, low+bevel), (inner+bevel, low))


def paving(meshes):
    light, dark = meshes["paving"], meshes["inlay"]
    dark.sweep(((13,0),(13,.032),(12.995,.035),(.03,.035),(.03,0)),
               128, smooth=False, planar=True)
    dark.sweep(((13,.033),(13,.046),(12.982,.06),(12.843,.06),(12.83,.05),(12.83,.034)),
               128, smooth=False, planar=True)
    edges = (5.298, 5.72, 5.87, 6.2, 6.91, 7.61, 8.31, 8.65, 9, 9.77, 10.54,
             11.25, 11.85, 12.2, 12.82)
    rng = np.random.default_rng(42)
    for inner, outer in zip(edges, edges[1:]):
        band = outer in (5.87, 6.2, 9.0, 12.2)
        field = dark if band else light
        for sector in range(16):
            sector_angle = sector*tau/16
            joint = .004 / outer
            spoke = .105 / ((inner+outer)/2) if 6.2 < outer <= 8.65 else 0
            width = tau/16 - 2*spoke
            if spoke:
                dark.tile(inner+.004, outer-.004, sector_angle-spoke+joint, 2*(spoke-joint), 0)
            divisions = 3 if outer < 9 else 4
            for tile in range(divisions):
                tile_width = width / divisions
                angle = sector_angle + spoke + tile_width*tile + joint
                field.tile(inner+.004, outer-.004, angle, tile_width-2*joint, rng.uniform(0, 20))


def fountain(meshes):
    stone, dark, bronze = (meshes[key] for key in ("stone", "inlay", "bronze"))
    stone.sweep(((5.22,.056),(5.29,.075),(5.3,.105),(5.3,.15),(5.27,.18),(5.17,.20),
                 (5.14,.25),(5.14,.53),(5.2,.56),(5.28,.58),(5.3,.615),(5.29,.655),
                 (5.25,.68),(4.94,.68),(4.87,.659),(4.84,.625),(4.84,.54),(4.79,.50),
                 (4.70,.47),(4.70,.056)), 80)
    dark.sweep(((5.15,.208),(5.172,.214),(5.172,.234),(5.15,.238)), 80)
    for panel in range(24):
        angle = panel*tau/24
        stone.sweep(((5.14,.245),(5.178,.260),(5.195,.282),(5.195,.475),
                     (5.179,.506),(5.14,.523),(5.124,.507),(5.124,.26)),
                    2, angle-.123, .246, False)
        if panel % 3 == 0:
            center = Vector((5.193*cos(angle), 5.193*sin(angle), .383))
            facing = Vector((cos(angle), sin(angle), 0)).to_track_quat("Z", "Y").to_matrix()
            bronze.sweep(((.093,-.01),(.094,.009),(.08,.022),(.066,.014),(.066,-.01)),
                         12, origin=center, transform=facing)
            stone.sweep(((.067,-.01),(.064,.015),(.005,.015),(.005,-.01)),
                        12, origin=center, transform=facing)
            for petal in range(6):
                a = petal*tau/6
                local = Vector((.042*cos(a), .042*sin(a), .014))
                bronze.dome(((.014,0),), .012, 6, center+facing@local, facing)

    for profile, flute_count, amplitude in (
        (((1.03,.55),(1.04,.64),(1,.69),(.84,.70),(.79,.78),(.74,.89),(.69,1.03),
          (.61,1.36),(.57,1.76),(.60,2.04),(.65,2.12),(.72,2.14),(.73,2.23),
          (.70,2.27),(.20,2.27),(.20,.55)), 16, .079),
        (((.57,2.60),(.60,2.67),(.56,2.73),(.48,2.75),(.41,2.84),(.35,2.99),
          (.33,3.44),(.36,3.67),(.43,3.76),(.51,3.78),(.52,3.83),(.48,3.88),
          (.14,3.88),(.14,2.60)), 12, .051),
    ):
        stone.sweep(profile, flute_count*4, deform=lambda i, r, z, a: (
            r - amplitude*((1+cos(flute_count*a))*.5)**2 if 4 <= i <= 8 else r, z))

    for profile, petals, relief in (
        (((.54,2.25),(.76,2.25),(.98,2.28),(1.36,2.33),(1.84,2.40),(2.28,2.49),
          (2.53,2.57),(2.58,2.60),(2.65,2.63),(2.65,2.67),(2.60,2.70),(2.37,2.70),
          (2.31,2.66),(2.28,2.59),(2.12,2.53),(1.70,2.42),(.54,2.37)), 18, .085),
        (((.29,3.85),(.51,3.85),(.67,3.89),(.84,3.95),(1.02,4.02),(1.19,4.11),
          (1.24,4.15),(1.25,4.18),(1.22,4.20),(1.07,4.20),(1.02,4.17),(1.00,4.11),
          (.82,4.04),(.29,3.97)), 12, .073),
    ):
        def scallop(index, radius, height, angle):
            petal = (1-cos(petals*angle+pi))*.5
            r = radius - relief*petal*(.3 if index == 0 else min(1, index/4))
            z = height - .03*petal if index >= 4 else height
            return r, z

        stone.sweep(profile, petals*4, deform=scallop)

    bronze.sweep(((.38,4.03),(.38,4.09),(.33,4.15),(.27,4.18),(.23,4.26),(.18,4.33),
                  (.16,4.46),(.19,4.51),(.18,4.55),(.135,4.58),(.10,4.65),(.035,4.70),
                  (.018,4.70),(.018,4.03)), 36)
    for inner, outer, height, sides in ((.84,4.86,.56,96),(.48,2.32,2.63,72),(.27,1.04,4.12,72)):
        meshes["water"].strip(inner, outer, height, sides)

    lights = []
    for index in range(8):
        angle = (index+.5)*tau/8
        center = Vector((4.72*cos(angle), 4.72*sin(angle), .542))
        direction = Vector((-.68*cos(angle), -.68*sin(angle), .73)).normalized()
        aim = direction.to_track_quat("Z", "Y").to_matrix()
        bronze.sweep(((.10,-.083),(.132,-.06),(.132,.054),(.114,.069),(.008,.069),(.008,-.083)),
                     12, origin=center, transform=aim)
        meshes["lamp"].sweep(((.093,.066),(.093,.076),(.085,.082),(.001,.082)),
                             12, origin=center, transform=aim)
        lights.append((center + direction*.14, direction))
    return lights


def jets(spray):
    def arc(angle, start, end, rise, steps, width):
        points, radii = [], []
        for step in range(steps+1):
            t = step/steps
            radius = start[0] + (end[0]-start[0])*t
            z = start[1] + (end[1]-start[1])*t + 4*rise*t*(1-t)
            points.append(Vector((radius*cos(angle), radius*sin(angle), z)))
            radii.append(width*(1-.68*t + .14*sin(19*t)**2))
        spray.tube(points, radii, 5)

    def ripples(radius, height, angle, spread):
        origin = (radius*cos(angle), radius*sin(angle), height)
        for ring, factor in enumerate((.32, .63, 1)):
            size = spread*factor
            for shift, width in ((0, 1.97), (2.56, 1.55)):
                spray.strip(size-.008, size+.008, .007, 5, angle+shift+ring*.78, width, origin)

    for index in range(5):
        angle = index*tau/5+.22
        arc(angle, (.02,4.68), (.79,4.125), 1.318+index*.011, 19, .038)
        ripples(.77, 4.122, angle, .225)
    for count, offset, start, end, rise, ripple_spread in (
        (8,.26,(1.20,4.16),(2.02,2.634),.31,.26),
        (12,.12,(2.59,2.65),(3.92,.567),.29,.37),
    ):
        for index in range(count):
            angle = offset+index*tau/count
            arc(angle, start, end, rise, 11, .036)
            ripples(*end, angle, ripple_spread)


def benches(meshes):
    stone, dark = meshes["stone"], meshes["inlay"]
    rng = np.random.default_rng(642)
    for index in range(4):
        center = pi/4 + index*tau/4
        stone.sweep(((10.98,.367),(11.016,.398),(11.016,.456),(10.989,.478),(10.948,.495),
                     (10.224,.495),(10.184,.482),(10.165,.455),(10.167,.408),
                     (10.217,.375),(10.235,.35),(10.94,.35)), 28, center-.30, .60)
        for offset in (-.255, -.087, .087, .255):
            stone.sweep(((10.91,.058),(10.96,.09),(10.95,.135),(10.87,.16),(10.86,.207),
                         (10.903,.29),(10.943,.315),(10.943,.371),(10.21,.371),
                         (10.21,.322),(10.30,.298),(10.337,.245),(10.337,.187),
                         (10.284,.156),(10.247,.13),(10.247,.08),(10.281,.058)),
                        2, center+offset-.022, .044, False)
        for offset in (-.278, .278):
            stone.sweep(((10.97,.481),(10.966,.62),(10.947,.698),(10.907,.726),
                         (10.625,.726),(10.486,.694),(10.406,.651),(10.306,.636),
                         (10.271,.598),(10.28,.552),(10.35,.541),(10.49,.567),
                         (10.65,.611),(10.765,.613),(10.796,.596),(10.803,.481)),
                        4, center+offset-.013, .026, False)
        dark.sweep(((11.94,.058),(11.94,.146),(11.90,.17),(11.90,.276),(11.945,.30),
                    (11.923,.35),(11.17,.35),(11.143,.33),(11.179,.27),(11.17,.058)),
                   20, center-.319, .638)
        meshes["soil"].strip(11.19, 11.905, .346, 20, center-.303, .606)
        for plant in range(23):
            angle = center-.285 + .57*plant/22
            radius = rng.uniform(11.45, 11.64)
            height = rng.uniform(.11, .24)
            spread = rng.uniform(.15, .21)
            origin = Vector((radius*cos(angle), radius*sin(angle), .329))
            meshes["leaves"].dome(((spread*.66,0),(spread,.43*height)), height, 5, origin)


def light(name, kind, color, energy, position, target):
    data = bpy.data.lights.new(name, kind)
    data.color, data.energy = color, energy
    item = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(item)
    item.location = position
    item.rotation_euler = (Vector(target)-item.location).to_track_quat("-Z", "Y").to_euler()
    return item


def review(scene, lamp_poses, directory):
    world = scene.world
    world.use_nodes = True
    background = world.node_tree.nodes.get("Background")
    background.inputs["Color"].default_value = (.62, .75, .94, 1)
    background.inputs["Strength"].default_value = .38
    sun = light("Afternoon sun", "SUN", (1,.89,.73), 2.2, (-14,-10,12), (0,0,0))
    sun.data.angle = .12
    fill = light("Sky reflection", "AREA", (.71,.84,1), 1750, (6,5,13), (0,0,1))
    fill.data.shape, fill.data.size = "DISK", 11
    spots = []
    for index, (position, direction) in enumerate(lamp_poses):
        spot = light(f"Basin preview lamp {index+1:02}", "SPOT", (1,.55,.24), 0,
                     position, position+direction)
        spot.data.spot_size = 1.15
        spots.append(spot)
    bpy.ops.mesh.primitive_plane_add(size=180, location=(0, 0, -.015))
    ground = bpy.context.object
    ground.name = "Preview only - ground"
    ground.data.materials.append(surface("Preview slate backdrop", (.052,.068,.076), .89)[0])
    camera = bpy.data.objects.new("Preview camera", bpy.data.cameras.new("Preview camera"))
    scene.collection.objects.link(camera)
    scene.camera = camera
    camera.data.type = "ORTHO"
    scene.render.engine = "BLENDER_EEVEE"
    scene.eevee.taa_render_samples = 32
    scene.view_settings.view_transform = "AgX"
    scene.render.resolution_x, scene.render.resolution_y = 900, 720
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    w, h = scene.render.resolution_x, scene.render.resolution_y
    grid = np.ones((h*2+6,w*2+6,4), dtype=np.float32)
    grid[:, :, :3] = .041
    views = (((21,-26,22), (0,0,.9), 29.2), ((-11,-12,6.6), (0,0,2.37), 13.2),
             ((-.2,-3,32), (0,0,0), 34.6), ((13,16,11), (0,0,1.2), 28.7))
    for index, (position, target, scale) in enumerate(views):
        camera.location = position
        camera.rotation_euler = (Vector(target)-camera.location).to_track_quat("-Z", "Y").to_euler()
        camera.data.ortho_scale = scale
        if index == len(views)-1:
            sun.data.color, sun.data.energy = (.49,.63,1), .30
            fill.data.energy = 200
            background.inputs["Strength"].default_value = .16
            for spot in spots:
                spot.data.energy = 375
        path = directory / f"view-{index}.png"
        scene.render.filepath = str(path)
        bpy.ops.render.render(write_still=True)
        frame = bpy.data.images.load(str(path))
        pixels = np.empty((h,w,4), dtype=np.float32)
        frame.pixels.foreach_get(pixels.ravel())
        row, column = (1-index//2)*(h+6), (index%2)*(w+6)
        grid[row:row+h,column:column+w] = pixels
        bpy.data.images.remove(frame)
    sheet = bpy.data.images.new("Review grid", width=2*w+6, height=2*h+6, alpha=False)
    sheet.pixels.foreach_set(grid.ravel())
    sheet.filepath_raw = str(PREVIEW)
    sheet.file_format = "PNG"
    sheet.save()
    bpy.data.images.remove(sheet)
    bpy.data.objects.remove(ground, do_unlink=True)
    sun.data.color, sun.data.energy = (1,.89,.73), 2.2
    fill.data.energy = 1750
    background.inputs["Strength"].default_value = .38
    for spot in spots:
        spot.data.energy = 0
    position, target, scale = views[0]
    camera.location = position
    camera.rotation_euler = (Vector(target)-camera.location).to_track_quat("-Z", "Y").to_euler()
    camera.data.ortho_scale = scale
    scene.render.filepath = f"//{NAME}_render.png"


def verify_glb():
    raw = GLB.read_bytes()
    magic, version, length, size, chunk = struct.unpack_from("<4sIII4s", raw)
    assert (magic, version, length, chunk) == (b"glTF", 2, len(raw), b"JSON")
    asset = json.loads(raw[20:20+size])
    meshes, accessors = asset["meshes"], asset["accessors"]
    primitives = [primitive for mesh in meshes for primitive in mesh["primitives"]]
    triangles = sum(accessors[p["indices"]]["count"]//3 for p in primitives)
    assert len(primitives) == len(meshes) <= 12 and triangles <= 45_000, (len(meshes), triangles)
    assert all(p.get("mode", 4) == 4 for p in primitives)
    assert all("mesh" in node for node in asset["nodes"])
    positions = [accessors[p["attributes"]["POSITION"]] for p in primitives]
    low = np.min([p["min"] for p in positions], axis=0)
    high = np.max([p["max"] for p in positions], axis=0)
    assert np.allclose(low, (-13,0,-13), atol=.003) and np.allclose(high, (13,5.8,13), atol=.05), (low, high)
    extensions = set(asset["extensionsUsed"])
    assert {"EXT_meshopt_compression", "EXT_texture_webp"} <= extensions
    assert "KHR_draco_mesh_compression" not in extensions
    assert any("EXT_meshopt_compression" in view.get("extensions", {}) for view in asset["bufferViews"])
    assert all(image["mimeType"] == "image/webp" for image in asset["images"])
    assert any(max(mat.get("emissiveFactor", [0])) > 0 for mat in asset["materials"])
    assert any(mat.get("alphaMode") == "BLEND" for mat in asset["materials"])
    mip_bytes = sum(4*4**power for power in range(SIZE.bit_length()))
    geometry_bytes = sum(view["byteLength"] for view in asset["bufferViews"]
                         if "EXT_meshopt_compression" in view.get("extensions", {}))
    vram = len(asset["images"])*mip_bytes + geometry_bytes
    assert vram <= 8_000_000
    print(f"{len(raw):,} bytes | {triangles:,} triangles | {len(meshes)} meshes | "
          f"{len(asset['images'])} WebP images | {vram:,} bytes VRAM estimate | Y-up bounds {low} to {high}",
          flush=True)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=False)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    bpy.context.preferences.filepaths.save_version = 0
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    for output in (SOURCE, PREVIEW, GLB):
        output.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(prefix=f"{NAME}-") as temp:
        directory = Path(temp)
        library = materials(directory)
        meshes = {key: Mesh() for key in library}
        paving(meshes)
        lamp_poses = fountain(meshes)
        assert len(lamp_poses) == 8
        jets(meshes["spray"])
        benches(meshes)
        collection = bpy.data.collections.new("Đông Kinh Nghĩa Thục")
        scene.collection.children.link(collection)
        scales = {"paving": 2, "inlay": 2, "stone": 1.5, "water": .49, "bronze": 2}
        for key, mesh in meshes.items():
            mesh.finish(library[key], collection, scales.get(key, 1))
        bpy.ops.export_scene.gltf(
            filepath=str(GLB), use_selection=True, export_format="GLB", export_yup=True,
            export_apply=True, export_image_format="WEBP", export_image_quality=78,
            export_meshopt_compression_enable=True, export_meshopt_extension="EXT_meshopt_compression",
            export_draco_mesh_compression_enable=False,
        )
        verify_glb()
        review(scene, lamp_poses, directory)
        bpy.data.orphans_purge(do_recursive=True)
        images = [image for image in bpy.data.images if image.source in {"FILE", "GENERATED"}]
        assert len(images) == 10 and all(
            image.packed_file and tuple(image.size) == (SIZE, SIZE) for image in images
        )
        bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE))


if __name__ == "__main__":
    main()
