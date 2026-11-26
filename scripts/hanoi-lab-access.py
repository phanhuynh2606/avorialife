"""Generate pedestrian access for the Hanoi lab snapshot (requires Shapely 2).

python scripts/hanoi-lab-access.py
"""

import json
import subprocess
from math import ceil, cos, hypot, pi, sin
from pathlib import Path

from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import nearest_points, substring, unary_union
from shapely.strtree import STRtree
from hanoi_court_network import rounded_line, backland_routes, court_connections, frontage_lots

ROOT = Path(__file__).resolve().parents[1]
SNAPSHOT = ROOT / "apps/web/public/maps/hanoi-preview.json"
OUTPUT = ROOT / "apps/web/src/app/lab/hanoi/hanoi-access.generated.json"
WIDTHS = {"primary": 12, "secondary": 10, "tertiary": 8, "minor": 5,
          "service": 3, "ngo": 3, "ngach": 2}
FOOT = {"path", "footway", "steps", "cycleway", "ngo", "ngach"}
LANE_RADIUS = 1.75
EXTENSIONS = {
    766: [(-143.37, 221.31), (-156.9, 265.28)],
    767: [(-178.17, 15.41)],
    768: [(-123.77, -156.94)],
    787: [(435.49, -383.63)],
}
TRANG_THI_BRANCH = [(-143.37, 221.31), (-173.95, 211.9)]
# Phương án T1 đã duyệt: nắn thẳng -20005 dọc mép Bắc sân chung Tràng Thi, thêm nhánh nội sân -20006.
TRANG_THI_COURT = [(-146.91, 232.81), (-184.81, 221.5)]
TRANG_THI_COURT_SPUR = [(-165.0, 227.41), (-168.06, 237.66), (-173.33, 236.09)]
# Quyết định T1 chỉ áp dụng bỏ duy nhất lô #1302 tại ô Tràng Thi để mở cổ chai vào sân.
TRANG_THI_REMOVED = {1302}
TRANG_THI_HOUSE_SHIFT = {}
# Hai mặt sân đã duyệt: sân lệch bên Tràng Thi (T1, 201,3 m²) và sân khuỷu Khu phía Bắc (B2, 114,8 m²).
AUTHORED_COURTS = [
    [(-178.37, 224.99), (-162.56, 229.7), (-166.05, 241.39), (-181.86, 236.68)],
    [(-6.5, -498.5), (5.0, -498.5), (5.0, -487.5), (-6.5, -487.5)],
]
# Two enclosed blocks by Lò Sũ and Lý Thái Tổ need a street-facing entrance.
LO_SU_LANES = [
    [(430.70, -347.92), (427.0, -293.0), (393.04, -284.05)],
    [(391.06, -353.28), (390.0, -348.0), (376.30, -337.49)],
]
LO_SU_MOUTHS = {590, 796}
# Parcels already displaced by the authored L? Lai and L? Th?i T? layouts.
LAB_REPLACED = {412, 413, 806, 1031, 1093, 1985, 2894}
# Dãy chữ L 4 căn (-22300..-22303) quay cửa vào sân chung Tràng Thi (phương án T1).
TRANG_THI_HOUSE_LOTS = [
    [(-162.34, 230.71), (-156.11, 232.57), (-157.68, 237.84), (-163.91, 235.98)],
    [(-177.02, 238.64), (-171.75, 240.21), (-173.61, 246.44), (-178.88, 244.87)],
    [(-163.99, 236.27), (-157.77, 238.13), (-159.34, 243.4), (-165.57, 241.54)],
    [(-171.46, 240.3), (-166.19, 241.87), (-168.05, 248.1), (-173.32, 246.53)],
]


def coordinates(items):
    return [(p["x"], p["y"]) for p in items]


def points(items):
    return [{"x": round(x, 2), "y": round(y, 2)} for x, y in items]


def shape(record):
    return Polygon(coordinates(record["outline"]),
                   [coordinates(hole) for hole in record.get("holes", [])]).buffer(0)


def fronts(house, footprint):
    ring = coordinates(house["outline"])
    for i, ((ax, ay), (bx, by)) in enumerate(zip(ring, ring[1:])):
        length = hypot(bx - ax, by - ay)
        if length < 2.4:
            continue
        x, y = (ax + bx) / 2, (ay + by) / 2
        nx, ny = (by - ay) / length, (ax - bx) / length
        if footprint.covers(Point(x + nx * 0.1, y + ny * 0.1)):
            nx, ny = -nx, -ny
        yield i, Point(x + nx * 0.54, y + ny * 0.54), nx, ny


def reaches(front, line, reach):
    _, door, dx, dy = front
    if door.distance(line) > reach:
        return None
    anchor = nearest_points(door, line)[1]
    if dx * (anchor.x - door.x) + dy * (anchor.y - door.y) <= 0:
        return None
    return LineString([door, anchor])


def connector_options(arm, target, anchor):
    """Try direct and bent passages along the local axes of the block."""
    x, y = arm.coords[-1]
    px, py = arm.coords[-2]
    length = hypot(x - px, y - py)
    ux, uy = (x - px) / length, (y - py) / length
    vx, vy = -uy, ux
    dx, dy = anchor.x - x, anchor.y - y
    forward, sideways = ux * dx + uy * dy, vx * dx + vy * dy
    end = anchor.coords[0]
    elbow_forward = (x + ux * forward, y + uy * forward)
    elbow_side = (x + vx * sideways, y + vy * sideways)
    halfway = max(8, forward / 2)
    bend = (x + ux * halfway, y + uy * halfway)
    opposite = (bend[0] + vx * sideways, bend[1] + vy * sideways)
    for corners in [[], [elbow_forward], [elbow_side], [bend, opposite]]:
        coords = [arm.coords[-1], *corners, end]
        rounded = list(dict.fromkeys((round(a, 2), round(b, 2)) for a, b in coords))
        if len(rounded) < 2:
            continue
        path = LineString(rounded).simplify(0.55)
        if 8 <= path.length <= 100 and path.is_simple and target.distance(Point(path.coords[-1])) <= 0.03:
            yield path


def link_arms(arms, base_targets, fixed, hard, fill_tree, mouth_indices, city_area):
    """Keep a new arm only when its inner end connects to another route."""
    pending = list(arms)
    connected = []
    while pending:
        arm = pending.pop(0)
        origin = Point(arm.coords[0])
        tip = Point(arm.coords[-1])
        targets = [(line, False) for line in [*base_targets, *fixed, *connected]]
        targets += [(line, True) for line in pending]
        target_tree = STRtree([line for line, _ in targets])
        candidates = []
        for index, (destination, pair) in enumerate(targets):
            target = Point(destination.coords[-1]) if pair else destination
            distance = tip.distance(target)
            if not 7 <= distance <= 96:
                continue
            if pair:
                anchors = [target]
            else:
                projection = target.project(tip)
                anchors = [target.interpolate(projection + offset)
                           for offset in (0, -9, 9, -18, 18)
                           if 0 <= projection + offset <= target.length]
            for anchor in anchors:
                if anchor.distance(origin) < 24:
                    continue
                for path in connector_options(arm, target, anchor):
                    corridor = path.buffer(LANE_RADIUS)
                    if not city_area.covers(corridor) or len(hard.query(corridor, predicate="intersects")):
                        continue
                    middle = substring(path, 3, path.length - 3).buffer(1.25)
                    if middle.intersects(arm) or middle.intersects(destination):
                        continue
                    if any(hit != index for hit in target_tree.query(middle, predicate="intersects")):
                        continue
                    cuts = set(fill_tree.query(corridor, predicate="intersects"))
                    if len(cuts & mouth_indices) > 1:
                        continue
                    score = path.length + 2.2 * len(cuts) + 4 * (len(path.coords) - 2)
                    score += 14 * len(cuts & mouth_indices)
                    candidates.append((score, path, destination, pair))
        for _, link, destination, pair in sorted(candidates, key=lambda option: option[0]):
            coords = [*arm.coords, *list(link.coords)[1:]]
            if pair:
                coords.extend(list(destination.coords)[-2::-1])
            joined = LineString(coords)
            if joined.is_simple:
                if pair:
                    pending.remove(destination)
                connected.append(joined)
                break
    return connected


def terrace_lots(house, entry, lane, limit, walls):
    """Subdivide only a convex four-sided infill with independent access to the same lane."""
    ring = coordinates(house["outline"])[:-1]
    parent = shape(house)
    if len(ring) != 4 or house.get("holes") or not parent.equals(parent.convex_hull):
        return []
    edge = entry["front"]
    a, b, c, d = (ring[(edge + offset) % 4] for offset in range(4))
    width = LineString([a, b]).length
    count = ceil(width / 7)
    if count < 2 or min(width, LineString([c, d]).length) / count < 4:
        return []

    def between(start, end, i):
        return tuple(start[k] + (end[k] - start[k]) * i / count for k in (0, 1))

    row = []
    for i in range(count):
        start, end = between(a, b, i), between(a, b, i + 1)
        outline = points([start, end, between(d, c, i + 1), between(d, c, i), start])
        child = {"id": -100000 - house["id"] * 100 - i, "fill": True, "outline": outline,
                 "height": (2 + (house["id"] + i) % 2) * 3.2}
        front = next(fronts(child, shape(child)), None)
        route = front and reaches(front, lane, limit)
        if not route or front[0] != 0 or len(walls.query(route.buffer(0.38), predicate="intersects")):
            return []
        row.append((child, {"front": 0, "approach": points(route.coords)}))
    return row


def generate(data):
    bounds = data["bounds"]
    city_area = box(bounds["west"], bounds["north"], bounds["east"], bounds["south"])
    roads = [r for r in data["roads"] if len(r["line"]) >= 2]
    lines = [LineString(coordinates(r["line"])) for r in roads]
    road_tree = STRtree(lines)
    street_ids = [i for i, road in enumerate(roads) if road["kind"] not in FOOT]
    connected = set(street_ids)
    pending = list(street_ids)
    while pending:
        current = pending.pop()
        for hit in road_tree.query(lines[current], predicate="dwithin", distance=0.12):
            i = int(hit)
            if i not in connected:
                connected.add(i)
                pending.append(i)

    visible = [h for h in data["buildings"] if not h.get("hidden3d")]
    reserved = json.loads(subprocess.check_output(
        ["node", "scripts/hanoi-fill-reserved.cjs"], cwd=ROOT, encoding="utf-8"))
    protected_ids = set(json.loads(subprocess.check_output(
        ["node", "scripts/hanoi-fill-reserved.cjs", "--mouth-protected"], cwd=ROOT, encoding="utf-8")))
    protected_ids.update({588, 726})
    keep = [h for h in visible if not h.get("fill")]
    mouths = [h for h in keep if h["id"] not in protected_ids and h.get("street")
              and "front" in h and not (h.get("big") or h.get("minHeight") or h.get("glb"))
              and shape(h).area < 110]
    mouth_ids = {h["id"] for h in mouths}
    fills = [h for h in visible if h.get("fill") or h["id"] in mouth_ids]
    fill_shapes = [shape(h) for h in fills]
    fill_tree = STRtree(fill_shapes)
    hard_buildings = [shape(h) for h in keep if h["id"] not in mouth_ids and h.get("minHeight", 0) < 2.5]
    protected = list(hard_buildings)
    protected += [shape(h) for h in data["water"] + data["greenery"] + data["plots"]]
    protected += [Point(lot["x"], lot["y"]).buffer(hypot(lot["w"], lot["d"]) / 2 + 1)
                  for lot in data["lots"]]
    protected += [Point(-159.03, 199.72).buffer(8)]  # Bà Tư's lab storefront and seating
    protected += [Point(x, y).buffer(radius) for x, y, radius in reserved["circles"]]
    hard = STRtree(protected)
    clear_houses = STRtree(hard_buildings + [shape(h) for h in data["water"] + data["plots"]])
    doors = [list(fronts(house, footprint)) for house, footprint in zip(fills, fill_shapes)]
    added, cuts, served = [], set(), set()

    def evaluate(line, radius):
        corridor = line.buffer(radius)
        overlap = {int(i) for i in fill_tree.query(corridor, predicate="intersects")}
        reachable = {}
        for hit in fill_tree.query(line.buffer(7), predicate="intersects"):
            i = int(hit)
            if i in overlap or not fills[i].get("inner"):
                continue
            for front in doors[i]:
                approach = reaches(front, line, 6)
                if approach is None or len(clear_houses.query(approach, predicate="intersects")):
                    continue
                if any(j != i and j not in overlap for j in fill_tree.query(approach, predicate="intersects")):
                    continue
                reachable[i] = front[0]
                break
        return overlap, reachable

    candidates = []
    sources = [i for i in sorted(connected) if i in street_ids or roads[i]["kind"] in {"ngo", "ngach"}]
    for i in sources:
        street = lines[i]
        street_width = WIDTHS.get(roads[i]["kind"], 5)
        for distance in range(5, int(street.length) - 4, 5):
            start = street.interpolate(distance)
            a, b = street.interpolate(distance - 1), street.interpolate(distance + 1)
            dx, dy = b.x - a.x, b.y - a.y
            size = hypot(dx, dy)
            if size < 0.2:
                continue
            if not any(fills[k].get("inner") for k in fill_tree.query(start.buffer(50), predicate="intersects")):
                continue
            nx, ny = -dy / size, dx / size
            for direction in (-1, 1):
                for degrees in (0, -20, 20, -38, 38):
                    angle = degrees * pi / 180
                    vx = direction * (nx * cos(angle) - ny * sin(angle))
                    vy = direction * (nx * sin(angle) + ny * cos(angle))
                    ray = LineString([(start.x, start.y), (start.x + vx * 65, start.y + vy * 65)])
                    first = street_width / 2 + 3
                    for depth in (24, 35, 48, 62):
                        line = LineString(coordinates(points(substring(ray, 0, depth).coords)))
                        corridor = line.buffer(LANE_RADIUS)
                        if not city_area.covers(corridor) or len(hard.query(corridor, predicate="intersects")):
                            break
                        inside = substring(line, first + 1, line.length)
                        if any(j != i for j in road_tree.query(inside.buffer(2.1), predicate="intersects")):
                            break
                        overlap, reachable = evaluate(line, LANE_RADIUS)
                        if len(reachable) >= 3 and sum(fills[k]["id"] in mouth_ids for k in overlap) <= 1:
                            candidates.append((line, overlap, reachable))

    for i, road in enumerate(roads):
        if road["id"] in EXTENSIONS:
            added.append(LineString([lines[i].coords[-1], *EXTENSIONS[road["id"]]]))
    added.append(LineString(TRANG_THI_BRANCH))
    for line in added:
        overlap, reachable = evaluate(line, LANE_RADIUS)
        cuts.update(overlap)
        served.update(reachable)
    fixed_count = len(added)

    for line, overlap, reachable in sorted(
        candidates, key=lambda entry: -(len(entry[2]) * 3 - len(entry[1]) * 0.65 + entry[0].length * 0.025)
    ):
        gain = len(reachable.keys() - served - cuts)
        if gain < 3 or overlap & served or any(line.distance(prior) < 9 for prior in added):
            continue
        added.append(line)
        cuts.update(overlap)
        served.update(reachable)

    fixed, arms = added[:fixed_count], added[fixed_count:]
    targets = [lines[i] for i in sources]
    mouth_indices = {i for i, house in enumerate(fills) if house["id"] in mouth_ids}
    through_lanes = link_arms(arms, targets, fixed, hard, fill_tree, mouth_indices, city_area)
    lo_su_lanes = [LineString(coords) for coords in LO_SU_LANES]
    assert LO_SU_MOUTHS <= mouth_ids and not LO_SU_MOUTHS & protected_ids
    trang_thi_spur = LineString(TRANG_THI_COURT_SPUR)
    added = fixed + through_lanes + [LineString(TRANG_THI_COURT), trang_thi_spur] + lo_su_lanes
    authored_court_polys = [Polygon(coords).buffer(0) for coords in AUTHORED_COURTS]

    # Measured courtyard between Ngõ 7 and the western through lane.
    moved = {}
    for i, house in enumerate(fills):
        shift = TRANG_THI_HOUSE_SHIFT.get(house["id"])
        if shift:
            dx, dy = shift
            moved[house["id"]] = points([(x + dx, y + dy) for x, y in coordinates(house["outline"])])
            assert not house.get("holes")
            fills[i] = {**house, "outline": moved[house["id"]]}
    court_houses = []
    for i, lot in enumerate(TRANG_THI_HOUSE_LOTS):
        outline = lot if Polygon(lot).exterior.is_ccw else list(reversed(lot))
        court_houses.append({
            "id": -22300 - i, "outline": points([*outline, outline[0]]),
            "height": [6.2, 7.0, 6.4, 8.8][i], "fill": True,
        })
    fills.extend(court_houses)
    fill_shapes = [shape(h) for h in fills]
    fill_tree = STRtree(fill_shapes)
    doors = [list(fronts(house, footprint)) for house, footprint in zip(fills, fill_shapes)]
    cuts = set()
    for line in added:
        radius = WIDTHS["ngach"] / 2 + 0.25 if line == trang_thi_spur else LANE_RADIUS
        cuts.update(fill_tree.query(line.buffer(radius), predicate="intersects"))
    cuts.update(i for i, house in enumerate(fills) if house["id"] in LO_SU_MOUTHS | TRANG_THI_REMOVED)
    authored_ids = set(moved) | {house["id"] for house in court_houses}
    court_house_ids = {house["id"] for house in court_houses}
    # Trừ toàn bộ lô fill raw nằm trong diện tích sân chung Tràng Thi (trình tự A3: trừ sân trước khi xếp lô).
    cuts.update(i for i in fill_tree.query(authored_court_polys[0], predicate="intersects")
                if fills[i].get("fill") and fills[i]["id"] not in authored_ids)
    for i, house in enumerate(fills):
        if house["id"] not in authored_ids:
            continue
        footprint = fill_shapes[i]
        for j in fill_tree.query(footprint, predicate="intersects"):
            if i == j or footprint.intersection(fill_shapes[j]).area <= 0.01:
                continue
            assert fills[j].get("fill") and fills[j]["id"] not in authored_ids
            cuts.add(j)

    # Only retain infill whose frontage reaches a street or a lane connected to one.
    access = [lines[i] for i in sorted(connected)] + added
    widths = ([WIDTHS.get(roads[i]["kind"], 1.8) / 2 for i in sorted(connected)]
              + [WIDTHS["ngach"] / 2 if line == trang_thi_spur else 1.5 for line in added])
    access_tree = STRtree(access)
    def find_access(i, obstructs):
        matches = []
        only_spur = fills[i]["id"] in court_house_ids
        for front in doors[i]:
            for k in access_tree.query(front[1].buffer(10), predicate="intersects"):
                if only_spur and access[k] != trang_thi_spur:
                    continue
                approach = reaches(front, access[k], widths[k] + 4)
                if approach is None or len(clear_houses.query(approach, predicate="intersects")):
                    continue
                if any(j != i and j in obstructs for j in fill_tree.query(approach, predicate="intersects")):
                    continue
                walking = approach.buffer(0.375)
                if (walking.intersects(fill_shapes[i]) or
                        len(clear_houses.query(walking, predicate="intersects")) or any(
                            j != i and j in obstructs for j in fill_tree.query(walking, predicate="intersects")
                        )):
                    continue
                matches.append((approach.length, front[0], points(approach.coords)))
        if matches:
            _, front, approach = min(matches, key=lambda entry: entry[:2])
            return {"front": front, "approach": approach}
        return None

    retained = {}
    standing = set(range(len(fills))) - cuts
    for i in sorted(standing):
        if fills[i].get("fill") and (entrance := find_access(i, standing)):
            retained[i] = entrance

    # A setback left by an omitted house may expose another usable frontage.
    # Subsequent homes cannot cover an approach already assigned to a retained house.
    occupied = set(retained) | {i for i in standing if not fills[i].get("fill")}
    used_approaches = [
        LineString(coordinates(entry["approach"])).buffer(0.36)
        for entry in retained.values()
    ]
    initial_approaches = STRtree(used_approaches)
    extra_approaches = []
    for i in sorted(standing - occupied):
        footprint = fill_shapes[i]
        if len(initial_approaches.query(footprint, predicate="intersects")) or any(
            route.intersects(footprint) for route in extra_approaches
        ):
            continue
        if entrance := find_access(i, occupied):
            retained[i] = entrance
            occupied.add(i)
            extra_approaches.append(LineString(coordinates(entrance["approach"])).buffer(0.36))

    landscape = unary_union([fill_shapes[i] for i, h in enumerate(fills)
                             if i in cuts or (h.get("fill") and i not in retained)])
    road_clearances = [line.buffer(WIDTHS.get(road["kind"], 1.8) / 2 +
                      (0.4 if road["kind"] in FOOT else 2.65))
                       for line, road in zip(lines, roads)] + [
        line.buffer(WIDTHS["ngach"] / 2 + 0.35 if line == trang_thi_spur else 1.85) for line in added
    ]
    # Trừ đất sân đã duyệt tại Tràng Thi (T1) trước bước court_connections để không sinh ngõ tự động cắt qua sân.
    court_search_land = landscape.difference(authored_court_polys[0])
    frontage_candidates = {
        i: fill_shapes[i] for i in sorted(occupied)
        if fills[i]["id"] not in authored_ids and (fills[i].get("fill") or i in mouth_indices)
    }
    targets = [lines[i] for i in sources] + added
    court_routes, cleared, audited = court_connections(
        court_search_land, targets,
        [*protected, *(fill_shapes[i] for i in sorted(occupied) if i not in frontage_candidates)],
        frontage_candidates, city_area,
    )
    for i in cleared:
        retained.pop(i, None)
    cuts.update(cleared)
    occupied.difference_update(cleared)
    landscape = unary_union([landscape, *(fill_shapes[i] for i in sorted(cleared))])
    occupied_land = [*protected, *(fill_shapes[i] for i in sorted(occupied))]
    court_lanes = [line for line, _ in court_routes]
    road_clearances.extend(line.buffer(width / 2 + 0.35) for line, width in court_routes)
    doors_reserved = [LineString(coordinates(entry["approach"])).buffer(0.38) for entry in retained.values()]
    # Trừ sân Tràng Thi và khoảng mở Tây-Nam hướng ra ngõ Tây khỏi vùng đặt nhà tự động.
    lot_clearances = [*road_clearances, authored_court_polys[0].buffer(6.0)]
    network_houses = []
    for i, (footprint, outline, approach) in enumerate(
        frontage_lots(lo_su_lanes + court_lanes + through_lanes, landscape, occupied_land, lot_clearances, doors_reserved)
    ):
        house = {"id": -24000 - i, "outline": points(outline), "height": [6.2, 8.5, 6.6, 7.1][i % 4],
                 "fill": True}
        retained[len(fills)] = {"front": 0, "approach": points(approach.coords)}
        occupied.add(len(fills))
        fill_shapes.append(footprint)
        fills.append(house)
        network_houses.append(house)
    # Only lab infill whose measured door actually serves a pedestrian lane is eligible.
    # Preserve named street lots, protected IDs and authored courts as indivisible parcels.
    lane_lines = [lines[i] for i in sorted(connected) if roads[i]["kind"] in FOOT] + added + court_lanes
    lane_tree = STRtree(lane_lines)
    walls = STRtree([*occupied_land, *(shape(h) for h in network_houses)])
    alley_heights = {}
    for i, entry in list(retained.items()):
        house = fills[i]
        if house["id"] < 0 or house["id"] in protected_ids | authored_ids | LAB_REPLACED or house.get("street"):
            continue
        endpoint = Point(coordinates(entry["approach"])[-1])
        hits = lane_tree.query(endpoint, predicate="dwithin", distance=0.02)
        if not len(hits):
            continue
        lane = lane_lines[int(hits[0])]
        row = terrace_lots(house, entry, lane, WIDTHS["ngo"] / 2 + 4, walls)
        if row:
            del retained[i]
            occupied.discard(i)
            for child, entrance in row:
                retained[len(fills)] = entrance
                occupied.add(len(fills))
                fills.append(child)
                fill_shapes.append(shape(child))
                network_houses.append(child)
        elif house["height"] > 3 * 3.2:
            alley_heights[house["id"]] = (2 + house["id"] % 2) * 3.2

    streets = unary_union(road_clearances).buffer(0.2)
    # Grass fills the spare land, leaving a hard-surface apron and a continuous door approach.
    home_edges = [footprint.buffer(0.48) for i, footprint in enumerate(fill_shapes) if i in occupied]
    home_edges += [footprint.buffer(0.48) for footprint in hard_buildings]
    entrance_paths = [LineString(coordinates(entrance["approach"])).buffer(0.72)
                      for entrance in retained.values()]
    # A continuous paved threshold follows each accessible facade into its lane.
    # OSM rear footprints remain intact. A back door can face a public way or the
    # already validated approach to a neighbour sharing the same paved court.
    rear_houses = [h for h in keep if h.get("back") and not (
        h.get("glb") or h.get("big") or h.get("minHeight") or h["id"] in protected_ids | LAB_REPLACED)]
    active = [i for i in sorted(connected) if roads[i]["id"] not in {738, 748, 749}]
    public_ways = [lines[i] for i in active] + added + court_lanes
    reaches_to = [WIDTHS.get(roads[i]["kind"], 1.8) / 2 + 4 for i in active]
    reaches_to += [WIDTHS["ngo"] / 2 + 4] * (len(added) + len(court_lanes))
    entries = [(fills[i], entry) for i, entry in retained.items() if fills[i]["id"] not in LAB_REPLACED]
    rear_fronts = {}
    for ways, limits in [(public_ways, reaches_to), (
        [LineString(coordinates(e["approach"])) for _, e in entries], [4] * len(entries)
    )]:
        way_tree = STRtree(ways)
        max_reach = max(limits, default=0)
        for house in rear_houses:
            if house["id"] in rear_fronts:
                continue
            options = []
            for front in fronts(house, shape(house)):
                for j in way_tree.query(front[1], predicate="dwithin", distance=max_reach):
                    route = reaches(front, ways[j], limits[j])
                    if route and not len(walls.query(route.buffer(0.38), predicate="intersects")):
                        options.append((route.length, front[0], points(route.coords)))
            if options:
                _, edge, path = min(options, key=lambda item: (item[0], item[1]))
                entry = {"front": edge, "approach": path}
                rear_fronts[house["id"]] = entry
                entries.append((house, entry))
    # Backland rows may share a blind alley. Keep a branch only if its full
    # width fits and at least two previously unserved doors face it.
    way_tree = STRtree(public_ways)
    unserved = {h["id"]: h for h in rear_houses if h["id"] not in rear_fronts}
    back_doors = [(h, front) for h in unserved.values() for front in fronts(h, shape(h))]
    door_tree = STRtree([front[1] for _, front in back_doors])
    rear_branches = []
    radius = WIDTHS["ngach"] / 2
    for home, front in back_doors:
        _, door, nx, ny = front
        tip = Point(door.x + nx * radius, door.y + ny * radius)
        for j in way_tree.query(tip, predicate="dwithin", distance=40):
            anchor = nearest_points(tip, public_ways[j])[1]
            branch = LineString(coordinates(points([anchor.coords[0], tip.coords[0]])))
            if branch.length < 3 or not city_area.covers(branch.buffer(radius)):
                continue
            if len(walls.query(branch.buffer(radius), predicate="intersects")):
                continue
            inside = substring(branch, min(branch.length, reaches_to[j]), branch.length)
            if len(way_tree.query(inside, predicate="dwithin", distance=radius)):
                continue
            served_doors = {}
            for k in door_tree.query(branch, predicate="dwithin", distance=4):
                h, candidate = back_doors[k]
                route = reaches(candidate, branch, 4)
                if route and not len(walls.query(route.buffer(0.38), predicate="intersects")):
                    choice = (route.length, candidate[0], points(route.coords))
                    old = served_doors.get(h["id"])
                    if old is None or choice[:2] < old[:2]:
                        served_doors[h["id"]] = choice
            if home["id"] in served_doors and len(served_doors) >= 2:
                rear_branches.append((branch, home["id"], served_doors))
    residential_lanes = []
    for branch, end_house, options in sorted(rear_branches, key=lambda v: v[0].length / len(v[2])):
        remaining = options.keys() - rear_fronts.keys()
        if end_house not in remaining or len(remaining) < 2:
            continue
        if any(branch.distance(other) < WIDTHS["ngach"] for other in residential_lanes):
            continue
        residential_lanes.append(branch)
        for hid in sorted(remaining):
            _, edge, path = options[hid]
            entry = {"front": edge, "approach": path}
            rear_fronts[hid] = entry
            entries.append((unserved[hid], entry))
    remaining_doors = [(house, list(fronts(house, shape(house)))) for house in rear_houses
                       if house["id"] not in rear_fronts]
    corridors = backland_routes(remaining_doors, public_ways + residential_lanes,
                                list(walls.geometries), city_area, WIDTHS["ngach"], 4)
    for house, edge, access_path, branch in corridors:
        if branch is not None:
            residential_lanes.append(branch)
        entry = {"front": edge, "approach": points(access_path.coords)}
        rear_fronts[house["id"]] = entry
        entries.append((house, entry))
    # Imported generated alleys sometimes stop at the far side of the sidewalk.
    # Join their street end to the connected centreline without moving either road.
    graph = lines + added + court_lanes + residential_lanes
    tree = STRtree(graph)
    reachable = set(street_ids)
    queue = list(reachable)
    while queue:
        for hit in tree.query(graph[queue.pop()], predicate="dwithin", distance=0.07):
            if hit not in reachable:
                reachable.add(hit)
                queue.append(hit)
    mouth_links = {}
    solids = STRtree([*hard_buildings, *[fill_shapes[i] for i in occupied],
                      *[shape(h) for h in data["water"] + data["plots"] + data["greenery"]]])
    for i, road in enumerate(roads):
        if i in reachable or not road.get("generated") or road["kind"] not in {"ngo", "ngach"}:
            continue
        tip = Point(lines[i].coords[0])
        options = []
        for j in tree.query(tip, predicate="dwithin", distance=10.01):
            if j not in reachable:
                continue
            anchor = nearest_points(tip, graph[j])[1]
            link = rounded_line([anchor.coords[0], tip.coords[0]])
            # A sub-metre gap inside the existing paved mouth needs no new land.
            radius = WIDTHS[road["kind"]] / 2
            obstacles = solids if link.length <= radius else walls
            if not len(obstacles.query(link.buffer(radius, cap_style="flat"), predicate="intersects")):
                options.append((link.length, link))
        if options:
            link = min(options, key=lambda opt: opt[0])[1]
            mouth_links[road["id"]] = points(link.coords)[0]
            reachable.add(i)
    streets = streets.union(unary_union([lane.buffer(radius + 0.35) for lane in residential_lanes]))
    aprons = []
    for house, entrance in entries:
        edge = entrance["front"]
        a, b = coordinates(house["outline"])[edge:edge + 2]
        _, lane = coordinates(entrance["approach"])
        middle = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
        if house.get("back"):
            half = min(0.5, WIDTHS["ngo"] / (2 * LineString([a, b]).length))
            ux, uy = b[0] - a[0], b[1] - a[1]
            a = (middle[0] - ux * half, middle[1] - uy * half)
            b = (middle[0] + ux * half, middle[1] + uy * half)
        dx, dy = lane[0] - middle[0], lane[1] - middle[1]
        aprons.append(Polygon([a, b, (b[0] + dx, b[1] + dy), (a[0] + dx, a[1] + dy)]))
    paving = unary_union([*aprons, *authored_court_polys]).difference(
        unary_union([*occupied_land, *fill_shapes[len(doors):]])
    )
    courts = [{"outline": points(p.exterior.coords), "holes": [points(r.coords) for r in p.interiors]}
              for p in getattr(paving, "geoms", [paving]) if p.geom_type == "Polygon" and p.area >= 1]
    setbacks = unary_union([streets, paving, *home_edges, *entrance_paths])
    landscape = landscape.difference(setbacks)
    core = landscape.buffer(-WIDTHS["ngach"] / 2)
    landscape = core.buffer(WIDTHS["ngach"] / 2, join_style="mitre").intersection(landscape)
    gardens = []
    for polygon in getattr(landscape, "geoms", [landscape]):
        if polygon.geom_type != "Polygon" or polygon.area < 44:
            continue
        # Retain a shared garden only beside a connected approach or walking surface.
        if polygon.distance(streets) > WIDTHS["ngach"] and all(
            polygon.distance(path) > WIDTHS["ngach"] for path in entrance_paths
        ):
            continue
        garden = polygon.simplify(0.25, preserve_topology=True)
        gardens.append({"kind": "park", "outline": points(garden.exterior.coords),
                        "holes": [points(ring.coords) for ring in garden.interiors]})
    print(f"{len(candidates)} candidates, {len(added)} selected, {len(retained)} retaining access")
    assert len(added) > 15 and len(retained) > 400
    kept_ids = {fills[i]["id"] for i in retained}
    missing = authored_ids - kept_ids
    assert not missing, f"Trang Thi houses without access: {sorted(missing)}"
    print(f"Audited {audited} vacant courts, joined {len(court_lanes)}, placed {len(network_houses)} houses")
    return {"mouthLinks": mouth_links, "residentialLanes": [points(line.coords) for line in residential_lanes],
            "rearFronts": rear_fronts, "courts": courts, "alleyHeights": alley_heights, "lanes": [points(line.coords) for line in through_lanes],
            "courtLanes": [{"line": points(line.coords), "width": width} for line, width in court_routes],
            "loSuLanes": [points(line.coords) for line in lo_su_lanes],
            "networkHouses": network_houses,
            "extensions": {key: points(path) for key, path in EXTENSIONS.items()},
            "trangThiBranch": points(TRANG_THI_BRANCH),
            "trangThiCourt": points(TRANG_THI_COURT),
            "trangThiCourtSpur": points(TRANG_THI_COURT_SPUR), "moved": moved, "courtHouses": court_houses,
            "fronts": {str(fills[i]["id"]): entry for i, entry in sorted(retained.items()) if fills[i]["id"] not in LAB_REPLACED}, "gardens": gardens,
            "mouths": sorted(LAB_REPLACED | {fills[i]["id"] for i in cuts if not fills[i].get("fill")})}


if __name__ == "__main__":
    plan = generate(json.loads(SNAPSHOT.read_text(encoding="utf-8")))
    OUTPUT.write_text(json.dumps(plan, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{len(plan['lanes'])} lanes, {len(plan['fronts'])} accessible infill houses, {len(plan['gardens'])} gardens")

