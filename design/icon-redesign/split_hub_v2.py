# Tách sheet Hub v2: bỏ vệt nền mờ (alpha thấp, rời khỏi icon), giữ kích thước file cũ.
import os
from PIL import Image, ImageFilter
I='apps/web/public/icons/'
im=Image.open('design/icon-redesign/sheet4_hub_v2.png').convert('RGBA')
cw,ch=im.width/4,im.height/3
names=['hud/btn_menu_phone','hud/btn_hud_settings','hud/btn_menu_gift','hud/btn_menu_shop',
       'hud/btn_menu_storage','hud/btn_hud_map','hud/ui_quests','hud/ui_mail',
       'currency/currency_gold_coin','currency/currency_diamond','currency/ui_reward_exp','hud/ui_energy']
prev=Image.new('RGBA',(4*140,3*140),(40,40,40,255))
for i,n in enumerate(names):
  c=im.crop((int(i%4*cw),int(i//4*ch),int((i%4+1)*cw),int((i//4+1)*ch)))
  a=c.getchannel('A')
  solid=a.point(lambda v:255 if v>200 else 0).filter(ImageFilter.MinFilter(5)).filter(ImageFilter.MaxFilter(9))
  # chỉ giữ điểm ảnh gần khối đặc; vệt nhiễu rời rạc bị bỏ
  a=Image.composite(a,Image.new('L',a.size,0),solid); c.putalpha(a)
  c=c.crop(a.point(lambda v:255 if v>20 else 0).getbbox())
  s=max(c.size); sq=Image.new('RGBA',(s,s)); sq.paste(c,((s-c.width)//2,(s-c.height)//2))
  p=I+n+'.webp'; size=Image.open(p).size[0] if os.path.exists(p) else 128
  sq.resize((size,size),Image.LANCZOS).save(p,quality=92)
  t=sq.resize((128,128),Image.LANCZOS); prev.alpha_composite(t,(i%4*140+6,i//4*140+6))
prev.save('design/icon-redesign/hub_v2_check.png')
