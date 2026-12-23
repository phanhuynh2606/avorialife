import bpy,sys,math,mathutils
a=sys.argv[sys.argv.index("--")+1:]
for f in a[1:]:
    bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene
    bpy.ops.import_scene.gltf(filepath=f); src=[o for o in sc.objects if o.type=="MESH"]
    lo=min((o.matrix_world@mathutils.Vector(c)).z for o in src for c in o.bound_box); hi=max((o.matrix_world@mathutils.Vector(c)).z for o in src for c in o.bound_box)
    size=max(hi-lo,max(max(o.dimensions) for o in src))
    roots=[o for o in sc.objects if not o.parent]; e=bpy.data.objects.new("e",None); sc.collection.objects.link(e)
    for o in roots:o.parent=e
    w=bpy.data.worlds.new("w"); sc.world=w; w.use_nodes=True; b=next(n for n in w.node_tree.nodes if n.type=="BACKGROUND"); b.inputs[0].default_value=(1,.98,.94,1); b.inputs[1].default_value=.8
    l=bpy.data.lights.new("s","SUN"); l.energy=2.5; l.angle=.2; lo_=bpy.data.objects.new("s",l); lo_.rotation_euler=(.7,.2,.6); sc.collection.objects.link(lo_)
    c=bpy.data.cameras.new("c"); c.type="ORTHO"; c.ortho_scale=size*1.35; co=bpy.data.objects.new("c",c); sc.collection.objects.link(co); sc.camera=co
    v=mathutils.Vector((0,-5,1.8)); co.location=v+mathutils.Vector((0,0,(lo+hi)/2)); co.rotation_euler=(-v).to_track_quat("-Z","Y").to_euler()
    sc.render.engine="CYCLES"; sc.cycles.samples=16; sc.cycles.use_denoising=True; sc.render.resolution_x=sc.render.resolution_y=420; sc.view_settings.view_transform="Standard"
    k=f.replace("\\","/").split("/")[-1][:-4]
    for i in range(4):
        e.rotation_euler=(0,0,math.radians(-90*i)); sc.render.filepath=f"{a[0]}/{k}_{i}.png"; bpy.ops.render.render(write_still=True)
