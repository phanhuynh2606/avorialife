# blender: xem.py -- <glb> <out_prefix> : 4 hướng ortho, 1 đơn vị = 800px, tâm gốc
import bpy,sys,math,mathutils
a=sys.argv[sys.argv.index("--")+1:]; V=mathutils.Vector
for f,out in zip(a[::2],a[1::2]):
    bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene; bpy.ops.import_scene.gltf(filepath=f)
    w=bpy.data.worlds.new("w"); sc.world=w; w.use_nodes=True; b=next(n for n in w.node_tree.nodes if n.type=="BACKGROUND"); b.inputs[0].default_value=(1,.98,.94,1); b.inputs[1].default_value=.75
    c=bpy.data.cameras.new("c"); c.type="ORTHO"; c.ortho_scale=1.0; co=bpy.data.objects.new("c",c); sc.collection.objects.link(co); sc.camera=co
    l=bpy.data.lights.new("s","SUN"); l.energy=2.2; lo=bpy.data.objects.new("s",l); lo.parent=co; lo.rotation_euler=(-.6,.5,0); sc.collection.objects.link(lo)
    for e in ("BLENDER_EEVEE","BLENDER_EEVEE_NEXT"):
        try: sc.render.engine=e; break
        except TypeError: pass
    sc.render.resolution_x=sc.render.resolution_y=800; sc.view_settings.view_transform="Standard"; sc.render.image_settings.file_format="PNG"
    for n,d in (("truoc",(0,-3,0)),("trai",(-3,0,0)),("sau",(0,3,0)),("phai",(3,0,0))):
        co.location=V(d); co.rotation_euler=(-V(d)).to_track_quat("-Z","Y").to_euler(); sc.render.filepath=out+"_"+n+".png"; bpy.ops.render.render(write_still=True)
