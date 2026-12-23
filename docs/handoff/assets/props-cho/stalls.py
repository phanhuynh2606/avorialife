"""Blender 5.3 -b -t 2 -P stalls.py. Coordinates in metres, aisle toward -Y."""
import bpy
from math import sin, cos, tau
from random import seed, uniform as rand, choice
from pathlib import Path

out = Path(__file__).parent
wood, trim, gold = "99512d", "cf8243", "ffc869"
green, leaf, blue = "245848", "80b62c", "174696"
cream = "fff2ce"


def vertex(x, y, z, color, shade):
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
    for i in range(13):
        board((i-6)*.19,-1.36,.41,.184,1.94,.78,choice([wood,"ae6033","bd703e"]))
    for z in [.09,.72]:
        board(0,-2.34,z,2.52,.075,.113,trim)
    for side in [-1,1]:
        x = side*1.16
        for y in [-2.21,2.12]:
            height = 2.67 if y<0 else 3.04
            board(x,y,height/2,.136,.14,height,green)
            for h in [.83,2.48,2.55]:
                board(x,y,h,.174,.18,.05,gold)
        board(x,0,2.67,.11,4.6,.13,wood)
        board(x,-1.19,.45,.15,2.19,.84,wood)
    for i in range(3):
        board(0,-2+i*.63,.83+i*.36,2.57,.68,.103,trim)
        if i:
            board(0,-2.28+i*.63,.63+i*.36,2.44,.095,.33)
    for i in range(12):
        board((i-5.5)*.202,2.14,1.35,.192,.09,2.7,choice([wood,trim]))
    for z in [1.6,2.12,2.65]:
        board(0,2.06,z,2.51,.24,.09,wood)
    for j in range(9):
        for k in range(6):
            u = k/5
            x = (j+u-4.5)*.292
            fold = sin(u*tau/2)
            row = [vertex(x,y,z+.036*fold,c,v*(.72+.38*fold)) for y,z,v in
                   [(2.3,3.13,.65),(1,2.93,.93),(-.8,2.8,1),(-2.14,2.74,1.22),
                    (-2.36,2.68,1),(-2.39,2.53-.092*fold,.76)]]
            row.append(vertex(x,-2.395,2.505-.06*fold,edging,1.3))
            if k:
                strip(prev,row,False)
            prev = row
    for side in [-1,1]:
        for i in range(12):
            spray(1.18*side+.05*sin(i),-2.32,2.56-.085*i,.133,3,
                  choice(["62941f","a7c532","397439"]))


def basket(x,y,z):
    wicker = [(0,.75,wood,.45)]
    for i in range(4):
        h = i*.23
        wicker.extend([(h+.05,.79+h*.2,trim,.75),(h+.18,.825+h*.2,"efac55",1.1)])
    turn(x,y,z,.32,.162,wicker+[(1,1,gold,1),(.99,.91,trim,.8),(.68,.83,wood,.4)],16)
    for i in range(12):
        a = tau*i/12
        board(x+.285*cos(a),y+.285*sin(a),z+.083,.023,.023,.15,"efb867")


def produce(extra):
    if not extra:
        for k in range(4):
            x = (1 if k<2 else -1)*(.78+.17*(k%2))
            board(x,-1.54,2.61,.019,.019,.37,trim)
            for i in range(9):
                u = x+.047*cos(i*2.4)
                v = -1.54+.049*sin(i*2.4)
                z = 2.45-.045*i+.06*(k%2)
                if k%2:
                    fruit(u,v,z,.064,.106,cream,8,4)
                else:
                    turn(u,v,z,.054,.194,[(0,.1,wood,.62),(.56,.83,'e61813',1),
                         (.9,1,'ff3a0a',1),(1,.4,leaf,.9)],6,bend=.065*cos(i))
    for j in range(3):
        for i in range(3):
            x,y,z = (i-1)*.69,-2+j*.63,.885+j*.36
            kind = (j*3+i)
            if not extra:
                basket(x,y,z)
            z += .12
            if kind in [1,6]:
                if not extra:
                    for k in range(7):
                        turn(x+(k-3)*.048,y+abs(k-3)*.032-.055,z-.025,.058,rand(.23,.34),
                             [(0,.49,green,.54),(.27,1,"ffb509",.84),(.66,.92,"ffdf28",1),
                              (.94,.46,"ffec59",1.22),(1,.26,wood,.65)],6,bend=(k-3)*.054)
                        turn(x+(k-3)*.049,y+.135,z-.02,.057,rand(.28,.39),
                             [(0,.8,'d39311',.52),(.57,1,'ffcb0a',1),(.94,.42,'ffeb68',1.3),
                              (1,.3,wood,.72)],6,bend=(k-3)*.043)
            elif kind in [3,8]:
                if not extra:
                    fruit(x,y,z,.247,.34,"ff8512",20,10)
                    turn(x,y,z+.31,.032,.09,[(0,1,green,.61),(1,.7,leaf,1)],6,bend=.035)
            else:
                for k in range(3 if extra else 7):
                    a = k*tau/(3 if extra else 6)+j
                    d = .105 if extra else (0 if k==6 else .195)
                    u,v = x+d*cos(a),y+d*sin(a)
                    h = z+(.142 if extra else 0)+rand(-.025,.025)
                    if kind in [2,4]:
                        for level in range(3):
                            spray(u,v,h+.046*level,.152-level*.027,6,
                                  ["377919","79bb21","c2df42"][level])
                    else:
                        c = {0:"f33413",5:"873788",7:"ffbb17"}[kind]
                        size = rand(.092,.119)
                        tall = .275 if kind==5 else .173
                        fruit(u,v,h,size,tall,c)
                        spray(u,v,h+tall,.067,5,leaf)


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


def pottery(extra):
    for j in range(3):
        y,z = -2+j*.63,.885+j*.36
        for i in range(4):
            x = (i-1.5)*.535
            if extra:
                if (i+j)%3:
                    vase(x+rand(.035,.116),y-.181,z,rand(.105,.144),rand(.118,.184),
                         choice([cream,cream,'318b89']),True)
            else:
                c = choice([cream,cream,"318b89","295aa4"])
                bowl = (i+j)%3==0
                height = rand(.39,.61) if not bowl else .22
                vase(x,y+.077,z,.218,height,c,bowl)
                if bowl:
                    vase(x,y+.077,z+.095,.218,.213,cream,True)
                elif i==0 or i==3:
                    for k in range(5):
                        a = tau*k/5
                        spray(x,y+.077,z+height+.036*k,.28,5,leaf)
                        fruit(x+.124*cos(a),y+.077+.124*sin(a),z+height+.18,
                              .079,.105,"ff6784",10,5)


for name,build,c in [('produce',produce,'ec5630'),('pottery',pottery,'397ab1')]:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    seed(37)
    mat = bpy.data.materials.new('Paint')
    mat.use_nodes = True
    mat.use_backface_culling = False
    nodes = mat.node_tree.nodes
    attr = nodes.new('ShaderNodeVertexColor')
    attr.layer_name = 'Paint'
    mat.node_tree.links.new(attr.outputs[0],nodes.get('Principled BSDF').inputs['Base Color'])
    for extra in [False,True]:
        smooth = []
        points,faces,colors = [],[],[]
        if not extra:
            frame(c, gold)
        build(extra)
        key = name + ('_extra' if extra else '')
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
    bpy.ops.wm.save_as_mainfile(filepath=str(out/(name+'.blend')))
