"""Lay connected lanes and frontage lots in the remaining Hà Nội lab courts."""

from itertools import combinations
from math import hypot

from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import nearest_points, polylabel, substring
from shapely.strtree import STRtree


def rounded_line(coords):
    return LineString([(round(x, 2), round(y, 2)) for x, y in coords])


def fronts(house, footprint):
    ring = [(p["x"], p["y"]) for p in house["outline"]]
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


def court_centers(core):
    parts = [p for p in getattr(core, "geoms", [core]) if p.geom_type == "Polygon"]
    for main in sorted(parts, key=lambda p: -p.area)[:2]:
        primary = polylabel(main, tolerance=1.5)
        yield primary
        left, top, right, bottom = main.bounds
        if right - left >= bottom - top:
            middle = (left + right) / 2
            sections = [box(left, top, middle, bottom), box(middle, top, right, bottom)]
        else:
            middle = (top + bottom) / 2
            sections = [box(left, top, right, middle), box(left, middle, right, bottom)]
        for section in sections:
            sliced = main.intersection(section)
            for piece in getattr(sliced, "geoms", [sliced]):
                if piece.geom_type == "Polygon" and piece.area >= 40:
                    alternative = polylabel(piece, tolerance=1.5)
                    if primary.distance(alternative) >= 5:
                        yield alternative


def court_connections(open_land, street_targets, obstructions, frontage_candidates, bounds):
    # Close narrow cracks between old infill polygons before choosing a court centre.
    blocks = open_land.buffer(2.1).buffer(-2.1)
    courts = sorted(
        (p for p in getattr(blocks, "geoms", [blocks])
         if p.geom_type == "Polygon" and p.area >= 165),
        key=lambda p: -p.area,
    )
    occupied = STRtree(obstructions)
    candidate_ids = list(frontage_candidates)
    candidate_tree = STRtree(list(frontage_candidates.values()))
    additions = []
    widths = []
    cleared = set()
    audited = 0
    for court in courts:
        core = court.buffer(-2)
        if core.is_empty:
            continue
        audited += 1
        network = [*street_targets, *additions]
        road_tree = STRtree(network)
        before = len(additions)
        for width, radius in ((3, 1.77), (2, 1.24)):
            for center in court_centers(core):
                if len(occupied.query(center.buffer(2), predicate="intersects")):
                    continue
                if len(road_tree.query(center, predicate="dwithin", distance=6)):
                    continue

                arms = []
                for hit in road_tree.query(center, predicate="dwithin", distance=51):
                    road = network[hit]
                    projection = road.project(center)
                    for offset in (0, -5, 5, -12, 12, -20, 20):
                        at = projection + offset
                        if not 0 <= at <= road.length:
                            continue
                        anchor = road.interpolate(at)
                        if not 6 <= center.distance(anchor) <= 52:
                            continue
                        tangent_a = road.interpolate(max(0, at - 1))
                        tangent_b = road.interpolate(min(road.length, at + 1))
                        dx, dy = tangent_b.x - tangent_a.x, tangent_b.y - tangent_a.y
                        length = hypot(dx, dy)
                        if length < 0.01:
                            continue
                        nx, ny = -dy / length, dx / length
                        if (center.x - anchor.x) * nx + (center.y - anchor.y) * ny < 0:
                            nx, ny = -nx, -ny
                        ax, ay = anchor.coords[0]
                        for setback in (0, 5, 9, 13):
                            bend = [(ax + nx * setback, ay + ny * setback)] if setback else []
                            path = rounded_line([center.coords[0], *bend, (ax, ay)]).simplify(0.55)
                            corridor = path.buffer(radius)
                            if not bounds.covers(corridor) or len(occupied.query(corridor, predicate="intersects")):
                                continue
                            cuts = {candidate_ids[i] for i in candidate_tree.query(corridor, predicate="intersects")} - cleared
                            if len(cuts) > 1:
                                continue
                            # Each arm may touch the network only where it joins it.
                            approach = substring(path, 0, path.length - 2.2).buffer(1.2)
                            if len(road_tree.query(approach, predicate="intersects")):
                                continue
                            arms.append((path, cuts))
                if len(arms) < 2:
                    continue
                pairs = []
                ranked = sorted(arms, key=lambda arm: arm[0].length + 12 * len(arm[1]))
                for (first, first_cuts), (second, second_cuts) in combinations(ranked[:55], 2):
                    if Point(first.coords[-1]).distance(Point(second.coords[-1])) < 12:
                        continue
                    a = first.interpolate(min(first.length, 5))
                    b = second.interpolate(min(second.length, 5))
                    if a.distance(b) < 6:
                        continue
                    route = LineString([*reversed(first.coords), *list(second.coords)[1:]])
                    if route.is_simple and route.intersection(court).length >= 13:
                        cuts = first_cuts | second_cuts
                        pairs.append((route.length + 2 * len(route.coords) + 18 * len(cuts), route, cuts))
                if pairs:
                    _, route, cuts = min(pairs, key=lambda pair: pair[0])
                    additions.append(route)
                    widths.append(width)
                    cleared.update(cuts)
                    break
            if len(additions) > before:
                break
    return list(zip(additions, widths)), cleared, audited


def frontage_lots(lanes, open_land, blocked_areas, road_clearances, entry_clearances):
    """Pack a single row on either side where the unused land covers a full lot."""
    blocked = STRtree([*blocked_areas, *road_clearances, *entry_clearances])
    walls = STRtree(blocked_areas)
    placed = []
    for lane in lanes:
        for a, b in zip(lane.coords, list(lane.coords)[1:]):
            segment = LineString([a, b])
            if segment.length < 10:
                continue
            ux, uy = (b[0] - a[0]) / segment.length, (b[1] - a[1]) / segment.length
            for step in range(5, int(segment.length) - 4, 6):
                center = segment.interpolate(step)
                for side in (-1, 1):
                    nx, ny = -uy * side, ux * side
                    for width, depth in [(5.25, 6.6), (4.5, 5.7)]:
                        setback = 2.35
                        coords = [
                            (round(center.x + ux * along + nx * normal, 2),
                             round(center.y + uy * along + ny * normal, 2))
                            for along, normal in [(-width / 2, setback), (width / 2, setback),
                                                  (width / 2, setback + depth), (-width / 2, setback + depth)]
                        ]
                        outline = Polygon(coords)
                        if not outline.exterior.is_ccw:
                            outline = Polygon([coords[1], coords[0], coords[3], coords[2]])
                        curb = outline.buffer(0.36)
                        if open_land.intersection(outline).area < outline.area * 0.78:
                            continue
                        if len(blocked.query(curb, predicate="intersects")) or any(
                            curb.intersects(other[0]) or curb.intersects(other[2].buffer(0.37))
                            for other in placed
                        ):
                            continue
                        door = Point(center.x + nx * (setback - 0.54), center.y + ny * (setback - 0.54))
                        entrance = rounded_line([door.coords[0], center.coords[0]])
                        if len(walls.query(entrance.buffer(0.38), predicate="intersects")) or any(
                            other[0].distance(entrance) < 0.38 for other in placed
                        ):
                            continue
                        placed.append((outline, list(outline.exterior.coords), entrance))
                        break
    return placed

def backland_routes(house_doors, ways, obstacles, bounds, width, reach):
    """Trace shared passages through clear ground to the remaining rear footprints."""
    from collections import deque
    import numpy as np
    from shapely import intersects_xy
    from shapely.ops import unary_union

    radius = width / 2
    walls = STRtree(obstacles)
    roads = STRtree(ways)
    left, north, right, south = bounds.bounds
    xs = np.arange(left + radius, right - radius, width)
    ys = np.arange(north + radius, south - radius, width)
    forbidden = unary_union(obstacles).buffer(radius)
    free = ~intersects_xy(forbidden, xs[None, :], ys[:, None])

    def cell(point):
        return round((point.x - xs[0]) / width), round((point.y - ys[0]) / width)

    def point(key):
        return (xs[key[0]], ys[key[1]])

    # Multi-source search gives every door the nearest reachable public way.
    parents, anchors = {}, {}
    queue = deque()
    for line in ways:
        for distance in range(0, int(line.length) + 1, max(1, int(width))):
            anchor = line.interpolate(distance)
            key = cell(anchor)
            x, y = key
            if 0 <= x < len(xs) and 0 <= y < len(ys) and free[y, x] and key not in parents:
                join = LineString([point(key), anchor.coords[0]])
                if not len(walls.query(join, predicate="dwithin", distance=radius)):
                    parents[key] = None
                    anchors[key] = anchor.coords[0]
                    queue.append((key, 0))
    while queue:
        key, depth = queue.popleft()
        if depth >= 40:
            continue
        for dx, dy in [(0, -1), (1, 0), (0, 1), (-1, 0)]:
            x, y = dest = key[0] + dx, key[1] + dy
            if 0 <= x < len(xs) and 0 <= y < len(ys) and free[y, x] and dest not in parents:
                parents[dest] = key
                queue.append((dest, depth + width))

    planned = []
    for house, fronts in house_doors:
        options = []
        for edge, door, nx, ny in fronts:
            tx, ty = cell(door)
            for x in range(tx - 2, tx + 3):
                for y in range(ty - 2, ty + 3):
                    key = x, y
                    if key not in parents:
                        continue
                    px, py = point(key)
                    if (px - door.x) * nx + (py - door.y) * ny <= 0:
                        continue
                    access = rounded_line([door.coords[0], (px, py)])
                    if access.length > reach or len(walls.query(access, predicate="dwithin", distance=0.38)):
                        continue
                    path = [point(key)]
                    while parents[key] is not None:
                        key = parents[key]
                        path.append(point(key))
                    path.append(anchors[key])
                    line = rounded_line(path[::-1])
                    # Straighten stair steps only if the entire width stays clear.
                    for tolerance in [width, radius, 0]:
                        route = line.simplify(tolerance)
                        if route.length and not len(walls.query(route, predicate="dwithin", distance=radius)):
                            options.append((route.length + access.length, route, edge, access))
                            break
        if options:
            _, line, edge, access = min(options, key=lambda opt: opt[0])
            planned.append((line, house, edge, access))

    branches = []
    for line, house, edge, access in sorted(planned, key=lambda item: item[0].length):
        # Join the last intersected lane instead of overlaying it for a second time.
        network = [ways[i] for i in roads.query(line, predicate="intersects")] + branches
        start = 0
        for prior in network:
            hit = line.intersection(prior)
            for part in getattr(hit, "geoms", [hit]):
                if not part.is_empty:
                    for xy in part.coords:
                        start = max(start, line.project(Point(xy)))
        if start < line.length - 0.03:
            tail = substring(line, start, line.length)
            branch = rounded_line(tail.coords)
            if branch.length > 0.03:
                branches.append(branch)
                yield house, edge, access, branch
                continue
        yield house, edge, access, None
