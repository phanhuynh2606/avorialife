"""Clip an OpenFreeMap/OpenMapTiles tile into a local, visual-only city extract."""

import argparse
import gzip
import json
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
    args = parser.parse_args()
    data = extract(args.input.read_bytes(), *args.tile, args.bbox, args.source, args.context_bbox, tuple(args.shift))
    if args.simplify_roads:
        print("roads %d -> %d" % simplify_roads(data, data["greenery"]))
    with args.output.open("x", encoding="utf-8") as output:
        json.dump(data, output, ensure_ascii=False, separators=(",", ":"))
        output.write("\n")
