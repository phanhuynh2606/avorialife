"""Build Apricot Hotel with Blender 5.3: blender -b --factory-startup --python scripts/build-apricot-hotel.py.

Facade and marquise reference: https://www.audleytravel.com/vietnam/accommodation/apricot-hotel
Hotel and One36 reference: https://apricothotels.com/gallery
The street frontage faces Blender -Y. All dimensions are in metres.
"""

import json
import math
import struct
from collections import defaultdict
from pathlib import Path
from tempfile import TemporaryDirectory

import bpy
import numpy as np
from mathutils import Vector


ROOT = Path(__file__).resolve().parents[1]
DESIGN = ROOT / "design/landmarks"
GLB = ROOT / "apps/web/public/models/city/apricot_hotel.glb"
FRONT_Y, REAR_Y, HALF_WIDTH = -14.70, 15.70, 13.70
FRONT = (0, FRONT_Y, 1, 0)
WORLD = (0, 0, 1, 0)
STONE, TRIM, GRANITE, IRON, GOLD = "Limestone", "Carved ivory", "Granite", "Blackened bronze", "Brushed brass"
ROOM, LOBBY, SLATE, GLASS = "Guestroom glazing", "Lobby glazing", "Charcoal zinc and slate", "Smoked safety glass"
WATER, DECK, LEAF, LIGHT = "Pool water", "Terrace pavers", "Boxwood", "Amber architectural light"
VIEWS = (
    ((35,-73,36),(0,-.9,11.3),46),
    ((-6.2,-29.7,2.38),(0,-14.7,3.1),46),
    ((63,24,35),(0,.6,11.1),39),
    ((-36,49,51),(0,.5,10.7),35),
)


def material(name, color, roughness, metal=0, alpha=1):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, alpha)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    for key, value in (("Base Color", (*color, 1)), ("Roughness", roughness), ("Metallic", metal), ("Alpha", alpha)):
        shader.inputs[key].default_value = value
    if alpha < 1:
        mat.surface_render_method = "BLENDED"
    return mat, shader


def packed_image(name, pixels, folder, data=False):
    height, width, _ = pixels.shape
    image = bpy.data.images.new(name, width, height, alpha=False)
    image.colorspace_settings.name = "Non-Color" if data else "sRGB"
    rgba = np.ones((height, width, 4), dtype=np.float32)
    rgba[:, :, :3] = np.clip(pixels, 0, 1)
    image.pixels.foreach_set(rgba.ravel())
    path = folder / f"{name}.png"
    image.filepath_raw = str(path)
    image.file_format = "PNG"
    image.save()
    image.pack()
    assert image.packed_file and image.packed_file.size > 0, name
    image.filepath = f"//{path.name}"
    path.unlink()
    return image


def materials(folder):
    mats = {}
    rng = np.random.default_rng(136)
    u, v = np.meshgrid(np.arange(256) / 256, np.arange(256) / 256)
    grain = rng.normal(0, 1, u.shape)
    mottling = sum(np.sin(math.tau * (i*u + j*v) + rng.uniform(0, math.tau)) / (i+j)
                   for i, j in ((1, 2), (2, 1), (3, 4), (7, 3), (11, 7), (17, 13)))

    def surface(name, rgb, rough, metal=0, field=None, relief=None, glow=None, strength=0, alpha=1):
        mat, shader = material(name, rgb, rough, metal, alpha)
        mats[name] = mat

        def sample(channel, pixels, data=False):
            nodes = mat.node_tree.nodes
            node = nodes.new("ShaderNodeTexImage")
            node.image = packed_image(f"{name} {channel}", pixels, folder, data)
            node.label = channel
            return node.outputs["Color"]

        links = mat.node_tree.links
        if field is not None:
            links.new(sample("Base color", field), shader.inputs["Base Color"])
        if relief is not None:
            dy = (np.roll(relief, -1, 0) - np.roll(relief, 1, 0)) / 2
            dx = (np.roll(relief, -1, 1) - np.roll(relief, 1, 1)) / 2
            normals = np.stack((-dx, -dy, np.ones_like(dx)), axis=-1)
            normals /= np.linalg.norm(normals, axis=-1, keepdims=True)
            node = mat.node_tree.nodes.new("ShaderNodeNormalMap")
            links.new(sample("Normal", normals/2 + .5, True), node.inputs["Color"])
            links.new(node.outputs["Normal"], shader.inputs["Normal"])
        if strength:
            shader.inputs["Emission Strength"].default_value = strength
            shader.inputs["Emission Color"].default_value = (*rgb, 1)
        if glow is not None:
            links.new(sample("Emissive", glow), shader.inputs["Emission Color"])

    ashlar = ((v*4 % 1) < .016) | (((u*2 + np.floor(v*4)*.5) % 1) < .009)
    surface(STONE, (.87, .83, .74), .76,
            field=np.array((.950, .932, .894)) + (.015*mottling + .007*grain - .105*ashlar)[..., None],
            relief=.075*grain - .8*ashlar)
    surface(TRIM, (.88, .84, .76), .54,
            field=np.array((.970, .948, .898)) + (.017*mottling + .005*grain)[..., None])
    surface(GRANITE, (.095, .083, .074), .27,
            field=np.array((.25, .23, .215)) + (.047*grain + .041*mottling)[..., None], relief=.12*grain)
    surface(IRON, (.020, .025, .029), .32, .67)
    brushed = np.sin(math.tau * 83 * v)*.026 + .014*grain + .018*mottling
    surface(GOLD, (.65, .37, .14), .32, .73, field=np.array((.84, .65, .35)) + brushed[..., None], strength=.095)
    surface(SLATE, (.095, .115, .135), .48, .31,
            field=np.array((.245, .281, .325)) + (.026*mottling + .017*grain)[..., None], relief=.10*grain)
    surface(GLASS, (.122, .211, .230), .16, .29, alpha=.37)
    pavers = ((u*4 % 1) < .022) | ((v*4 % 1) < .022)
    surface(DECK, (.47, .42, .34), .72,
            field=np.array((.66, .612, .536)) + (.025*mottling + .013*grain - .13*pavers)[..., None], relief=-.50*pavers)
    ripple = np.sin(math.tau * (4*u + 7*v) + .8*mottling) + .5*np.cos(math.tau * (11*u - 5*v))
    surface(WATER, (.016, .29, .30), .19, .29,
            field=np.array((.089, .506, .519)) + (.026*ripple)[..., None], relief=.74*ripple, strength=.12)
    surface(LEAF, (.077, .175, .034), .89,
            field=np.array((.270, .378, .129)) + (.040*mottling + .039*grain)[..., None])
    surface(LIGHT, (1, .48, .11), .33, strength=3.0)

    sky_reflection = np.clip(.13 + .6*v + .28*np.exp(-((v - .70 - .12*u)/.16)**2), 0, 1)
    curtain = ((u < .23 + .04*v) | (u > .77 - .04*v)) * (.73 + .19*np.cos(58*u + 1.5*v))
    lamp = np.exp(-((u-.64)/.12)**2 - ((v-.31)/.085)**2)
    hotel = np.array((.102, .153, .171)) + sky_reflection[..., None]*np.array((.17, .18, .20))
    hotel += curtain[..., None]*np.array((.18, .14, .085))
    hotel += lamp[..., None]*np.array((.33, .205, .086))
    surface(ROOM, (.10, .15, .17), .26, .23, field=hotel,
            glow=(.043*curtain + .57*lamp)[..., None]*np.array((1, .62, .29)), strength=.61)
    ceiling = np.exp(-((v-.81)/.055)**2) * (.60 + .40*np.cos(19*u)**2)
    pendants = sum(np.exp(-((u-x)/.051)**2-((v-.66)/.039)**2) for x in (.23, .5, .77))
    panels = (.56 + .44*np.sin(19*u)**2) * np.clip(1 - 2.1*abs(v-.50), 0, 1)
    lobby = np.array((.12, .087, .065)) + (.40*panels + .42*ceiling + .49*pendants)[..., None]*np.array((1, .80, .55))
    surface(LOBBY, (.30, .21, .11), .31, .07, field=lobby,
            glow=(.22*panels + .47*ceiling + .63*pendants)[..., None]*np.array((1, .63, .28)), strength=1.12)
    return mats


class Geometry:
    def __init__(self):
        self.parts = defaultdict(lambda: ([], []))

    def add(self, mat, points, faces, smooth=False, uv=None):
        verts, polygons = self.parts[mat]
        offset = len(verts)
        verts.extend(points)
        polygons.extend(([offset+i for i in face], smooth, [uv[i] for i in face] if uv else None) for face in faces)

    def meshes(self, mats, collection):
        objects = []
        for name, (verts, polys) in self.parts.items():
            mesh = bpy.data.meshes.new(name)
            mesh.from_pydata(verts, [], [face for face, _, _ in polys])
            assert not mesh.validate(), name
            mesh.update()
            uv = mesh.uv_layers.new(name="Architectural UV")
            repeat = {STONE: 2.4, TRIM: 1.9, GRANITE: 1.38, SLATE: 1.12, WATER: 1.9, DECK: 2.0}.get(name, 1.5)
            for poly, (_, smooth, coords) in zip(mesh.polygons, polys):
                poly.use_smooth = smooth
                if coords is None:
                    axis = max(range(3), key=lambda i: abs(poly.normal[i]))
                    a, b = ((1, 2), (0, 2), (0, 1))[axis]
                    sign = (1 if poly.normal[axis] > 0 else -1) * (-1 if axis == 1 else 1)
                    coords = [(sign*verts[i][a]/repeat, verts[i][b]/repeat) for i in poly.vertices]
                for loop, coord in zip(poly.loop_indices, coords):
                    uv.data[loop].uv = coord
            mesh.materials.append(mats[name])
            obj = bpy.data.objects.new(name, mesh)
            collection.objects.link(obj)
            objects.append(obj)
        return objects


G = Geometry()


def point(g, x, d, z):
    gx, gy, tx, ty = g
    return gx + tx*x + ty*d, gy + ty*x - tx*d, z


def offset(g, x, d):
    gx, gy, _ = point(g, x, d, 0)
    return gx, gy, *g[2:]


def rectangle(a, b, bottom, top):
    return [(a, bottom), (b, bottom), (b, top), (a, top)]


def strip_faces(count):
    return [(i, (i+1) % count, (i+1) % count + count, i + count) for i in range(count)]


def prism(g, mat, outline, back, front):
    n = len(outline)
    points = [point(g, x, d, z) for d in (front, back) for x, z in outline]
    faces = [tuple(range(n)), tuple(reversed(range(n, n*2)))]
    G.add(mat, points, faces + [face[::-1] for face in strip_faces(n)])


def box(g, mat, a, b, bottom, top, back, front):
    prism(g, mat, rectangle(a, b, bottom, top), back, front)


def molding(g, a, b, z, depth, h=.17):
    profile = [(-.09, z), (depth*.56, z), (depth*.62, z+h*.24), (depth, z+h*.55),
               (depth, z+h*.85), (depth*.77, z+h), (-.09, z+h)]
    n = len(profile)
    pts = [point(g, x, d, h) for x in (a, b) for d, h in profile]
    G.add(TRIM, pts, [tuple(range(n)), tuple(reversed(range(n, 2*n))), *[f[::-1] for f in strip_faces(n)]])


def facing(g, mat, a, b, low, high, back, front, edges=(0,1,2,3)):
    outline = rectangle(a,b,low,high)
    pts = [point(g,x,d,z) for d in (front,back) for x,z in outline]
    side_faces = strip_faces(4)
    G.add(mat,pts,[(0,1,2,3),*(side_faces[i][::-1] for i in edges)])


def lathe(g, mat, x, d, z, profile, sides=10, fluted=False):
    angles = [a*math.tau/sides for a in range(sides//2+1 if fluted else sides)]
    count = len(angles)
    pts = [point(g, x + r*math.cos(angle)*(.87 if fluted and a % 2 else 1),
                 d + r*math.sin(angle)*(.87 if fluted and a % 2 else 1), z+h)
           for h, r in profile for a,angle in enumerate(angles)]
    faces = [tuple(j*count+i for j, i in ((row, k), (row, (k+1) % count),
                                         (row+1, (k+1) % count), (row+1, k)))
             for row in range(len(profile)-1) for k in range(count-1 if fluted else count)]
    G.add(mat, pts, [f[::-1] for f in faces], smooth=not fluted)


def tube(g, mat, path, radius, sides=5):
    path = [Vector(point(g, *p)) for p in path]
    pts = []
    for i, p in enumerate(path):
        tangent = (path[min(i+1, len(path)-1)] - path[max(0, i-1)]).normalized()
        ref = Vector((0, 0, 1)) if abs(tangent.z) < .92 else Vector((1, 0, 0))
        a = tangent.cross(ref).normalized()
        b = tangent.cross(a)
        pts.extend(tuple(p + radius*(math.cos(j*math.tau/sides)*a + math.sin(j*math.tau/sides)*b)) for j in range(sides))
    faces = [(i*sides+j, i*sides+(j+1)%sides, (i+1)*sides+(j+1)%sides, (i+1)*sides+j)
             for i in range(len(path)-1) for j in range(sides)]
    G.add(mat, pts, faces, smooth=True)


def arch(r, spring, rise, n=16):
    return [(r*math.cos(i*math.pi/n), spring+rise*math.sin(i*math.pi/n)) for i in range(n+1)]


def pane(g, mat, outline, depth, phase=0):
    w = max(x for x, _ in outline)
    bottom, top = min(z for _, z in outline), max(z for _, z in outline)
    uv = [(phase + (x+w)/(2*w), (z-bottom)/(top-bottom)) for x, z in outline]
    G.add(mat, [point(g, x, depth, z) for x, z in outline], [tuple(range(len(outline)))], uv=uv)


def opening(g, pitch, base, top, w, low, spring, rise=0, lobby=False):
    a = w/2
    wall_back = -.34
    steps = 12 if lobby and g[2] == 1 else 10 if lobby else 8
    outline = arch(a, spring, rise, steps) if rise else [(a, spring), (-a, spring)]
    wall = [*rectangle(-pitch/2,pitch/2,base,top), (-a,low),(a,low), *outline]
    hole = list(range(4,len(wall)))
    pts = [point(g,x,d,z) for d in (0,wall_back) for x,z in wall]
    n = len(wall)
    faces = [(0,1,5,4), (0,4,hole[-1],3), (*reversed(hole[2:]),2,3), (1,2,hole[2],5)]
    faces.extend((a,b,b+n,a+n) for a,b in zip(hole,hole[1:]+hole[:1]))
    G.add(STONE,pts,faces)
    window = [(-a, low), (a, low), *outline]
    pane(g, LOBBY if lobby else ROOM, window, -.295, (abs(g[0])*.029 + abs(g[1])*.047) % .34)
    frame = .075 if lobby else .048
    for x in (-a + frame/2, a - frame/2, 0):
        mullion(g, x-frame/2, x+frame/2, low, spring+.012)
    for z in (low, low+(spring-low)*(.81 if lobby else .71), spring-frame):
        mullion(g, -a, a, z, z+frame, lobby or g[2] == 1)
    if lobby:
        for x in (-a*.48, a*.48):
            box(g, IRON, x-frame/2, x+frame/2, low, spring-.005, -.297, -.25)
        tube(g, IRON, [(x, -.263, z) for x, z in outline], .026)
        for x, z in outline[2:-2:2]:
            tube(g, IRON, [(x*.37, -.255, spring), (x, -.255, z)], .021, 4)
    t = .22 if lobby else .101
    for x in (-a-t*.5, a+t*.5):
        facing(g, TRIM, x-t/2, x+t/2, low, spring, -.045, .11, (1,3))
        if lobby:
            box(g, TRIM, x-t*.67, x+t*.67, spring-.075, spring+.035, -.03, .16)
    if rise:
        profiles = ((outline,-.015), (outline,.085), (arch(a+t,spring,rise+t,steps),.085),
                    (arch(a+t*1.12,spring,rise+t*1.12,steps),.145),
                    (arch(a+t*1.44,spring,rise+t*1.44,steps),.145),
                    (arch(a+t*1.44,spring,rise+t*1.44,steps),-.015))
        n = len(outline)
        points = [point(g,x,d,z) for profile,d in profiles for x,z in profile]
        G.add(TRIM,points,[((r+1)*n+i,(r+1)*n+i+1,r*n+i+1,r*n+i)
                          for r in range(len(profiles)-1) for i in range(steps)])
        if lobby or g[1] < -12:
            prism(g, TRIM, [(-.10, spring+rise-.015), (.10, spring+rise-.015),
                            (.15, spring+rise+t*1.5), (-.15, spring+rise+t*1.5)], .04, .23)
    else:
        facing(g, TRIM, -a-t-.05, a+t+.05, spring, spring+.13, -.07,.16)
    if not lobby:
        facing(g, TRIM, -a-.18, a+.18, low-.12,low+.003,-.08,.20)


def mullion(g, a, b, low, high, deep=True):
    edges = (0,2) if b-a > high-low else (1,3)
    facing(g, IRON, a,b,low,high,-.296,-.255,edges if deep else ())


def balustrade(g, a, b, z, back, front):
    box(g, TRIM, a, b, z, z+.12, back, front)
    box(g, TRIM, a, b, z+.76, z+.86, back-.02, front+.02)
    d = (back+front)/2
    for x in np.linspace(a+.12, b-.12, max(2, round((b-a)/.31))):
        lathe(g, TRIM, x, d, z+.12, [(0,.086),(.23,.052),(.39,.083),(.64,.061)], 6)


def balcony(g, w, z, stone=False, elaborate=False):
    a = w/2 + .26
    depth = .74 if stone else .50
    box(g, TRIM, -a-.06, a+.06, z-.14, z+.035, -.015, depth+.09)
    molding(g, -a-.08, a+.08, z-.17, depth+.12, .10)
    for x in (-a+.25, a-.25):
        prism(offset(g, x, 0), TRIM, rectangle(-.09,.09,z-.35,z-.15), .05, .32)
    if stone:
        balustrade(g, -a, a, z+.01, depth-.20, depth)
        for x in (-a, a):
            box(g, TRIM, x-.12, x+.12, z+.04, z+.87, .04, depth+.04)
        return
    rail = [(-a,.10), (-a,depth-.10), (-a+.10,depth), (a-.10,depth), (a,depth-.10), (a,.10)]
    for h in (.10, .75):
        tube(g, IRON, [(x, d, z+h) for x,d in rail], .026, 4)
    for x in np.linspace(-a, a, 7):
        d = depth if abs(x) < a else depth-.10
        facing(g, IRON,x-.017,x+.017,z+.063,z+.755,d-.027,d,(1,3))
    for sign in (-1,1):
        facing(g, IRON, sign*a-.016,sign*a+.016,z+.07,z+.75,.215,.24,(1,3))
        if elaborate:
            path = [(sign*(a*.51 + .20*(1-t)*math.cos(t*math.tau*1.35)), depth+.01,
                     z+.44 + .32*(1-t)*math.sin(t*math.tau*1.35)) for t in np.linspace(0, 1, 10)]
            # A folded ribbon holds the scroll's front silhouette and catches a narrow highlight.
            pts = []
            for i,(x,d,h) in enumerate(path):
                prev,next_pt = path[max(i-1,0)],path[min(i+1,len(path)-1)]
                tangent = Vector((next_pt[0]-prev[0],next_pt[2]-prev[2])).normalized()
                pts.extend((point(g,x-.018*tangent.y,d,h+.018*tangent.x), point(g,x,d+.013,h),
                            point(g,x+.018*tangent.y,d,h-.018*tangent.x)))
            G.add(IRON,pts,[(3*i+j,3*i+j+1,3*(i+1)+j+1,3*(i+1)+j)
                           for i in range(len(path)-1) for j in (0,1)])
    center = [( .084*math.cos(i*math.tau/8), z+.43+.116*math.sin(i*math.tau/8)) for i in range(8)]
    prism(g, GOLD, center, depth-.035, depth+.032)


def pilaster(g, x, bottom, top, width=.32, pair=False):
    for shift in (-.25,.25) if pair else (0,):
        h = offset(g, x+shift, .045)
        for z,w,d in ((bottom,width+.13,.28), (top-.24,width+.20,.32)):
            facing(h, TRIM, -w/2, w/2, z, z+.24, -.10, d)
            facing(h, TRIM, -w/2-.02, w/2+.02, z+.15,z+.23,-.08,d+.035)
        lathe(h, TRIM, 0, -.04, bottom+.23,
              [(0,width*.54),(top-bottom-.46,width*.46)], 16, fluted=True)


def facade(g, half, count, front=False, flank=False):
    pitch = 2*half/count
    levels = (4.50, 7.66, 10.66, 13.57, 16.47, 19.43)
    for i in range(count):
        x = (i-(count-1)/2)*pitch
        bay = offset(g, x, 0)
        center = front and i == count//2
        portal = min(pitch-.98, 2.65 if center else 2.14)
        if front or flank:
            opening(bay, pitch, .43, 4.48, portal, .48 if center else .73,
                    2.49 if center else 2.52, portal/2, lobby=True)
        else:
            opening(bay, pitch, .43, 4.48, 1.66, 1.10, 3.53)
        box(bay, GRANITE, -pitch/2, pitch/2, 0, .44, -.27, .16)
        for j, (low, high) in enumerate(zip(levels, levels[1:])):
            width = (1.66 if front else 1.45) + (.26 if j == 0 else 0) + (.21 if center else 0)
            spring = high-(.75 if j in (0,4) else .62)
            sill = low+(.32 if front else .48)
            opening(bay, pitch, low, high, width, sill, spring,
                    .23 if front and j in (0,4) else 0)
            if front or (flank and j in (1,3) and i % 2 == 0):
                balcony(bay, width, sill-.025, stone=front and j == 0, elaborate=front)
        if front or flank:
            x0 = x-pitch/2
            for row in range(6):
                z = .46 + row*.65
                box(g, TRIM, x0-.38, x0+.38, z, z+.61, -.04, .13 if row % 2 else .16)
    for x in (-half+.21, half-.21, *[pitch*(i-count/2) for i in range(1,count)]):
        if front:
            for bottom, top in ((4.65,10.48), (10.77,16.28), (16.55,19.43)):
                pilaster(g, x, bottom, top, width=.41 if abs(x)<pitch*1.02 else .34, pair=abs(x)<pitch*1.02)
        else:
            for bottom,top in ((4.65,10.48), (10.77,16.28), (16.55,19.43)):
                pilaster(g, x, bottom, top, width=.31)
    for z,d,h in ((4.26,.22,.12),(4.37,.32,.25),(7.51,.15,.11),(10.50,.30,.22),
                  (13.49,.15,.11),(16.30,.25,.22),(19.40,.32,.22),(19.61,.50,.26)):
        molding(g, -half-d, half+d, z, d, h)
    for x in np.arange(-half+.35, half-.26, .51):
        facing(g, TRIM, x-.087,x+.087,19.55,19.67,.20,.40)


def label(g, text, z, depth, size, mat, font):
    data = bpy.data.curves.new(text, "FONT")
    data.font, data.body, data.align_x, data.align_y = font, text, "CENTER", "BOTTOM_BASELINE"
    data.size, data.extrude, data.resolution_u = size, .019, 4
    obj = bpy.data.objects.new(text, data)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = point(g, 0, depth, z)
    obj.rotation_euler = (math.pi/2, 0, math.atan2(g[3], g[2]))
    mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    G.add(mat, [tuple(obj.matrix_world@v.co) for v in mesh.vertices], [tuple(p.vertices) for p in mesh.polygons])
    bpy.data.meshes.remove(mesh)
    bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.curves.remove(data)


def planter(g, x, d, z, scale, rng):
    lathe(g, GRANITE, x,d,z, [(0,.32*scale),(.06,.32*scale),(.43*scale,.44*scale),(.49*scale,.46*scale)], 10)
    for _ in range(58):
        h = rng.uniform(-.22,.33)
        spread = math.sqrt(max(0, 1-(h/.35)**2))
        a, r = rng.uniform(0, math.tau), .46*spread*math.sqrt(rng.random())
        cx, cy, cz = x+r*math.cos(a)*scale, d+r*math.sin(a)*scale, z+(.73+h)*scale
        a = rng.uniform(0, math.tau)
        ux, uy, p = math.cos(a), math.sin(a), rng.uniform(.08,.16)*scale
        pts = [point(g,cx-ux*p,cy-uy*p,cz-p*.35), point(g,cx-uy*p*.45,cy+ux*p*.45,cz),
               point(g,cx+ux*p,cy+uy*p,cz+p*.6), point(g,cx+uy*p*.45,cy-ux*p*.45,cz), point(g,cx,cy,cz+.03)]
        G.add(LEAF, pts, [(0,1,4),(1,2,4),(2,3,4),(3,0,4)])


def entrance(font, rng):
    g = FRONT
    for i in range(3):
        box(g, GRANITE if i == 0 else TRIM, -2.18+i*.04, 2.18-i*.04, .15*i, .15*(i+1), -.11, 1.63-.36*i)
    box(g, TRIM, -1.46,1.46,.43,.57,-.31,.08)
    for x in (-2.08,2.08):
        box(g, GRANITE, x-.285,x+.285,.16,.59,.03,.62)
        lathe(g, TRIM, x,.37,.57,[(0,.269),(.07,.28),(.13,.21),(.21,.186),
                                  (3.28,.163),(3.35,.23),(3.41,.25)],14)
        box(g, TRIM,x-.28,x+.28,3.96,4.17,.06,.63)
    for x in (-1.72,1.72):
        box(g, GRANITE, x-.19,x+.19,.45,2.92,.10,.25)
        box(g, GOLD, x-.155,x+.155,1.48,1.79,.25,.272)
        box(g, LIGHT, x-.128,x+.128,1.51,1.76,.272,.279)
        label(offset(g,x,0), "136", 1.58,.286,.117,IRON,font)
    for x in (-.075,.075):
        tube(g, GOLD, [(x,-.22,1.21),(x,-.17,1.27),(x,-.17,1.60),(x,-.22,1.66)], .019, 6)
    for x in (-2.92, 2.92, -10.0, 10.0):
        planter(g, x, .68, 0, 1.03 if abs(x)<3 else .78, rng)

    # The blackened frame follows a shallow scalloped ellipse and carries the edge lighting.
    def canopy_pt(a, radius):
        lobe = 1 + .034*math.cos(6*a)*math.sin(a)
        return 2.55*radius*math.cos(a)*lobe, .17+1.82*radius*math.sin(a)*lobe, 3.03 + .15*math.sin(a)*radius

    angles = [i*math.pi/32 for i in range(33)]
    for radius in (.43,.72,1):
        edge = [canopy_pt(a,radius) for a in angles]
        tube(g, IRON, edge, .076 if radius == 1 else .034, 8)
        tube(g, LIGHT, [(x,d,z-.054 if radius == 1 else z-.036) for x,d,z in edge], .014, 5)
    for a in angles[::4]:
        path = [canopy_pt(a, r) for r in (0, .43, .72, 1)]
        tube(g, IRON, path, .034, 6)
        tube(g, GOLD, [(x,d,z-.028) for x,d,z in path], .015)
    for a,b in zip(angles,angles[1:]):
        pts = [point(g,*canopy_pt(n,r)) for n,r in ((a,.04),(a,1),(b,1),(b,.04))]
        G.add(GLASS, pts, [(0,1,2,3)])
    for sign in (-1,1):
        tube(g, IRON, [(sign*2.18,.13,2.56),(sign*2.18,.29,2.65),(sign*2.14,1.10,3.11)], .040, 6)
        tube(g, GOLD, [(sign*2.14,.21,2.65),(sign*2.12,.44,2.82),(sign*2.08,.40,2.99)], .021)
    box(g, IRON, -2.10,2.10,3.31,3.80,1.39,1.51)
    box(g, GOLD, -2.11,2.11,3.31,3.335,1.40,1.54)
    for x in (-1.25,0,1.25):
        box(g, IRON,x-.039,x+.039,3.12,3.34,1.40,1.48)
    label(g, "APRICOT HOTEL", 3.433,1.535,.47,GOLD,font)


def roof(directions, font, rng):
    for g, half, inward, dormers in directions:
        box(g, STONE, -half,half,19.43,19.96,-.36,.01)
        molding(g, -half-.15,half+.15,19.86,.22,.12)
        points = [point(g, x,d,z) for x,d,z in ((-half-.16,.17,19.93),(half+.16,.17,19.93),
                                                (half-1.79,-inward,22.74),(-half+1.79,-inward,22.74))]
        G.add(SLATE, points, [(0,1,2,3)], uv=[(x/1.2,z/1.2) for x,_,z in (
            (-half-.16,0,0),(half+.16,0,0),(half-1.79,0,3.2),(-half+1.79,0,3.2))])
        for x in np.arange(-half+.16, half, .55):
            tube(g, SLATE, [(x,.181,19.94),(x*(half-1.79)/(half+.16),-inward+.018,22.75)], .024, 4)
        for x in dormers:
            bay = offset(g,x,-.20)
            width, base, spring, rise = 1.02, 20.10, 21.45, .48
            opening(bay,1.56,base,22.09,width,20.32,spring,rise)
            molding(bay,-.91,.91,20.10,.25,.13)
            # Each side closes where it meets the sloping mansard.
            for side in (-1,1):
                pts = [point(bay,side*.779,d,z) for d,z in ((0,20.36),(0,21.68),(-1.09,21.68))]
                G.add(STONE,pts,[(0,1,2) if side == 1 else (2,1,0)])
            cap = arch(.84,21.68,.52,14)
            G.add(SLATE, [point(bay,x,d,z) for d in (.15,-1.43) for x,z in cap],
                  [(i,i+15,i+16,i+1) for i in range(14)])
            lip_profiles = ((.80, .48, .155), (.825,.506,.204), (.87,.546,.189))
            pts = [point(bay,x,d,z) for r,h,d in lip_profiles for x,z in arch(r,21.68,h,14)]
            G.add(TRIM,pts,[(s*15+i,(s+1)*15+i,(s+1)*15+i+1,s*15+i+1)
                           for s in range(2) for i in range(14)])
        a = half-1.79
        for x1,x2 in ((-a,-a+2.12),(a-2.12,a)):
            balustrade(g,x1,x2,22.73,-inward-.15,-inward+.065)
        for x in (-a+.06,-a+2.16,a-2.16,a-.06):
            box(g, TRIM,x-.14,x+.14,22.72,23.62,-inward-.25,-inward+.15)
            box(g, TRIM,x-.18,x+.18,23.62,23.72,-inward-.28,-inward+.18)
        box(g, IRON,-a+2.12,a-2.12,23.63,23.683,-inward-.090,-inward-.035)
        box(g, IRON,-a+2.12,a-2.12,22.80,22.84,-inward-.090,-inward-.035)
        for x in np.linspace(-a+2.2,a-2.2,max(2, round((2*a-4.4)/1.19))):
            box(g, IRON,x-.022,x+.022,22.73,23.65,-inward-.087,-inward-.036)
        box(g, GLASS,-a+2.10,a-2.10,22.84,23.63,-inward-.063,-inward-.059)

    box(WORLD, DECK,-11.95,11.95,22.64,22.76,-13.95,12.86)
    pool = offset(WORLD,-5.45,-5.93)
    box(pool, WATER,-2.55,2.55,22.782,22.805,-5.35,5.35)
    for x in (-2.64,2.64):
        box(pool, TRIM,x-.14,x+.14,22.746,23.025,-5.58,5.58)
    for d in (-5.45,5.45):
        box(pool, TRIM,-2.58,2.58,22.746,23.025,d-.125,d+.125)
    for i in range(3):
        box(pool, TRIM,-2.05,-.86,22.806,22.854+.056*i,4.18+.36*i,5.34)
    for x in (-.84,-2.08):
        tube(pool, GOLD, [(x,5.77,22.80),(x,5.66,23.28),(x,5.47,23.34),
                          (x,5.18,23.18),(x,5.13,22.88)],.026,6)

    bar = offset(WORLD,5.23,4.21)
    for x in (-3.92,3.92):
        for d in (-2.95,2.95):
            box(bar, TRIM,x-.095,x+.095,22.76,24.17,d-.095,d+.095)
        box(bar, TRIM,x-.14,x+.14,24.03,24.23,-3.15,3.15)
    for d in np.linspace(-3.05,3.05,14):
        box(bar, TRIM,-4.12,4.12,24.18,24.36,d-.055,d+.055)
    box(bar, SLATE,-2.76,2.76,22.76,23.72,-2.19,-1.24)
    box(bar, GRANITE,-2.91,2.91,23.71,23.81,-2.31,-1.14)
    box(bar, IRON,-1.03,1.03,23.03,23.57,-1.239,-1.195)
    label(bar,"ONE36",23.152,-1.18,.39,GOLD,font)
    for x in (-2.25,-1.49,1.49,2.25):
        lathe(bar, IRON,x,-.56,22.76,[(0,.23),(.06,.21),(.12,.05),(.70,.043)],8)
        lathe(bar, DECK,x,-.56,23.46,[(0,.19),(.06,.225),(.12,.20),(.12,.0)],10)
    for x in (.30, 2.00):
        for d in (-7.4,-9.3,-11.2):
            chair = offset(WORLD,x,d)
            box(chair, IRON,-.35,.35,22.78,23.00,-.95,.95)
            box(chair, TRIM,-.38,.38,22.996,23.09,-.38,1)
            prism(chair,TRIM,[(-.38,23.02),(.38,23.02),(.38,23.12),(-.38,23.12)],-.95,-.38)
            tube(chair, TRIM, [(-.34,-.33,23.09),(-.34,-.90,23.43),(.34,-.90,23.43),(.34,-.33,23.09)], .052, 5)
    screen = offset(WORLD,6.21,-8.2)
    box(screen, SLATE,-2.12,2.12,22.76,23.89,-1.5,1.5)
    box(screen, TRIM,-2.24,2.24,23.87,23.98,-1.59,1.59)
    for z in np.arange(22.92,23.86,.116):
        box(screen, IRON,-1.91,1.91,z,z+.044,1.50,1.57)
        for x in (-2.13,2.13):
            box(screen, IRON,x-.028,x+.028,z,z+.044,-1.26,1.26)
    for x,d in ((-10.3,-.6),(-10.3,-11.3),(-1.65,-11.3),(3,-11.3),(9.7,-10.9),(9.7,7.7),(-9.8,9.2),(9.7,.2)):
        planter(WORLD,x,d,22.76, .88, rng)


def build():
    # The facade frames all have their local depth axis pointing outward.
    center_y = (FRONT_Y+REAR_Y)/2
    half_side = (REAR_Y-FRONT_Y)/2
    side = (HALF_WIDTH, center_y, 0, 1)
    rear = (0, REAR_Y, -1, 0)
    other = (-HALF_WIDTH, center_y, 0, -1)
    for g, half, count in ((FRONT,HALF_WIDTH,7),(side,half_side,8),(rear,HALF_WIDTH,7),(other,half_side,8)):
        facade(g, half, count, front=g == FRONT, flank=g in (side,other))
    box(WORLD, GRANITE,-HALF_WIDTH,HALF_WIDTH,0,.18,-REAR_Y,-FRONT_Y)
    for x in (-HALF_WIDTH+.19,HALF_WIDTH-.19):
        for d in (-REAR_Y+.19,-FRONT_Y-.19):
            for j in range(7):
                h = j*.58+.42
                box(WORLD, TRIM,x-.24,x+.24,h,h+.55,d-.24,d+.24)
    font = bpy.data.fonts.load(r"C:\Windows\Fonts\arialbd.ttf")
    rng = np.random.default_rng(1401)
    entrance(font, rng)
    roof(((FRONT,HALF_WIDTH,1.83,[-9.5,-6.3,-3.17,0,3.17,6.3,9.5]),
          (side,half_side,1.79,[-10,-6,-2,2,6,10]),
          (rear,HALF_WIDTH,1.83,[-8.2,-4.1,0,4.1,8.2]),
          (other,half_side,1.79,[-10,-6,-2,2,6,10])), font, rng)
    bpy.data.fonts.remove(font)


def set_view(camera, view):
    position, target, lens = view
    camera.location = position
    camera.rotation_euler = (Vector(target)-camera.location).to_track_quat("-Z","Y").to_euler()
    camera.data.lens = lens


def studio(scene):
    collection = bpy.data.collections.new("Inspection lighting")
    scene.collection.children.link(collection)
    scene.world = bpy.data.worlds.new("Hanoi daylight")
    scene.world.use_nodes = True
    nodes = scene.world.node_tree.nodes
    sky = nodes.new("ShaderNodeTexSky")
    sky.sky_type = "MULTIPLE_SCATTERING"
    sky.sun_disc = False
    sky.sun_elevation, sky.sun_rotation = math.radians(38), math.radians(-65)
    background = nodes.get("Background")
    scene.world.node_tree.links.new(sky.outputs["Color"], background.inputs["Color"])
    background.inputs["Strength"].default_value = .22
    for name, pos, energy, rgb, angle in (
        ("Sun",(-34,-48,43),2.78,(1,.91,.73),8),
        ("SkyFill",(46,-9,56),.55,(.86,.92,1),28),
        ("Rear bounce",(25,49,34),1.38,(1,.94,.86),24),
    ):
        lamp = bpy.data.lights.new(name,"SUN")
        lamp.energy, lamp.color, lamp.angle = energy, rgb, math.radians(angle)
        obj = bpy.data.objects.new(name,lamp)
        obj.rotation_euler = Vector(pos).to_track_quat("Z","Y").to_euler()
        collection.objects.link(obj)
    camera = bpy.data.objects.new("Four-view camera",bpy.data.cameras.new("Four-view camera"))
    collection.objects.link(camera)
    camera.data.clip_end = 2000
    scene.camera = camera
    scene.render.engine = "BLENDER_EEVEE"
    scene.eevee.taa_render_samples = 48
    scene.render.resolution_x, scene.render.resolution_y = 960, 640
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.view_settings.view_transform = "AgX"
    set_view(camera,VIEWS[0])
    return camera, collection, background


def render_sheet(scene, camera, rig, background, folder):
    mesh = bpy.data.meshes.new("Preview-only ground")
    mesh.from_pydata([(-1200,-1200,-.025),(1200,-1200,-.025),(1200,1200,-.025),(-1200,1200,-.025)],[],[(0,1,2,3)])
    ground, _ = material("Preview-only ground",(.135,.153,.16),.91)
    mesh.materials.append(ground)
    obj = bpy.data.objects.new("Preview-only ground",mesh)
    rig.objects.link(obj)
    lamps = [obj.data for obj in rig.objects if obj.type == "LIGHT"]
    daylight = [light.energy for light in lamps]
    width, height = scene.render.resolution_x, scene.render.resolution_y
    tiles = []
    for i, view in enumerate(VIEWS):
        set_view(camera,view)
        # Keep a soft blue-hour fill in the entrance view so the emissive glazing can be checked.
        for lamp, energy in zip(lamps,daylight):
            lamp.energy = energy*(.20 if i == 1 else 1)
        if i == 1:
            warm = bpy.data.lights.new("Marquise wash", "AREA")
            warm.color,warm.energy,warm.shape,warm.size,warm.size_y = (1,.60,.28),245,"RECTANGLE",4.7,1.3
            wash = bpy.data.objects.new("Marquise wash",warm)
            rig.objects.link(wash)
            wash.location = (0,-16,3.08)
            wash.rotation_euler = Vector((0,1,-.43)).to_track_quat("-Z","Y").to_euler()
        background.inputs["Strength"].default_value = .085 if i == 1 else .22
        scene.render.filepath = str(folder / f"view-{i}.png")
        bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(scene.render.filepath)
        pixels = np.empty((height,width,4), dtype=np.float32)
        img.pixels.foreach_get(pixels.ravel())
        tiles.append(pixels)
        bpy.data.images.remove(img)
        if i == 1:
            bpy.data.objects.remove(wash,do_unlink=True)
            bpy.data.lights.remove(warm)
    sheet_data = np.vstack((np.hstack(tiles[2:]),np.hstack(tiles[:2])))
    sheet_data[height-2:height+2,:,:3] = .065
    sheet_data[:,width-2:width+2,:3] = .065
    sheet = bpy.data.images.new("Apricot inspection sheet",width=2*width,height=2*height,alpha=False)
    sheet.pixels.foreach_set(sheet_data.ravel())
    sheet.filepath_raw = str(DESIGN / "apricot_hotel_preview.png")
    sheet.file_format = "PNG"
    sheet.save()
    bpy.data.images.remove(sheet)
    bpy.data.objects.remove(obj,do_unlink=True)
    bpy.data.meshes.remove(mesh)
    bpy.data.materials.remove(ground)
    scene.render.filepath = "//apricot_hotel_render.png"
    set_view(camera,VIEWS[0])


def verify_glb():
    raw = GLB.read_bytes()
    magic, version, length, json_length, chunk = struct.unpack_from("<4sIII4s",raw)
    assert (magic,version,length,chunk) == (b"glTF",2,len(raw),b"JSON")
    gltf = json.loads(raw[20:20+json_length])
    primitives = [p for mesh in gltf["meshes"] for p in mesh["primitives"]]
    accessors = gltf["accessors"]
    tris = sum(accessors[p["indices"]]["count"]//3 for p in primitives)
    positions = [accessors[p["attributes"]["POSITION"]] for p in primitives]
    low = np.min([p["min"] for p in positions],axis=0)
    high = np.max([p["max"] for p in positions],axis=0)
    assert all(not ({"matrix","scale","rotation","translation"} & n.keys()) for n in gltf["nodes"])
    print(f"GLB {len(raw):,} bytes | {tris:,} triangles | {len(gltf['meshes'])} meshes | "
          f"{len(primitives)} draws | {len(gltf['images'])} WebP textures | {low.tolist()} to {high.tolist()}",flush=True)
    assert len(gltf["meshes"]) == len(primitives) <= 15 and tris <= 100_000
    assert np.allclose(low,[-14.2,0,-16.2],atol=.14) and np.allclose(high[:2],[14.2,24.36],atol=.14)
    assert abs(low[1]) < 1e-6 and 16.40 < high[2] <= 16.8
    assert {"EXT_meshopt_compression","EXT_texture_webp"} <= set(gltf["extensionsUsed"])
    assert "KHR_draco_mesh_compression" not in gltf["extensionsUsed"]
    assert all(image["mimeType"] == "image/webp" for image in gltf["images"])


def main():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    DESIGN.mkdir(parents=True, exist_ok=True)
    GLB.parent.mkdir(parents=True, exist_ok=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    collection = bpy.data.collections.new("Apricot Hotel — 136 Hàng Trống")
    scene.collection.children.link(collection)
    with TemporaryDirectory(prefix="avoria-apricot-") as temp:
        folder = Path(temp)
        mats = materials(folder)
        build()
        model = G.meshes(mats,collection)
        for obj in model:
            obj.select_set(True)
        bpy.context.view_layer.objects.active = model[0]
        result = bpy.ops.export_scene.gltf(
            filepath=str(GLB),use_selection=True,export_format="GLB",export_yup=True,
            export_texcoords=True,export_normals=True,export_materials="EXPORT",
            export_image_format="WEBP",export_image_quality=78,
            export_meshopt_compression_enable=True,export_meshopt_extension="EXT_meshopt_compression",
            export_draco_mesh_compression_enable=False,
        )
        assert "FINISHED" in result
        verify_glb()
        render_sheet(scene,*studio(scene),folder)
        bpy.context.preferences.filepaths.save_version = 0
        bpy.ops.wm.save_as_mainfile(filepath=str(DESIGN / "apricot_hotel.blend"))


if __name__ == "__main__":
    main()
