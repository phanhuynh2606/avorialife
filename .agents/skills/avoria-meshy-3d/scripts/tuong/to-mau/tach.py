import bpy,sys,numpy as np
a=sys.argv[sys.argv.index("--")+1:]
for k in a:
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=f"meshy/{k}.glb")
    o=next(o for o in bpy.context.scene.objects if o.type=="MESH"); m=o.data; m.calc_loop_triangles()
    P=np.array([o.matrix_world@v.co for v in m.vertices]); T=np.array([t.vertices for t in m.loop_triangles]); L=np.array([t.loops for t in m.loop_triangles])
    uv=np.array([d.uv for d in m.uv_layers[0].data]); 
    _,w=np.unique(np.round(P,5),axis=0,return_inverse=True); w=w.ravel(); par=list(range(w.max()+1))
    def f(x):
        while par[x]!=x: par[x]=par[par[x]]; x=par[x]
        return x
    for t in w[T]:
        r=f(t[0]); par[f(t[1])]=r; par[f(t[2])]=r
    c=np.array([f(x) for x in w[T[:,0]]]); u,ci,n=np.unique(c,return_inverse=True,return_counts=True); order=np.argsort(-n); rank=np.empty_like(order); rank[order]=range(len(order)); ci=rank[ci.ravel()]
    img=next(i for i in bpy.data.images if i.size[0]>0); W,H=img.size; px=np.array(img.pixels[:],dtype=np.float32).reshape(H,W,4)[::-1,:,:3]
    np.savez_compressed(f"to-mau/{k}.npz",P=P,T=T,uv=uv[L],c=ci,px=(px*255).round().astype(np.uint8))
    print("KQ",k,img.size[:],P.min(0).round(2),P.max(0).round(2),len(n)); 
    for i in range(min(len(n),45)):
        q=P[T[ci==i].ravel()]; print("KQ ",i,int((ci==i).sum()),q.min(0).round(2),q.max(0).round(2))
