import bpy,sys,math,mathutils
a=sys.argv[sys.argv.index("--")+1:]; V=mathutils.Vector
for f in a[1:]:
    bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene
    bpy.ops.import_scene.gltf(filepath=f); src=[o for o in sc.objects if o.type=="MESH"]
    P=[o.matrix_world@v.co for o in src for v in o.data.vertices]
    w=bpy.data.worlds.new("w"); sc.world=w; w.use_nodes=True; b=next(n for n in w.node_tree.nodes if n.type=="BACKGROUND"); b.inputs[0].default_value=(1,.98,.94,1); b.inputs[1].default_value=.8
    l=bpy.data.lights.new("s","SUN"); l.energy=2.5; lo=bpy.data.objects.new("s",l); lo.rotation_euler=(.7,.1,.2); sc.collection.objects.link(lo)
    c=bpy.data.cameras.new("c"); c.type="ORTHO"; co=bpy.data.objects.new("c",c); sc.collection.objects.link(co); sc.camera=co
    d=V((-.65,-1,.5)).normalized(); q=(-d).to_track_quat("-Z","Y"); co.rotation_euler=q.to_euler()
    X=[q.inverted()@p for p in P]; lo2=[min(p[i] for p in X) for i in (0,1)]; hi=[max(p[i] for p in X) for i in (0,1)]
    c.ortho_scale=max(hi[0]-lo2[0],hi[1]-lo2[1])*1.12; co.location=q@V(((lo2[0]+hi[0])/2,(lo2[1]+hi[1])/2,8))
    for e in ("BLENDER_EEVEE","BLENDER_EEVEE_NEXT"):
        try: sc.render.engine=e; break
        except TypeError: pass
    sc.render.film_transparent=True; sc.render.resolution_x=sc.render.resolution_y=512; sc.view_settings.view_transform="Standard"
    sc.render.filepath=a[0]+"/"+f.replace("\\","/").split("/")[-1][:-4]+".png"; bpy.ops.render.render(write_still=True)
