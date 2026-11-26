"""Clip an OpenFreeMap/OpenMapTiles tile into a local, visual-only city extract."""

import argparse
import gzip
import json
import subprocess
from math import asinh, cos, pi, radians, tan
from pathlib import Path

import mapbox_vector_tile
from shapely import make_valid
from shapely.geometry import Point, box, shape
from shapely.strtree import STRtree


def extract(raw, zoom, tile_x, tile_y, bbox, source, context_bbox=None, shift=(0.0, 0.0)):
    if raw.startswith(b"\x1f\x8b"):
        raw = gzip.decompress(raw)
    layers = mapbox_vector_tile.decode(raw, default_options={"y_coord_down": True})
    west, south, east, north = bbox
    if not (-180 <= west < east <= 180 and -85 <= south < north <= 85):
        raise ValueError("Expected west south east north bounds")
    latitude = (south + north) / 2
    longitude = (west + east) / 2
    scale = 2**zoom

    def tile_coordinates(lon, lat):
        return (
            (lon + 180) / 360 * scale - tile_x,
            (1 - asinh(tan(radians(lat))) / pi) / 2 * scale - tile_y,
        )

    left, top = tile_coordinates(west, north)
    right, bottom = tile_coordinates(east, south)
    if min(left, top) < 0 or max(right, bottom) > 1:
        raise ValueError("The selected bounds must fit within the source tile")
    if context_bbox:
        outer_west, outer_south, outer_east, outer_north = context_bbox
        outer_left, outer_top = tile_coordinates(outer_west, outer_north)
        outer_right, outer_bottom = tile_coordinates(outer_east, outer_south)
        if not (0 <= outer_left <= left < right <= outer_right <= 1
                and 0 <= outer_top <= top < bottom <= outer_bottom <= 1):
            raise ValueError("Context bounds must contain the selected bounds and fit the source tile")
    ox, oy = tile_coordinates(longitude, latitude)
    metres = 2 * pi * 6378137 * cos(radians(latitude)) / scale

    # shift: dời gốc toạ độ (m) để khung rộng hơn vẫn khớp toạ độ cũ của game
    def point(x, y):
        return {"x": round((x - ox) * metres + shift[0], 2), "y": round((y - oy) * metres + shift[1], 2)}

    result = {
        "cityId": "hanoi",
        "source": {"tile": source, "attribution": "© OpenStreetMap contributors; OpenFreeMap; OpenMapTiles"},
        "bounds": dict(zip(("west", "north", "east", "south"), (
            point(left, top)["x"], point(left, top)["y"],
            point(right, bottom)["x"], point(right, bottom)["y"],
        ))),
        "buildings": [],
        "water": [],
        "roads": [],
        "greenery": [],
        "pois": [],
    }
    # Tên phố (transportation_name) gắn vào đoạn đường gần nhất; điểm mốc có tên (poi) để đặt công trình thật
    names_layer = layers.get("transportation_name")
    name_lines, name_of = [], []
    if names_layer:
        for f in names_layer["features"]:
            if f["properties"].get("name"):
                name_lines.append(shape(f["geometry"]))
                name_of.append(f["properties"]["name"])
    name_tree = STRtree(name_lines) if name_lines else None
    if context_bbox:
        result["context"] = {
            "bounds": {
                "west": point(outer_left, outer_top)["x"],
                "north": point(outer_left, outer_top)["y"],
                "east": point(outer_right, outer_bottom)["x"],
                "south": point(outer_right, outer_bottom)["y"],
            },
            **{key: [] for key in ("buildings", "water", "roads", "greenery")},
        }

    def parts(geometry, kind):
        if geometry.is_empty:
            return
        if geometry.geom_type == kind:
            yield geometry
        elif hasattr(geometry, "geoms"):
            for part in geometry.geoms:
                yield from parts(part, kind)

    for layer_name, key, kind in (
        ("building", "buildings", "Polygon"),
        ("water", "water", "Polygon"),
        ("transportation", "roads", "LineString"),
        ("landcover", "greenery", "Polygon"),
    ):
        layer = layers.get(layer_name)
        if layer is None:
            continue
        extent = layer["extent"]
        region = box(left * extent, top * extent, right * extent, bottom * extent)
        surround = (
            box(outer_left * extent, outer_top * extent, outer_right * extent, outer_bottom * extent)
            .difference(region)
            if context_bbox else None
        )

        def points(coordinates):
            return [point(x / extent, y / extent) for x, y in coordinates]

        for feature in layer["features"]:
            geometry = shape(feature["geometry"])
            properties = feature["properties"]
            if key == "greenery" and properties.get("class") not in ("grass", "wood"):
                continue
            areas = [(result, region)]
            if surround is not None:
                areas.append((result["context"], surround))
            for output, clip in areas:
                if not clip.intersects(geometry):
                    continue
                clipped = make_valid(geometry).intersection(clip)
                for part in parts(clipped, kind):
                    index = len(output[key])
                    if kind == "Polygon" and part.area * (metres / extent)**2 >= 4:
                        item = {"id": index, "outline": points(part.exterior.coords)}
                        if part.interiors:
                            item["holes"] = [points(ring.coords) for ring in part.interiors]
                        if height := properties.get("render_height"):
                            item["height"] = height
                        if key == "buildings":
                            if properties.get("hide_3d"):
                                item["hidden3d"] = True
                            if min_height := properties.get("render_min_height"):
                                item["minHeight"] = min_height
                        if key == "greenery":
                            item["kind"] = properties.get("subclass") or properties["class"]
                        output[key].append(item)
                    elif kind == "LineString" and properties.get("class") not in {"rail", "transit", "aerialway", "ferry"}:
                        if properties.get("brunnel") != "tunnel":
                            road = {
                                "id": index, "line": points(part.coords),
                                "kind": properties.get("class", ""),
                            }
                            # chiều một chiều OSM: 1 = theo thứ tự điểm của đường, -1 = ngược lại
                            if properties.get("oneway") in (1, -1):
                                road["oneway"] = properties["oneway"]
                            if name_tree is not None:
                                mid = part.interpolate(0.5, normalized=True)
                                near = name_tree.query_nearest(mid, max_distance=extent * 0.002)
                                if len(near):
                                    road["name"] = name_of[int(near[0])]
                            output[key].append(road)
    poi_layer = layers.get("poi")
    if poi_layer:
        extent = poi_layer["extent"]
        region = box(left * extent, top * extent, right * extent, bottom * extent)
        for f in poi_layer["features"]:
            g = shape(f["geometry"])
            name = f["properties"].get("name")
            if name and g.geom_type == "Point" and region.contains(g):
                result["pois"].append({
                    "name": name, "class": f["properties"].get("class", ""),
                    "subclass": f["properties"].get("subclass", ""),
                    **point(g.x / extent, g.y / extent),
                })
    if context_bbox:
        for key in ("buildings", "water", "roads", "greenery"):
            for feature in result["context"][key]:
                feature["id"] += len(result[key])
    return result


def simplify_roads(data, green_polys):
    """Giữ khung phố đọc được như bản đồ thật: phố/đường có tên, lối dạo trong vườn hoa, đoạn nối giữa 2 phố đã giữ.
    Bỏ ngõ, lối vào, đường nội bộ (service) và các đoạn cụt không tên."""
    from shapely.geometry import LineString, Polygon

    def length(r):
        return LineString([(p["x"], p["y"]) for p in r["line"]]).length if len(r["line"]) > 1 else 0

    def named_street(r):
        n = r.get("name") or ""
        return n.startswith(("Phố ", "Đường ", "Cầu ")) and r["kind"] != "service"

    lakes = [Polygon([(p["x"], p["y"]) for p in w["outline"]]) for w in data["water"] if len(w["outline"]) > 3]

    def near_lake(r):
        mid = LineString([(p["x"], p["y"]) for p in r["line"]]).interpolate(0.5, normalized=True)
        return any(lk.distance(mid) < 30 for lk in lakes)

    parks = [Polygon([(p["x"], p["y"]) for p in g["outline"]]) for g in green_polys if len(g["outline"]) > 3]

    def in_park(r):
        mid = LineString([(p["x"], p["y"]) for p in r["line"]]).interpolate(0.5, normalized=True)
        return any(pk.buffer(1).contains(mid) for pk in parks)

    keep = {r["id"] for r in data["roads"] if named_street(r) or (r["kind"] == "path" and len(r["line"]) > 1 and in_park(r))}
    by_id = {r["id"]: r for r in data["roads"]}

    def ends(r):
        return r["line"][0], r["line"][-1]

    def touches(p, ids):
        return any(
            min(abs(p["x"] - q["x"]) + abs(p["y"] - q["y"]) for q in by_id[i]["line"]) < 2.5 for i in ids
        )

    # đoạn không tên nối hai đầu vào phố đã giữ (thường là khúc phố bị OSM tách lẻ mất tên)
    changed = True
    while changed:
        changed = False
        for r in data["roads"]:
            if r["id"] in keep or r["kind"] == "service" or len(r["line"]) < 2:
                continue
            a, b = ends(r)
            # lối đi bộ sát hồ (≤ 30 m) chỉ cần chạm 1 đầu: lối dạo ven hồ, lối ra đầu cầu
            spur_ok = r["kind"] == "path" and near_lake(r)
            if (touches(a, keep) or touches(b, keep)) if spur_ok else (touches(a, keep) and touches(b, keep)):
                keep.add(r["id"])
                changed = True
    before = len(data["roads"])
    data["roads"] = [r for r in data["roads"] if r["id"] in keep]
    return before, len(data["roads"])


def is_parallel_sidewalk(line, street_segments, tree):
    """Đếm phần chiều dài vừa sát phố, vừa cùng phương (không đếm hai lần ở ngã tư)."""
    from math import cos, radians
    from shapely.geometry import LineString
    from shapely.ops import unary_union

    aligned = 0
    cosine = cos(radians(20))
    for a, b in zip(line.coords, list(line.coords)[1:]):
        segment = LineString([a, b])
        if not segment.length:
            continue
        dx, dy = b[0] - a[0], b[1] - a[1]
        nearby = []
        for i in tree.query(segment, predicate="dwithin", distance=12):
            street = street_segments[int(i)]
            p, q = street.coords
            dot = dx * (q[0] - p[0]) + dy * (q[1] - p[1])
            if abs(dot) > segment.length * street.length * cosine:
                nearby.append(segment.intersection(street.buffer(12)))
        aligned += unary_union(nearby).length
    return aligned >= 0.6 * line.length


def append_alleys(raw, map_path, reserved_path):
    """Bổ sung ngõ OSM vào bản đồ đã chốt, không thay đổi các đường cũ."""
    from shapely.geometry import LineString, Polygon
    from shapely.ops import nearest_points, unary_union

    text = map_path.read_text(encoding="utf-8")
    start = text.index('"', text.index("JSON.parse("))
    encoded, encoded_length = json.JSONDecoder().raw_decode(text[start:])
    data = json.loads(encoded)
    old_roads = [r for r in data["roads"] if r["kind"] not in ("ngo", "ngach")]
    named = [LineString([(p["x"], p["y"]) for p in r["line"]]) for r in old_roads
             if r.get("name") and len(r["line"]) > 1 and r["kind"] not in ("path", "footway", "steps")]
    streets = unary_union(named)
    segments = [LineString([a, b]) for line in named for a, b in zip(line.coords, list(line.coords)[1:]) if a != b]
    segment_tree = STRtree(segments)
    circles = json.loads(reserved_path.read_text(encoding="utf-8-sig"))
    if isinstance(circles, dict):
        circles = circles["circles"]
    landmarks = set(json.loads(subprocess.check_output(["node", "scripts/hanoi-fill-reserved.cjs", "--landmarks"], text=True)))
    forbidden = unary_union(
        [Point(x, y).buffer(radius) for x, y, radius in circles]
        + [Polygon([(p["x"], p["y"]) for p in g["outline"]]).buffer(1)
           for g in data["greenery"] + data["water"] if len(g["outline"]) >= 4]
        + [Polygon([(p["x"], p["y"]) for p in b["outline"]]).buffer(1.5)
           for b in data["buildings"] if (b.get("glb") or b["id"] in landmarks) and len(b["outline"]) >= 4]
    ).buffer(1.5)
    houses = [Polygon([(p["x"], p["y"]) for p in b["outline"]]).buffer(0)
              for b in data["buildings"] if not b.get("fill") and not b.get("hidden3d")
              and not b.get("glb") and len(b["outline"]) >= 4]
    house_tree = STRtree(houses)
    accepted = []
    old_count = len(old_roads)
    for road in raw["roads"]:
        if road.get("name") or road["kind"] not in ("path", "service", "minor") or len(road["line"]) < 2:
            continue
        line = LineString([(p["x"], p["y"]) for p in road["line"]]).simplify(1.5)
        if line.is_empty or line.length < 15 or line.interpolate(0.5, normalized=True).distance(streets) < 9:
            continue
        clipped = line.difference(forbidden)
        for part in getattr(clipped, "geoms", [clipped]):
            if part.geom_type != "LineString" or part.length < 15:
                continue
            half_width = 1.5
            corridor = part.buffer(half_width, cap_style="flat")
            grazed = [houses[int(i)] for i in house_tree.query(corridor, predicate="intersects")
                      if not corridor.intersects(houses[int(i)].buffer(-0.8))]
            if grazed:
                for shift in (0.5, -0.5, 1, -1, 1.5, -1.5, 2, -2, 2.5, -2.5, 3, -3):
                    moved = part.offset_curve(shift)
                    if moved.geom_type == "LineString" and not moved.buffer(half_width, cap_style="flat").intersects(forbidden) and not any(
                            moved.buffer(half_width, cap_style="flat").intersects(h) for h in grazed):
                        part = moved
                        break
                else:
                    continue
            ax, ay = part.coords[0]
            bx, by = part.coords[-1]
            dx, dy = bx - ax, by - ay
            length = (dx * dx + dy * dy) ** 0.5
            if any(abs(dx * (other.coords[-1][0] - other.coords[0][0]) + dy * (other.coords[-1][1] - other.coords[0][1]))
                   / max(0.001, length * Point(other.coords[0]).distance(Point(other.coords[-1]))) > 0.9
                   and part.buffer(8, cap_style="flat").intersection(other).length > part.length * 0.7 for other in accepted):
                continue
            coords = list(part.coords)
            touches = []
            for i in (0, -1):
                p = Point(coords[i])
                nearest = nearest_points(p, streets)[1]
                connector = LineString([p, nearest])
                connected = p.distance(nearest) < 6 and not connector.intersects(forbidden)
                touches.append(connected)
                if connected:
                    coords[i] = (nearest.x, nearest.y)
            accepted.append(LineString(coords))
            kind = "ngo" if road["kind"] in ("service", "minor") or all(touches) else "ngach"
            old_roads.append({"id": max(r["id"] for r in old_roads) + 1, "kind": kind,
                              "line": [{"x": round(x, 2), "y": round(y, 2)} for x, y in coords]})
    sidewalks = {i for i, line in enumerate(accepted) if is_parallel_sidewalk(line, segments, segment_tree)}
    print("parallel sidewalks", len(sidewalks), "metres", round(sum(accepted[i].length for i in sidewalks)))
    old_roads = old_roads[:old_count] + [r for i, r in enumerate(old_roads[old_count:]) if i not in sidewalks]
    accepted = [line for i, line in enumerate(accepted) if i not in sidewalks]
    # Chỉ giữ ngõ có thể đi từ mạng đường cũ, kể cả qua ngõ khác.
    base = STRtree([LineString([(p["x"], p["y"]) for p in r["line"]])
                    for r in old_roads[:old_count] if len(r["line"]) > 1])
    graph = STRtree(accepted)
    connected = {i for i, line in enumerate(accepted)
                 if any(len(base.query(Point(p), predicate="dwithin", distance=2.5)) for p in (line.coords[0], line.coords[-1]))}
    while True:
        found = connected | {int(j) for i in connected for p in (accepted[i].coords[0], accepted[i].coords[-1])
                             for j in graph.query(Point(p), predicate="dwithin", distance=2.5)}
        found |= {i for i, line in enumerate(accepted) if any(
            int(j) in connected for p in (line.coords[0], line.coords[-1])
            for j in graph.query(Point(p), predicate="dwithin", distance=2.5))}
        if found == connected:
            break
        connected = found
    old_roads = old_roads[:old_count] + [r for i, r in enumerate(old_roads[old_count:]) if i in connected]
    accepted = [line for i, line in enumerate(accepted) if i in connected]
    data["roads"] = old_roads
    body = json.dumps(json.dumps(data, ensure_ascii=False, separators=(",", ":")), ensure_ascii=False)
    map_path.write_text(text[:start] + body + text[start + encoded_length:], encoding="utf-8")
    print("alleys", len(accepted), "metres", round(sum(line.length for line in accepted)))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--tile", type=int, required=True, nargs=3, metavar=("Z", "X", "Y"))
    parser.add_argument("--bbox", type=float, required=True, nargs=4)
    parser.add_argument("--context-bbox", type=float, nargs=4)
    parser.add_argument("--source", required=True)
    parser.add_argument("--shift", type=float, nargs=2, default=(0.0, 0.0), metavar=("DX", "DY"))
    parser.add_argument("--simplify-roads", action="store_true")
    parser.add_argument("--append-alleys", type=Path)
    parser.add_argument("--reserved", type=Path)
    args = parser.parse_args()
    data = extract(args.input.read_bytes(), *args.tile, args.bbox, args.source, args.context_bbox, tuple(args.shift))
    if args.simplify_roads:
        print("roads %d -> %d" % simplify_roads(data, data["greenery"]))
    with args.output.open("x", encoding="utf-8") as output:
        json.dump(data, output, ensure_ascii=False, separators=(",", ":"))
        output.write("\n")
    if args.append_alleys:
        if not args.reserved:
            parser.error("--append-alleys requires --reserved")
        append_alleys(data, args.append_alleys, args.reserved)
