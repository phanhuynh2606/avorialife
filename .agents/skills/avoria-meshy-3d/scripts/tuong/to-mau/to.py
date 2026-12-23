import sys,io,numpy as np
sys.path.insert(0,"to-mau"); import glbimg
from PIL import Image,ImageFilter
k=sys.argv[1]; z=np.load(f"to-mau/{k}.npz"); P,T,uv,px=z["P"],z["T"],z["uv"],z["px"].astype(np.float32); s=np.load(f"to-mau/{k}_seg.npy"); G=P[T].mean(1)
R={ # bộ phận: (tối, giữa, sáng)
"da":((112,96,80),(200,184,158),(246,234,210)),"bode":((96,86,78),(168,156,140),(218,206,186)),
"ngoc":((18,74,70),(58,150,134),(158,222,196)),"ngocnhat":((70,120,108),(150,196,176),(214,236,218)),
"vang":((112,62,14),(224,164,56),(255,230,142)),"vangdam":((84,58,26),(178,132,58),(240,204,120)),"mo":((110,48,16),(214,122,44),(250,186,100)),
"do":((96,20,20),(182,52,44),(226,110,90)),"rang":((190,170,130),(246,238,214),(255,252,240)),"mui":((116,48,38),(196,104,84),(236,160,134)),"den":((12,10,10),(36,28,26),(80,66,58)),
"mai":((22,66,52),(66,136,104),(162,208,164)),"vien":((118,96,54),(206,184,124),(246,234,188)),"rua":((74,94,72),(142,164,126),(206,218,178)),
"trau":((44,32,30),(106,82,72),(178,148,126)),"mom":((92,68,60),(178,146,128),(224,198,178)),"sung":((112,84,58),(218,194,152),(252,240,210)),
"ao":((74,40,26),(138,86,58),(194,142,106)),"quan":((32,48,82),(72,102,148),(146,174,206)),"daNguoi":((120,58,40),(232,172,130),(252,214,180)),"toc":((22,16,16),(52,38,34),(98,76,64)),
"non":((130,88,38),(226,190,112),(252,232,172)),"sao":((92,92,30),(196,184,84),(238,230,150)),"co":((34,84,26),(96,164,52),(178,216,96))}
C={
"nghe-da":{"ngoc":[4,5,11,12,14,17,18,23,24,25,26,27,29,30,31,32,33,34,36,37,38,42,43,46,50,51,65,73,74,80,85,87,93],"vang":[6,13,39,40,54,55],"mui":[10],"do":[35,52],"rang":[47,48],"den":[63,64],"da":[0,1,2,3,7,8,15,16,19,28],"ngocnhat":[9,20,21,22,41,44,45,49,67,68],"bode":[53,56,57,58,59,60,61,62,66,69,71,72,75,76,77,78,79,82,89,90,97,130,133]},
"rua-doi-hac":{"vang":[0,1,2,3,19,23,24,26,28,29,35,49,63],"vangdam":[10,12,16,30,31,37,39],"den":[45,47,50,51],"mai":[13,20,21,22,25,32,33],"vien":[14,15,18,40,41,42,43,44,46,48],"rua":[4,5,6,7,8,9,11,17,27,34,36,38,54,59,61]},
"trau-da":{"trau":[0,10,17,18,38],"toc":[8,14],"mom":[9],"sung":[12,13],"den":[45],"ao":[1,15,19,41],"quan":[2],"daNguoi":[3,6,7,16,20,21,23,29,36],"non":[11],"do":[22,43],"sao":[4],"bode":[5],"co":[24,25,26,27,28,30,31,32,33,34,35,39]}}[k]
names=list(R); mat=np.full(len(T),-1)
for n,ids in C.items(): mat[np.isin(s,ids)]=names.index(n)
u=mat<0; mat[u]=mat[~u][[int(np.argmin(((G[~u]-g)**2).sum(1))) for g in G[u]]]
# toạ độ 3D và bộ phận cho từng điểm ảnh
H=px.shape[0]; pos=np.zeros((H,H,3),np.float32); ma=np.full((H,H),-1); sg=np.zeros((H,H),int); nz=np.zeros((H,H),np.float32)
A,B,Cc=(P[T[:,i]] for i in range(3)); N=np.cross(B-A,Cc-A); N/=np.linalg.norm(N,axis=1,keepdims=True)+1e-12
for f in range(len(T)):
    x=uv[f,:,0]*H-.5; y=(1-uv[f,:,1])*H-.5; x0,x1,y0,y1=int(max(x.min()-2,0)),int(min(x.max()+3,H-1)),int(max(y.min()-2,0)),int(min(y.max()+3,H-1)); den=(y[1]-y[2])*(x[0]-x[2])+(x[2]-x[1])*(y[0]-y[2])
    if abs(den)<1e-6: continue
    yy,xx=np.mgrid[y0:y1+1,x0:x1+1]; a=((y[1]-y[2])*(xx-x[2])+(x[2]-x[1])*(yy-y[2]))/den; b=((y[2]-y[0])*(xx-x[2])+(x[0]-x[2])*(yy-y[2]))/den; g=1-a-b; m=(a>=-.01)&(b>=-.01)&(g>=-.01)
    q=a[...,None]*P[T[f,0]]+b[...,None]*P[T[f,1]]+g[...,None]*P[T[f,2]]; sl=(slice(y0,y1+1),slice(x0,x1+1)); pos[sl][m]=q[m]; ma[sl][m]=mat[f]; sg[sl][m]=s[f]; nz[sl][m]=N[f,2]
bl=np.asarray(Image.fromarray(px.astype(np.uint8)).filter(ImageFilter.GaussianBlur(5))).astype(np.float32); X,Y,Z=pos[...,0],pos[...,1],pos[...,2]; I=names.index
if k=="nghe-da":
    m=sg==4; curl=((np.abs(X)-.125)**2+(Z-.115)**2<.062**2)|(Y>-.2)|((np.abs(X)>.095)&(Z<.12)); ma[m&~curl]=I("vang"); ma[(sg==0)&(Z<-.279)]=I("bode"); ma[(ma==I("do"))&(np.abs(X)>.078)]=I("da")
if k=="rua-doi-hac":
    warm=bl[...,0]-bl[...,2]>26; m=(ma>=0)&np.isin(ma,[I("vang"),I("vangdam"),I("mai")])&(Z<-.135)&(Z>-.32); ma[m]=np.where(warm[m]&(Z[m]>-.212),I("vang"),I("mai")); ma[(sg==0)&(Y<-.1)&(Z>.3)]=I("mo")
if k=="trau-da": ma[(sg==5)&(nz>.7)]=I("co")
L=px@np.array([.3,.59,.11],np.float32); out=px.copy(); r,g,b=(bl[...,i] for i in range(3))
moss=np.clip((np.minimum(g-b,g-r+22)-24)/20,0,1); 
if k=="rua-doi-hac": moss[np.isin(ma,[I("vang"),I("vangdam"),I("mo")])]=0
for i,n in enumerate(names):
    m=ma==i
    if m.sum()<20: continue
    ok=m&(moss<.2); v=L[ok if ok.sum()>50 and n!="bode" else m]; p=np.percentile(v,[1.5,50,98.5]); p[1]=max(p[1],p[0]+1); p[2]=max(p[2],p[1]+1)
    for c in range(3): out[...,c][m]=np.interp(L[m],[p[0]*.35,*p],[R[n][0][c]*(.9 if n=="bode" else .45),*(R[n][q][c] for q in range(3))])
gm=np.stack([np.interp(L,[40,110,170],[R["co"][q][c] for q in range(3)]) for c in range(3)],-1); mm=(moss*.85*(~np.isin(ma,[I("co")])))[...,None]; out=out*(1-mm)+gm*mm
# lấp viền ngoài mảnh UV để thu nhỏ không bị lem nền
ok=ma>=0
for _ in range(24):
    for ax,d in ((0,1),(0,-1),(1,1),(1,-1)):
        o2=np.roll(ok,d,ax); n=o2&~ok; out[n]=np.roll(out,d,ax)[n]; ok|=n
bio=io.BytesIO(); Image.fromarray(np.clip(out,0,255).astype(np.uint8)).save(bio,"PNG"); src=f"meshy-goc-backup/{k}.glb"
mt=glbimg.images(src)[0][1]
def ed(j): j["images"][0]["mimeType"]="image/png"
glbimg.replace(src,f"to-mau/{k}.glb",{0:bio.getvalue()},ed); print(k,mt)
