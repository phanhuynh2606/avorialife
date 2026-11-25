"""Sinh dãy nhà ống theo mặt phố cho bản đồ Hà Nội (thay các hình đáy OSM lộn xộn).

Chạy sau import-osm-vector-tile.py:
  python scripts/hanoi-frontage.py in.json reserved.json out.json
reserved.json: {"polys": [[[x,y],...]], "circles": [[x,y,r]], "fill": [[x,y,r]]} — sân cổng, tiệm, lô dịch vụ… xuất từ game-config.
Chỉ lấp lòng khu trống trên bản đồ có sẵn:
  python scripts/hanoi-frontage.py fill packages/game-config/src/hanoi-map.ts fill-reserved.json

Mỗi nhà là hình chữ nhật, cạnh 0 là mặt tiền nhìn ra phố (front = 0), kèm style/height theo khu phố.
Nhà OSM lớn (≥ 450 m²) giữ nguyên làm khối công trình; nhà OSM nhỏ không chạm dãy mới giữ làm nền thấp phía sau.
"""

import json
import random
import sys
from math import atan2, cos, hypot, radians, sin

from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union
from shapely.strtree import STRtree

SIDEWALK = 2.5  # m mỗi bên, khớp SIDEWALK_WIDTH trong game-config
ROAD_W = {"primary": 12, "secondary": 10, "tertiary": 8, "trunk": 12, "minor": 5, "service": 3}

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


def fill_blocks(d, buildings, reserved, source):
    """Lấp lòng khu phố trống (OSM không có nhà) bằng lô nhà 2–4 tầng cách nhau ngõ 1,6 m.

    reserved: [[x, y, r], …] điểm chừa trống (cổng, lô dịch vụ, quảng trường, NPC).
    """
    from shapely.affinity import rotate
    from shapely.geometry import box

    def poly(o):
        g = Polygon([(q["x"], q["y"]) for q in o])
        return g if g.is_valid else g.buffer(0)

    occ = unary_union(
        [LineString([(p["x"], p["y"]) for p in r["line"]]).buffer(ROAD_W.get(r["kind"], 1.6) / 2 + SIDEWALK + 0.5)
         for r in d["roads"] if len(r["line"]) > 1]
        + [poly(b["outline"]) for b in buildings]
        + [poly(w["outline"]).buffer(3) for w in d["water"]]
        + [poly(g["outline"]).buffer(1) for g in d["greenery"]]
        + [Point(x, y).buffer(r) for x, y, r in reserved]
        + [infill_reserve(d, buildings)]
    )
    b = d["bounds"]
    free = box(b["west"] + 4, b["north"] + 4, b["east"] - 4, b["south"] - 4).difference(occ.buffer(FILL["clear"]))
    out = []
    named = [r for r in d["roads"] if len(r["line"]) > 1 and r["kind"] in ROAD_W and r["kind"] != "service"]
    road_lines = [LineString([(p["x"], p["y"]) for p in r["line"]]) for r in named]
    road_tree = STRtree(road_lines)
    allows = dense_fabric(source)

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
                best = (dist, e, named[int(i)].get("name"))
        return best
    for region in getattr(free, "geoms", [free]):
        if region.area < FILL["min_free"]:
            continue
        # ngõ: lối 3 m từ giữa khu ra phố gần nhất; nhà mặt phố chắn lối bị ẩn (ngo=True), lô đặc biệt/công trình lớn thì thử phố khác
        c = region.representative_point()
        ngo = None
        opened = []
        before = len(out)
        for ln in sorted(road_lines, key=lambda l: l.distance(c))[:6]:
            q = ln.interpolate(ln.project(c))
            lane = LineString([(c.x, c.y), (q.x, q.y)]).buffer(FILL["ngo"] / 2, cap_style="flat")
            hits = [b for b in buildings if not b.get("fill") and poly(b["outline"]).intersects(lane)]
            if any(b.get("glb") or b.get("big") or b.get("id") in PROTECTED_IDS or b.get("hidden3d") and not b.get("ngo") for b in hits):
                continue
            ngo = lane
            opened = hits
            break
        if ngo is not None:
            region = region.difference(ngo)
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
                      g = rotate(part.simplify(0.2), ang, origin=(0, 0), use_radians=True)
                      if not allows(g):
                          continue
                      pts = list(g.exterior.coords)
                      if not g.exterior.is_ccw:
                          pts = pts[::-1]
                      floors = rng.randint(*size["floors"])
                      house = {
                          "outline": [{"x": round(px, 2), "y": round(py, 2)} for px, py in pts],
                          "height": round(floors * size["floor_h"] + rng.uniform(-0.4, 0.6), 2),
                          "fill": True,
                      }
                      front = street_front(pts)
                      if front:
                          house["front"] = front[1]
                          if front[2]:
                              house["street"] = front[2]
                      out.append(house)
                  x += w
              y += dd
        if len(out) > before:
            for b in opened:
                b["hidden3d"] = True
                b["ngo"] = True
    print("fill", len(out))
    return out


PREFIX = "JSON.parse(" + chr(10) + "  "


def fill_existing(map_ts, reserved_path):
    """Chạy riêng bước lấp lên hanoi-map.ts có sẵn (không cần nguồn OSM)."""
    s = open(map_ts, encoding="utf-8").read()
    key = "export const HANOI_MAP: HanoiMap = "
    i = s.index(key) + len(key)
    # dữ liệu nằm trong JSON.parse("…") — chuỗi JSON lồng trong chuỗi
    lit, end = json.JSONDecoder().raw_decode(s[i + len(PREFIX):])
    end += len(PREFIX)
    d = json.loads(lit)
    keep = [h for h in d["buildings"] if not h.get("fill")]
    for h in keep:
        # chạy lại: mở lại nhà từng bị ẩn để làm ngõ rồi tính ngõ mới
        if h.pop("ngo", None):
            h.pop("hidden3d", None)
    source = [footprint(h) for h in keep if h.get("big") or h.get("back")]
    fill = fill_blocks(d, keep, json.load(open(reserved_path, encoding="utf-8")), source)
    next_id = max(h["id"] for h in keep) + 1
    keep.extend({**h, "id": i} for i, h in enumerate(fill, next_id))
    d["buildings"] = keep
    body = json.dumps(json.dumps(d, ensure_ascii=False, separators=(",", ":")), ensure_ascii=False)
    open(map_ts, "w", encoding="utf-8").write(s[:i] + PREFIX + body + s[i + end:])


if __name__ == "__main__":
    if sys.argv[1] == "fill":
        fill_existing(*sys.argv[2:4])
    else:
        main(*sys.argv[1:4])
