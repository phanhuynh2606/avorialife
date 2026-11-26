"""Nắn ngõ trên bản đồ đã duyệt; giữ lối đi vào nhà và đất chờ."""

from itertools import combinations, product
from math import cos, hypot, radians

from shapely.geometry import LineString, Point
from shapely.geometry.polygon import orient
from shapely.ops import nearest_points, substring, unary_union
from shapely.strtree import STRtree


ALLEY_KINDS = {"ngo", "ngach"}
WALK_KINDS = ALLEY_KINDS | {"path", "footway", "steps", "cycleway"}
PARALLEL = cos(radians(25))
SIDEWALK_ALIGNMENT = cos(radians(20))


def line_of(road):
    return LineString([(p["x"], p["y"]) for p in road["line"]])


def legs(line):
    return [LineString([a, b]) for a, b in zip(line.coords, list(line.coords)[1:]) if a != b]


def alignment(a, b):
    (x, y), (u, v) = a.coords
    (p, q), (r, s) = b.coords
    return ((u - x) * (r - p) + (v - y) * (s - q)) / (a.length * b.length)


def without_parallel_sidewalk(line, street_tree):
    """Trừ đúng phần song song trong dải 10 m, giữ các đoạn còn nối được."""
    from shapely.ops import linemerge

    parts = []
    changed = False
    for leg in legs(line):
        strips = [street.buffer(10) for i in street_tree.query(leg, predicate="dwithin", distance=10)
                  for street in [street_tree.geometries[int(i)]]
                  if street.distance(leg) < 10 and abs(alignment(leg, street)) > SIDEWALK_ALIGNMENT]
        remaining = leg.difference(unary_union(strips)) if strips else leg
        changed |= remaining.length < leg.length - 0.001
        parts += [part for part in getattr(remaining, "geoms", [remaining])
                  if part.geom_type == "LineString" and part.length > 0]
    if not changed:
        return None
    if not parts:
        return []
    merged = linemerge(parts)
    return sorted((part for part in getattr(merged, "geoms", [merged]) if part.length >= 8),
                  key=lambda part: (-part.length, line.project(Point(part.coords[0]))))


def has_no_houses_alongside(line, houses):
    """Có nhà ở bất kỳ bên nào trong 8 m thì phần ngõ đó có phục vụ nhà."""
    nearby = houses.query(line, predicate="dwithin", distance=8)
    covered = unary_union([line.intersection(houses.geometries[int(i)].buffer(8)) for i in nearby])
    return covered.length <= line.length * 0.3 + 1e-9


def turns_cleanly(segments):
    turns = list(zip(segments, segments[1:]))
    if any(not -0.50001 <= alignment(a, b) <= PARALLEL for a, b in turns):
        return False
    signs = []
    for a, b in turns:
        (x, y), (u, v) = a.coords
        (p, q), (r, s) = b.coords
        signs.append((u - x) * (s - q) - (v - y) * (r - p))
    return len(signs) < 2 or signs[0] * signs[1] >= 0


def straight_candidates(line):
    """Bỏ các đỉnh nhỏ trước, sau đó thử các chuỗi con giữ nguyên đầu mút."""
    points = list(line.simplify(4).coords)
    i = 1
    while i + 1 < len(points):
        if alignment(LineString(points[i-1:i+1]), LineString(points[i:i+2])) > PARALLEL:
            points.pop(i)
        else:
            i += 1
    if len(points) <= 4:
        yield LineString(points)
    original = list(line.coords)
    for count in range(min(2, len(original) - 2), -1, -1):
        for middle in combinations(original[1:-1], count):
            yield LineString([original[0], *middle, original[-1]])


def adjusted_bends(line):
    offsets = [(0, 0)] + [(dx * step, dy * step) for step in (0.5, 1, 2, 3)
                          for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, 1), (1, -1), (-1, -1))]
    for simple in straight_candidates(line):
        points = list(simple.coords)
        for changes in product(offsets, repeat=len(points) - 2):
            if not any(change != (0, 0) for change in changes):
                continue
            bend = [(round(x + dx, 2), round(y + dy, 2)) for (x, y), (dx, dy) in zip(points[1:-1], changes)]
            yield LineString([points[0], *bend, points[-1]])


def at_mouth(line, streets, street_tree, road_width, reverse=False):
    """Các vị trí miệng ngõ trong ±6 m tính dọc phố."""
    points = list(line.coords)
    if reverse:
        points.reverse()
    mouth = Point(points[0])
    index = street_tree.nearest(mouth)
    if index is None or streets[int(index)][1].distance(mouth) > 2.5:
        yield line
        return
    road, street = streets[int(index)]
    origin = street.project(mouth)
    leg = LineString(points[:2])
    clearance = road_width(road["kind"]) / 2 + 2.5
    for shift in (0, -1, 1, -2, 2, -3, 3, -4, 4, -5, 5, -6, 6):
        distance = min(street.length, max(0, origin + shift))
        anchor = street.interpolate(distance)
        tangent = LineString([street.interpolate(max(0, distance - 0.25)), street.interpolate(min(street.length, distance + 0.25))])
        if not tangent.length:
            continue
        start = tuple(round(value, 2) for value in anchor.coords[0])
        if start == points[1]:
            continue
        first = LineString([start, points[1]])
        if abs(alignment(first, tangent)) <= 0.50001:
            fixed = [start, *points[1:]]
            yield LineString(fixed[::-1] if reverse else fixed)
        if len(points) == 4 or leg.length <= clearance:
            continue
        (a, b), (c, d) = tangent.coords
        nx, ny = -(d - b) / tangent.length, (c - a) / tangent.length
        if nx * (points[1][0] - start[0]) + ny * (points[1][1] - start[1]) < 0:
            nx, ny = -nx, -ny
        elbow = (round(start[0] + nx * clearance, 2), round(start[1] + ny * clearance, 2))
        fixed = [start, elbow, *points[1:]]
        if elbow != points[1]:
            yield LineString(fixed[::-1] if reverse else fixed)


def revise_alleys(data, footprint, road_width, trim_only=False):
    alleys = {r["id"]: r for r in data["roads"] if r["kind"] in ALLEY_KINDS}
    original = {i: line_of(r) for i, r in alleys.items()}
    current = dict(original)
    fixed = [r for r in data["roads"] if r["kind"] not in ALLEY_KINDS and len(r["line"]) > 1]
    fixed_lines = {r["id"]: line_of(r) for r in fixed}
    streets = [(r, fixed_lines[r["id"]]) for r in fixed if r.get("name") and r["kind"] not in WALK_KINDS]
    street_tree = STRtree([line for _, line in streets])
    houses = [h for h in data["buildings"] if not h.get("hidden3d")]
    house_shapes = [footprint(h).buffer(0) for h in houses]
    plot_shapes = [footprint(p).buffer(0) for p in data.get("plots", [])]
    obstacles = STRtree([*house_shapes, *plot_shapes])
    shapes = obstacles.geometries
    soft = {i for i, h in enumerate(houses) if h.get("fill")}
    walls = [(i, edge, segment) for i, h in enumerate(houses)
             for edge, segment in enumerate(legs(LineString([(p["x"], p["y"]) for p in h["outline"]])))]
    wall_tree = STRtree([segment for _, _, segment in walls])
    water_and_parks = unary_union([footprint(p).buffer(0) for p in data["water"] + data["greenery"]])

    def sides(line, half_width):
        faces = {}
        hugs = False
        for leg in legs(line):
            parallel = []
            for j in wall_tree.query(leg, predicate="dwithin", distance=half_width + 2.5):
                house, edge, wall = walls[int(j)]
                if abs(alignment(leg, wall)) < PARALLEL:
                    continue
                contact = leg.intersection(wall.buffer(half_width + 2.5, cap_style="flat"))
                if contact.length >= 2:
                    faces.setdefault(house, set()).add(edge)
                parallel.append(leg.intersection(wall.buffer(half_width + 1, cap_style="flat")))
            hugs |= unary_union(parallel).length >= leg.length / 2
        return faces, hugs

    def entrances(records, limit):
        result = []
        for h in records:
            edge = h["front"]
            a, b = h["outline"][edge:edge+2]
            origin = Point((a["x"] + b["x"]) / 2, (a["y"] + b["y"]) / 2)
            shape = footprint(h).buffer(0)
            result.append((origin, shape.representative_point(), limit, h["id"]))
        return result

    house_doors = entrances([h for h in houses if h.get("front") is not None and not h.get("inner")], 11)
    plot_doors = entrances(data.get("plots", []), 11)
    network = {**fixed_lines, **original}

    def reaches(door, line):
        origin, inside, limit, _ = door
        if line.distance(origin) > limit:
            return False
        end = nearest_points(origin, line)[1]
        if (origin.x - inside.x) * (end.x - origin.x) + (origin.y - inside.y) * (end.y - origin.y) <= 0:
            return False
        access = LineString([origin, end])
        return not any(access.intersection(shapes[int(i)]).length > 0.03
                       for i in obstacles.query(access, predicate="intersects"))

    # Chỉ bảo vệ lối vốn đi được; ngõ có thể đổi nếu cùng cổng vẫn chạm mạng đường.
    net_keys = list(network)
    net_tree = STRtree(list(network.values()))
    dependencies = {}
    junctions = {}
    attached = {}
    for i, line in original.items():
        for end in (line.coords[0], line.coords[-1]):
            point = Point(end)
            links = {net_keys[int(j)] for j in net_tree.query(point, predicate="dwithin", distance=2.5)} - {i}
            if links:
                attached.setdefault(i, []).append(point)
            for j in links & alleys.keys():
                junctions.setdefault(j, []).append((i, point, links))
    connected_doors = []
    for doors in (house_doors, plot_doors):
        connected = set()
        for door in doors:
            ids = {net_keys[int(i)] for i in net_tree.query(door[0], predicate="dwithin", distance=door[2])
                   if reaches(door, network[net_keys[int(i)]])}
            if not ids:
                continue
            connected.add(door[3])
            for i in ids & alleys.keys():
                dependencies.setdefault(i, []).append((door, ids))
        connected_doors.append(connected)

    def leaves_access(i, replacement, keep_mouths=True, removing=frozenset()):
        doors_ok = all((replacement is not None and reaches(door, replacement))
                       or any(j != i and j not in removing and j in network and reaches(door, network[j]) for j in old_ids)
                       for door, old_ids in dependencies.get(i, []))
        if not doors_ok:
            return False
        for other, point, links in junctions.get(i, []):
            if other not in removing and other in current and current[other].distance(point) < 0.1 and not (
                    (replacement is not None and replacement.distance(point) <= 2.5)
                    or any(j != i and j not in removing and j in network and network[j].distance(point) <= 2.5 for j in links)):
                return False
        if replacement is not None and keep_mouths:
            for point in attached.get(i, []):
                end = min((Point(replacement.coords[0]), Point(replacement.coords[-1])), key=point.distance)
                if not any(j != i and other.distance(end) <= 2.5 for j, other in network.items()):
                    return False
        return True

    def clear(line, width):
        corridor = line.buffer(width / 2, cap_style="flat")
        if corridor.intersection(water_and_parks).area > 0.1:
            return False
        if any(corridor.intersection(shapes[int(j)]).area > 0.08
               for j in obstacles.query(corridor, predicate="intersects") if int(j) not in soft):
            return False
        for reverse in (False, True):
            part = legs(line)[-1 if reverse else 0]
            mouth = Point(part.coords[-1 if reverse else 0])
            s = street_tree.nearest(mouth)
            if s is not None and streets[int(s)][1].distance(mouth) <= 2.5:
                _, street = streets[int(s)]
                distance = street.project(mouth)
                tangent = LineString([street.interpolate(max(0, distance - 0.25)), street.interpolate(min(street.length, distance + 0.25))])
                if tangent.length and abs(alignment(part, tangent)) > 0.50001:
                    return False
                # Mở rộng kiểm tra 0,5 m ở phần miệng, cả hai bên.
                reach = min(part.length, road_width(streets[int(s)][0]["kind"]) / 2 + 4)
                mouth_segment = substring(part, part.length - reach, part.length) if reverse else substring(part, 0, reach)
                area = mouth_segment.buffer(width / 2 + 0.5, cap_style="flat")
                if any(area.intersection(shapes[int(j)]).area > 0.02
                       for j in obstacles.query(area, predicate="intersects") if int(j) not in soft):
                    return False
        return True

    exceptions = []
    to_straighten = [] if trim_only else sorted(original.items(), key=lambda pair: (pair[1].length, pair[0]))
    for i, line in to_straighten:
        width = road_width(alleys[i]["kind"])
        fallback = None
        fallback_score = (True, True, float("inf"))
        chosen = None
        chosen_cost = float("inf")
        seen = set()
        preserved = 0
        unobstructed = 0
        def variants():
            for simplified in straight_candidates(line):
                for start in at_mouth(simplified, streets, street_tree, road_width):
                    yield from at_mouth(start, streets, street_tree, road_width, reverse=True)
                yield simplified
            if not leaves_access(i, None):
                yield from adjusted_bends(line)

        for candidate in variants():
            key = tuple(candidate.coords)
            if key in seen:
                continue
            seen.add(key)
            if not candidate.is_simple or len(key) > 4:
                continue
            segments = legs(candidate)
            if not segments:
                continue
            proper_turns = turns_cleanly(segments)
            corridor = candidate.buffer(width / 2, cap_style="flat")
            nearby = [int(j) for j in obstacles.query(corridor, predicate="intersects")]
            collision_free = corridor.intersection(water_and_parks).area <= 0.1 and all(
                corridor.intersection(shapes[j]).area <= 0.08 for j in nearby if j not in soft)
            unobstructed += collision_free
            if not collision_free or not leaves_access(i, candidate):
                continue
            preserved += 1
            cost = sum(corridor.intersection(shapes[j]).area for j in nearby if j in soft)
            if any(corridor.intersection(shapes[j]).area > min(shapes[j].area - 14, shapes[j].area * 0.35)
                   for j in nearby if j in soft and corridor.intersection(shapes[j]).area > 0.08):
                continue
            mouth_clear = clear(candidate, width)
            score = (not proper_turns, not mouth_clear, cost)
            if score < fallback_score:
                fallback, fallback_score = candidate, score
            if cost >= chosen_cost or not proper_turns or not mouth_clear or sides(candidate, width / 2)[1]:
                continue
            chosen, chosen_cost = candidate, cost
            if not cost:
                break
        if chosen is None:
            if leaves_access(i, None):
                network.pop(i)
                current.pop(i)
                continue
            if fallback is None:
                raise ValueError(f"alley {i} has no safe replacement with at most 3 segments ({len(seen)} candidates, {preserved} preserve access, {unobstructed} clear)")
            chosen = fallback
            exceptions.append(i)
        current[i] = network[i] = chosen

    # Chỉ coi là vòng khi cùng khối nhà có ngõ ở ít nhất ba cạnh khác nhau.
    blocks = {}
    for i, line in (() if trim_only else current.items()):
        for house, edges in sides(line, road_width(alleys[i]["kind"]) / 2)[0].items():
            blocks.setdefault(house, {})[i] = edges
    for matches in blocks.values():
        matches = {i: edges for i, edges in matches.items() if i in current}
        if len(set().union(*matches.values())) <= 2:
            continue
        for i in sorted(matches, key=lambda i: (-current[i].length, i))[:-1]:
            if leaves_access(i, None):
                network.pop(i)
                current.pop(i)

    for i, line in ([] if trim_only else list(current.items())):
        if line.length <= 40 or dependencies.get(i):
            continue
        if leaves_access(i, None) and any(not any(j != i and other.distance(Point(end)) <= 2.5 for j, other in network.items())
               for end in (line.coords[0], line.coords[-1])):
            network.pop(i)
            current.pop(i)

    if trim_only:
        trim_parallel_sidewalks(current, network, streets, leaves_access)
        drop_empty_alleys(current, network, STRtree(house_shapes), leaves_access)

    # Một đầu chạm bất kỳ đoạn trong mạng, kể cả đầu ngõ cha chạm vào thân ngõ khác.
    connected = set(fixed_lines)
    pending = set(current)
    while pending:
        attached_now = {i for i in pending if any(
            path.distance(Point(end)) <= 2.5
            for j in connected for path, child in ((network[j], current[i]), (current[i], network[j]))
            for end in (child.coords[0], child.coords[-1]))}
        if not attached_now:
            raise ValueError(f"alleys disconnected from the existing network: {sorted(pending)}")
        connected.update(attached_now)
        pending.difference_update(attached_now)

    cut_fill_fronts(houses, house_shapes, original, current, alleys, road_width)

    def verify_access():
        nonlocal obstacles, shapes
        visible = [h for h in data["buildings"] if not h.get("hidden3d")]
        obstacles = STRtree([footprint(h).buffer(0) for h in [*visible, *data.get("plots", [])]])
        shapes = obstacles.geometries
        values = list(network.values())
        tree = STRtree(values)
        paths = []
        for doors, before in zip((
                entrances([h for h in visible if h.get("front") is not None and not h.get("inner")], 11),
                plot_doors), connected_doors):
            reachable = {}
            for door in doors:
                options = [values[int(i)] for i in tree.query(door[0], predicate="dwithin", distance=door[2])
                           if reaches(door, values[int(i)])]
                if options:
                    goal = nearest_points(door[0], min(options, key=door[0].distance))[1]
                    reachable[door[3]] = LineString([door[0], goal])
            if before - reachable.keys():
                raise ValueError(f"lost entrances: {sorted(before - reachable.keys())}")
            paths.append(reachable)
        print("entrances houses / plots", list(map(len, connected_doors)), "->", list(map(len, paths)))
        return unary_union([path.buffer(0.65) for group in paths for path in group.values()])

    print("access-first exceptions", exceptions)
    return original, current, streets, verify_access(), verify_access


def trim_parallel_sidewalks(current, network, streets, leaves_access):
    segments = STRtree([segment for _, street in streets for segment in legs(street)])
    for i, line in list(current.items()):
        remaining = without_parallel_sidewalk(line, segments)
        if remaining is None:
            continue
        for part in remaining:
            if leaves_access(i, part, keep_mouths=False) and any(
                j != i and path.distance(Point(end)) <= 2.5
                for j, other in network.items() for path, child in ((other, part), (part, other))
                for end in (child.coords[0], child.coords[-1])
            ):
                current[i] = network[i] = part
                print("trim sidewalk", i, round(line.length, 2), "->", round(part.length, 2), "m")
                break
        else:
            if leaves_access(i, None):
                network.pop(i)
                current.pop(i)
                print("drop sidewalk", i, round(line.length, 2), "m")
            else:
                print("keep sidewalk for access", i)


def drop_empty_alleys(current, network, houses, leaves_access):
    empty = [i for i, line in current.items() if has_no_houses_alongside(line, houses)]
    # Kiểm tra cả nhóm để hai ngõ trống nối với nhau không tự giữ lại nhau.
    removing = set(empty)
    while removing:
        safe = {i for i in removing if leaves_access(i, None, removing=removing)}
        if safe == removing:
            break
        removing = safe
    for i in empty:
        if i in removing:
            print("drop alley without houses", i, round(current[i].length, 2), "m")
            del current[i], network[i]
    empty = [i for i in empty if i in current]
    while empty:
        kept = []
        for i in empty:
            if leaves_access(i, None):
                print("drop alley without houses", i, round(current[i].length, 2), "m")
                del current[i], network[i]
            else:
                kept.append(i)
        if kept == empty:
            print("keep alley without houses for access", kept)
            break
        empty = kept


def cut_fill_fronts(houses, shapes, original, current, alleys, road_width):
    """Chỉnh phần footprint fill chạm lòng ngõ vừa nắn, giữ ID và cạnh vào nhà."""
    adjusted = {i: line for i, line in current.items() if not line.equals_exact(original[i], 0)}
    corridors = [line.buffer(road_width(alleys[i]["kind"]) / 2 + 0.03, cap_style="flat")
                 for i, line in adjusted.items()]
    occupied = unary_union(corridors)
    count = 0
    for h, shape in zip(houses, shapes):
        if not h.get("fill") or shape.intersection(occupied).area <= 0.08:
            continue
        a, b = h["outline"][h["front"]:h["front"] + 2]
        front = LineString([(a["x"], a["y"]), (b["x"], b["y"])])
        parts = shape.difference(occupied)
        valid = [p for p in getattr(parts, "geoms", [parts]) if p.geom_type == "Polygon" and p.area >= 14]
        if not valid:
            raise ValueError(f"alley revision would remove fill house {h['id']}")
        new = orient(max(valid, key=lambda p: (p.intersection(front).length, p.area)), sign=1)
        edges = legs(LineString(new.exterior.coords))
        edge = max(range(len(edges)), key=lambda i: (edges[i].intersection(front.buffer(0.005)).length, -edges[i].distance(front)))
        h["outline"] = [{"x": round(x, 3), "y": round(y, 3)} for x, y in new.exterior.coords]
        h["front"] = edge
        if new.interiors:
            h["holes"] = [[{"x": round(x, 3), "y": round(y, 3)} for x, y in ring.coords] for ring in new.interiors]
        else:
            h.pop("holes", None)
        count += 1
    print("adjusted fill footprints", count)


def assign_names(alleys, streets, raw_roads):
    """Tên phố đánh theo lý trình; ngách đánh theo lý trình trên ngõ cha."""
    lines = {r["id"]: line_of(r) for r in alleys}
    raw_named = [(r["name"], line_of(r)) for r in raw_roads
                 if r.get("name", "").startswith(("Ngõ ", "Ngách ")) and len(r["line"]) > 1]
    names = {}
    used = set()
    for road in alleys:
        line = lines[road["id"]]
        matching = [name for name, raw in raw_named if line.intersection(raw.buffer(2)).length >= 0.8 * line.length] if not road.get("generated") else []
        source_name = road.get("name") or (matching[0] if matching else None)
        if source_name and source_name not in used:
            names[road["id"]] = source_name
            used.add(source_name)
    unnamed = {r["id"]: r for r in alleys if r["id"] not in names}

    def closest_end(line, options):
        return min(((other.distance(Point(end)), key, Point(end), Point(other_end), other)
                    for key, other in options for end, other_end in
                    ((line.coords[0], line.coords[-1]), (line.coords[-1], line.coords[0]))),
                   key=lambda item: (item[0], item[1]), default=None)

    street_options = [(r["id"], line) for r, line in streets]
    street_names = {r["id"]: r["name"].removeprefix("Phố ").removeprefix("Đường ") for r, _ in streets}

    def label(id, connection, parent_names, prefix, separator):
        _, parent, mouth, inner, line = connection
        distance = line.project(mouth)
        a = line.interpolate(max(0, distance - 0.25))
        b = line.interpolate(min(line.length, distance + 0.25))
        side = (b.x - a.x) * (inner.y - mouth.y) - (b.y - a.y) * (inner.x - mouth.x)
        # Trục bản đồ có y hướng Nam, đảo dấu để xác định bên trái phố.
        number = int(distance / 4) + 1
        if number % 2 != (1 if side < 0 else 0):
            number += 1
        name = f"{prefix} {number}{separator}{parent_names[parent]}"
        while name in used:
            number += 2
            name = f"{prefix} {number}{separator}{parent_names[parent]}"
        names[id] = name
        used.add(name)
        del unnamed[id]

    for i in sorted(unnamed):
        street = closest_end(lines[i], street_options)
        if street is not None and street[0] <= 2.5:
            label(i, street, street_names, "Ngõ", " ")
    while unnamed:
        linked = [(closest_end(lines[i], [(parent, lines[parent]) for parent in names]), i) for i in unnamed]
        linked = [(link, i) for link, i in linked if link is not None and link[0] <= 2.5]
        if linked:
            link, i = min(linked, key=lambda pair: (pair[0][0], pair[1]))
            label(i, link, names, "Ngách", " / ")
            continue
        # Ngõ có thể vào qua một lối đi bộ OSM cũ: dùng phố có tên gần đầu ngõ nhất.
        i = min(unnamed)
        label(i, closest_end(lines[i], street_options), street_names, "Ngõ", " ")
    for road in alleys:
        road["name"] = names[road["id"]]
