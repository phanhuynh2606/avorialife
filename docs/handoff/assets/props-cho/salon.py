import sys
from pathlib import Path
sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).parent))
from furnishings import *


def bottle(x,y,z,h,c,pump):
    r=h*.204
    pot(x,y,z,[(0,r*.89),(.04*h,r),(.67*h,r),(.74*h,.93*r),(.8*h,.49*r),
               (.86*h,.47*r)],c,12)
    pot(x,y,z,[(.232*h,1.009*r),(.551*h,1.009*r)],ivory,12)
    pot(x,y,z,[(.84*h,.55*r),(.972*h,.55*r)],brass,10)
    if pump:
        pipe([(x,y+.9*h,z),(x,y+1.13*h,z),(x+r,y+1.13*h,z)],.011,steel,6)


def towel(x,y,z,c):
    pot(x,y,z,[(-.195,.124),(-.166,.142),(.16,.142),(.197,.13)],c,12,(pi/2,0,0))
    pipe([(x+.003*i*cos(i*.4),y+.003*i*sin(i*.4),z+.198) for i in range(38)],.008,ivory,5)


def chair():
    # Customer faces the mirror, the wide upholstered back faces the aisle.
    pot(0,0,.468,[(.01,.412),(.052,.425),(.084,.39),(.122,.164),(.154,.129),
                   (.278,.123),(.304,.089),(.506,.089)],steel)
    rim(0,.083,.468,.393,.012,brass)
    pipe([(-.11,.129,.495),(-.22,.114,.694),(-.22,.124,.82)],.022,steel)
    soft(-.22,.122,.838,.172,.041,.101,dark)
    soft(0,.536,.429,1.011,.239,.872,plum)
    soft(0,.677,.414,.974,.203,.823,rose)
    soft(0,1.021,.801,1.028,.864,.239,rose,.126)
    soft(0,1.037,.917,.864,.663,.072,"da9497",.126)
    pipe([(-.405,.82,.93),(-.408,1.262,.982),(-.368,1.339,.99),
          (.368,1.339,.99),(.408,1.262,.982),(.405,.82,.93)],.009,blush)
    for s in [-1,1]:
        x=s*.539
        pipe([(s*.351,.469,.542),(x,.487,.531),(x,.939,.601),(x,.945,.194),(x,.57,.192),
              (s*.403,.521,.18)],.033,steel)
        soft(x,.973,.427,.159,.128,.716,rose)
        soft(x,1.029,.427,.128,.033,.627,blush)
        ball(s*.492,.572,.479,.039,brass,n=8)
    pipe([(-.335,.483,.126),(-.335,.256,-.184),(.335,.256,-.184),(.335,.483,.126)],.026,steel)
    soft(0,.279,-.124,.701,.045,.209,dark)
    # Vanity and arch frame.
    for s in [-1,1]:
        box(s*.727,.434,-.782,.103,.856,.518,honey,.023)
    box(0,.793,-.789,1.846,.252,.552,honey,.036)
    box(0,.942,-.79,1.917,.078,.64,ivory,.026)
    for s in [-1,1]:
        box(s*.429,.797,-.498,.802,.199,.048,rose,.015)
        ball(s*.429,.801,-.454,.036,brass,n=8)
    mirror(0,-1.018,.793,.914,2.333)
    for i in range(9):
        a=pi*i/8
        ball(.741*cos(a),2.333+.741*sin(a),-.906,.064,"fffad3",n=8)
    for side in [-1,1]:
        for i in range(4):
            ball(side*.746,1.193+i*.298,-.907,.062,"fffad3",n=8)
    pipe([(-.812,2.49,-.997),(-.847,3.165,-.997),(-.75,3.156,-.997),(-.419,2.926,-.997)],.018,sage)
    for i in range(9):
        leaves(-.811+.035*sin(i),3.156-i*.079,-.979,.161,5)
    export("vanity")


def tools():
    for i,c in enumerate([rose,sea,ivory]):
        bottle(-.686+i*.139,.983,-.713,.278-.041*i,c,i!=1)
    pot(.674,.983,-.681,[(0,.067),(.184,.091)],brass,12)
    for i in range(3):
        x=.601+i*.071
        pipe([(.667,1.068,-.691),(x,1.346,-.691)],.012,plum)
        ball(x,1.34,-.691,.034,dark,1.91,1,n=8)
    for s in [-1,1]:
        rim(s*.047,.991,-.588,.038,.008,steel,12)
        pipe([(s*.045,.991,-.607),(-s*.046,.991,-.801)],.008,steel)
    rod(.305,.999,-.709,.257,.032,.027,plum)
    for i in range(14):
        rod(.21+i*.014,1,-.664,.007,.016,.082,plum)
    bouquet(-.363,.983,-.671,.111)
    export("tools")


def wash():
    pot(0,.012,-.715,[(0,.354),(.096,.358),(.236,.241),(.763,.25),(.96,.389)],ivory,22)
    # Basin with a dipped front lip and a recessed drain.
    rows=[]
    for r,h in [(.249,.798),(.461,.886),(.571,1.12),(.581,1.293),(.544,1.316),
                (.479,1.257),(.411,1.063),(.232,.957),(.067,.941)]:
        rows.append([(r*cos(a),h-.142*max(0,sin(a))**14 if h>1.11 else h,
                      -.729+.868*r*sin(a)) for a in [tau*i/32 for i in range(32)]])
    skin(rows,ivory)
    pot(0,.94,-.729,[(0,.064),(.016,.064)],steel,14)
    pipe([(-.346,1.269,-1.027),(-.349,1.498,-1.021),(-.281,1.553,-.973),
          (-.161,1.546,-.877),(-.116,1.459,-.804)],.025,steel)
    ball(-.113,1.45,-.801,.062,steel,.53,1)
    pipe([(.278,1.272,-1.031),(.29,1.474,-1.04),(.364,1.527,-.956),
          (.461,1.456,-.801),(.43,1.381,-.681)],.017,steel)
    soft(.432,1.363,-.662,.096,.111,.179,steel,-.44)
    soft(0,.323,.388,1.004,.508,1.17,plum)
    soft(0,.627,.436,1.116,.271,1.156,rose)
    soft(0,.91,.008,1.101,.267,.986,rose,.621)
    for j in range(3):
        pipe([(-.466,.856+j*.085,.298-j*.11),(0,.896+j*.085,.33-j*.11),
              (.466,.856+j*.085,.298-j*.11)],.008,blush)
    soft(0,1.238,-.281,.431,.086,.224,dark,.318)
    soft(0,.435,1.061,1.042,.191,.478,"da9190",.756)
    for s in [-1,1]:
        soft(.593*s,.661,.502,.203,.563,1.031,rose)
        soft(.592*s,.903,.483,.214,.149,1.021,blush)
        pipe([(.674*s,.744,.071),(.687*s,.811,.376),(.687*s,.801,.929)],.009,plum)
    export("wash")


def linen():
    shelving(4.5,honey)
    for j,y in enumerate([.791,1.479,2.165]):
        for i in range(6):
            towel(-1.83+.321*i,y+.148,.085,[ivory,blush,"f0bf85"][j])
        for i in range(5):
            towel(-1.67+.321*i,y+.409,.047,ivory)
        for i in range(8):
            bottle(.255+.236*i,y,.111,rand(.323,.475),[blush,ivory,sage,rose][(i+j)%4],i%2==1)
    export("linen")


panels()
sofa()
garden_window()
lantern()
desk(rose,honey)
towel(1.232,1.298,.11,blush)
towel(.918,1.298,.109,ivory)
export("reception")
chair()
tools()
wash()
linen()
bpy.ops.wm.save_as_mainfile(filepath=str(out/"salon_room.blend"))
