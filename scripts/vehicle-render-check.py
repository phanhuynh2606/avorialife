# Render ảnh nhìn ngang các GLB xe với bánh wheel_* xoay 45° để kiểm bánh tách đúng (không lệch, không mất mảnh).
# Chạy: blender -b --python scripts/vehicle-render-check.py -- <thư mục ảnh> <xe1.glb> [xe2.glb …]
import bpy, sys, os, math
from mathutils import Vector
out=sys.argv[sys.argv.index("--")+1]; files=sys.argv[sys.argv.index("--")+2:]
for f in files:
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=f)
    sc=bpy.context.scene
    ws=[o for o in sc.objects if o.name.startswith("wheel")]
    for w in ws: w.rotation_mode='XYZ'; w.rotation_euler.x+=math.radians(45)
    ps=[o.matrix_world@Vector(c) for o in sc.objects if o.type=='MESH' for c in o.bound_box]
    mn=Vector(map(min,*[p.to_tuple() for p in ps]));mx=Vector(map(max,*[p.to_tuple() for p in ps]));ce=(mn+mx)/2
    cam=bpy.data.objects.new("cam",bpy.data.cameras.new("cam"));sc.collection.objects.link(cam);sc.camera=cam
    cam.data.type='ORTHO';cam.data.ortho_scale=max(mx.y-mn.y,mx.z-mn.z)*1.15
    cam.location=(ce.x+8,ce.y,ce.z);cam.rotation_euler=(math.radians(90),0,math.radians(90))
    sc.render.engine='BLENDER_WORKBENCH';sc.display.shading.light='STUDIO';sc.display.shading.color_type='TEXTURE'
    sc.render.resolution_x=480;sc.render.resolution_y=300;sc.render.filepath=os.path.join(out,os.path.basename(f)[:-4]+".png")
    bpy.ops.render.render(write_still=True)
