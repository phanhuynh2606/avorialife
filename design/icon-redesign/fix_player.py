from PIL import Image, ImageFilter
import glob
# mũi tên người chơi: chỉ giữ phần đỏ, bỏ nền bản đồ tròn để xoay không kéo cả nền
src=Image.open('design/icon-redesign/sheet2_minimap.png').convert('RGB')
cw,ch=src.width/5,src.height/4
cell=src.crop((0,int(2*ch),int(cw),int(3*ch-48)))
px=cell.load(); m=Image.new('L',cell.size,0); mp=m.load()
for y in range(cell.height):
  for x in range(cell.width):
    r,g,b=px[x,y]
    if r>150 and g<110 and b<110: mp[x,y]=255
m=m.filter(ImageFilter.MaxFilter(5))
im=cell.convert('RGBA'); im.putalpha(m); im=im.crop(m.getbbox())
s=max(im.size); bg=Image.new('RGBA',(s,s)); bg.paste(im,((s-im.width)//2,(s-im.height)//2))
bg.resize((128,128),Image.LANCZOS).save('apps/web/public/icons/map/player.webp')
files=sorted(glob.glob('apps/web/public/icons/care/*.webp')+glob.glob('apps/web/public/icons/hud/*.webp')+glob.glob('apps/web/public/icons/currency/*.webp')+glob.glob('apps/web/public/icons/map/*.webp')+glob.glob('apps/web/public/images/shop-signs/*.webp'))
cols=12; rows=(len(files)+cols-1)//cols
sheet=Image.new('RGBA',(cols*100,rows*100),(60,70,60,255))
for i,f in enumerate(files):
  t=Image.open(f).convert('RGBA'); t.thumbnail((92,92)); sheet.alpha_composite(t,((i%cols)*100+4,(i//cols)*100+4))
sheet.save('design/icon-redesign/check.png')
