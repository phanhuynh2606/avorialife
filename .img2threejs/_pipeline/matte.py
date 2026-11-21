"""Tách nền xám (và bóng đổ xám) của ảnh mẫu, tô nền trắng tinh (không màu, không nhiễu) để bộ kiểm img2threejs tách được vật kem nhạt.
python -I matte.py in.png out.png"""
import sys, colorsys
from collections import deque
from PIL import Image
src, dst = sys.argv[1:3]
im = Image.open(src).convert("RGB"); w, h = im.size; px = im.load()
BG = (255, 255, 255)
def greyish(p):
    r, g, b = (c / 255 for c in p); _, s, v = colorsys.rgb_to_hsv(r, g, b)
    return s < 0.08 and v > 0.62  # nền/bóng studio: gần như không màu, khá sáng
seen = bytearray(w * h); q = deque((x, y) for x in range(w) for y in (0, h - 1))
q.extend((x, y) for y in range(h) for x in (0, w - 1))
while q:
    x, y = q.popleft()
    if not (0 <= x < w and 0 <= y < h) or seen[y * w + x]: continue
    seen[y * w + x] = 1
    if not greyish(px[x, y]): continue
    px[x, y] = BG; q.extend(((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)))
im.save(dst)
