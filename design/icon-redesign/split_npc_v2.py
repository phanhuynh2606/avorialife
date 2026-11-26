# Chân dung NPC vẽ theo model .glb: xoá nền trắng từ mép, căn đáy (cắt ngang ngực) vào khung vuông.
from PIL import Image, ImageDraw
im=Image.open('design/icon-redesign/sheet7_npc_v2.png').convert('RGBA'); cw=im.width/3
prev=Image.new('RGBA',(3*140,140),(40,40,40,255))
for i,n in enumerate(['npc_anh_tin','npc_ba_tu','npc_chu_sau']):
  c=im.crop((int(i*cw),0,int((i+1)*cw),im.height)); w,h=c.size
  for x in range(0,w,8):  # flood từ mép trên và hai bên
    for p in [(x,0)]: ImageDraw.floodfill(c,p,(255,255,255,0),thresh=30)
  for y in range(0,h,8):
    for p in [(0,y),(w-1,y)]:
      if c.getpixel(p)[3]: ImageDraw.floodfill(c,p,(255,255,255,0),thresh=30)
  c=c.crop(c.getchannel('A').getbbox()); s=max(c.size)
  sq=Image.new('RGBA',(s,s)); sq.paste(c,((s-c.width)//2,s-c.height))
  sq=sq.resize((256,256),Image.LANCZOS); sq.save(f'apps/web/public/icons/npc/{n}.webp',quality=92)
  prev.alpha_composite(sq.resize((128,128)),(i*140+6,6))
prev.save('design/icon-redesign/npc_v2_check.png')
