# Render thô .glb (painter's algorithm, màu lấy từ texture tại tâm mặt) để xem ngoại hình NPC.
import sys, numpy as np, trimesh
from PIL import Image, ImageDraw
def render(path, out, yaw=0.0):
    sc=trimesh.load(path, force='scene'); tris=[]
    for name,g in sc.geometry.items():
        T=sc.graph.get(name)[0] if name in sc.graph.nodes else np.eye(4)
        for node in sc.graph.nodes_geometry:
            T,gn=sc.graph[node]
            if gn!=name: continue
            m=g.copy(); m.apply_transform(T)
            v=m.vertices; f=m.faces; vis=m.visual
            if hasattr(vis,'uv') and vis.uv is not None and getattr(vis.material,'baseColorTexture',None) is not None:
                tex=np.asarray(vis.material.baseColorTexture.convert('RGB')); h,w=tex.shape[:2]
                uv=vis.uv[f].mean(1); uv=uv%1.0
                col=tex[((1-uv[:,1])*(h-1)).astype(int),(uv[:,0]*(w-1)).astype(int)]
            else:
                c=getattr(vis.material,'baseColorFactor',None) if hasattr(vis,'material') else None
                try: c=vis.face_colors[:,:3]; col=c
                except Exception: col=np.tile(np.array(c[:3] if c is not None else [180,180,180]),(len(f),1))
            tris.append((v[f],col))
    V=np.concatenate([t[0] for t in tris]); C=np.concatenate([t[1] for t in tris])
    cy,sy=np.cos(yaw),np.sin(yaw); R=np.array([[cy,0,sy],[0,1,0],[-sy,0,cy]]); V=V@R.T
    lo,hi=V.reshape(-1,3).min(0),V.reshape(-1,3).max(0)
    # khung ngực trở lên: 45% chiều cao phía trên
    top=hi[1]; bot=top-(hi[1]-lo[1])*0.42; cx=(lo[0]+hi[0])/2; span=(top-bot)
    S=800/span; img=Image.new('RGB',(800,800),(40,40,40)); d=ImageDraw.Draw(img)
    n=np.cross(V[:,1]-V[:,0],V[:,2]-V[:,0]); n/= (np.linalg.norm(n,axis=1,keepdims=True)+1e-9)
    shade=np.clip(0.45+0.55*(n@np.array([0.3,0.5,0.8])),0.3,1.0)
    order=np.argsort(V[:,:,2].mean(1))
    for i in order:
        if n[i,2]<0: continue
        p=[((x-cx)*S+400,(top-y)*S) for x,y,_ in V[i]]
        d.polygon(p,fill=tuple(int(c*shade[i]) for c in C[i][:3]))
    img.save(out)
for code in sys.argv[1:]:
    render(f'apps/web/public/models/npcs/{code}.glb', f'design/icon-redesign/ref_{code}.png')
