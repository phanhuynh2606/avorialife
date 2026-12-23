import sys
from PIL import Image,ImageDraw
k,grid=sys.argv[1],len(sys.argv)>2
o=Image.new("RGB",(1600,1600)); sg={"truoc":("x",1),"trai":("y",-1),"sau":("x",-1),"phai":("y",1)}
for i,(n,(ax,s)) in enumerate(sg.items()):
    im=Image.open(f"to-mau/{k}_{n}.png").convert("RGB"); d=ImageDraw.Draw(im,"RGBA")
    if grid:
        for g in range(-4,5):
            p=400+g*80; d.line((p,0,p,800),fill=(255,0,0,90)); d.line((0,p,800,p),fill=(0,0,255,90)); d.text((p+2,2),f"{ax}{g*s/10:+.1f}",fill=(200,0,0)); d.text((2,p+2),f"z{-g/10:+.1f}",fill=(0,0,200))
    o.paste(im,(i%2*800,i//2*800))
o.save(f"to-mau/{k}_luoi.jpg",quality=88)
