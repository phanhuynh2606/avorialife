from PIL import Image
import glob
fs=sorted(glob.glob('design/icon-redesign/old/*.webp')); s=Image.new('RGBA',(130*len(fs),130),(50,50,50,255))
for i,f in enumerate(fs):
  t=Image.open(f).convert('RGBA'); t.thumbnail((120,120)); s.alpha_composite(t,(i*130+5,5)); print(i,f)
s.save('design/icon-redesign/old.png')
