"""Run each room script in Blender 5.3 with -- <temporary output folder>."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "props-nghe"))
from workshop import *

rose, blush, plum = "cf868e", "f4c5b6", "995569"
oak, honey, brass = "9d603d", "d99b61", "e0af5c"
ivory, sage, sea = "fff3dc", "89ac86", "467768"


def export(name):
    finish(name)
    obj = bpy.context.collection.objects[-1]
    obj.data.materials[0].use_backface_culling = False
    count = sum(len(face.vertices)-2 for face in obj.data.polygons)
    print("ASSET", name, count)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(out / (name+".glb")), use_selection=True,
                              export_format="GLB", export_vertex_color="MATERIAL")


def rod(x,y,z,w,h,d,c):
    # Small trim without bevel subdivisions.
    points = [(i*w/2,j*h/2,k*d/2) for i in (-1,1) for j in (-1,1) for k in (-1,1)]
    add(points, [(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)], c, pos=(x,y,z))


def bud(x,y,z,r,c):
    for i in range(6):
        a = i*tau/6
        add([(0,0,0),(.62*r,.36*r,.24*r),(r,0,.36*r),(.62*r,-.36*r,.24*r)],
            [(0,1,2,3)], c,(0,0,a),(x,y,z))
    ball(x,y,z+.32*r,r*.28,gold,n=6)


def leaves(x,y,z,r,n=12):
    for i in range(n):
        a=i*2.4
        h=rand(.19,1.27)*r
        l=rand(.53,1.17)*r
        add([(0,0,0),(.46*l,h*.73,-r*.19),(.54*l,h,0),(.46*l,h*.73,r*.19),
             (l,h*.43,0),(.81*l,h*.74,-r*.151),(.81*l,h*.74,r*.151)],
            [(0,1,2),(0,2,3),(1,5,4,2),(2,4,6,3)],
            random.choice(["55834a","87ab51","739645","aec75d"]),(0,a,0),(x,y,z))


def bouquet(x,y,z,r):
    pot(x,y,z,[(0,.61*r),(.08*r,.82*r),(.74*r,r),(1.17*r,.57*r),
               (1.36*r,.55*r),(1.42*r,.66*r)],ivory,16)
    for h,radius in [(.23,.89),(1.17,.58)]:
        rim(x,y+h*r,z,radius*r,r*.047,sea,14)
    leaves(x,y+1.27*r,z,r*1.32)
    for i in range(6):
        a=i*2.4
        u,v=x+.87*r*cos(a),y+r*rand(2.05,3.04)
        pipe([(x,y+1.33*r,z),(u,v,z+.26*r)],.009,sage,5)
        bud(u,v,z+.29*r,.48*r,random.choice(["f58b83","ffe3c1","ec7480"]))


def soft(x,y,z,w,h,d,c,angle=0,roll=0):
    # A continuous rounded pad, with gently crowned faces.
    def shape(u):
        return (1 if u>=0 else -1)*abs(u)**.41
    rows = []
    for v in [-1.565,-1.36,-.84,0,.84,1.36,1.565]:
        rows.append([(.5*w*shape(cos(v)*cos(a)),.5*h*shape(sin(v)),.5*d*shape(cos(v)*sin(a)))
                     for a in [tau*j/20 for j in range(20)]])
    skin(rows,c,(angle,0,roll),(x,y,z))


def mirror(x,z,r,base,top):
    for offset,ratio,c in [(0,1,oak),(.033,.957,brass),(.058,.903,ivory),(.079,.858,"abc8cd")]:
        radius=r*ratio
        path=[(-radius,base+(1-ratio)*r),(radius,base+(1-ratio)*r)]
        path.extend([(radius*cos(j*pi/24),top+radius*sin(j*pi/24)) for j in range(25)])
        n=len(path)
        pts=[(x+u,v,z+offset+t) for t in [-.042,0] for u,v in path]
        faces=[list(range(n))[::-1],list(range(n,2*n))]
        faces.extend([(i,(i+1)%n,n+(i+1)%n,n+i) for i in range(n)])
        add(pts,faces,c)
    for dx,width in [(-.19,.064),(-.05,.028)]:
        rod_pts=[(x+dx+u,base+.27+v,z+.083) for u,v in
                 [(-.19,0),(-.19+width,0),(.28+width,top-base+.016),(.28,top-base+.016)]]
        add(rod_pts,[(0,1,2,3)],"deefec")


def sofa():
    for side in (-1,1):
        for z in (-.36,.36):
            pot(side*1.42,0,z,[(0,.057),(.25,.088)],oak,10)
        soft(side*1.535,.56,0,.335,.729,1.107,"ba7867")
        soft(side*1.536,.905,0,.312,.09,.862,"eeb59c")
    soft(0,.319,0,3.26,.316,1.068,"b77361")
    soft(0,.799,-.369,3.26,.996,.391,"c87b71",-.087)
    for i in [-1,0,1]:
        x=i*.911
        soft(x,.543,.093,.913,.277,.871,"e8a893")
        soft(x,.984,-.254,.922,.706,.312,"db9482",-.172)
        pipe([(x-.394,.558,.519),(x,.556,.533),(x+.394,.558,.519)],.009,blush)
        for dx in [-.188,.188]:
            ball(x+dx,1.033,-.089,.024,blush,d=.43,n=7)
    for s in [-1,1]:
        x=1.103*s
        soft(x,.951,.142,.535,.56,.245,ivory,-.26,-s*.24)
        bud(x,.963,.285,.137,rose)
    export("sofa")


def lantern():
    pipe([(0,0,0),(0,-.484,0)],.014,oak)
    pot(0,-.474,0,[(-.065,.117),(.018,.077),(.081,.041)],brass,14)
    pot(0,-.91,0,[(0,.448),(.06,.447),(.231,.387),(.373,.255),(.423,.087)],"ffd486",28)
    for i in range(26):
        a=tau*i/26
        pipe([(r*cos(a),h,r*sin(a)) for h,r in [(-.91,.46),(-.837,.456),(-.678,.397),
              (-.539,.27),(-.48,.083)]],.009,honey,5)
    for y,r in [(-.905,.46),(-.856,.457),(-.745,.425),(-.605,.338)]:
        rim(0,y,0,r,.011,oak,24)
    ball(0,-.894,0,.388,"fff7c9",.21,n=16)
    export("lantern")


def garden_window():
    rod(0,1.982,.024,3.8,2.94,.028,"fffbd2")
    for k in range(3):
        for i in range(13):
            x=(i-6)*.282
            y=.83+.323*k+.142*sin(2*x+k)
            c=["87ae55","abc86d","d0de93"][k]
            rod(x,.545+(y-.545)/2,.084-k*.012,.283,y-.545,.015,c)
            ball(x,y,.091-k*.012,rand(.154,.227),c,rand(.64,1.49),.127,n=6)
    for side in [-1,1]:
        x=side*1.39
        pipe([(x,.59,.112),(x-.129*side,2.45,.112),(x+.28*side,3.29,.112)],[.092,.064,.017],oak)
        pipe([(x,1.82,.113),(x-.63*side,2.73,.113)],[.061,.024],oak)
        for i in range(16):
            u=(.38+i*.086)*side
            ball(u,2.98+.12*cos(i*1.3),.123,rand(.198,.268),random.choice(["b5c958","a4bc5c","dce486"]),.93,.093,n=6)
        rod(side*1.066,3.241,.104,1.56,.406,.028,"bcce63")
    for i in [-2,-1,0,1,2]:
        box(i*.928,1.998,.145,.112 if abs(i)==2 else .053,3,.106,sea,.014)
    for y in [.53,1.42,2.994,3.46]:
        box(0,y,.154,3.873,.081,.118,sea,.01)
    for i in range(16):
        rod((i-7.5)*.231,3.22,.156,.018,.442,.036,"739161")
    box(0,.496,.18,4.014,.121,.34,honey,.026)
    for side in [-1,1]:
        for i in range(11):
            leaves(side*(1.804-.114*i),3.536+.074*cos(i),.184,.232,6)
            if i<7:
                leaves(side*1.868,3.413-.137*i,.188,.151,5)
    export("garden_window")


def desk(c,edge):
    box(0,.549,0,3.56,1.087,1.16,c,.085)
    for i in range(22):
        x=(i-10.5)*.154
        rod(x,.548,.591,.143,.838,.043,c)
    for y in [.103,.988]:
        box(0,y,0,3.59,.104,1.218,edge,.041)
        rod(0,y+.049,.613,3.465,.015,.018,brass)
    for x in [-1.662,-.646,.646,1.662]:
        box(x,.543,.615,.076,.872,.068,edge,.015)
    box(0,1.089,0,3.618,.113,1.227,ivory,.04)
    bouquet(-1.32,1.15,.032,.187)


def shelving(w,c):
    box(0,1.439,-.365,w,2.76,.11,oak,.026)
    for side in [-1,1]:
        box(side*(w/2-.071),1.448,0,.117,2.82,.783,c,.023)
    for y in [.153,.738,1.427,2.112,2.828]:
        box(0,y,0,w,.099,.798,c,.023)
        rod(0,y-.009,.402,w-.03,.018,.009,brass)
    for i in range(5):
        x=(i-2)*.842
        box(x,.438,.287,.82,.482,.162,c,.028)
        box(x,.439,.372,.691,.343,.02,oak,.009)
        ball(x,.494,.41,.043,brass,n=8)
    for x in [-1.82,1.82]:
        leaves(x,2.88,0,.386)
        for i in range(5):
            leaves(x+.124*sin(i),2.89-i*.092,.41,.169,6)



def panels():
    from math import exp
    for i in range(40):
        for j in range(8):
            x,z=i*.4+.2,j*1.5+.75
            tone=random.choice(["e6bd8f","e8bb88","e1b887","e6b98a"])
            start=len(V)
            rod(x,.003,z,.394,.006,1.489,tone)
            for k in range(start,len(V)):
                u,_,v=V[k]
                light=(.91+.195*max(0,sin(v*3-u*1.68))*exp(-.225*min(u,16-u)))
                C[k]=tuple(min(1,t*light) for t in C[k])
    for side in [-1,1]:
        x=8+side*7.932
        for j in range(40):
            rod(x,.57,.15+j*.3,.109,1.132,.293,"dfb887")
        for y in [.086,1.112]:
            rod(x,y,6,.173,.124,12,honey)
        rod(x,4.014,6,.217,.27,12,oak)
    for i in range(53):
        rod(.15+i*.302,.556,.068,.297,1.112,.098,"e9bf89")
    rod(8,1.104,.079,16,.11,.153,honey)
    for i in range(6):
        rod(8,4.083,i*2.36+.133,16,.19,.169,"ac7750")
    for i in range(8):
        rod(1+i*2,4.154,6,.157,.083,12,"be9161")
    for side in [-1,1]:
        x=8+side*4.95
        rod(x,2,11.978,6.1,4.18,.031,"fff3cf")
        for i in range(22):
            u=x+(i-10.5)*.272
            rod(u,.58,11.914,.266,1.139,.067,"dea774")
            h=1.42+.47*cos(u*2)+.38*sin(u)
            rod(u,1.12+h/2,11.934,.274,h,.022,"b2cb74")
            ball(u,h+1.11,11.907,.228,"c6d57d",1.1,.16,n=6)
        for i in range(-4,5):
            rod(x+i*.745,2.28,11.831,.068,2.478,.115,sea)
        for y in [1.14,2.96,3.449]:
            rod(x,y,11.82,6.08,.083,.162,sea)
        for i in range(22):
            leaves(x-2.88+.276*i,3.601+.084*cos(i),11.816,.264,5)
        for i in range(9):
            leaves(8+side*7.746,3.815-i*.095,.361,.362,6)
    export("panels")
