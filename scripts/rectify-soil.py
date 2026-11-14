# Nắn phẳng mặt đất từng ô trong bảng mẫu 13 trạng thái (nhìn chếch 3/4) thành texture vuông nhìn thẳng từ trên.
import sys
from PIL import Image

SRC = '.img2threejs/soil_states_reference.png'
OUT = sys.argv[1]
im = Image.open(SRC).convert('RGB')
# góc trong lòng ô (TL, TR, BR, BL) đo trên ô "dry" rồi dời theo lưới 4 cột × 3 hàng của bảng
REL = [(45, 30), (272, 30), (298, 192), (18, 190)]
TILES = {'dry': (40, 600), 'wet': (390, 600), 'dead': (1090, 320), 'tilled': (740, 30)}
N = 256


def coeffs(dst, src):
    # hệ số biến đổi phối cảnh PIL: ánh xạ điểm đích → điểm nguồn
    import numpy as np
    A, B = [], []
    for (x, y), (u, v) in zip(dst, src):
        A.append([x, y, 1, 0, 0, 0, -u * x, -u * y]); B.append(u)
        A.append([0, 0, 0, x, y, 1, -v * x, -v * y]); B.append(v)
    return np.linalg.solve(np.array(A, float), np.array(B, float)).tolist()


for name, (ox, oy) in TILES.items():
    src = [(ox + dx + float(sys.argv[2]) if len(sys.argv) > 2 else ox + dx, oy + dy) for dx, dy in REL]
    c = coeffs([(0, 0), (N, 0), (N, N), (0, N)], src)
    im.transform((N, N), Image.PERSPECTIVE, c, Image.BICUBIC).save(f'{OUT}/soil_{name}.png')
print('ok')
