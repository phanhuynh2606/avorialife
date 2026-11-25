"""Gắn chiều một chiều OSM vào đường của bản đồ Hà Nội đã có (giữ nguyên id/hình đường).

Chạy sau import-osm-vector-tile.py (bản có cờ oneway) xuất ra file tạm cùng tile/bbox/shift:
  python scripts/hanoi-oneway.py <raw.json> apps/web/public/maps/hanoi-preview.json
Mỗi đường bản đồ được so từng đoạn với đường OSM một chiều gần nhất, song song, trong 3 m;
quá nửa số đoạn khớp thì ghi "oneway": 1 (đi theo thứ tự điểm) hoặc -1 (ngược lại).
"""

import json
import sys
from math import hypot

from shapely.geometry import LineString, Point
from shapely.strtree import STRtree

MATCH_DIST = 3.0  # m: lệch giữa tim đường đã đơn giản hoá và tim đường OSM gốc
PARALLEL = 0.9  # |cos| tối thiểu để coi hai đoạn cùng hướng phố


def segments(line):
    return [(line[i], line[i + 1]) for i in range(len(line) - 1)]


def main(raw_path, map_path):
    raw = json.load(open(raw_path, encoding="utf-8"))
    # hanoi-map.ts nhúng bản đồ dạng JSON.parse("<chuỗi JSON>"); file .json thì đọc thẳng
    text = open(map_path, encoding="utf-8").read()
    is_ts = map_path.endswith(".ts")
    if is_ts:
        # chuỗi JSON nằm trọn trên dòng sau "JSON.parse(", kết thúc trước dòng ");"
        start = text.index('"', text.index("JSON.parse("))
        end = text.index("\n);", start)
        end = start + len(text[start:end].rstrip().rstrip(","))
        data = json.loads(json.loads(text[start:end]))
    else:
        data = json.loads(text)
    segs = []
    for r in raw["roads"]:
        if r.get("oneway") in (1, -1):
            for a, b in segments(r["line"]):
                segs.append((LineString([(a["x"], a["y"]), (b["x"], b["y"])]), a, b, r["oneway"]))
    tree = STRtree([s[0] for s in segs])
    tagged = 0
    for road in data["roads"]:
        road.pop("oneway", None)
        votes = []
        parts = segments(road["line"])
        for a, b in parts:
            dx, dy = b["x"] - a["x"], b["y"] - a["y"]
            n = hypot(dx, dy)
            if n < 0.5:
                continue
            mid = Point((a["x"] + b["x"]) / 2, (a["y"] + b["y"]) / 2)
            for i in tree.query(mid.buffer(MATCH_DIST)):
                geom, sa, sb, way = segs[int(i)]
                if geom.distance(mid) > MATCH_DIST:
                    continue
                ex, ey = sb["x"] - sa["x"], sb["y"] - sa["y"]
                m = hypot(ex, ey)
                cos = (dx * ex + dy * ey) / (n * m) if m else 0
                if abs(cos) >= PARALLEL:
                    votes.append(way * (1 if cos > 0 else -1))
                    break
        if parts and len(votes) * 2 > len(parts):
            road["oneway"] = 1 if sum(votes) >= 0 else -1
            tagged += 1
    body = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    with open(map_path, "w", encoding="utf-8", newline="") as out:
        # .ts: thay đúng chuỗi JSON trong JSON.parse(...), giữ nguyên phần code xung quanh
        out.write(text[:start] + json.dumps(body, ensure_ascii=False) + text[end:] if is_ts else body + "\n")
    print("oneway roads:", tagged, "/", len(data["roads"]))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
