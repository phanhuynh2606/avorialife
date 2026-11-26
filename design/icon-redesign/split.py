# Tách 3 sheet preview thành WebP nền trong suốt, giữ đúng kích thước file cũ.
import os
from PIL import Image, ImageDraw
D='design/icon-redesign/'; I='apps/web/public/icons/'
def cut_bg(im):
    im=im.convert('RGBA'); w,h=im.size
    # flood fill nền trắng từ 4 góc để không ăn vào phần trắng bên trong icon
    for c in [(0,0),(w-1,0),(0,h-1),(w-1,h-1)]:
        ImageDraw.floodfill(im,c,(255,255,255,0),thresh=40)
    return im.crop(im.getbbox())
def square(im,size):
    s=max(im.size); bg=Image.new('RGBA',(s,s),(0,0,0,0)); bg.paste(im,((s-im.width)//2,(s-im.height)//2))
    return bg.resize((size,size),Image.LANCZOS)
def save(im,path,default=128):
    size=Image.open(path).size[0] if os.path.exists(path) else default
    square(im,size).save(path,quality=92); print(path,size)
def grid(src,cols,rows,cap,top=16):
    im=Image.open(D+src).convert('RGB'); cw,ch=im.width/cols,im.height/rows
    return lambda r,c: im.crop((int(c*cw),int(r*ch+top),int((c+1)*cw),int((r+1)*ch-cap)))
g=grid('sheet1_farm_hub.png',6,5,50)
s1=[[('care/water','actions/radial_water'),('care/sow','actions/radial_sow'),('care/fertilizer','actions/radial_fertilize'),('care/pesticide','actions/radial_pesticide'),('care/shears','actions/radial_shears'),('care/shovel','actions/tool_shovel')],
 [('care/harvest','actions/radial_harvest','actions/item_harvest_basket'),('care/pest','actions/incident_pest'),('care/weed','actions/incident_weed'),('care/dry',),('care/moist',),('care/withered',)],
 [('care/stage_sprout',),('care/stage_young',),('care/stage_flower',),('care/stage_ripe',),('care/growing',),('care/locked',)],
 [('currency/currency_gold_coin',),('currency/currency_diamond',),('currency/ui_reward_exp',),('hud/ui_energy',),('hud/btn_menu_storage',),('hud/btn_menu_shop',)],
 [('hud/btn_menu_phone',),('hud/btn_menu_gift',),('hud/btn_hud_map',),('hud/btn_hud_settings',),('hud/ui_quests',),('hud/ui_mail',)]]
for r,row in enumerate(s1):
    for c,names in enumerate(row):
        ic=cut_bg(g(r,c))
        for n in names: save(ic,I+n+'.webp')
# sheet2: icon tròn, cắt theo hình tròn thay vì flood fill (nền trong tròn là tranh)
g=grid('sheet2_minimap.png',5,4,48)
s2={(1,0):'cay_xang',(1,1):'tram_sac',(1,2):'ben_xe_buyt',(1,3):'bai_do',(1,4):'ben_tau',(3,0):'nong_trai',(3,1):'nha',(3,2):'ca_phe',(3,3):'quan_pho',(3,4):'banh_mi',(3,5):'x'}
s2={k:v for k,v in s2.items() if k[1]<5}; s2[(3,4)]='nha_ve_sinh'; s2[(3,3)]='banh_mi'; s2[(3,2)]='quan_pho'; s2[(3,1)]='ca_phe'; s2[(3,0)]='nha'; s2[(2,4)]='nong_trai'
for (r,c),n in s2.items():
    cell=g(r,c).convert('L').point(lambda v:255 if v<200 else 0); bb=cell.getbbox()
    ic=g(r,c).crop(bb).convert('RGBA'); m=Image.new('L',ic.size,0); ImageDraw.Draw(m).ellipse((0,0,ic.width-1,ic.height-1),fill=255); ic.putalpha(m)
    save(ic,I+'map/'+n+'.webp')
# sheet3: biển hiệu quán, giữ tỉ lệ ngang
g=grid('sheet3_shop_signs.png',4,3,0,0)
s3=['pho_bo','banh_mi','ca_phe','tra_da','bun_cha','tap_hoa','tiem_vai','sua_xe','hieu_thuoc','tiem_vang','hoa_tuoi','cho_thue']
for i,n in enumerate(s3):
    ic=cut_bg(g(i//4,i%4)); ic.putdata([(0,0,0,0) if min(p[:3])>246 else p for p in ic.getdata()]); ic.thumbnail((512,512),Image.LANCZOS)
    p='apps/web/public/images/shop-signs/'+n+'.webp'; ic.save(p,quality=90); print(p,ic.size)
