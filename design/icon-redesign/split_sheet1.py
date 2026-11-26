# Tách lại sheet1 từ bản đã xoá nền: cắt theo alpha, giữ kích thước file cũ.
import os
from PIL import Image
I='apps/web/public/icons/'
im=Image.open('design/icon-redesign/sheet1_farm_hub.png').convert('RGBA'); cw,ch=im.width/6,im.height/5
s1=[[('care/water','actions/radial_water'),('care/sow','actions/radial_sow'),('care/fertilizer','actions/radial_fertilize'),('care/pesticide','actions/radial_pesticide'),('care/shears','actions/radial_shears'),('care/shovel','actions/tool_shovel')],
 [('care/harvest','actions/radial_harvest','actions/item_harvest_basket'),('care/pest','actions/incident_pest'),('care/weed','actions/incident_weed'),('care/dry',),('care/moist',),('care/withered',)],
 [('care/stage_sprout',),('care/stage_young',),('care/stage_flower',),('care/stage_ripe',),('care/growing',),('care/locked',)],
 [('currency/currency_gold_coin',),('currency/currency_diamond',),('currency/ui_reward_exp',),('hud/ui_energy',),('hud/btn_menu_storage',),('hud/btn_menu_shop',)],
 [('hud/btn_menu_phone',),('hud/btn_menu_gift',),('hud/btn_hud_map',),('hud/btn_hud_settings',),('hud/ui_quests',),('hud/ui_mail',)]]
for r,row in enumerate(s1):
  for c,names in enumerate(row):
    ic=im.crop((int(c*cw),int(r*ch+16),int((c+1)*cw),int((r+1)*ch-50)))  # bỏ chữ chú thích
    ic=ic.crop(ic.getchannel('A').point(lambda a:255 if a>20 else 0).getbbox())
    s=max(ic.size); sq=Image.new('RGBA',(s,s)); sq.paste(ic,((s-ic.width)//2,(s-ic.height)//2))
    for n in names:
      p=I+n+'.webp'
      git_size=Image.open(p).size[0] if os.path.exists(p) else 128
      sq.resize((git_size,git_size),Image.LANCZOS).save(p,quality=92)
