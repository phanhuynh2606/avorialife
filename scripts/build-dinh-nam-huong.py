"""Build Đình Nam Hương at 75 Hàng Trống in the Avoria landmark footprint.

Run: blender -b --factory-startup --python-exit-code 1 --python scripts/build-dinh-nam-huong.py

Reference photos document the carved timber frontage, weathered tile, and green iron
entrance. The game brief specifies the compact courtyard, tripartite gate and five bays.
https://cand.com.vn/tu-lieu-van-hoa/pho-xuan-trong-khung-son-i724716/
https://kinhtedothi.vn/tuong-dong-vua-le-co-nhat-ha-noi-trong-dinh-nam-huong-hang-tram-nam-tuoi.html
https://www.vietnamplus.vn/tu-bo-va-ton-tao-dinh-nam-huong-trong-khu-pho-co-ha-noi-post653296.vnp
"""

import json
import math
import runpy
import struct
from pathlib import Path
from tempfile import TemporaryDirectory

import bpy
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
DESIGN = ROOT / "design/landmarks"
GLB = ROOT / "apps/web/public/models/city/dinh_nam_huong.glb"
TEMPLE = runpy.run_path(str(ROOT / "scripts/build-den-ba-kieu.py"))
VIEWS = (
    ((14, -21, 13), (0, .1, 3.55), 19.4),
    ((3.4, -18, 7.1), (0, -2.8, 3.25), 13.40),
    ((-19, -9, 9), (0, .25, 3.45), 18.9),
    ((13, 17, 20), (0, .15, 2.64), 19.65),
)

# Carved character centerlines in plaque coordinates.
INSCRIPTIONS = {
    "南": [
        [(.16,.20),(.84,.20)], [(.51,.08),(.47,.36)],
        [(.15,.92),(.15,.36),(.87,.36),(.86,.87),(.78,.93),(.69,.87)],
        [(.31,.43),(.38,.57)], [(.67,.44),(.58,.57)],
        [(.26,.60),(.74,.60)], [(.26,.74),(.74,.74)], [(.50,.60),(.50,.91)],
    ],
    "香": [
        [(.24,.24),(.57,.17),(.76,.09)], [(.11,.36),(.88,.36)],
        [(.50,.17),(.50,.57)], [(.48,.37),(.33,.49),(.10,.60)],
        [(.53,.38),(.68,.49),(.89,.57)],
        [(.27,.92),(.27,.62),(.74,.62),(.73,.91),(.27,.91)],
        [(.29,.76),(.73,.76)],
    ],
    "亭": [
        [(.46,.07),(.57,.15)], [(.12,.23),(.88,.23)],
        [(.30,.31),(.72,.31),(.70,.47),(.30,.47),(.30,.31)],
        [(.15,.51),(.12,.68)], [(.15,.55),(.88,.55),(.82,.67)],
        [(.25,.71),(.76,.71)], [(.52,.71),(.52,.91),(.46,.95),(.37,.89)],
    ],
}


def name_board(meshes, y, z, width, height):
    wood, red, gilt = (meshes[name] for name in ("Ironwood", "Vermilion lacquer", "Aged gilt"))
    for mesh, pad, offset, depth in [(wood,.10,0,.10),(gilt,0,-.054,.022),(red,-.067,-.07,.02)]:
        TEMPLE["cartouche"](mesh, 0, y+offset, z, width+pad, height+pad, depth)
    size = height*.79
    for index, character in enumerate("南香亭"):
        x = (index-1)*width*.237
        for stroke in INSCRIPTIONS[character]:
            gilt.sweep([(x+(u-.5)*size,y-.087,z+(.5-v)*size) for u,v in stroke], size*.028, 5)


def courtyard(meshes):
    stone, brick, plaster, tile, bronze = (meshes[name] for name in
        ("Bluestone","Bát Tràng paving","Lime plaster","Mossy fired clay","Blackened bronze"))
    stone.box(0,.20,0,14,11.6,.185)
    brick.box(0,.20,.185,13.68,11.29,.105)
    for x in (-6.92,6.92):
        stone.box(x,.20,.185,.16,11.6,.113)
        plaster.box(x*.97,.19,.29,.28,11.36,.56)
        stone.box(x*.97,.19,.29,.37,11.41,.138)
        tile.box(x*.97,.19,.83,.40,11.45,.115)
        for y in (-5.35,-1.73,2.03,5.65):
            plaster.box(x*.97,y,.42,.42,.41,.53)
            stone.box(x*.97,y,.95,.52,.49,.095)
        plaster.box(x*.796,-5.29,.29,2.56,.30,.60)
        stone.box(x*.796,-5.29,.29,2.56,.37,.13)
        tile.box(x*.796,-5.29,.86,2.57,.39,.12)
    stone.box(0,5.92,.185,13.68,.16,.113)
    plaster.box(0,5.76,.29,13.18,.24,.57)
    tile.box(0,5.76,.84,13.28,.39,.10)
    for x in (-3.03,0,3.03):
        # Leave millimetres for Meshopt position rounding at the sign clearance.
        stone.box(x,-5.626,.035,2.62,.34,.11)
        stone.box(x,-5.59,.145,2.62,.26,.145)

    # A hollow bronze basin with three feet and rising cloud handles.
    x, y = 0, -3.10
    stone.box(x,y,.29,.84,.79,.125)
    bronze.lathe(x,y,[(.67,.25),(.72,.36),(.85,.44),(.99,.42),(1.04,.47),
                      (1.10,.47),(1.10,.395),(1.02,.386),(.84,.32),(.74,.22)],24,.035)
    for angle in (math.pi/2,7*math.pi/6,11*math.pi/6):
        dx, dy = math.cos(angle), math.sin(angle)
        bronze.sweep([(dx*r,y+dy*r,z) for r,z in [(.32,.80),(.27,.67),(.28,.55),(.36,.42)]],
                     [.088,.076,.063,.054],9)
    for sign in (-1,1):
        bronze.sweep([(sign*r,y,z) for r,z in [(.38,.87),(.54,.93),(.60,1.07),
                     (.56,1.20),(.46,1.19),(.43,1.08)]],.047,8)
    for i in range(9):
        bx, by = (i%3-1)*.075, y+(i//3-1)*.075
        bronze.sweep([(bx,by,.80),(bx*1.7,by-.022,1.14+(i%4)*.034)],.009,5)


def ridge_ornaments(meshes, cy, half_x, half_y, eave, ridge, ridge_x, lift, scale):
    plaster, green, gilt = (meshes[name] for name in ("Lime plaster","Celadon ceramic","Aged gilt"))
    for sx in (-1,1):
        for sy in (-1,1):
            corner = eave+lift
            outline = [(-.48,-.24,-.10),(-.24,-.12,-.03),(-.04,-.025,.02),
                       (.15,.095,.11),(.24,.145,.24),(.25,.15,.39),(.18,.105,.55),(.08,.055,.61)]
            horn = [(sx*(half_x+a*scale),cy+sy*(half_y+b*scale),corner+c*scale)
                    for a,b,c in outline]
            plaster.sweep(horn,[scale*r for r in (.13,.14,.145,.126,.101,.070,.042,.014)],9)
            green.sweep([(x,y,z+.09*scale) for x,y,z in horn[1:]],
                        [scale*r for r in (.05,.059,.054,.047,.037,.022,.010)],7)
        scroll = [(1.26,.12),(1.08,.24),(.98,.43),(1.02,.59),(1.19,.65),
                  (1.32,.58),(1.34,.47),(1.26,.42),(1.18,.48)]
        for tip in (-1,1):
            points = [(sx*(ridge_x-.79*scale+(a-1.05)*scale),cy+tip*.052*scale,ridge+b*scale)
                      for a,b in scroll]
            plaster.sweep(points,[scale*r for r in (.13,.12,.104,.09,.077,.066,.053,.044,.021)],8)
            green.sweep([(x,y,z+.06*scale) for x,y,z in points[1:]],.026*scale,6)
    center = ridge+.47*scale
    plaster.lathe(0,cy,[(ridge+.12*scale,.25*scale),(ridge+.28*scale,.15*scale),
                       (ridge+.37*scale,.095*scale)],14)
    plaster.sweep([(0,cy,center),(0,cy,center+.23*scale)],.17*scale,12)
    center += .11*scale
    for side in (-1,1):
        y = cy+side*.128*scale
        for i in range(8):
            a = i*math.tau/8
            dx, dz = math.cos(a)*scale, math.sin(a)*scale
            gilt.sweep([(.085*dx,y,center+.085*dz),(.21*dx,y,center+.21*dz),
                        (.263*dx,cy,center+.263*dz)], [.040*scale,.043*scale,.013*scale],7)
        green.sweep([(0,y,center),(0,y+side*.04*scale,center)],.098*scale,12)


def gate(meshes):
    stone, plaster, wood, tile, green = (meshes[name] for name in
        ("Bluestone","Lime plaster","Ironwood","Mossy fired clay","Patinated gate iron"))
    y = -5.24
    for x in (-4.37,-1.62,1.62,4.37):
        top = 4.05 if abs(x) < 2 else 3.14
        stone.box(x,y,.29,.66,.67,.155)
        stone.box(x,y,.445,.55,.60,.14)
        plaster.box(x,y,.585,.46,.48,top-.585)
        TEMPLE["cartouche"](stone,x,y-.248,1.82,.355,2.05,.028)
        TEMPLE["cartouche"](plaster,x,y-.268,1.82,.279,1.93,.021)
        for i, character in enumerate("南香亭"):
            for stroke in INSCRIPTIONS[character]:
                wood.sweep([(x+(u-.5)*.215,y-.284,2.24-i*.33+(.5-v)*.215)
                            for u,v in stroke],.009,5)
        for z,w,h in [(top-.14,.55,.12),(top-.02,.62,.09),(top+.07,.44,.11)]:
            stone.box(x,y,z,w,w,h)
        TEMPLE["lotus"](plaster,x,y,top+.18)

    for x,radius,spring,rise in [(0,1.375,2.46,.95),(-3.0,1.13,1.97,.60),(3.0,1.13,1.97,.60)]:
        opening = TEMPLE["arch"](plaster,x,y,.29,spring,radius,rise,.43)
        for face in (-1,1):
            outer_y = y+face*.222
            stone.sweep([(a,outer_y,c+.028) for a,_,c in opening],.059,8)
            for sign in (-1,1):
                stone.box(x+sign*(radius+.035),outer_y,.29,.103,.057,spring-.27)
        if x:
            tile.box(x,y,2.83,2.66,.62,.125)
            for index in range(-6,7):
                spread = index*.163
                top = spring+rise*math.sqrt(1-(spread/radius)**2)-.045
                green.box(x+spread,y,.31,.044,.064,top-.31)
                dx = x+spread
                green.sweep([(dx-.047,y-.048,1.29),(dx,y-.060,1.42),(dx+.047,y-.048,1.29),
                             (dx,y-.060,1.16),(dx-.047,y-.048,1.29)],.014,5)
            for z in (.46,1.03,1.57):
                green.box(x,y,z,2.22,.083,.062)

    y_roof = -4.94
    wood.box(0,-5.16,3.61,2.84,.51,.63)
    name_board(meshes,-5.44,3.79,1.94,.36)
    TEMPLE["roof"](meshes,0,y_roof,1.71,.65,4.23,5.27,.98,.17,False)
    ridge_ornaments(meshes,y_roof,1.71,.65,4.23,5.27,.98,.17,.41)


def hall(meshes):
    stone, plaster, wood, red, gilt, amber = (meshes[name] for name in
        ("Bluestone","Lime plaster","Ironwood","Vermilion lacquer","Aged gilt","Sanctuary amber"))
    stone.box(0,2.40,.29,12.20,5.74,.545)
    stone.box(0,2.40,.835,12.39,5.90,.115)
    for x in (-6.107,6.107):
        plaster.box(x,2.40,.45,.029,5.73,.107)
    plaster.box(0,-.482,.45,12.20,.029,.107)
    for index in range(3):
        stone.box(0,-1.06+index*.19,.29+index*.195,5.98,1.54-index*.38,.195 if index<2 else .27)
    for x in (-3.22,3.22):
        stone.box(x,-1.07,.29,.46,1.56,.18)
        stone.prism([(x,y,z) for y,z in [(-1.83,.47),(-.27,.47),(-.27,1.05),
                      (-.69,.93),(-1.30,.64),(-1.72,.55)]],.266,axis=0)
        stone.sweep([(x,-1.77,.56),(x,-1.46,.61),(x,-1.14,.76),(x,-.68,.95),(x,-.27,1.05)],
                    [.115,.144,.13,.12,.105],9)
        TEMPLE["cloud"](plaster,x-.105,-1.861,.47,.21,.15,.012)

    for x in (-5.70,-3.42,-1.14,1.14,3.42,5.70):
        for y in (-.28,.89):
            stone.box(x,y,.95,.53,.53,.105)
            stone.lathe(x,y,[(1.055,.258),(1.11,.261),(1.135,.202),
                             (1.175,.192),(1.216,.209),(1.25,.21)],16,.045)
            red.lathe(x,y,[(1.25,.18),(1.51,.177),(3.69,.145),(4.21,.164)],20)
            wood.box(x,y,4.12,.46,.44,.16)
            for tier in range(3):
                z = 4.28+tier*.105
                wood.box(x,y,z,.59+tier*.24,.47+tier*.08,.11)
                if y < 0:
                    TEMPLE["cloud"](gilt,x-.22-tier*.12,y-.243-tier*.04,z+.024,.44+tier*.24,.11,.012)
            wood.box(x,.33,4.45,.17,1.72,.18)
    for y in (-.28,.89,5.19):
        wood.box(0,y,4.09,11.85,.24,.18)
        red.box(0,y,4.56,12.04,.23,.15)
    for x in (-4.56,-2.28,0,2.28,4.56):
        TEMPLE["doors"](meshes,x,.89,2.10,x==0)
        red.box(x,.89,3.72,2.13,.14,.20)
        for index in range(3):
            TEMPLE["cloud"](gilt,x-.94+index*.65,.806,3.74,.58,.20,.016)
        TEMPLE["lantern"](meshes,x,-.91,3.21)
        # Backlit amber openings are recessed behind the ironwood lattice.
        for offset in (-.64,.64):
            amber.box(x+offset,2.00,2.83,.30,.065,.58)
    name_board(meshes,-.48,3.94,1.91,.43)

    for sign in (-1,1):
        x = sign*5.94
        TEMPLE["window_wall"](meshes,x,3.06,2.64,2.18,1.56,.43,(sign,0))
        stone.box(x,3.06,.95,.275,4.36,.15)
        plaster.box(x,3.06,4.2,.25,4.36,.30)
        for y in (.89,5.19):
            plaster.box(x,y,1.05,.31,.22,3.43)
        wood.box(x,2.51,4.46,.24,5.52,.21)
    for x in (-3.96,0,3.96):
        TEMPLE["window_wall"](meshes,x,5.25,2.64,1.98,1.56,.40,(0,1))
        stone.box(x,5.25,.95,3.96,.28,.15)
        plaster.box(x,5.25,4.20,3.96,.27,.30)
    for x in (-5.92,-1.98,1.98,5.92):
        plaster.box(x,5.25,.95,.20,.31,3.47)
    wood.box(0,3.78,1.02,11.42,.18,3.33)
    red.box(0,3.24,1.03,2.01,.77,.75)
    gilt.box(0,3.24,1.78,2.15,.83,.082)
    for x in (-.68,0,.68):
        gilt.lathe(x,3.13,[(1.86,.10),(1.94,.062),(2.02,.074)],12)
        amber.lathe(x,3.13,[(2.02,.047),(2.16,.035),(2.22,.008)],10)

    roof = (1.52,6.89,4.10,4.74,7.34,3.99,.50)
    TEMPLE["roof"](meshes,0,*roof,False)
    ridge_ornaments(meshes,*roof,1)


def render_sheet(scene, camera, folder):
    bpy.ops.mesh.primitive_plane_add(size=200, location=(0,0,-.014))
    ground = bpy.context.object
    ground.data.materials.append(TEMPLE["material"]("Inspection backdrop",(.11,.122,.128),.94)[0])
    width, height = scene.render.resolution_x, scene.render.resolution_y
    grid = np.empty((2*height,2*width,4),dtype=np.float32)
    for index, view in enumerate(VIEWS):
        TEMPLE["view"](camera,*view)
        scene.render.filepath = str(folder/f"view-{index}.png")
        bpy.ops.render.render(write_still=True)
        frame = bpy.data.images.load(scene.render.filepath)
        pixels = np.empty((height,width,4),dtype=np.float32)
        frame.pixels.foreach_get(pixels.ravel())
        row, column = (1-index//2)*height, (index%2)*width
        grid[row:row+height,column:column+width] = pixels
        bpy.data.images.remove(frame)
    grid[height-2:height+2,:,:3] = .055
    grid[:,width-2:width+2,:3] = .055
    sheet = bpy.data.images.new("Inspection sheet",width=2*width,height=2*height,alpha=False)
    sheet.pixels.foreach_set(grid.ravel())
    sheet.filepath_raw = str(DESIGN/"dinh_nam_huong_preview.png")
    sheet.file_format = "PNG"
    sheet.save()
    bpy.data.images.remove(sheet)
    mesh = ground.data
    bpy.data.objects.remove(ground,do_unlink=True)
    bpy.data.meshes.remove(mesh)
    TEMPLE["view"](camera,*VIEWS[0])
    scene.render.filepath = "//dinh_nam_huong_render.png"


def verify_glb():
    raw = GLB.read_bytes()
    magic, version, length, size, chunk = struct.unpack_from("<4sIII4s",raw)
    assert (magic,version,length,chunk) == (b"glTF",2,len(raw),b"JSON")
    gltf = json.loads(raw[20:20+size])
    primitives = [p for mesh in gltf["meshes"] for p in mesh["primitives"]]
    accessors = gltf["accessors"]
    counts = [accessors[p["indices"]]["count"] for p in primitives]
    triangles = sum(counts)//3
    assert all(p.get("mode",4) == 4 and count%3 == 0 for p,count in zip(primitives,counts))
    assert len(primitives) == len(gltf["meshes"]) <= 15 and triangles <= 100_000
    assert all(not ({"matrix","translation","rotation","scale"} & node.keys()) for node in gltf["nodes"])
    positions = [accessors[p["attributes"]["POSITION"]] for p in primitives]
    low = np.min([p["min"] for p in positions],axis=0)
    high = np.max([p["max"] for p in positions],axis=0)
    assert np.allclose(low[1:], [0,-6], atol=.001)
    assert -7.25 <= low[0] <= -7 and 7 <= high[0] <= 7.25
    assert 7.4 <= high[1] <= 8.2 and 5.75 <= high[2] <= 5.798
    extensions = set(gltf["extensionsUsed"])
    assert {"EXT_meshopt_compression","EXT_texture_webp"} <= extensions
    assert "KHR_draco_mesh_compression" not in extensions
    assert gltf["images"] and all(image["mimeType"] == "image/webp" for image in gltf["images"])
    assert sum("emissiveFactor" in mat for mat in gltf["materials"]) == 2
    assert all("camera" not in node and "mesh" in node for node in gltf["nodes"])
    print(f"{len(raw):,} bytes | {triangles:,} triangles | {len(primitives)} meshes/draws | "
          f"{len(gltf['images'])} WebP images | Y-up bounds {low.tolist()} to {high.tolist()}",flush=True)


def main():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    DESIGN.mkdir(parents=True,exist_ok=True)
    GLB.parent.mkdir(parents=True,exist_ok=True)
    with TemporaryDirectory(prefix="dinh-nam-huong-") as temp:
        folder = Path(temp)
        mats = TEMPLE["materials"](folder)
        plaster = mats["Lime plaster"]
        albedo = next(node for node in plaster.node_tree.nodes
                      if node.type == "TEX_IMAGE" and node.image.name.endswith(" base"))
        old = albedo.image
        width, height = old.size
        pixels = np.empty((height,width,4),dtype=np.float32)
        old.pixels.foreach_get(pixels.ravel())
        plaster_rgb = pixels[:,:,:3]*np.array([1.10,.99,.83])
        albedo.image = TEMPLE["packed_image"]("Ochre lime plaster",plaster_rgb,True,folder)
        mats["Patinated gate iron"] = TEMPLE["material"]("Patinated gate iron",(.067,.158,.123),.61,.48)[0]
        meshes = {name: TEMPLE["Mesh"]() for name in mats}
        courtyard(meshes)
        gate(meshes)
        hall(meshes)
        collection = bpy.data.collections.new("Đình Nam Hương")
        scene.collection.children.link(collection)
        scales = {"Bát Tràng paving": .80, "Mossy fired clay": .29, "Ironwood": .59,
                  "Vermilion lacquer": .64, "Bluestone": .57, "Lime plaster": .34}
        for name, mesh in meshes.items():
            mesh.finish(mats[name],collection,scales.get(name,1))
        bpy.ops.export_scene.gltf(
            filepath=str(GLB),use_selection=True,export_format="GLB",export_yup=True,
            export_texcoords=True,export_normals=True,export_materials="EXPORT",
            export_image_format="WEBP",export_image_quality=78,
            export_meshopt_compression_enable=True,export_meshopt_extension="EXT_meshopt_compression",
            export_draco_mesh_compression_enable=False,
        )
        verify_glb()
        camera = TEMPLE["rig"](scene)
        bpy.data.lights["SkyFill"].color = (.89,.93,1)
        bpy.data.lights["SkyFill"].energy = .72
        render_sheet(scene,camera,folder)
        bpy.data.orphans_purge(do_recursive=True)
        assert all(image.packed_file and image.packed_file.size for image in bpy.data.images
                   if image.source == "FILE")
        bpy.context.preferences.filepaths.save_version = 0
        bpy.ops.wm.save_as_mainfile(filepath=str(DESIGN/"dinh_nam_huong.blend"))


if __name__ == "__main__":
    main()
