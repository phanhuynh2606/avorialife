from PIL import Image
im=Image.open('design/icon-redesign/sheet4_hub_v2.png'); print(im.mode, im.size)
im=im.convert('RGBA'); a=im.getchannel('A'); print(a.histogram()[:5], sum(a.histogram()[1:250]), sum(a.histogram()[250:]))
for p in [(370,120),(480,330),(10,10),(700,700)]: print(p, im.getpixel(p))
