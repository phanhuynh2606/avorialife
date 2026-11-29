"""Sinh dãy nhà ống theo mặt phố cho bản đồ Hà Nội (thay các hình đáy OSM lộn xộn).

Chạy sau import-osm-vector-tile.py:
  python scripts/hanoi-frontage.py in.json reserved.json out.json
reserved.json: {"polys": [[[x,y],...]], "circles": [[x,y,r]], "fill": [[x,y,r]]} — sân cổng, tiệm, lô dịch vụ… xuất từ game-config.
Chỉ lấp lòng khu trống trên bản đồ có sẵn:
  pnpm --filter @avoria/game-config build
  node scripts/hanoi-fill-reserved.cjs --output fill-reserved.json
  curl -fsSL https://tiles.openfreemap.org/planet/20261115_080022_pt/14/13009/7212.pbf -o hanoi.pbf
  python scripts/import-osm-vector-tile.py hanoi.pbf raw.json --tile 14 13009 7212 --bbox 105.8490 21.0245 105.8558 21.0330 --shift 145.47 -55.66 --source https://tiles.openfreemap.org/planet/20261115_080022_pt/14/13009/7212.pbf
  python scripts/hanoi-frontage.py fill packages/game-config/src/hanoi-map.ts fill-reserved.json --osm raw.json
  pnpm --filter @avoria/game-config build
  node scripts/hanoi-fill-reserved.cjs --preview apps/web/public/maps/hanoi-preview.json

Nắn ngõ đã duyệt, giữ lại nhà có sẵn, chỉ lấp thêm vùng ngõ được giải phóng:
  git show 3cab6f9:packages/game-config/src/hanoi-map.ts > alley-base.ts
  python scripts/hanoi-frontage.py fill packages/game-config/src/hanoi-map.ts fill-reserved.json --osm raw.json --revise-alleys-from alley-base.ts
Sau bước cắt vỉa hè, lấy bản a4792b7 làm alley-base.ts rồi chạy lại lệnh trên với --trim-sidewalks
để bỏ ngõ không phục vụ nhà, trừ khi cần giữ lối vào.

Khi bắt đầu từ bản đồ trước khi có ngõ OSM, thêm
`--append-alleys packages/game-config/src/hanoi-map.ts --reserved fill-reserved.json`
vào lệnh import bên trên. Không dùng --simplify-roads để lấy raw.json.

Mỗi nhà là hình chữ nhật, cạnh 0 là mặt tiền nhìn ra phố (front = 0), kèm style/height theo khu phố.
Nhà OSM lớn (≥ 450 m²) giữ nguyên làm khối công trình; nhà OSM nhỏ không chạm dãy mới giữ làm nền thấp phía sau.
"""

import json
import random
import subprocess
import sys
from math import atan2, cos, hypot, radians, sin

from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union
from shapely.strtree import STRtree

SIDEWALK = 2.5  # m mỗi bên, khớp SIDEWALK_WIDTH trong game-config
ROAD_W = {"primary": 12, "secondary": 10, "tertiary": 8, "trunk": 12, "minor": 5, "service": 3, "ngo": 3, "ngach": 2}

# Lô riêng (sân cổng về vườn, cây xăng, trạm sạc): neo gần vị trí mong muốn, mặt tiền quay ra phố, ngoài phố đi bộ.
# w = bề ngang mặt tiền, d = chiều sâu vào trong (m)
LOT_REQUESTS = [
    {"id": "gate:hang-trong", "anchor": (-77, 88), "w": 15.6, "d": 11.6},
    {"id": "gate:north", "anchor": (-84, -138), "w": 15.6, "d": 11.6},
    {"id": "gate:east", "anchor": (430, 200), "w": 15.6, "d": 11.6},
    {"id": "gate:south", "anchor": (-32, 324), "w": 15.6, "d": 11.6},
    {"id": "cay_xang_1", "anchor": (-185, -200), "w": 16, "d": 12},
    {"id": "cay_xang_2", "anchor": (470, -300), "w": 16, "d": 12},
    {"id": "cay_xang_3", "anchor": (460, 300), "w": 16, "d": 12},
    {"id": "tram_sac_1", "anchor": (-87, 15), "w": 14, "d": 10},
    {"id": "tram_sac_2", "anchor": (53, 387), "w": 14, "d": 10},
    {"id": "tram_sac_3", "anchor": (-107, 265), "w": 14, "d": 10},
]
# Công trình biểu tượng dựng bằng code ở game-client: hình đáy OSM thật (theo điểm POI) hoặc lô cố định.
# Hình đáy được đánh dấu glb (ẩn khối, giữ va chạm); xuất landmarks = hộp bao xoay, trục z cục bộ hướng ra phố.
LANDMARK_POINTS = {
    "mua_roi": [(254.97, -384.62)],
}
# Nhà Thờ Lớn thật nằm ở quảng trường cuối phố Nhà Thờ, mặt tiền nhìn về phía Đông dọc phố
FIXED_LANDMARKS = [
    {"id": "nha_tho_lon", "x": -176.0, "y": -59.0, "angle": 115.0, "w": 22.0, "d": 38.0},
    {"id": "buu_dien", "x": 279.5, "y": 178.0, "angle": -97.12, "w": 62, "d": 20},
]
# Hai footprint OSM chồng nhau của số 75 Đinh Tiên Hoàng; giữ khối thuộc địa riêng ở phía Nam.
POST_OFFICE_OSM_POINTS = [(275.04, 203.43), (277.83, 172.77)]
OPEN_SPACES = [
    (61.5, -426.1, 32),  # Đông Kinh Nghĩa Thục
    (340, -159, 50),     # Quảng trường / công viên bờ Đông
    (-8, -87, 24),       # Đài Vua Lê và sân Đình Nam Hương
    (444, 178, 38),      # Sân Bắc Bộ Phủ
    (288, -320, 26),     # Đền Bà Kiệu và Tượng đài Cảm Tử Quân
    (-165, -65, 24),     # Sân Nhà Thờ Lớn
    (-160, -68, 22),
    (-71, 180, 28),      # Vườn hoa Tây Sơn
    (-157, 96, 22),      # Vườn hoa Hàng Trống
    (384, 86, 48),       # Vườn hoa Lý Thái Tổ
]
LANDMARK_PADS = [
    (264, 176, 18),      # Sân trước Bưu điện
    (33.5, 175.7, 12),   # Báo Hà Nội Mới
    (274.3, 292.4, 18),  # Trung tâm Triển lãm 45 Tràng Tiền
    (-36.5, 8.4, 15),    # Apricot Hotel
    (397.2, 333.8, 15),  # Rạp Công Nhân
    (378, 355, 10),      # Kem Tràng Tiền
]


def footprint(h):
    g = Polygon([(p["x"], p["y"]) for p in h["outline"]],
                [[(p["x"], p["y"]) for p in ring] for ring in h.get("holes", [])])
    return g if g.is_valid else g.buffer(0)


def outline(ring):
    return [{"x": round(x, 2), "y": round(y, 2)} for x, y in ring.coords]


def post_office_source(g):
    return any(g.contains(Point(x, y)) for x, y in POST_OFFICE_OSM_POINTS)


def front_clearance():
    from shapely.geometry import box

    return unary_union([box(256, 132, 295, 214)] + [Point(x, y).buffer(r) for x, y, r in LANDMARK_PADS])


def rect(x, y, angle, w, dd):
    a = radians(angle)
    zx, zy = sin(a), cos(a)
    xx, xy = cos(a), -sin(a)
    return Polygon([(x + xx * sx * w / 2 + zx * sz * dd / 2, y + xy * sx * w / 2 + zy * sz * dd / 2)
                    for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))])


def landmark_collision(landmark, inset=0):
    g = rect(landmark["x"], landmark["y"], landmark["angle"], landmark["w"] - inset, landmark["d"] - inset)
    return {"outline": outline(g.exterior), "glb": True, "height": 20}


def trim_post_office_neighbor(h, collision):
    g = footprint(h)
    if not g.intersects(collision):
        return h
    remainder = g.difference(collision)
    if remainder.geom_type != "Polygon":
        raise ValueError("Unexpected footprint at the Hanoi post office boundary")
    result = {**h, "outline": outline(remainder.exterior)}
    result.pop("holes", None)
    if remainder.interiors:
        result["holes"] = [outline(ring) for ring in remainder.interiors]
    return result

# Khớp WALKING_STREET_NAMES / streetRadius / lakeRadius trong game-config
WALKING_STREET_NAMES = {
    "Phố Đinh Tiên Hoàng", "Phố Lê Thái Tổ", "Phố Hàng Khay", "Phố Tràng Tiền", "Phố Đinh Lễ", "Phố Lê Thạch",
    "Phố Lê Lai", "Phố Trần Nguyên Hãn", "Phố Hàng Dầu", "Phố Lò Sũ", "Phố Hồ Hoàn Kiếm", "Phố Cầu Gỗ",
    "Phố Báo Khánh", "Phố Hàng Bài",
}

# Kiểu mặt tiền (index vào profiles của game-client/hanoi-houses.ts)
STUCCO_YELLOW, SHOPHOUSE, BRICK, STUCCO_GREEN, SHOPHOUSE_WARM, MODERN = range(6)


def district(x, y):
    """Phố cổ phía Bắc · khu Pháp phía Đông/Nam hồ · phía Tây hồ (xen kẽ)."""
    if y < -330 or (x < -60 and y < -120):
        return "old"
    if x > 230 or y > 240:
        return "french"
    return "west"


def style_for(dist, rng):
    if dist == "old":
        style = rng.choice([SHOPHOUSE, SHOPHOUSE_WARM, BRICK, SHOPHOUSE])
        floors = rng.choice([2, 2, 3, 3, 4])
        floor_h = 3.1
    elif dist == "french":
        style = rng.choice([STUCCO_YELLOW, STUCCO_YELLOW, STUCCO_GREEN, SHOPHOUSE_WARM])
        floors = rng.choice([2, 3, 3])
        floor_h = 3.6
    else:
        style = rng.choice([STUCCO_YELLOW, SHOPHOUSE, SHOPHOUSE_WARM, STUCCO_GREEN, MODERN])
        floors = rng.choice([3, 3, 4, 4, 5])
        floor_h = 3.2
    return style, round(floors * floor_h, 2)


def main(src, reserved_path, out):
    d = json.load(open(src, encoding="utf-8"))
    reserved = json.load(open(reserved_path, encoding="utf-8"))
    streets = [
        r for r in d["roads"]
        if r["kind"] in ROAD_W and r["kind"] != "service" and len(r["line"]) > 1
    ]
    paths = [r for r in d["roads"] if r["kind"] not in ROAD_W and len(r["line"]) > 1]

    def line(r):
        return LineString([(p["x"], p["y"]) for p in r["line"]])

    poly = footprint

    # Không gian không được xây: lòng đường + vỉa hè, lối đi bộ, mặt nước, vườn hoa, ô dành riêng
    corridor = unary_union(
        [line(r).buffer(ROAD_W[r["kind"]] / 2 + SIDEWALK, cap_style="flat") for r in streets]
        + [line(r).buffer(ROAD_W[r["kind"]] / 2 + SIDEWALK) for r in streets]
        + [line(r).buffer(1.6) for r in paths]
    )
    water = [poly(w) for w in d["water"]]
    lake = max(water, key=lambda g: g.area)
    parks = [poly(g) for g in d["greenery"]]
    blocked = unary_union(
        [corridor]
        + [w.buffer(2) for w in water]
        + [g.buffer(1) for g in parks]
        + [Polygon(p).buffer(1) for p in reserved["polys"]]
        + [Point(x, y).buffer(r) for x, y, r in reserved["circles"]]
    )
    b = d["bounds"]
    inside = Polygon([(b["west"] + 4, b["north"] + 4), (b["east"] - 4, b["north"] + 4), (b["east"] - 4, b["south"] - 4), (b["west"] + 4, b["south"] - 4)])

    zone_lines = unary_union([line(r) for r in streets if r.get("name") in WALKING_STREET_NAMES])
    big_osm = [poly(h) for h in d["buildings"] if poly(h).area >= 450 or lake.buffer(-1).contains(poly(h).centroid)]

    lots = [dict(l, entrance={"x": l["x"], "y": l["y"]}, street="") for l in FIXED_LANDMARKS]
    lot_polys = [rect(l["x"], l["y"], l["angle"], l["w"], l["d"]) for l in FIXED_LANDMARKS]
    blocked = unary_union([blocked] + [g.buffer(1) for g in lot_polys])
    for req in LOT_REQUESTS:
        ax, ay = req["anchor"]
        best = None
        for road in streets:
            ln = line(road)
            if ln.distance(Point(ax, ay)) > 220:
                continue
            half = ROAD_W[road["kind"]] / 2 + SIDEWALK + 0.2
            pts = road["line"]
            for i in range(1, len(pts)):
                a, c = pts[i - 1], pts[i]
                seg = hypot(c["x"] - a["x"], c["y"] - a["y"])
                if seg < req["w"] + 2:
                    continue
                ux, uy = (c["x"] - a["x"]) / seg, (c["y"] - a["y"]) / seg
                t = req["w"] / 2 + 1
                while t < seg - req["w"] / 2 - 1:
                    for side in (-1, 1):
                        nx, ny = -uy * side, ux * side
                        fx, fy = a["x"] + ux * t + nx * half, a["y"] + uy * t + ny * half
                        cx, cy = fx + nx * req["d"] / 2, fy + ny * req["d"] / 2
                        score = hypot(cx - ax, cy - ay)
                        if best and score >= best[0]:
                            continue
                        hw, hd = req["w"] / 2, req["d"] / 2
                        g = Polygon([
                            (cx - ux * hw - nx * hd, cy - uy * hw - ny * hd),
                            (cx + ux * hw - nx * hd, cy + uy * hw - ny * hd),
                            (cx + ux * hw + nx * hd, cy + uy * hw + ny * hd),
                            (cx - ux * hw + nx * hd, cy - uy * hw + ny * hd),
                        ])
                        if not inside.contains(g) or blocked.intersects(g.buffer(-0.05)):
                            continue
                        if any(b.intersects(g) for b in big_osm) or any(o.intersects(g.buffer(1)) for o in lot_polys):
                            continue
                        if zone_lines.distance(Point(cx, cy)) < 9 + hd or lake.distance(Point(cx, cy)) < 32 + hd:
                            continue
                        # trạm là điểm dịch vụ: cách mọi điểm dịch vụ khác (và trạm khác) ≥ 40 m như luật serviceLots
                        if not req["id"].startswith("gate:") and any(
                            hypot(cx - px, cy - py) < 40
                            for px, py in reserved.get("spacing", []) + [(l["x"], l["y"]) for l in lots if not l["id"].startswith("gate:")]
                        ):
                            continue
                        # trạm xăng/sạc không đứng sát công trình biểu tượng
                        if not req["id"].startswith("gate:") and any(hypot(cx - l["x"], cy - l["y"]) < 60 for l in FIXED_LANDMARKS):
                            continue
                        # trục z cục bộ của lô = hướng ra phố (-n); góc theo quy ước courtPoint (z → (sin, cos))
                        zx, zy = -nx, -ny
                        entrance = (fx - nx * (SIDEWALK / 2 + 0.2), fy - ny * (SIDEWALK / 2 + 0.2))
                        best = (score, g, {
                            "id": req["id"], "x": round(cx, 2), "y": round(cy, 2),
                            "angle": round(atan2(zx, zy) * 180 / 3.141592653589793, 2),
                            "w": req["w"], "d": req["d"],
                            "entrance": {"x": round(entrance[0], 2), "y": round(entrance[1], 2)},
                            "street": road.get("name", ""),
                        })
                    t += 2
        if not best:
            raise SystemExit(f"không tìm được lô cho {req['id']}")
        lots.append(best[2])
        lot_polys.append(best[1])
        print("lot", req["id"], best[2]["x"], best[2]["y"], best[2]["street"], "cách neo %.0f m" % best[0])
    d["lots"] = lots
    blocked = unary_union([blocked] + [g.buffer(0.5) for g in lot_polys])

    houses = []
    placed = []
    front_reserved = front_clearance()

    def free(g):
        if not inside.contains(g) or blocked.intersects(g) or front_reserved.intersects(g):
            return False
        return not any(o.intersects(g) for o in placed_near(g))

    def placed_near(g):
        return [placed[i] for i in STRtree(placed).query(g)] if placed else []

    for road in sorted(streets, key=lambda r: -line(r).length):
        rng = random.Random(f"{road.get('name', '')}:{road['id']}")
        half = ROAD_W[road["kind"]] / 2 + SIDEWALK + 0.15
        pts = road["line"]
        for i in range(1, len(pts)):
            a, c = pts[i - 1], pts[i]
            seg = hypot(c["x"] - a["x"], c["y"] - a["y"])
            if seg < 6:
                continue
            ux, uy = (c["x"] - a["x"]) / seg, (c["y"] - a["y"]) / seg
            for side in (-1, 1):
                # pháp tuyến hướng ra xa tim đường
                nx, ny = -uy * side, ux * side
                t = 1.0
                while t < seg - 3:
                    w = rng.uniform(4.0, 6.5)
                    depth = rng.uniform(11, 15)
                    if t + w > seg - 0.5:
                        break
                    fx, fy = a["x"] + ux * t + nx * half, a["y"] + uy * t + ny * half
                    corners = [
                        (fx, fy),
                        (fx + ux * w, fy + uy * w),
                        (fx + ux * w + nx * depth, fy + uy * w + ny * depth),
                        (fx + nx * depth, fy + ny * depth),
                    ]
                    # cạnh 0 (mặt tiền) phải chạy ngược chiều kim đồng hồ quanh nhà để pháp tuyến ngoài hướng ra phố
                    g = Polygon(corners)
                    if not g.exterior.is_ccw:
                        corners = [corners[1], corners[0], corners[3], corners[2]]
                        g = Polygon(corners)
                    if free(g):
                        placed.append(g)
                        cx, cy = g.centroid.x, g.centroid.y
                        style, height = style_for(district(cx, cy), rng)
                        houses.append({
                            "outline": [{"x": round(x, 2), "y": round(y, 2)} for x, y in corners + [corners[0]]],
                            "height": height, "style": style, "front": 0,
                            "street": road.get("name", ""),
                        })
                        t += w
                    else:
                        t += 1.0
    front_union = unary_union(placed).buffer(0.6) if placed else Polygon()

    kept = []
    post_office = next(l for l in FIXED_LANDMARKS if l["id"] == "buu_dien")
    post_office_buffer = poly(landmark_collision(post_office)).buffer(0.4)
    for h in d["buildings"]:
        g = poly(h)
        if g.is_empty or post_office_source(g):
            continue
        h = trim_post_office_neighbor(h, post_office_buffer)
        g = poly(h)
        if lake.buffer(-1).contains(g.centroid):
            # đảo Ngọc Sơn, Tháp Rùa, mặt cầu: GLB vẽ thay nhưng vẫn giữ va chạm
            kept.append({**h, "glb": True})
            continue
        if g.area >= 450 and not corridor.buffer(-0.5).contains(g.centroid):
            kept.append({**h, "style": MODERN if g.area > 1500 else STUCCO_YELLOW, "big": True})
            continue
        if g.intersects(front_union) or g.intersects(corridor) or blocked.intersects(g.buffer(-0.3)):
            continue
        # nền phía sau dãy mặt phố: thấp, không chi tiết mặt tiền
        kept.append({**h, "height": min(h.get("height", 7), 8), "back": True})

    # công trình biểu tượng trên hình đáy OSM: ẩn khối (glb) + hộp bao xoay hướng ra phố gần nhất
    landmarks = [dict(l) for l in FIXED_LANDMARKS]
    for name, pts in LANDMARK_POINTS.items():
        shapes = [h for h in kept if any(poly(h).contains(Point(px, py)) for px, py in pts)]
        if not shapes:
            continue
        for h in shapes:
            h["glb"] = True
            h.pop("big", None)
        footprint = unary_union([poly(h) for h in shapes])
        box_ = footprint.minimum_rotated_rectangle
        cs = list(box_.exterior.coords)[:4]
        c = box_.centroid
        near = min(streets, key=lambda r: line(r).distance(c))
        q = line(near).interpolate(line(near).project(c))
        best = None
        for i in range(4):
            (x1, y1), (x2, y2) = cs[i], cs[(i + 1) % 4]
            mx, my = (x1 + x2) / 2, (y1 + y2) / 2
            dist = hypot(q.x - mx, q.y - my)
            if best is None or dist < best[0]:
                best = (dist, i)
        i = best[1]
        (x1, y1), (x2, y2) = cs[i], cs[(i + 1) % 4]
        (x3, y3) = cs[(i + 2) % 4]
        w = hypot(x2 - x1, y2 - y1)
        dd = hypot(x3 - x2, y3 - y2)
        mx, my = (x1 + x2) / 2, (y1 + y2) / 2
        zx, zy = (mx - c.x) / (dd / 2), (my - c.y) / (dd / 2)
        landmarks.append({"id": name, "x": round(c.x, 2), "y": round(c.y, 2),
                          "angle": round(atan2(zx, zy) * 180 / 3.141592653589793, 2), "w": round(w, 2), "d": round(dd, 2)})
    d["landmarks"] = landmarks
    for l in FIXED_LANDMARKS:
        kept.append(landmark_collision(l, inset=1 if l["id"] == "nha_tho_lon" else 0))

    obstacles = [poly(h) for h in kept if h.get("big") or h.get("glb")]
    out_buildings = list(kept)
    for h in houses:
        g = Polygon([(p["x"], p["y"]) for p in h["outline"]])
        if any(obstacle.intersects(g) for obstacle in obstacles):
            continue
        out_buildings.append(h)
    for i, h in enumerate(out_buildings):
        h["id"] = i
    source = [poly(h) for h in d["buildings"] if not post_office_source(poly(h))]
    fill = fill_blocks(d, out_buildings, reserved.get("fill", []), source)
    out_buildings.extend({**h, "id": i} for i, h in enumerate(fill, len(out_buildings)))
    d["buildings"] = out_buildings
    json.dump(d, open(out, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print("frontage", len(houses), "kept osm", len(kept), "total", len(out_buildings))


# id lô cố định game-config tham chiếu (BIKE_SHOP_LOT_ID, SALON_LOT_ID): không bao giờ ẩn để mở ngõ
PROTECTED_IDS = {588, 726}
ALLEY_PRIORITY_AREAS = [(369.87, 210.43), (-170.96, 227.57)]
# Lõi khối phố: chỉ 1 ngõ chính 3,5 m chạy thẳng ra phố (luôn thông, đi được), còn lại nhà sát vai kín khối —
# không chừa ngách song song (ngách cụt, không nối ra phố chỉ thành khe tối vô dụng). clear: lùi khỏi nhà/đường có sẵn.
FILL = {"ngo": 3.5, "clear": 0.4, "w": (4, 7), "d": (7, 10), "floors": (2, 4), "floor_h": 3.2,
        "min_free": 120, "min_house": 14, "front_reach": 9.0}
# khu Pháp (Tràng Tiền, phía Đông hồ): khối nhà lớn 3–5 tầng thay cho nhà ống hẹp
FILL_FRENCH = {"w": (12, 20), "d": (12, 18), "floors": (3, 5), "floor_h": 3.6}


def infill_reserve(d, buildings):
    return unary_union(
        [Point(x, y).buffer(r) for x, y, r in OPEN_SPACES + LANDMARK_PADS]
        + [footprint(g) for g in d["greenery"]]
        + [footprint(h) for h in buildings if h.get("glb")]
        # Không lấp sân quanh các khối thật lớn ở khu phố Pháp.
        + [g.buffer(8) for h in buildings if h.get("big")
           for g in [footprint(h)] if district(g.centroid.x, g.centroid.y) == "french"]
    )


def dense_fabric(source):
    tree = STRtree(source)

    def allows(g):
        center = g.centroid
        french = district(center.x, center.y) == "french"
        if not len(tree.query(center, predicate="dwithin", distance=5 if french else 7)):
            return False
        sample = center.buffer(30)
        mapped = unary_union([source[i] for i in tree.query(sample, predicate="intersects")])
        return mapped.intersection(sample).area >= sample.area * (0.35 if french else 0.25)

    return allows


def open_alleys(d, buildings, reserved):
    """Chỉ mở ngõ ở khoảng trống lớn có khe sẵn ra đường, không ẩn nhà."""
    from shapely.geometry import box
    from shapely.ops import nearest_points, polylabel, substring

    d["roads"] = [r for r in d["roads"] if not r.get("generated")]
    roads = [r for r in d["roads"] if len(r["line"]) > 1]
    lines = [LineString([(p["x"], p["y"]) for p in r["line"]]) for r in roads]
    allowed = [line for r, line in zip(roads, lines) if r.get("name") or r["kind"] in ("ngo", "ngach")]
    if not allowed:
        return [], set()
    house_buffers = [footprint(h).buffer(1.5) for h in buildings]
    reserves = unary_union(
        [footprint(w).buffer(4.5) for w in d["water"]]
        + [footprint(g).buffer(1.5) for g in d["greenery"]]
        + [Point(x, y).buffer(radius + 1.5) for x, y, radius in reserved]
        + [infill_reserve(d, buildings).buffer(1.5)]
    )
    forbidden = unary_union([reserves, *house_buffers])
    widths = {**ROAD_W, "path": 1.8, "footway": 1.8, "steps": 1.8}
    road_area = unary_union([line.buffer(widths.get(r["kind"], 1.8) / 2 +
        (0 if r["kind"] in ("ngo", "ngach", "path", "footway", "steps") else SIDEWALK) + 0.5)
        for r, line in zip(roads, lines)])
    b = d["bounds"]
    free = box(b["west"] + 4, b["north"] + 4, b["east"] - 4, b["south"] - 4).difference(unary_union([forbidden, road_area]))
    tree = STRtree(allowed)
    generated = []
    accessible = []
    inaccessible = []
    mouths = set()
    for region in getattr(free, "geoms", [free]):
        if region.geom_type != "Polygon" or region.area < 400:
            continue
        centers = [region.representative_point(), polylabel(region, tolerance=2)]
        interior = region.buffer(-4)
        options = sorted(tree.query(region, predicate="dwithin", distance=18),
                         key=lambda i: (allowed[int(i)].distance(region), int(i)))
        for index in options:
            road = allowed[int(index)]
            border, nearest = nearest_points(region, road)
            primary = LineString([nearest, border, centers[0]])
            anchors = [nearest]
            nearby = road.intersection(region.buffer(18))
            for part in getattr(nearby, "geoms", [nearby]):
                if part.geom_type == "LineString":
                    anchors.extend(part.interpolate(i) for i in range(0, int(part.length) + 1, 3))
            candidates = [primary, *(LineString([target, center]) for center in centers for target in anchors)]
            if not interior.is_empty:
                candidates.extend(LineString([target, nearest_points(target, interior)[1]]) for target in anchors)
            for direct in candidates:
                if direct.length < 6:
                    continue
                line = substring(direct, 0, min(direct.length, 40))
                line = LineString([(round(x, 2), round(y, 2)) for x, y in line.coords])
                if line.intersection(region).length < 6 or line.intersection(forbidden).length > 0.001:
                    continue
                generated.append(line)
                accessible.append(region)
                break
            else:
                continue
            break
        else:
            if any(region.covers(Point(x, y)) for x, y in ALLEY_PRIORITY_AREAS):
                line, mouth = priority_alley(region, allowed, house_buffers, buildings, reserves)
                if line is not None:
                    generated.append(line)
                    accessible.append(region)
                    if mouth is not None:
                        mouths.add(mouth)
                        buildings[mouth]["hidden3d"] = True
                        print("hidden", buildings[mouth]["id"], "generated alley mouth")
                    continue
            inaccessible.append(region)
    next_id = max(r["id"] for r in d["roads"]) + 1
    for line in generated:
        d["roads"].append({"id": next_id, "kind": "ngo", "generated": True,
                           "line": [{"x": round(x, 2), "y": round(y, 2)} for x, y in line.coords]})
        next_id += 1
    print("open alleys", len(generated), "metres", round(sum(line.length for line in generated)))
    print("without a 3 m connection", [(round(p.centroid.x, 2), round(p.centroid.y, 2), round(p.area))
                                      for p in sorted(inaccessible, key=lambda p: p.area, reverse=True)[:5]])
    return accessible, {buildings[i]["id"] for i in mouths}


def priority_alley(region, streets, house_buffers, buildings, reserves):
    """Hai vùng ưu tiên: thử một khúc gấp, sau đó mới xét một nhà ở miệng ngõ."""
    from shapely.ops import nearest_points, substring

    protected = PROTECTED_IDS | set(json.loads(subprocess.check_output(
        ["node", "scripts/hanoi-fill-reserved.cjs", "--mouth-protected"], text=True)))
    house_tree = STRtree(house_buffers)
    interior = region.buffer(-4)
    if interior.is_empty:
        return None, None
    alternative = None
    for street in sorted(streets, key=region.distance):
        if street.distance(region) > 34:
            break
        nearby = street.intersection(region.buffer(34))
        anchors = [nearest_points(street, region)[0]]
        for part in getattr(nearby, "geoms", [nearby]):
            if part.geom_type == "LineString":
                anchors.extend(part.interpolate(n) for n in range(0, int(part.length) + 1, 3))
        for anchor in anchors:
            end = nearest_points(anchor, interior)[1]
            dx, dy = end.x - anchor.x, end.y - anchor.y
            length = hypot(dx, dy)
            if not length:
                continue
            for ratio in (0.25, 0.5, 0.75):
                for offset in (0, 3, -3, 6, -6, 9, -9, 12, -12):
                    bend = (anchor.x + dx * ratio - dy / length * offset,
                            anchor.y + dy * ratio + dx / length * offset)
                    path = LineString([anchor.coords[0], bend, end.coords[0]])
                    path = substring(path, 0, min(40, path.length))
                    path = LineString([(round(x, 2), round(y, 2)) for x, y in path.coords])
                    if path.intersection(region).length < 6 or path.intersection(reserves).length > 0.001:
                        continue
                    hits = [int(i) for i in house_tree.query(path, predicate="intersects")
                            if path.intersection(house_buffers[int(i)]).length > 0.001]
                    if not hits:
                        return path, None
                    if len(hits) != 1 or alternative is not None:
                        continue
                    i = hits[0]
                    house = buildings[i]
                    edge = house.get("front")
                    if (edge is None or house["id"] in protected or house.get("glb") or house.get("big")
                            or house.get("minHeight") or house.get("back")):
                        continue
                    a, b = house["outline"][edge:edge + 2]
                    if hypot(a["x"] - b["x"], a["y"] - b["y"]) <= 6:
                        alternative = (path, i)
    return alternative or (None, None)


def waiting_plots(d, buildings, reserved):
    """Chọn lô đất có mặt tiền trực tiếp, trước khi lấp nhà vào vùng còn lại."""
    from shapely.geometry import box
    from shapely.geometry.polygon import orient
    from shapely.prepared import prep

    roads = [r for r in d["roads"] if len(r["line"]) > 1]
    lines = [LineString([(p["x"], p["y"]) for p in r["line"]]) for r in roads]
    widths = {**ROAD_W, "path": 1.8, "footway": 1.8, "steps": 1.8}
    occupied = unary_union(
        [line.buffer(widths.get(r["kind"], 1.8) / 2 + (0 if r["kind"] in ("ngo", "ngach", "path", "footway", "steps") else SIDEWALK) + 0.5)
         for r, line in zip(roads, lines)]
        + [footprint(h) for h in buildings]
        + [footprint(w).buffer(3) for w in d["water"]]
        + [footprint(g).buffer(1) for g in d["greenery"]]
        + [Point(x, y).buffer(radius) for x, y, radius in reserved]
        + [infill_reserve(d, buildings)]
    )
    b = d["bounds"]
    free = prep(box(b["west"] + 4, b["north"] + 4, b["east"] - 4, b["south"] - 4).difference(occupied))
    candidates = []
    for road, line in zip(roads, lines):
        if not road.get("name") and road["kind"] not in ("ngo", "ngach"):
            continue
        for a, b in zip(line.coords, list(line.coords)[1:]):
            length = hypot(b[0] - a[0], b[1] - a[1])
            if length < 6.1:
                continue
            ux, uy = (b[0] - a[0]) / length, (b[1] - a[1]) / length
            for side in (-1, 1):
                nx, ny = -uy * side, ux * side
                for slot in range(int((length - 6.1) // 1.5) + 1):
                    along = slot * 1.5
                    for width, depth in ((6.1, 24.8), (7.6, 20), (8, 19), (9, 17), (10, 15.1),
                                         (11, 14), (12, 13), (13, 12), (15, 10.1), (18, 8.55), (12, 20),
                                         (15, 25), (20, 25), (16, 26)):
                        if along + width > length:
                            continue
                        off = widths.get(road["kind"], 1.8) / 2 + (0 if road["kind"] in ("ngo", "ngach") else SIDEWALK) + 0.55
                        x, y = a[0] + ux * along + nx * off, a[1] + uy * along + ny * off
                        shape = orient(Polygon([(x, y), (x + ux * width, y + uy * width),
                            (x + ux * width + nx * depth, y + uy * width + ny * depth),
                            (x + nx * depth, y + ny * depth)]), sign=1)
                        if not free.contains(shape):
                            continue
                        ring = list(shape.exterior.coords)
                        front = min(range(len(ring) - 1), key=lambda i: line.distance(Point(
                            (ring[i][0] + ring[i+1][0]) / 2, (ring[i][1] + ring[i+1][1]) / 2)))
                        candidates.append((district(shape.centroid.x, shape.centroid.y), road, shape, front))
    selected = []

    def fits(item, others):
        return all(item[2].buffer(0.5).disjoint(chosen[2]) for chosen in others)

    def take(condition):
        for item in candidates:
            if sum(chosen[0] == item[0] for chosen in selected) < 6 and condition(item) and fits(item, selected):
                selected.append(item)
                return True
        return False

    alley = lambda item: item[1]["kind"] in ("ngo", "ngach")
    west = [item for item in candidates if item[0] == "west"]
    # Lô ngõ phía Tây hiếm nhất, tìm nhóm ba lô tương thích trước khi chọn các khu khác.
    for first in filter(alley, west):
        compatible = [item for item in west if fits(item, [first])]
        pair = next(((a, b) for a in compatible if not alley(a)
                     for b in compatible if fits(b, [a])), None)
        if pair:
            selected.extend((first, *pair))
            break
    for dist in ("old", "west", "french"):
        for lower, upper in ((400, 601), (150, 250)):
            if not any(chosen[0] == dist and lower <= chosen[2].area < upper for chosen in selected):
                take(lambda item: item[0] == dist and lower <= item[2].area < upper)
    for _ in range(5 - sum(map(alley, selected))):
        take(alley)
    for lower, upper in ((150, 200), (200, 350), (350, 601)) * 4:
        if len(selected) >= 15:
            break
        take(lambda item: lower <= item[2].area < upper)
    counts = {}
    plots = []
    for dist, road, shape, front in selected:
        counts[dist] = counts.get(dist, 0) + 1
        plots.append({"id": f"plot:{dist}-{counts[dist]}", "outline": outline(shape.exterior), "front": front,
                      "street": road.get("name") or "Ngõ", "area": round(shape.area, 2), "district": dist})
    print("waiting plots", len(plots), counts)
    return plots


def fill_blocks(d, buildings, reserved, source, accessible=(), released=None, access=None):
    """Lấp lòng khu phố trống (OSM không có nhà) bằng lô nhà 2–4 tầng cách nhau ngõ 1,6 m.

    reserved: [[x, y, r], …] điểm chừa trống (cổng, lô dịch vụ, quảng trường, NPC).
    """
    from shapely.affinity import rotate
    from shapely.geometry import box

    def poly(o):
        g = Polygon([(q["x"], q["y"]) for q in o])
        return g if g.is_valid else g.buffer(0)

    occ = unary_union(
        [LineString([(p["x"], p["y"]) for p in r["line"]]).buffer(ROAD_W.get(r["kind"], 1.6) / 2 + (0 if r["kind"] in ("ngo", "ngach") else SIDEWALK) + 0.5)
         for r in d["roads"] if len(r["line"]) > 1]
        + [poly(b["outline"]) for b in buildings]
        + [poly(w["outline"]).buffer(3) for w in d["water"]]
        + [poly(g["outline"]).buffer(1) for g in d["greenery"]]
        + [Point(x, y).buffer(r) for x, y, r in reserved]
        + [poly(plot["outline"]).buffer(FILL["clear"]) for plot in d.get("plots", [])]
        + [infill_reserve(d, buildings)]
        + ([access] if access is not None else [])
    )
    b = d["bounds"]
    free = box(b["west"] + 4, b["north"] + 4, b["east"] - 4, b["south"] - 4).difference(occ.buffer(FILL["clear"]))
    out = []
    named = [r for r in d["roads"] if len(r["line"]) > 1 and r["kind"] in ROAD_W and r["kind"] != "service"]
    road_lines = [LineString([(p["x"], p["y"]) for p in r["line"]]) for r in named]
    road_tree = STRtree(road_lines)
    allows = dense_fabric(source)
    opened = STRtree(accessible)

    def street_front(pts):
        """Cạnh quay ra phố xe chạy gần nhất (trong front_reach m, pháp tuyến hướng ra phố) → mặt tiền dựng đủ chi tiết."""
        best = None
        cx = sum(p[0] for p in pts[:-1]) / (len(pts) - 1)
        cy = sum(p[1] for p in pts[:-1]) / (len(pts) - 1)
        for e in range(len(pts) - 1):
            (ax, ay), (bx, by) = pts[e], pts[e + 1]
            ln = hypot(bx - ax, by - ay)
            if ln < 3:
                continue
            mx, my = (ax + bx) / 2, (ay + by) / 2
            m = Point(mx, my)
            i = road_tree.nearest(m)
            dist = road_lines[int(i)].distance(m)
            q = road_lines[int(i)].interpolate(road_lines[int(i)].project(m))
            outward = (mx - cx) * (q.x - mx) + (my - cy) * (q.y - my) > 0
            if dist < FILL["front_reach"] + ROAD_W[named[int(i)]["kind"]] / 2 and outward and (best is None or dist < best[0]):
                best = (dist, e, named[int(i)].get("name"), named[int(i)]["kind"])
        return best
    for region in getattr(free, "geoms", [free]):
        if region.area < FILL["min_free"]:
            continue
        for region in getattr(region, "geoms", [region]):
          if region.area < FILL["min_free"] / 4:
            continue
          rng = random.Random(f"fill:{round(region.centroid.x)}:{round(region.centroid.y)}")
          size = {**FILL, **FILL_FRENCH} if district(region.centroid.x, region.centroid.y) == "french" else FILL
          mrr = region.minimum_rotated_rectangle
          cs = list(mrr.exterior.coords)
          ang = atan2(cs[1][1] - cs[0][1], cs[1][0] - cs[0][0])
          # quét theo hướng cạnh dài của vùng: cặp 2 dãy quay lưng nhau rồi 1 ngách, ô mép vùng cắt theo vùng (không bỏ trống)
          local = rotate(region, -ang, origin=(0, 0), use_radians=True)
          x0, y0, x1, y1 = local.bounds
          y = y0
          while y < y1:
              dd = rng.uniform(*size["d"])
              x = x0
              while x < x1:
                  w = rng.uniform(*size["w"])
                  cell = box(x, y, x + w, y + dd).intersection(local)
                  for part in getattr(cell, "geoms", [cell]):
                      if part.geom_type != "Polygon" or part.area < FILL["min_house"]:
                          continue
                      simpler = part.simplify(0.2)
                      g = rotate(simpler if part.covers(simpler) else part, ang, origin=(0, 0), use_radians=True)
                      if released is not None:
                          if g.intersection(released).area < 1:
                              continue
                      elif not allows(g) and not len(opened.query(g.representative_point(), predicate="within")):
                          continue
                      pts = list(g.exterior.coords)
                      if not g.exterior.is_ccw:
                          pts = pts[::-1]
                      floors = rng.randint(*size["floors"])
                      house = {
                          # Giữ đủ chữ số để cạnh chung sau khi xoay không chồng qua đường quét.
                          "outline": [{"x": round(px, 3), "y": round(py, 3)} for px, py in pts],
                          "height": round(floors * size["floor_h"] + rng.uniform(-0.4, 0.6), 2),
                          "fill": True,
                      }
                      if g.interiors:
                          house["holes"] = [[{"x": round(px, 3), "y": round(py, 3)} for px, py in ring.coords]
                                            for ring in g.interiors]
                      front = street_front(pts)
                      if front:
                          house["front"] = front[1]
                          if front[2] and front[3] not in ("ngo", "ngach"):
                              house["street"] = front[2]
                          if front[3] in ("ngo", "ngach"):
                              house["height"] = round(rng.randint(2, 3) * size["floor_h"], 2)
                      else:
                          # Nhà trong lõi khối giữ lại, mặt dài hướng về lối gần nhất.
                          edges = [(i, hypot(pts[i+1][0]-pts[i][0], pts[i+1][1]-pts[i][1])) for i in range(len(pts)-1)]
                          longest = max(length for _, length in edges)
                          candidates = [i for i, length in edges if length >= longest * 0.8]
                          house["front"] = min(candidates, key=lambda i: road_lines[int(road_tree.nearest(
                              Point((pts[i][0] + pts[i+1][0]) / 2, (pts[i][1] + pts[i+1][1]) / 2)))].distance(
                              Point((pts[i][0] + pts[i+1][0]) / 2, (pts[i][1] + pts[i+1][1]) / 2)))
                          house["inner"] = True
                      out.append(house)
                  x += w
              y += dd
    print("fill", len(out))
    # Dải hẹp quanh nhà không phải lô xây. Đếm lại mảng có bề rộng tối thiểu bằng ngõ.
    remaining = free.difference(unary_union([footprint(h) for h in out])).buffer(-1.5).buffer(1.5)
    regions = sorted((p for p in getattr(remaining, "geoms", [remaining]) if not p.is_empty),
                     key=lambda p: p.area, reverse=True)
    print("vacant", round(sum(p.area for p in regions)), "m2; largest",
          [(round(p.centroid.x, 2), round(p.centroid.y, 2), round(p.area)) for p in regions[:5]])
    return out


PREFIX = "JSON.parse(" + chr(10) + "  "


def hide_overlaps(d, buildings):
    """Ẩn nhà nhỏ hơn hoặc lấn lòng đường; giữ nguyên các footprint đã bảo vệ."""
    landmarks = set(json.loads(subprocess.check_output(["node", "scripts/hanoi-fill-reserved.cjs", "--landmarks"], text=True)))
    visible = [b for b in buildings if not b.get("hidden3d") and not b.get("glb") and b["id"] not in landmarks]
    shapes = [footprint(b).buffer(0) for b in visible]
    tree = STRtree(shapes)
    hidden = {}
    for i, shape in enumerate(shapes):
        for j in tree.query(shape, predicate="intersects"):
            j = int(j)
            if j <= i or i in hidden or j in hidden or shape.intersection(shapes[j]).area <= 0.1:
                continue
            loser = i if shapes[i].area < shapes[j].area else j
            if visible[loser]["id"] in PROTECTED_IDS:
                loser = j if loser == i else i
            if visible[loser]["id"] in PROTECTED_IDS:
                raise ValueError(f"protected overlap: {visible[i]['id']} / {visible[j]['id']}")
            hidden[loser] = f"overlap {visible[j if loser == i else i]['id']}"
    widths = {**ROAD_W, "path": 1.8, "footway": 1.8, "steps": 1.8, "cycleway": 1.8}
    roads = [(r, LineString([(p["x"], p["y"]) for p in r["line"]]).buffer(widths.get(r["kind"], 5) / 2, cap_style="flat"))
             for r in d["roads"] if len(r["line"]) > 1]
    road_tree = STRtree([g for _, g in roads])
    for i, shape in enumerate(shapes):
        if i in hidden:
            continue
        for j in road_tree.query(shape, predicate="intersects"):
            road, area = roads[int(j)]
            if shape.intersection(area).area <= 0.1:
                continue
            if visible[i]["id"] in PROTECTED_IDS:
                raise ValueError(f"protected house {visible[i]['id']} intersects road {road['id']}")
            hidden[i] = f"road {road['id']}"
            break
    if len(hidden) > 60:
        raise ValueError(f"requires approval to hide {len(hidden)} houses: {hidden}")
    for i, reason in hidden.items():
        visible[i]["hidden3d"] = True
        print("hidden", visible[i]["id"], reason)
    return len(hidden)


def fill_existing(map_ts, reserved_path, osm_path, revise_from=None, trim_only=False):
    """Chạy riêng bước lấp lên hanoi-map.ts có sẵn, dùng footprint OSM gốc làm mật độ."""
    s = open(map_ts, encoding="utf-8").read()
    key = "export const HANOI_BASE_MAP: HanoiMap = "
    i = s.index(key) + len(key)
    # dữ liệu nằm trong JSON.parse("…") — chuỗi JSON lồng trong chuỗi
    lit, end = json.JSONDecoder().raw_decode(s[i + len(PREFIX):])
    end += len(PREFIX)
    d = json.loads(lit)
    if revise_from:
        with open(revise_from, encoding="utf-8-sig") as baseline:
            previous = baseline.read().replace("export const HANOI_MAP: HanoiMap = ", key).split(key + PREFIX, 1)[1]
            d = revise_existing_alleys(json.loads(json.JSONDecoder().raw_decode(previous)[0]), reserved_path, osm_path, trim_only)
        body = json.dumps(json.dumps(d, ensure_ascii=False, separators=(",", ":")), ensure_ascii=False)
        open(map_ts, "w", encoding="utf-8").write(s[:i] + PREFIX + body + s[i + end:])
        return
    keep = [h for h in d["buildings"] if not h.get("fill")]
    hidden = hide_overlaps(d, keep)
    raw = json.load(open(osm_path, encoding="utf-8-sig"))
    source = [footprint(h) for h in raw["buildings"] if not post_office_source(footprint(h))]
    reserved = json.load(open(reserved_path, encoding="utf-8-sig"))
    circles = reserved["circles"] if isinstance(reserved, dict) else reserved
    accessible, mouths = open_alleys(d, keep, circles)
    if hidden + len(mouths) > 60:
        raise ValueError("hiding alley mouths would exceed the 60 house limit")
    reserved = circles + reserved.get("approaches", []) if isinstance(reserved, dict) else circles
    d["plots"] = waiting_plots(d, keep, reserved)
    fill = fill_blocks(d, keep, reserved, source, accessible)
    next_id = max(h["id"] for h in keep) + 1
    keep.extend({**h, "id": i} for i, h in enumerate(fill, next_id))
    d["buildings"] = keep
    body = json.dumps(json.dumps(d, ensure_ascii=False, separators=(",", ":")), ensure_ascii=False)
    open(map_ts, "w", encoding="utf-8").write(s[:i] + PREFIX + body + s[i + end:])


def revise_existing_alleys(d, reserved_path, osm_path, trim_only=False):
    from hanoi_alleys import ALLEY_KINDS, assign_names, revise_alleys

    width = lambda kind: ROAD_W.get(kind, 1.8)
    original, current, streets, access, verify_access = revise_alleys(d, footprint, width, trim_only)
    alleys = [r for r in d["roads"] if r["kind"] in ALLEY_KINDS and r["id"] in current]
    for road in alleys:
        road["line"] = [{"x": x, "y": y} for x, y in current[road["id"]].coords]
    raw = json.load(open(osm_path, encoding="utf-8-sig"))
    assign_names(alleys, streets, raw["roads"])
    old_roads = [r for r in d["roads"] if r["kind"] not in ALLEY_KINDS]
    d["roads"] = old_roads + alleys
    released = unary_union([line.buffer(2, cap_style="flat") for line in original.values()])
    released = released.difference(unary_union([line.buffer(2, cap_style="flat") for line in current.values()]))
    reserved = json.load(open(reserved_path, encoding="utf-8-sig"))
    if isinstance(reserved, dict):
        reserved = reserved["circles"] + reserved.get("approaches", [])
    source = [footprint(h) for h in raw["buildings"]]
    if not released.is_empty:
        fill = fill_blocks(d, d["buildings"], reserved, source, released=released, access=access)
        next_id = max(h["id"] for h in d["buildings"]) + 1
        d["buildings"].extend({**h, "id": i} for i, h in enumerate(fill, next_id))
        verify_access()
    print("alleys", len(original), round(sum(line.length for line in original.values())),
          "->", len(current), round(sum(line.length for line in current.values())), "metres")
    return d


if __name__ == "__main__":
    if sys.argv[1] == "fill":
        import argparse
        parser = argparse.ArgumentParser(description=__doc__)
        parser.add_argument("mode")
        parser.add_argument("map")
        parser.add_argument("reserved")
        parser.add_argument("--osm", required=True)
        parser.add_argument("--revise-alleys-from")
        parser.add_argument("--trim-sidewalks", action="store_true")
        args = parser.parse_args()
        if args.trim_sidewalks and not args.revise_alleys_from:
            parser.error("--trim-sidewalks requires --revise-alleys-from")
        fill_existing(args.map, args.reserved, args.osm, args.revise_alleys_from, args.trim_sidewalks)
    else:
        main(*sys.argv[1:4])
