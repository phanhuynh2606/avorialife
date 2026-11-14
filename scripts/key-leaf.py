"""Tách nền xanh #00FF00 của ảnh chùm lá vẽ tay → PNG trong suốt 512 px dùng làm texture tấm lá.

python scripts/key-leaf.py <ảnh nguồn> <đích.png>
Độ "xanh nền" = G - max(R, B): nền ~255, lá 40–110 → alpha chuyển mềm trong khoảng 125–190.
"""
import sys

import numpy as np
from PIL import Image

src, dst = sys.argv[1], sys.argv[2]
im = np.asarray(Image.open(src).convert("RGB")).astype(np.float32)
r, g, b = im[..., 0], im[..., 1], im[..., 2]
green = g - np.maximum(r, b)
alpha = np.clip((190 - green) / (190 - 125), 0, 1)

# Khử viền xanh: ở mép, kênh G bị trộn nền nên quá cao → kẹp G về mức xanh tối đa của lá
g = np.minimum(g, np.maximum(r, b) + 115)
rgb = np.stack([r, g, b], -1)

# Tô màu lá trung bình vào vùng trong suốt: mipmap trộn mép không ra viền đen/xanh nền
leaf = alpha > 0.95
rgb[~leaf] = rgb[leaf].mean(0)

out = np.dstack([rgb, alpha * 255]).clip(0, 255).astype(np.uint8)
Image.fromarray(out, "RGBA").resize((512, 512), Image.LANCZOS).save(dst, optimize=True)
print(f"saved {dst}  phủ lá {leaf.mean():.0%}")
