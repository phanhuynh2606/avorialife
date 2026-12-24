"""Blender 5.3 -b -t 2 -P stalls.py. Coordinates in metres, aisle toward -Y."""
import bpy
from math import sin, cos, tau, exp
from random import seed, uniform as rand, choice
from pathlib import Path

out = Path(__file__).parent
wood, trim, gold = "99512d", "cf8243", "ffc869"
green, leaf, blue = "245848", "80b62c", "174696"
cream = "fff2ce"


def vertex(x, y, z, color, shade):
    if name != "hall":
        # Baked ambient shading under cloth, at joints and towards the back.
        shade *= (1-.22*max(0,min(1,(y+2.3)/2.8))) * (.67 if z<.15 else 1)
        if 2.17<z<2.66 and y> -2.31:
            shade *= .65
    points.append((x, y, z))
    colors.append([min(1, shade * (c/255)**2.2) for c in bytes.fromhex(color)] + [1])
    return len(points)-1


def strip(a, b, closed=True):
    for i in range(0 if closed else 1, len(a)):
        faces.append((a[i-1], a[i], b[i], b[i-1]))


def board(x, y, z, w, d, h, color=wood):
    r = min(.013, w/5, d/5, h/5)
    for j, (height, inset, light) in enumerate([
            (-h/2, r, .42), (r-h/2, 0, .68), (h/2-r, 0, 1), (h/2, r, 1.28)]):
        row = [vertex(x+i*(w/2-inset), y+k*(d/2-inset), z+height, color, light)
               for i,k in [(-1,-1),(1,-1),(1,1),(-1,1)]]
        if j:
            strip(prev, row)
        else:
            faces.append(row[::-1])
        prev = row
    faces.append(row)


def turn(x, y, z, radius, height, profile, n=12, lobes=0, bend=0):
    start = len(faces)
    for j, (h, r, color, shade) in enumerate(profile):
        row = []
        for i in range(n):
            a = tau*i/n
            flute = cos(a*lobes) if lobes else 0
            size = radius*r*(1+.105*flute)
            row.append(vertex(x+size*cos(a)+bend*h*h, y+size*sin(a),
                              z+h*height, color, shade*(1+.17*flute)))
        if j:
            strip(prev, row)
        else:
            faces.append(row[::-1])
        prev = row
    smooth.extend(range(start+1,len(faces)))
    faces.append(row)


def fruit(x,y,z,r,h,c,n=7,lobes=0):
    turn(x,y,z,r,h,[(0,.4,c,.35),(.32,.95,c,.72),(.68,1,c,1),
                     (.93,.63,c,1.26),(1,.21,c,.79)],n,lobes)


def spray(x,y,z,r,count,c):
    for i in range(count):
        a = tau*i/count + z
        length = r*rand(.74,1.23)
        def tip(u,v,h,light):
            return vertex(x+length*(u*cos(a)-v*sin(a)), y+length*(u*sin(a)+v*cos(a)),
                          z+h*length,c,light)
        p = tip(0,0,0,.38)
        q = tip(.49,0,.36,1.34)
        end = tip(1,0,rand(-.4,.33),.83)
        for sign in [-1,1]:
            edge = tip(.52,.27*sign,.19,.89)
            faces.extend([(p,q,edge),(q,end,edge)])


def frame(c, edging):
    for i in range(3):
        x = (i-1)*.78
        board(x,-1.26,.34,.754,1.36,.67,"734628")
        for j in range(4):
            board(x,-1.98,.08+.17*j,.734,.11,.14,choice(["b97645","be7949","b57040"]))
        for sign in [-1,1]:
            board(x+sign*.323,-2.04,.35,.077,.075,.666,trim)
    for j in range(3):
        board(0,-2.245,.06+.107*j,2.29,.283,.082,"c48952")
    for x in [-.98,-.33,.33,.98]:
        board(x,-2.36,.172,.071,.073,.34,trim)
    board(0,-2.169,.284,2.21,.456,.069,trim)
    for side in [-1,1]:
        x = side*1.16
        for y in [-2.21,2.12]:
            height = 2.67 if y<0 else 3.04
            board(x,y,height/2,.136,.14,height,green)
            for h in [.83,2.48,2.55]:
                board(x,y,h,.174,.18,.05,gold)
        board(x,0,2.67,.11,4.6,.13,wood)
        board(x,-1.19,.45,.15,2.19,.84,wood)
    for x in [-1.098,1.098]:
        for h in [.163,.372,.581]:
            board(x,-1.264,h,.077,1.544,.146,"b27646")
    for i in range(3):
        board(0,-2+i*.63,.83+i*.36,2.57,.68,.103,trim)
        for k in range(6):
            board((k-2.5)*.42,-2.32+i*.63,.813+i*.36,.417,.061,.106,"b87747")
        if i:
            board(0,-2.28+i*.63,.63+i*.36,2.44,.095,.33)
    for x in [-.798,.798]:
        turn(x,-2.177,.32,.195,.24,[(0,.67,wood,.41),(.82,1,trim,.9),(.95,1.04,gold,1),(1,.91,trim,.92)],12)
        for k in range(3):
            spray(x,-2.177,.528+k*.043,.211,5,choice([leaf,"658830"]))
    for k in range(2):
        x = (k-.5)*.58
        for h in [.411,.504,.597]:
            board(x,-2.31,h,.555,.082,.081,trim)
    for x in [-.84,.84]:
        turn(x,-.716,1.606,.161,.152,[(0,.65,wood,.6),(.83,1,trim,1),(1,1,gold,1)],9)
        for k in range(5):
            spray(x,-.716,1.753+k*.049,.221,5,choice([leaf,"638f28"]))
        for k in [-1,0,1]:
            fruit(x+k*.107,-.716+.069*sin(k),1.99,.08,.096,"ff9d84",6,3)
    for i in range(12):
        board((i-5.5)*.202,2.14,1.35,.192,.09,2.7,choice(["a56136","ae693e"]))
    for z in [1.6,2.12,2.65]:
        board(0,2.06,z,2.51,.24,.09,wood)
    for j in range(9):
        for k in range(6):
            u = k/5
            x = (j+u-4.5)*.292
            fold = sin(u*tau/2)
            row = [vertex(x,y,z+.009*fold,c,v*(.88+.13*fold)) for y,z,v in
                   [(2.3,3.34,.65),(1,3.02,.85),(-.8,2.81,.94),(-2.14,2.74,1.22),
                    (-2.36,2.68,1),(-2.39,2.56-.052*fold,.92)]]
            row.append(vertex(x,-2.395,2.54-.052*fold,edging,1.3))
            lining = [vertex(points[i][0],points[i][1],points[i][2]-.009,c,.42) for i in row[:5]]
            if k:
                strip(prev,row,False)
                strip(lining,old,False)
            old = lining
            prev = row
    for side in [-1,1]:
        for i in range(8):
            spray(1.18*side+.05*sin(i),-2.32,2.56-.085*i,.133,3,
                  choice(["62941f","a7c532","397439"]))


def vase(x,y,z,r,h,c,bowl):
    ink = blue if c == cream else "fff4be"
    neck = .99 if bowl else .48
    turn(x,y,z,r,h,[(0,.54,ink,.55),(.07,.59,ink,.9),(.1,.58,c,.85),
                     (.22,.82,c,.79),(.29,.9,ink,.86),(.32,.93,c,.92),
                     (.51,1,c,1.1),(.69,.94,c,1.12),(.72,.93,ink,1),
                     (.76,.91,c,1),(.88,neck,c,.95),(.94,neck+.07,ink,1),
                     (1,neck+.08,ink,1.3),(1,neck-.04,c,1),(.92,neck-.09,c,.52),
                     (.68,.78,c,.24)],16)
    for k in range(10):
        a = tau*k/10
        def paint(u,v):
            return vertex(x+1.005*r*cos(a+u),y+1.005*r*sin(a+u),
                          z+(.51+v)*h,ink,1)
        for i in range(5):
            b = tau*i/5
            faces.append([paint(.24*u*cos(b)-.24*v*sin(b),.163*u*sin(b)+.163*v*cos(b))
                          for u,v in [(.09,0),(.64,.26),(1,0),(.64,-.26)]])


def contact(x,y,z,r):
    # A radial occlusion gradient on the shelf, centred under each footprint.
    ring = []
    for size,shade in [(.06,.22),(.76,.39),(1,.99)]:
        row = [vertex(x+r*size*cos(tau*i/10),y+.85*r*size*sin(tau*i/10),z,
                      trim,shade) for i in range(10)]
        if ring:
            strip(row,ring)
        else:
            faces.append(row)
        ring = row


def lotus(x,y,z):
    for k in range(5):
        a = tau*k/5
        u,v = x+.159*cos(a),y+.159*sin(a)
        h = z+.095+.042*sin(4*a)
        center = vertex(u,v,h-.044,"41773c",.5)
        row = [vertex(u+.153*cos(a+j*.59),v+.153*sin(a+j*.59),h+.029*sin(j*.59),
                      "7da737",.92+.17*cos(j*3)) for j in range(11)]
        for j in range(1,11):
            faces.append((center,row[j-1],row[j]))
    for u,v,h in [(x-.088,y,z+.264),(x+.11,y+.032,z+.204)]:
        turn(u,v,z,.009,h-z,[(0,1,green,.52),(1,1,leaf,.83)],5)
        for j in range(15):
            a = tau*j/9
            r = .144 if j<9 else .083
            def petal(l,w,t,c):
                return vertex(u+r*(l*cos(a)-w*sin(a)),v+r*(l*sin(a)+w*cos(a)),h+t,c,1)
            faces.append([petal(0,0,0,"bd3656"),petal(.53,.29,.056,"ee7394"),
                          petal(1,0,.104 if j<9 else .154,"ffe4db"),petal(.53,-.29,.056,"f691a3")])
        fruit(u,v,h+.025,.041,.054,gold,6)


def empty():
    for x in [-.61,.53]:
        for i in range(3):
            board(x,-1.42,1.29+i*.097,.84,.58,.068,trim)
        for sign in [-1,1]:
            board(x+sign*.36,-1.68,1.385,.085,.09,.305,wood)
        board(x,-1.42,1.26,.79,.51,.041,wood)
    for x in [-.69,-.16]:
        turn(x,-2,.886,.238,.205,[(0,1,gold,1),(.09,1,trim,.65),(.18,1,gold,1),
             (.51,.91,trim,.91),(.61,.9,gold,1),(.96,.65,trim,.91),(1,.67,gold,1)],12)
    for i in range(14):
        x = .23+i*.059
        row = [vertex(x,y+.016*cos(i*3),z+.012*sin(i*3),"719297",v*(.87+.12*sin(i*3)))
               for y,z,v in [(-1.22,1.567,.56),(-1.76,1.56,1),(-1.79,.965,.64),
                             (-2.34,.913,1),(-2.37,.565+.047*cos(i),.86)]]
        if i:
            strip(prev,row,False)
        prev = row


def tray():
    for i in range(2):
        board(0,-.237,.042+.067*i,.843,.038,.056,"d59754")
        board(0,.237,.042+.067*i,.843,.038,.056,"bd8045")
    for sign in [-1,1]:
        board(.401*sign,0,.081,.06,.504,.154,trim)
    board(0,0,.057,.794,.442,.088,"805233")
    for x in [-.34,.34]:
        board(x,-.254,.075,.045,.018,.149,trim)
    contact(0,0,.103,.253)


def crops(code):
    if code in ["wheat","green_rice","sugarcane"]:
        for i in range(5):
            x,y = .076*cos(i*2.4),.068*sin(i*2.4)
            c = {"wheat":"f6bd48","green_rice":"a3c445","sugarcane":"937042"}[code]
            h = rand(.42,.655)
            if code=="sugarcane":
                turn(x,y,0,.033,h,[(j/8,1,c if j%2 else "d4bf74",.53+.06*j) for j in range(9)],5,bend=x)
            else:
                turn(x,y,0,.013,h,[(0,1,c,.57),(.61,1,c,.9),(.68,2.44,c,.72),(.81,3,c,1),
                    (.88,2.6,c,.67),(.95,2.1,c,1.2),(1,.12,gold,1)],5,bend=x)
        turn(0,0,.164,.099,.063,[(0,1,wood,.71),(.58,1.04,gold,.8),(1,1,trim,1)],8)
    elif code in ["rose","lotus","sunflower","peach_blossom","daisy"]:
        if code=="lotus":
            lotus(0,0,.014)
            return
        c = {"rose":"e93c56","sunflower":"ffb817","peach_blossom":"ff9eb2","daisy":"fff6cc"}[code]
        for k in range(2):
            x,h = (k-.5)*.165,.336+k*.147
            turn(x,0,0,.012,h,[(0,1,green,.37),(1,1,leaf,1)],5)
            spray(x,0,.22,.129,4,leaf)
            for i in range(13):
                a = tau*i/8
                r = .132 if i<8 else .079
                faces.append([vertex(x+r*(u*cos(a)-v*sin(a)),y,h+r*(u*sin(a)+v*cos(a)),c,l)
                              for u,v,y,l in [(0,0,0,.51),(.66,.32,-.027,.81),(1,0,-.052,1.29),(.66,-.32,-.027,1)]])
            fruit(x,-.052,h-.049,.046,.092,wood if code=="sunflower" else gold,6)
    elif code in ["corn","grilled_corn"]:
        c = "e39a32" if code=="grilled_corn" else "ffce44"
        for x in [-.062,.063]:
            turn(x,0,0,.073,.371,[(i/10,1-.69*(i/10)**5,c,.8+.21*(i%2)) for i in range(11)],8,4,x)
            if code=="corn":
                spray(x,0,.162,.133,5,leaf)
    elif code=="aloe":
        for i in range(14):
            a = i*2.4
            r = .19-i*.009
            p = [vertex(u*cos(a)-v*sin(a),u*sin(a)+v*cos(a),h,c,1) for u,v,h,c in
                 [(0,0,0,green),(.038,-.046,.17,"549c46"),(.077,0,.142,"98c353"),
                  (.038,.046,.17,"4a8537"),(r,0,.24+i*.014,"a8ce58")]]
            faces.extend([(p[0],p[1],p[2],p[3]),(p[1],p[2],p[4]),(p[2],p[3],p[4])])
    elif code in ["watermelon","pumpkin","starfruit"]:
        c = {"watermelon":"518637","pumpkin":"eb8722","starfruit":"efc937"}[code]
        fruit(0,0,0,.156,.31,c,20,{"watermelon":0,"pumpkin":10,"starfruit":5}[code])
        if code=="watermelon":
            for i in range(9):
                a = tau*i/9
                for j,(r,z) in enumerate([(.069,.01),(.153,.099),(.159,.211),(.101,.288),(.036,.309)]):
                    row = [vertex(r*cos(a+u),r*sin(a+u),z,"9ab449",.57+z) for u in [-.094,.094]]
                    if j:
                        strip(prev,row,False)
                    prev = row
        else:
            turn(0,0,.292,.023,.068,[(0,1,green,.43),(1,.7,leaf,.91)],6,bend=.019)
    elif code in ["carrot","chili"]:
        for i in range(4):
            a = i*tau/4
            x,y = .064*cos(a),.069*sin(a)
            c = "f88824" if code=="carrot" else "e63418"
            turn(x,y,0,.062,.287,[(0,.14,c,.47),(.6,.86,c,1),(.92,1,c,1.1),(1,.58,c,.9)],6,bend=x*.94)
            spray(x*1.94,y,.283,.077,5,leaf)
    elif code in ["chep","ro_dong"]:
        c = "bb7953" if code=="chep" else "59786c"
        fin = "cc5b32" if code=="chep" else "36483a"
        start = len(faces)
        for i,(x,r) in enumerate([(-.16,.27),(-.12,.81),(-.05,1),(.032,.82),(.096,.22)]):
            row = [vertex(x,.052*r*cos(tau*j/8),.098+.091*r*sin(tau*j/8)+.19*x,
                          cream if j>4 else c,.72+.24*cos(tau*j/8)) for j in range(8)]
            if i:
                strip(prev,row)
            else:
                faces.append(row[::-1])
            prev = row
        faces.append(row)
        smooth.extend(range(start,len(faces)))
        for side in [-1,1]:
            fruit(-.115,.042*side,.088,.017,.031,"302526",6)
            faces.append([vertex(.084,0,.112,fin,.53),vertex(.165,0,.130+.092*side,fin,1.18),
                          vertex(.137,0,.130,fin,.74)])
            faces.append([vertex(-.071,.048*side,.089,fin,.7),vertex(.028,.064*side,.045,fin,1.1),
                          vertex(-.033,.055*side,.118,fin,.82)])
        faces.append([vertex(-.073,0,.158,fin,.72),vertex(.022,0,.228,fin,1.19),
                      vertex(.056,0,.157,fin,.69)])
    elif code=="banh_mi_nuong":
        for x in [-.07,.07]:
            fruit(x,0,0,.083,.33,"e49b44",8)
            for j in range(3):
                board(x,-.075,.118+.065*j,.083,.013,.017,cream)
    else:
        c = {"tomato":"e73b1c","strawberry":"e92939","potato":"cf995e","peanut":"d2a469",
             "onion":"ae6286","egg":"efc999","duck_egg":"f7f1de"}[code]
        for i in range(3):
            x,y,z = (i-1)*.088,.064*cos(i*3),.018+.085*(i%2)
            if code=="peanut":
                turn(x,y,z,.064,.19,[(0,.5,c,.52),(.25,1,c,1),(.5,.71,c,.72),(.78,1,c,1),(1,.51,c,.9)],7,3)
            elif code=="strawberry":
                turn(x,y,z,.085,.171,[(0,.17,c,.41),(.46,.81,c,.83),(.8,1,c,1),(1,.52,c,.97)],7)
                for j in range(4):
                    a = j*1.6
                    faces.append([vertex(x+.084*cos(a+w),y+.084*sin(a+w),z+h,gold,1)
                                  for w,h in [(-.12,.101),(.12,.101),(0,.078)]])
            else:
                fruit(x,y,z,.093,.194 if code!="tomato" else .155,c,7)
            if code in ["tomato","strawberry","onion"]:
                spray(x,y,z+(.192 if code=="onion" else .157),.069,5,leaf)


products = """crop_wheat crop_green_rice crop_sugarcane crop_rose crop_lotus crop_sunflower
crop_peach_blossom crop_daisy crop_corn crop_aloe crop_watermelon crop_pumpkin crop_starfruit
crop_carrot crop_chili crop_tomato crop_strawberry crop_potato crop_peanut crop_onion
dish_grilled_corn dish_banh_mi_nuong prod_egg prod_duck_egg fish_chep fish_ro_dong""".split()


def plaque():
    board(0,0,.309,.39,.052,.364,wood)
    board(0,-.027,.309,.348,.009,.325,trim)


builders = {"terracotta":lambda:frame("cc805e","ffe0af"),"indigo":lambda:frame("8395ac","ffe0af"),
            "closed":empty,"tray":tray,"plaque":plaque}
for code in products:
    builders[code] = lambda code=code: crops(code.split("_",1)[1])


def panel(corners,c,values=(.71,.83,1.2,1)):
    faces.append([vertex(*p,c,v) for p,v in zip(corners,values)])


def beam(a,b,w,c):
    from mathutils import Vector
    start,end = Vector(a),Vector(b)
    axis = (end-start).normalized()
    u = axis.orthogonal().normalized()*w/2
    v = axis.cross(u)
    rows = [[vertex(*(p+i*u+j*v),c,shade) for i,j,shade in
             [(-1,-1,.68),(1,-1,.8),(1,1,1.22),(-1,1,1)]] for p in [start,end]]
    strip(*rows)
    faces.extend([rows[0][::-1],rows[1]])


def arch(x,y,side):
    def p(u,h,d):
        return (x+u,y-d,h) if not side else (x+side*d,y+u,h)
    for j in range(16):
        a,b = tau*j/32,tau*(j+1)/32
        panel([p(r*cos(t),3.57+r*sin(t),.09) for r,t in [(1,a),(1.19,a),(1.19,b),(1,b)]],"b17442")
        panel([p(cos(a),3.57+sin(a),.07),p(cos(b),3.57+sin(b),.07),
               p(cos(b),3.57,.07),p(cos(a),3.57,.07)],green)
    for u in [-1.1,0,1.1]:
        beam(p(u,1.53,.115),p(u,3.61,.115),.147,green)
    for j in range(13):
        h = 1.55+j*.163
        panel([p(-1.055,h,.12),p(1.055,h,.12),p(1.055,h+.164,.06),p(-1.055,h+.164,.06)],
              "497656",(.96,1.15,.41,.43))
    beam(p(-1.26,1.54,.14),p(1.26,1.54,.14),.183,trim)


def lamp(x,y):
    beam((x,y,5.11),(x,y,4.41),.028,wood)
    turn(x,y,3.93,.52,.536,[(0,.98,"ffc565",1),(.08,1,gold,1.3),(.33,.95,"ffb939",1),
         (.64,.76,"f6b049",.92),(.91,.39,"c17a32",1),(1,.18,wood,.9)],16)
    for i in range(16):
        a = tau*i/16
        for j,(z,r) in enumerate([(3.961,.527),(4.217,.471),(4.404,.232)]):
            row = [vertex(x+r*cos(a+w),y+r*sin(a+w),z,"8f4f1b",1) for w in [-.024,.024]]
            if j:
                strip(prev,row,False)
            prev = row
    for z,r in [(3.99,.515),(4.061,.507),(4.139,.491),(4.228,.451),(4.309,.375)]:
        for i in range(16):
            a,b=i*tau/16,(i+1)*tau/16
            panel([(x+(r-.5*h)*cos(t),y+(r-.5*h)*sin(t),z+h)
                   for t,h in [(a,0),(b,0),(b,.017),(a,.017)]],"bf762c")
    turn(x,y,3.912,.468,.025,[(0,.95,"fffecb",1),(1,1,"ffda6c",1)],16)


def sun(x,y):
    edge = abs(x-12)
    stripe = max(0,cos(2.31*y+.96*x+.28*sin(5*x)+.26*sin(4*y)))**2
    return (.68+.32*exp(-.19*edge*edge))*(.90+1.26*stripe)*(.63 if 3<edge<8 and y> -16 else 1)


def hall():
    for i in range(40):
        for j in range(35):
            x,y = .6*i,-.6*j
            c = choice(["dc9277","df997a","d78b72","da9871"])
            corners = [(x+u,y-v,.006) for u,v in [(.007,.007),(.007,.593),(.593,.593),(.593,.007)]]
            panel(corners,c,[sun(a,b) for a,b,_ in corners])
    for side in [0,1,-1]:
        for i in range(24 if not side else 21):
            def p(u,h):
                return (u,-.022,h) if not side else ((.025 if side==1 else 23.975),-u,h)
            for j in range(6):
                def shade(u,h):
                    return .71+.36*sin(h*.56)+.056*sin(7.4*u+4.2*h)+.073*cos(u*6.77+h)
                uv = [(i,j),(i+1,j),(i+1,j+1),(i,j+1)]
                panel([p(u,h) for u,h in uv],"ffc46e",[shade(u,h) for u,h in uv])
        if not side:
            for x in [2,6,9,15,18,22]:
                arch(x,0,0)
        else:
            for y in [-2,-6,-10,-14,-18]:
                arch(0 if side==1 else 24,y,side)
    for side in [-1,1]:
        for j in range(21):
            u = j*.5
            def roof(r,y):
                return (12+side*(12-r),y,5.47+.226*r)
            panel([roof(u,0),roof(u,-21),roof(u+.5,-21),roof(u+.5,0)],
                  choice(["795e50","836757","725343"]),(.48,.52,1.26,1.18))
        panel([(12+side*12,-.03,5.47),(12,-.03,8.23),(12,-.03,5.47)],"e69047")
        panel([(12+side*12,-21,5.47),(12,-21,8.23),(12,-21,5.47)],"e69047")
        for x in [3,6,9,10.5]:
            beam(roof(x,-21),roof(x,0),.143,wood)
        for j in range(14):
            y = -1.5*j
            beam(roof(0,y),roof(10.5,y),.118,wood)
            beam(roof(10.5,y),(12,y,8.19),.085,trim)
        # Cloud edges fade across a shared sky grid between the rafters.
        for j in range(85):
            y = -j*.25
            row = []
            for k in range(7):
                x = side*k*.25
                cloud = max(0, sin(y*1.51+x*1.4)*.51+.51+.14*cos(y*4-x*3))**2
                row.append(vertex(12+x,y,8.23-.226*abs(x),"70c6ff",1))
                colors[-1][:3] = [min(1,v+(1-v)*cloud) for v in colors[-1][:3]]
            if j:
                strip(prev,row,False)
            prev = row
        for j in range(4):
            y = -2.22-j*3.75
            x = 12+side*3.53
            board(x,y,2.67,.216,.215,5.34,green)
            for h in [.19,3.14,4.86,5.19]:
                board(x,y,h,.313,.321,.105,"69936a")
            beam((x,y,4.41),(x-side*.87,y,5.17),.137,green)
            lamp(x-side*1.16,y)
            for k in range(11):
                spray(x+.112*sin(k),y-.079,4.99-k*.142,.216,4,choice([leaf,"588932","aec443"]))
            for k in range(6):
                spray(x-side*(.156*k),y-.173,5.133-.107*sin(k),.293,5,choice([leaf,"769b36"]))
            if j%2:
                u = x-side*.48
                for dx in [-.18,.18]:
                    beam((u+dx,y,3.32),(u,y,5.21),.021,trim)
                vase(u,y,2.982,.245,.389,cream,False)
                for k in range(5):
                    spray(u,y,3.366+k*.049,.334,6,choice([leaf,"52843d"]))
                lotus(u,y,3.579)
        beam((12+side*3.53,-21,5.25),(12+side*3.53,0,5.25),.235,green)
    for j in range(4):
        y = -2.22-j*3.75
        beam((0,y,5.21),(24,y,5.21),.212,green)
        for side in [-1,1]:
            beam((12+side*3.53,y,5.25),(12,y,8.08),.162,green)
    # A sunlit arch and fanlight at the end of the central aisle.
    for i in range(18):
        a,b = tau*i/36,tau*(i+1)/36
        panel([(12+r*cos(t),-.115,2.64+r*sin(t)) for r,t in [(2,a),(2.27,a),(2.27,b),(2,b)]],trim)
        panel([(12+2*cos(t),-.09,2.64+2*sin(t)) for t in [a,b]]+[(12,-.09,2.64)],"fff3ae")
    for i in range(38):
        a = tau*i/74
        x,z = 12+2.38*cos(a),2.61+2.38*sin(a)
        spray(x,-.192,z,.335,6,choice([leaf,"679332","386434"]))
        if i%3:
            fruit(x,-.35,z,.124,.139,choice(["f3818d","da5175","ffbb97"]),6)
    for x in [9.87,14.13]:
        board(x,-.126,1.37,.247,.19,2.74,green)
        vase(x,-.56,.012,.425,.75,cream,False)
        for k in range(6):
            spray(x,-.56,.76+k*.109,.661,7,choice([leaf,"548933"]))
        lotus(x,-.56,1.32)
    # Painted garden beyond the arch. The wall remains solid.
    panel([(10,-.08,0),(14,-.08,0),(14,-.08,2.65),(10,-.08,2.65)],"fff8b7")
    for j in range(4):
        y = -.09-.018*j
        for k in range(41):
            x = 10+k*.1
            h = .56+(3-j)*.409+(.37+.19*j)*abs(x-12)/2+.132*sin(5*x+j)+rand(-.084,.084)
            c = ["bad889","96c968","709e40","5b863b"][j]
            row = [vertex(x,y,0,c,.51),vertex(x,y,h,c,rand(.86,1.34))]
            if k:
                strip(prev,row,False)
            prev = row
            if k%2 and abs(x-12)>.23:
                r = rand(.109,.189)
                faces.append([vertex(x+r*cos(i*tau/8),y-.006-.0002*k,h+.87*r*sin(i*tau/8),c,
                                     .98+.33*sin(i*tau/8)) for i in range(8)])
    panel([(10.54,-.166,0),(13.52,-.166,0),(12.24,-.166,1.15),(11.96,-.166,1.15)],"ffdb91")
    for side in [-1,1]:
        x = 12+side*1.66
        beam((x,-.202,0),(x+.15*side,-.202,2.54),.117,"a06d40")
        beam((x,-.201,1.44),(x-.58*side,-.201,2.23),.066,"ab7949")
        for i in range(38):
            u = rand(.78,1.83)
            z = rand(.21,.84) if i<18 else rand(2.16,2.56)
            c = choice(["ffac78","f47484","fff9b1"]) if i<18 else choice(["c3d758","acc94e","8db541"])
            r = rand(.035,.072) if i<18 else rand(.125,.217)
            faces.append([vertex(12+side*u+r*cos(j*tau/6),-.28-i*.001,z+r*sin(j*tau/6),c,.96+.24*sin(j*tau/6))
                          for j in range(6)])
    # Wooden slats and brass edging on the existing counter.
    for i in range(22):
        board(4.01+i*.218,-18.719,.548,.212,.057,1.056,choice(["b87541","bc7945","ad683c"]))
    for z in [.113,.956]:
        board(6.3,-18.762,z,4.84,.076,.115,wood)
        board(6.3,-18.805,z+.041,4.81,.019,.021,gold)
    for x in [4,5.51,7.09,8.59]:
        board(x,-18.78,.55,.145,.083,1.06,trim)


builders["hall"] = hall



for name,build in builders.items():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    seed(37)
    mat = bpy.data.materials.new('Paint')
    mat.use_nodes = True
    mat.use_backface_culling = False
    nodes = mat.node_tree.nodes
    attr = nodes.new('ShaderNodeVertexColor')
    attr.layer_name = 'Paint'
    mat.node_tree.links.new(attr.outputs[0],nodes.get('Principled BSDF').inputs['Base Color'])
    smooth = []
    points,faces,colors = [],[],[]
    build()
    key = name
    mesh = bpy.data.meshes.new(key)
    mesh.from_pydata(points,[],faces)
    assert not mesh.validate()
    for idx in smooth:
        mesh.polygons[idx].use_smooth = True
    paint = mesh.color_attributes.new(name='Paint',type='BYTE_COLOR',domain='POINT')
    for v,col in zip(paint.data,colors):
        v.color = col
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(key,mesh)
    bpy.context.collection.objects.link(obj)
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    print(key,sum(len(p.vertices)-2 for p in mesh.polygons))
    bpy.ops.export_scene.gltf(filepath=str(out/(key+'.glb')),use_selection=True,
                              export_vertex_color='ACTIVE')
    bpy.ops.wm.save_as_mainfile(filepath=str(out/(name+".blend")))
