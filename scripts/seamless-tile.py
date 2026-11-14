"""Làm liền mép ảnh texture lặp (vỏ cây, đất…): trộn ảnh với bản dịch nửa ô theo mặt nạ mờ dần về mép,
nên khi lặp không thấy đường nối. Rồi thu về cỡ đích.

python scripts/seamless-tile.py <nguồn> <đích.png> [cỡ=512]
"""
import sys

import numpy as np
from PIL import Image

src, dst = sys.argv[1], sys.argv[2]
size = int(sys.argv[3]) if len(sys.argv) > 3 else 512
a = np.asarray(Image.open(src).convert("RGB")).astype(np.float32)
h, w = a.shape[:2]
shifted = np.roll(np.roll(a, h // 2, 0), w // 2, 1)
# Mặt nạ: 1 ở giữa ô (giữ ảnh gốc), 0 ở mép (lấy bản đã dịch — mép của nó vốn là giữa ảnh gốc nên liền)
yy, xx = np.mgrid[0:h, 0:w]
m = np.minimum(np.minimum(xx, w - 1 - xx) / (w / 2), np.minimum(yy, h - 1 - yy) / (h / 2))
m = np.clip(m * 2.2, 0, 1)[..., None] ** 1.5
out = a * m + shifted * (1 - m)
Image.fromarray(out.clip(0, 255).astype(np.uint8)).resize((size, size), Image.LANCZOS).save(dst, optimize=True)
print("saved", dst)
