# Tách bánh ô tô/xe máy GLB thành node wheel_* (gốc ở tâm trục, quay quanh X) để game quay bánh theo tốc độ.
# Tự dò bánh: mảnh dạng đĩa (lốp/mâm) ở 4 góc dưới xe; xe mặt lưới rời từng mặt thì đo tay, khai trong MANUAL.
# Chạy: blender -b --python scripts/vehicle-split-car-wheels.py -- <thư mục ra> <xe1.glb> [xe2.glb …]
# In 'lệch_khi_quay' (m) mỗi bánh: ~0 là tâm đúng; rồi kiểm ảnh bằng scripts/vehicle-render-check.py.
# Xe máy Meshy liền khối (moto_classic) dùng scripts/vehicle-split-wheels.py.
import bpy, bmesh, sys, os
from mathutils import Vector
args = sys.argv[sys.argv.index("--")+1:]
out_dir, files = args[0], args[1:]

def comps_of(o):
    bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table()
    seen=set(); res=[]
    for v in bm.verts:
        if v.index in seen: continue
        st=[v]; c=[]; seen.add(v.index)
        while st:
            a=st.pop(); c.append(a)
            for e in a.link_edges:
                b=e.other_vert(a)
                if b.index not in seen: seen.add(b.index); st.append(b)
        ps=[o.matrix_world@x.co for x in c]
        mn=Vector((min(p.x for p in ps),min(p.y for p in ps),min(p.z for p in ps)))
        mx=Vector((max(p.x for p in ps),max(p.y for p in ps),max(p.z for p in ps)))
        res.append((mn,mx))
    bm.free(); return res

for f in files:
    name=os.path.basename(f)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=f)
    meshes=[o for o in bpy.context.scene.objects if o.type=='MESH']
    # gộp mọi lưới thành 1 (giữ vật liệu theo slot), áp transform
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes: o.select_set(True)
    bpy.context.view_layer.objects.active=meshes[0]
    bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if len(meshes)>1: bpy.ops.object.join()
    body=bpy.context.view_layer.objects.active
    for o in list(bpy.context.scene.objects):
        if o!=body and o.type!='MESH': bpy.data.objects.remove(o)
    ps=[v.co for v in body.data.vertices]
    zmin=min(p.z for p in ps); H=max(p.z for p in ps)-zmin
    # mảnh dạng đĩa/lốp: tròn nhìn ngang (dài y ≈ cao z), mỏng theo x, nằm nửa dưới, xa tâm dọc xe
    discs=[]
    for mn,mx in comps_of(body):
        s=mx-mn; c=(mn+mx)/2
        if s.y>0.18 and abs(s.y-s.z)<0.1 and s.x<0.4 and c.z-zmin<0.55*H and abs(c.y)>0.5:
            discs.append((mn,mx))
    W=max(p.x for p in ps)-min(p.x for p in ps)
    bike = W < 1.3
    # chỉ giữ đĩa có tâm thấp hơn 0,6 m trên đáy (đèn pha/ốp hông cao hơn) và không quá to
    discs=[(mn,mx) for mn,mx in discs if ((mn+mx)/2).z-zmin<0.6 and (mx-mn).z<1.3]
    groups={}
    for mn,mx in discs:
        c=(mn+mx)/2
        k=(0 if bike else (1 if c.x>0 else -1), 1 if c.y>0 else -1)
        groups.setdefault(k,[]).append((mn,mx))
    print("##",name,"wheels",len(groups),"bike" if bike else "")
    wheels=[]
    for (sx,sy),ds in sorted(groups.items()):
        cs=[(a+b)/2 for a,b in ds]
        # tâm neo = đĩa có nhiều đĩa khác cùng trục nhất (lốp + mâm + nắp chụp)
        near=lambda c:sum(abs(c.y-d.y)<0.08 and abs(c.z-d.z)<0.08 for d in cs)
        anc=max(cs,key=near); cy,cz=anc.y,anc.z
        # bỏ đĩa lệch tâm trục quá 8 cm (không cùng bánh)
        ds=[d for d,c in zip(ds,cs) if abs(c.y-cy)<0.08 and abs(c.z-cz)<0.08]
        cs=[(a+b)/2 for a,b in ds]
        cy,cz=sum(c.y for c in cs)/len(cs),sum(c.z for c in cs)/len(cs)
        R=cz-zmin
        x0=min(a.x for a,b in ds)-0.03; x1=max(b.x for a,b in ds)+0.03
        if not bike:
            if sx>0: x1+=0.06
            else: x0-=0.06
        else:
            x0,x1=-0.25,0.25
        c=Vector(((x0+x1)/2,cy,cz))
        # Blender -Y xuất thành glTF +Z, tức đầu xe trong game.
        nm="wheel_"+("f" if sy<0 else "r")+("" if bike else ("_l" if sx>0 else "_r"))
        wheels.append((nm,c,R,x0,x1))
    # xe mặt lưới rời từng mặt (không có mảnh bánh riêng): thông số đo tay từ đĩa mâm
    MANUAL={"car_hatchback.glb":(( -1.24,0.31),(1.37,0.31),0.32,0.66,0.90),
            "jeep.glb":((-1.72,-0.50),(0.85,-0.50),0.46,0.74,1.14)}
    if name in MANUAL:
        (fy,fz),(ry,rz),R,xa,xb=MANUAL[name]; wheels=[]
        for axle,(cy,cz) in (("f",(fy,fz)),("r",(ry,rz))):
            for sx in (1,-1):
                x0,x1=(xa,xb) if sx>0 else (-xb,-xa)
                wheels.append(("wheel_"+axle+("_l" if sx>0 else "_r"),Vector(((x0+x1)/2,cy,cz)),R,x0,x1))
    for nm,c,R,x0,x1 in wheels:
        bpy.ops.object.select_all(action='DESELECT'); body.select_set(True); bpy.context.view_layer.objects.active=body
        bpy.ops.object.mode_set(mode='EDIT'); bm=bmesh.from_edit_mesh(body.data)
        n=0
        for fc in bm.faces:
            ok=all(x0<=v.co.x<=x1 and (v.co.y-c.y)**2+(v.co.z-c.z)**2<=(R*1.03)**2 for v in fc.verts)
            fc.select=ok; n+=ok
        bmesh.update_edit_mesh(body.data)
        if n: bpy.ops.mesh.separate(type='SELECTED')
        bpy.ops.object.mode_set(mode='OBJECT')
        if not n: print("   ",nm,"KHÔNG có mặt nào"); continue
        w=[o for o in bpy.context.selected_objects if o!=body][0]
        w.name=nm; w.data.name=nm
        # dời gốc về tâm trục
        bpy.context.scene.cursor.location=c
        bpy.ops.object.select_all(action='DESELECT'); w.select_set(True); bpy.context.view_layer.objects.active=w
        bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
        # thử quay 90° quanh X: lệch tâm thì khung y/z đổi
        vs=[v.co for v in w.data.vertices]
        def box(rot):
            ys=[(v.y*0 + (v.y if not rot else -v.z)) for v in vs]; zs=[(v.z if not rot else v.y) for v in vs]
            return (min(ys),max(ys),min(zs),max(zs))
        b0,b1=box(False),box(True)
        drift=max(abs(a-b) for a,b in zip(b0,b1))
        print("   %-10s faces=%4d c=(%.2f,%.2f,%.2f) R=%.2f x=[%.2f,%.2f] lệch_khi_quay=%.3f"%(nm,n,c.x,c.y,c.z,R,x0,x1,drift))
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(filepath=os.path.join(out_dir,name), export_format='GLB', use_selection=False,
        export_draco_mesh_compression_enable=True, export_yup=True)
