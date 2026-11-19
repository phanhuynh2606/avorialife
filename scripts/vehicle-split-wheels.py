# Tách bánh xe khỏi mesh Meshy liền khối (Blender CLI), đưa đầu xe về +Z glTF, bánh chạm đất.
# Chạy: blender --background --python scripts/vehicle-split-wheels.py -- in.glb out.glb 0
# rồi: npx @gltf-transform/cli optimize out.glb apps/web/public/models/vehicles/<xe>.glb --compress meshopt --texture-compress webp --texture-size 1024 --simplify false --join false --flatten false
# WHEELS = tâm (x,z Blender), bán kính lốp, |y| lốp, |y| nan, (dự phòng) — đang là số đo của moto_classic; xe khác phải đo lại.
import bpy, bmesh, sys, math
from mathutils import Vector, Matrix
a=sys.argv[sys.argv.index('--')+1:]
src,out,YW=a[0],a[1],float(a[2])
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
body=[o for o in bpy.context.scene.objects if o.type=='MESH'][0]
bpy.ops.object.select_all(action='DESELECT')
bpy.context.view_layer.objects.active=body; body.select_set(True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
# tâm, bán kính lốp ngoài, bề rộng lốp |y|, bề rộng vùng nan |y|
WHEELS={'wheel_front':(-0.6743,-0.3372,0.291,0.08,0.05,0.055),'wheel_rear':(0.5618,-0.335,0.292,0.11,0.06,0.065)}
img=[n.image for n in body.active_material.node_tree.nodes if n.type=='TEX_IMAGE' and n.image and 'metallic' not in n.image.name and 'normal' not in n.image.name][0]
IW,IH=img.size; PX=img.pixels[:]
def luma(uv):
    x=min(IW-1,max(0,int(uv.x%1*IW))); y=min(IH-1,max(0,int(uv.y%1*IH))); i=(y*IW+x)*4
    return 0.3*PX[i]+0.59*PX[i+1]+0.11*PX[i+2]
def split(name,cx,cz,R,TY,SY,MY):
    bpy.ops.object.mode_set(mode='EDIT')
    bm=bmesh.from_edit_mesh(body.data); uvl=bm.loops.layers.uv.active
    dead=[]
    for f in bm.faces:
        c=f.calc_center_median(); rc=math.hypot(c.x-cx,c.z-cz); ay=abs(c.y)
        iny = ay <= (SY if rc < 0.18 else TY)
        # vùng lốp (ngoài vành) chỉ nhận mặt màu tối: inox phuộc/càng sau sáng màu thì để lại thân
        if iny and rc > 0.06:
            uv=sum((l[uvl].uv for l in f.loops), f.loops[0][uvl].uv*0)/len(f.loops)
            bright = luma(uv) > 0.25
            # lốp chỉ màu tối; vành/nan sáng nhưng nằm sát mặt phẳng bánh
            if (rc > 0.225 and luma(uv) > 0.15) or (bright and ay > 0.045): iny=False
        f.select = iny and rc < R
        if ay <= TY and R <= rc < R + 0.008: dead.append(f)
    bmesh.ops.delete(bm, geom=dead, context='FACES')
    bmesh.update_edit_mesh(body.data)
    bpy.ops.mesh.separate(type='SELECTED')
    bpy.ops.object.mode_set(mode='OBJECT')
    w=[o for o in bpy.context.selected_objects if o!=body][0]
    w.name=name; w.select_set(False)
    return w
ws=[split(n,*c) for n,c in WHEELS.items()]
import collections
print("FACES body",len(body.data.polygons),[ (w.name,len(w.data.polygons)) for w in ws])
# Đầu xe đang ở -X: xoay +90° quanh Z để đầu xe ra -Y Blender (= +Z glTF), nâng bánh chạm đất
rot=Matrix.Rotation(math.radians(90),4,'Z'); lift=Matrix.Translation((0,0,0.62))
for o in [body,*ws]:
    o.data.transform(lift@rot)
for w,(cx,cz,*_) in zip(ws,WHEELS.values()):
    hub=lift@rot@Vector((cx,0,cz))
    w.data.transform(Matrix.Translation(-hub)); w.location=hub
body.name='body'
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True)
for w in ws: print("HUB",w.name,tuple(round(v,3) for v in w.location))
