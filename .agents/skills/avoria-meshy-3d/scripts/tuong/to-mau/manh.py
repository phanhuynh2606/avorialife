import sys,numpy as np
from PIL import Image,ImageDraw
k,th=sys.argv[1],float(sys.argv[2]); z=np.load(f"to-mau/{k}.npz"); P,T=z["P"],z["T"]
_,w=np.unique(np.round(P,5),axis=0,return_inverse=True); w=w.ravel(); W=w[T]
A,B,C=(P[T[:,i]] for i in range(3)); N=np.cross(B-A,C-A); N/=np.linalg.norm(N,axis=1,keepdims=True)+1e-12; G=(A+B+C)/3
E={}
for f,t in enumerate(W):
    for i in range(3): E.setdefault(tuple(sorted((t[i],t[(i+1)%3]))),[]).append(f)
par=list(range(len(T)))
def r(x):
    while par[x]!=x: par[x]=par[par[x]]; x=par[x]
    return x
for e,fs in E.items():
    if len(fs)==2:
        a,b=fs; conc=np.dot(N[a],G[b]-G[a])>0; ang=np.degrees(np.arccos(np.clip(np.dot(N[a],N[b]),-1,1)))
        if not(conc and ang>th): par[r(a)]=r(b)
c=np.array([r(i) for i in range(len(T))]); _,ci,n=np.unique(c,return_inverse=True,return_counts=True); o=np.argsort(-n); rk=np.empty_like(o); rk[o]=range(len(o)); s=rk[ci.ravel()]
np.save(f"to-mau/{k}_seg.npy",s); print(k,len(n),sorted(n)[::-1][:25])
rng=np.random.default_rng(3); col=rng.integers(70,245,(len(n),3)); S=800
out=Image.new("RGB",(1600,1600))
for vi,(ax,sg,d,ds) in enumerate(((0,1,1,-1),(1,-1,0,-1),(0,-1,1,1),(1,1,0,1))):
    X=400+sg*P[:,ax]*800; Y=400-P[:,2]*800; D=P[:,d]*ds; zb=np.full((S,S),-9.); idb=np.full((S,S),-1)
    for f,t in enumerate(T):
        x,y,q=X[t],Y[t],D[t]; x0,x1,y0,y1=int(max(x.min(),0)),int(min(x.max()+1,S-1)),int(max(y.min(),0)),int(min(y.max()+1,S-1))
        if N[f][d]*ds<=0: continue
        yy,xx=np.mgrid[y0:y1+1,x0:x1+1]; den=(y[1]-y[2])*(x[0]-x[2])+(x[2]-x[1])*(y[0]-y[2])
        if abs(den)<1e-9: continue
        a=((y[1]-y[2])*(xx-x[2])+(x[2]-x[1])*(yy-y[2]))/den; b=((y[2]-y[0])*(xx-x[2])+(x[0]-x[2])*(yy-y[2]))/den; g=1-a-b
        dd=a*q[0]+b*q[1]+g*q[2]; m=(a>=-.001)&(b>=-.001)&(g>=-.001)&(dd>zb[y0:y1+1,x0:x1+1]); zb[y0:y1+1,x0:x1+1][m]=dd[m]; idb[y0:y1+1,x0:x1+1][m]=s[f]
    im=np.full((S,S,3),235,np.uint8); m=idb>=0; im[m]=col[idb[m]]; im=Image.fromarray(im); dr=ImageDraw.Draw(im)
    for i in np.unique(idb[m]):
        ys,xs=np.where(idb==i)
        if len(ys)>250: j=np.argmin((ys-np.median(ys))**2+(xs-np.median(xs))**2); dr.text((xs[j]-6,ys[j]-6),str(i),fill=(0,0,0),font_size=16)
    out.paste(im,(vi%2*800,vi//2*800))
out.save(f"to-mau/{k}_seg.jpg",quality=88)
