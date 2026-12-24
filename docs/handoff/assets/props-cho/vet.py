import sys
from pathlib import Path
sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).parent))
from furnishings import *

aqua, pine = "83bcb0", "418475"


def paw(x,y,z,r,c):
    ball(x,y,z,r,c,.76,.161,n=9)
    for i in range(4):
        a=pi*(i+.29)/3.58
        ball(x+1.24*r*cos(a),y+1.19*r*sin(a),z,.36*r,c,1.14,.43,n=7)


def reception():
    desk("e3b97d",honey)
    pot(.996,1.147,-.041,[(0,.053),(.311,.027),(.46,.064)],brass,12)
    ball(.996,1.626,-.041,.183,"fff4c6",n=16)
    soft(.6,1.172,.196,.438,.057,.294,aqua)
    box(.6,1.204,.196,.379,.013,.238,ivory,.004)
    ball(0,.54,.657,.329,pine,.99,.132,n=22)
    paw(0,.491,.706,.124,ivory)
    export("vet_desk")


def exam():
    soft(0,.127,0,2.061,.239,1.148,aqua)
    box(0,.549,0,1.58,.763,1.052,ivory,.058)
    for i in [-1,1]:
        box(.379*i,.566,.531,.732,.639,.041,"add4c4",.021)
        pipe([(.165*i,.731,.553),(.165*i,.731,.603),(.165*i,.414,.603),(.165*i,.414,.553)],.014,steel)
        for x in [-.825,.825]:
            ball(x,.079,.458*i,.077,steel,n=10)
    box(0,.966,0,2.737,.153,1.462,ivory,.061)
    soft(0,1.106,0,2.614,.166,1.349,aqua)
    soft(.663,1.223,-.178,.91,.123,.69,ivory)
    for j in range(3):
        rod(.933,1.251-j*.014,.162,.216,.009,.009,pine)
    # Articulated examination lamp with a reflector and LED ring.
    pipe([(-1.142,.98,-.564),(-1.142,2.136,-.564),(-.768,2.686,-.361),
          (-.014,2.947,-.006),(.132,2.683,.046)],.047,pine)
    for x,y,z in [(-1.142,2.136,-.564),(-.768,2.686,-.361),(-.014,2.947,-.006)]:
        ball(x,y,z,.094,steel,n=12)
        ball(x,y,z+.074,.049,pine,n=9)
    pot(.126,2.533,.046,[(-.057,.364),(.029,.362),(.122,.29),(.19,.111)],ivory,24,(-.36,0,.209))
    pipe([(.126+.36*cos(a),2.496+.072*cos(a)+.123*sin(a),.067+.335*sin(a)) for a in [j*tau/24 for j in range(25)]],.012,steel)
    for i in range(8):
        a=i*tau/8
        ball(.126+.25*cos(a),2.476+.048*cos(a)+.092*sin(a),.073+.221*sin(a),.074,"fffbd9",.54,n=8)
    export("exam")


def cabinet():
    shelving(4.57,"b6d4bd")
    # Clinic supplies behind cupboard doors, no retail labels or price tags.
    for x in [-1.55,0,1.55]:
        box(x,1.788,-.251,1.39,1.927,.086,"b7d8d0",.039)
        for y in [.869,2.734]:
            box(x,y,.414,1.437,.066,.065,ivory,.014)
        for s in [-1,1]:
            box(x+.69*s,1.791,.414,.069,1.864,.059,ivory,.014)
        for j,y in enumerate([.798,1.488,2.174]):
            for k in range(4):
                u=x+(k-1.5)*.304
                h=rand(.268,.452)
                if j==0:
                    # Resealable feed pouches and folded clinic towels.
                    if x<0:
                        for i in range(3):
                            soft(u,y+.059+i*.124,.067,.295,.124,.43,[aqua,ivory,sage][i])
                    else:
                        c=random.choice(["f5cb84","9bc6aa","e4a588"])
                        skin([[(u+dx*w,y+t,.091+dz*d) for dx,dz in [(-1,-1),(1,-1),(1,1),(-1,1)]]
                              for w,t,d in [(.111,0,.103),(.139,.069,.121),(.123,.329,.091),
                                            (.141,.423,.009)]],c)
                        rod(u,y+.418,.091,.287,.033,.033,ivory)
                        paw(u,y+.181,.21,.046,pine)
                else:
                    c=random.choice(["f6ebcd","83b7a7","eda685","8bb8cf"])
                    pot(u,y,.075,[(0,.089),(.024,.106),(h*.68,.106),(h*.81,.059),(h*.96,.058)],c,12)
                    pot(u,y,.075,[(.072,.107),(.171,.107)],ivory,12)
                    pot(u,y,.075,[(h*.91,.065),(h,.065)],pine,10)
                    rod(u,y+.125,.185,.062,.018,.006,rose)
                    rod(u,y+.125,.186,.018,.062,.006,rose)
    export("cabinet")


def yard():
    # Match the pets' original standing plane at 0.29 m.
    box(0,.134,0,8.767,.268,4.775,honey,.102)
    box(0,.263,0,8.706,.054,4.728,"a1bd77",.023)
    for side in [-1,1]:
        for x in [-3.74,-1.26,1.26,3.74]:
            ball(x,.293,side*1.42,.431,"b2ca86",.008,.648,n=12)
    for x in [-4.219,4.219]:
        for y in [.479,.797]:
            rod(x,y,-.038,.086,.086,4.483,ivory)
    for y in [.479,.797]:
        rod(0,y,-2.242,8.519,.084,.101,ivory)
    posts=[(.332*i,-2.249) for i in range(-12,13)]
    for s in [-1,1]:
        posts.extend([(s*4.219,-2.244+.337*j) for j in range(14)])
    for x,z in posts:
        box(x,.628,z,.183,.699,.134,ivory,.049)
        ball(x,.961,z,.091,ivory,.92,.719,n=6)
    for x in [-4.177,4.177]:
        for z in [-2.242,2.17]:
            box(x,.689,z,.218,.878,.218,"f2cd91",.036)
            ball(x,1.156,z,.145,ivory,n=9)
    for i,x in enumerate([-2.851,2.827]):
        z=-1.313
        c=[aqua,"e29370"][i]
        pot(x,.301,z,[(0,.601),(.064,.692),(.228,.703),(.312,.628),(.313,.551),
                      (.138,.458),(.106,.322)],c,24,depth=.792)
        ball(x,.427,z,.509,ivory,.192,.824,n=16)
        paw(x,.447,z+.548,.054,ivory)
    for x in [-3.91,3.91]:
        pot(x,.297,-1.73,[(0,.168),(.45,.257),(.52,.25)],ivory,14)
        for k in range(3):
            leaves(x,.769+.108*k,-1.73,.375,9)
    export("play_yard")


def toys():
    for x,z,c in [(-3.13,.91,"e58364"),(2.244,1.4,"66aba1"),(.756,-1.45,"edbd51")]:
        ball(x,.487,z,.196,c,n=14)
        rim(x,.487,z,.196,.014,ivory,18)
        pipe([(x+.196*cos(i*tau/16),.487+.196*sin(i*tau/16),z) for i in range(17)],.012,ivory)
    for x,z in [(-1.73,1.098),(3.282,-.506)]:
        pipe([(x-.243,.363,z-.102),(x+.243,.363,z+.102)],.061,ivory)
        for s in [-1,1]:
            for k in [-1,1]:
                ball(x+.248*s,.373,z+.092*s+.067*k,.083,ivory,n=8)
    for x in [-3.782,3.771]:
        pot(x,.299,.054,[(0,.254),(.123,.213),(.141,.182),(.119,.147),(.051,.113)],aqua,16)
        ball(x,.41,.054,.157,"8fcad9",.119,n=10)
    export("toys")


reception()
exam()
cabinet()
yard()
toys()
bpy.ops.wm.save_as_mainfile(filepath=str(out/"vet_room.blend"))
