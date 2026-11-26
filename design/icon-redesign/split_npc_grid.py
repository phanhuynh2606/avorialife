# Tách lưới 3x3 chân dung NPC: xoá nền trắng từ mép, căn đáy vào khung vuông 256.
from PIL import Image, ImageDraw
im=Image.open('design/icon-redesign/gen_a.png').convert('RGBA'); cw,ch=im.width/3,im.height/3
names=['npc_co_mai','npc_anh_phuc','npc_bs_tam','npc_co_hoa','npc_di_ut','npc_chi_lan','npc_chu_bay','npc_ong_nam','npc_anh_khoa']
prev=Image.new('RGBA',(3*140,3*140),(40,40,40,255))
for i,n in enumerate(names):
  c=im.crop((int(i%3*cw)+4,int(i//3*ch)+4,int((i%3+1)*cw)-4,int((i//3+1)*ch)-4)); w,h=c.size
  seeds=[(x,0) for x in range(0,w,8)]+[(0,y) for y in range(0,h,8)]+[(w-1,y) for y in range(0,h,8)]
  for p in seeds:
    if c.getpixel(p)[3] and min(c.getpixel(p)[:3])>225: ImageDraw.floodfill(c,p,(255,255,255,0),thresh=30)
  c=c.crop(c.getchannel('A').getbbox()); s=max(c.size)
  sq=Image.new('RGBA',(s,s)); sq.paste(c,((s-c.width)//2,s-c.height))
  sq=sq.resize((256,256),Image.LANCZOS); sq.save(f'apps/web/public/icons/npc/{n}.webp',quality=92)
  prev.alpha_composite(sq.resize((128,128)),(i%3*140+6,i//3*140+6))
prev.save('design/icon-redesign/npc_grid_check.png')
