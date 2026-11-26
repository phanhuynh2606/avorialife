from PIL import Image
im=Image.open('design/icon-redesign/harvest_sickle.png').convert('RGBA'); print(im.getpixel((3,3)))
im=im.crop(im.getchannel('A').point(lambda a:255 if a>20 else 0).getbbox())
s=max(im.size); sq=Image.new('RGBA',(s,s)); sq.paste(im,((s-im.width)//2,(s-im.height)//2))
for p,n in [('care/harvest',128),('actions/radial_harvest',100)]:
  sq.resize((n,n),Image.LANCZOS).save('apps/web/public/icons/'+p+'.webp',quality=92)
