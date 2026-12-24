import sys
from pathlib import Path
sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).parent))
from furnishings import *

wine, teal, apricot, lilac = "963c42", "34736d", "efac56", "936287"
cloth = [wine, teal, apricot, lilac, "d87768", "85a3ac", "dfae9a", "709164"]


def bolt(x,y,z,r,c):
    pot(x,y,z,[(-.238,r*.91),(-.198,r),(.185,r),(.22,.967*r)],c,16,(pi/2,0,0))
    pot(x,y,z+.221,[(0,.34*r),(.007,.32*r)],oak,12,(pi/2,0,0))
    pipe([(x+r*(.31+.017*k)*cos(.44*k),y+r*(.31+.017*k)*sin(.44*k),z+.222)
          for k in range(40)],.005,blush,5)


def fabrics():
    shelving(4.46,"a06740")
    for x in [-.746,.746]:
        box(x,1.812,0,.074,2.016,.729,oak,.016)
    for k,y in enumerate([.794,1.483,2.168]):
        for i in range(3):
            x=(i-1)*1.441
            if (k+i)%2:
                for j in range(5):
                    u=x+rand(-.035,.035)
                    soft(u,y+.056+j*.113,.068,1.195,.111,.538,cloth[(j+2*k+i)%8])
                    for side in [-1,1]:
                        rod(u+side*.426,y+.056+j*.113,.333,.022,.084,.013,brass)
            else:
                for j in range(4):
                    bolt(x+(j-1.5)*.297,y+.147,.103,.145,cloth[(i+k+j)%8])
    export("bolts")


def details():
    for k,y in enumerate([.794,1.483,2.168]):
        for i in range(3):
            x=(i-1)*1.441
            if not (k+i)%2:
                for j in range(3):
                    bolt(x+(j-1)*.298,y+.412,.073,.147,cloth[(i+k+4+j)%8])
            else:
                for j in range(4):
                    bud(x+(j-1.5)*.164,y+.279,.341,.042,cream)
    export("fabric_detail")


def fitting():
    mirror(0,-.159,1.028,.169,1.918)
    for s in [-1,1]:
        x=s*.994
        box(x,.988,-.11,.112,1.789,.128,oak,.028)
        pot(x,1.849,-.099,[(0,.084),(.08,.117),(.166,.04),(.236,.066)],brass,16)
        soft(x,.081,0,.24,.171,.617,oak)
        for j in range(7):
            ball(x,.381+j*.181,-.04,.027,brass,n=8)
    for j in range(15):
        a=pi*j/14
        ball(.948*cos(a),1.918+.948*sin(a),-.091,.033,brass,n=7)
    soft(0,.168,0,2.124,.16,.459,oak)
    rod(0,.191,.231,2.024,.024,.011,brass)
    export("fitting")


def counter():
    # Leave the middle and right clear for TailorDecor's sewing machine and folded cloth.
    desk("9c5935","c17b41")
    for i in range(4):
        x=-.939+i*.151
        pot(x,1.151,-.067,[(0,.057),(.212,.057)],ivory,10)
        pot(x,1.151,-.067,[(.018,.071),(.191,.071)],cloth[i],16)
        for j in range(4):
            rim(x,1.203+j*.033,-.067,.071,.004,blush,12)
    for s in [-1,1]:
        rim(-.849,1.163,.227+s*.046,.042,.009,brass,13)
        pipe([(-.814,1.166,.227+s*.047),(-.703,1.167,.227),(-.526,1.168,.227-s*.036)],.011,steel)
    for k in range(23):
        x=-.219+.024*k
        depth=sin(k*.84)
        row=[(x,1.152,-.061),(x,1.182+.014*depth,.539),(x,1.129,.668+.018*depth),
             (x,.562+.041*cos(.31*k),.684+.042*depth)]
        if k:
            add(prev+row,[(0,1,5,4),(1,2,6,5),(2,3,7,6)],"d07768" if k not in (2,21) else apricot)
        prev=row
    export("tailor_desk")


fabrics()
details()
fitting()
counter()
bpy.ops.wm.save_as_mainfile(filepath=str(out/"tailor_room.blend"))
