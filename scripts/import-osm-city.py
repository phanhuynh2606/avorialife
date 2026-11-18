"""Convert a small OpenStreetMap XML export into city layout data in metres."""

import argparse
from collections import Counter
import json
from math import cos, hypot, radians
from pathlib import Path
import xml.etree.ElementTree as ET


def import_city(source, city_id):
    root = ET.parse(source).getroot()
    if root.tag != "osm":
        raise ValueError("Input must be an OpenStreetMap .osm XML export")

    nodes = {
        el.attrib["id"]: (float(el.attrib["lat"]), float(el.attrib["lon"]))
        for el in root.findall("node")
    }
    if not nodes:
        raise ValueError("The export contains no OSM nodes")
    bounds = root.find("bounds")
    if bounds is None:
        latitudes, longitudes = zip(*nodes.values())
        lat0 = (min(latitudes) + max(latitudes)) / 2
        lon0 = (min(longitudes) + max(longitudes)) / 2
    else:
        lat0 = (float(bounds.attrib["minlat"]) + float(bounds.attrib["maxlat"])) / 2
        lon0 = (float(bounds.attrib["minlon"]) + float(bounds.attrib["maxlon"])) / 2

    # Equirectangular projection is sufficient for a neighbourhood; z grows south.
    metres_per_degree = 6371008.8 * radians(1)
    longitude_scale = metres_per_degree * cos(radians(lat0))
    points = {
        node_id: {
            "x": round((lon - lon0) * longitude_scale, 2),
            "y": round((lat0 - lat) * metres_per_degree, 2),
        }
        for node_id, (lat, lon) in nodes.items()
    }
    roads, buildings, water = [], [], []
    skipped_ways = 0
    for way in root.findall("way"):
        tags = {tag.attrib["k"]: tag.attrib["v"] for tag in way.findall("tag")}
        building = tags.get("building")
        highway = tags.get("highway")
        is_water = tags.get("natural") == "water"
        if not building and not highway and not is_water:
            continue
        refs = [nd.attrib["ref"] for nd in way.findall("nd")]
        if len(refs) < 2 or any(ref not in points for ref in refs):
            skipped_ways += 1
            continue
        way_id = f"way/{way.attrib['id']}"
        if is_water and refs[0] == refs[-1] and len(set(refs[:-1])) >= 3:
            water.append({"osmId": way_id, "outline": [points[ref] for ref in refs], "tags": tags})
        if building and building != "no":
            if refs[0] == refs[-1] and len(set(refs[:-1])) >= 3:
                buildings.append(
                    {"osmId": way_id, "outline": [points[ref] for ref in refs], "tags": tags}
                )
            else:
                skipped_ways += 1
        if highway and highway not in {"construction", "proposed", "razed", "abandoned"}:
            if tags.get("area") != "yes":
                roads.append((way_id, refs, tags))

    memberships = Counter(ref for _, refs, _ in roads for ref in set(refs))
    network_nodes = {}
    segments = []
    for way_id, refs, tags in roads:
        cuts = [0, *(i for i, ref in enumerate(refs[1:-1], 1) if memberships[ref] > 1), len(refs) - 1]
        for start, end in zip(cuts, cuts[1:]):
            line = [points[ref] for ref in refs[start : end + 1]]
            length = sum(hypot(b["x"] - a["x"], b["y"] - a["y"]) for a, b in zip(line, line[1:]))
            if not length:
                continue
            from_id, to_id = f"node/{refs[start]}", f"node/{refs[end]}"
            network_nodes[from_id], network_nodes[to_id] = line[0], line[-1]
            segments.append({
                "id": f"{way_id}/{start}",
                "osmId": way_id,
                "from": from_id,
                "to": to_id,
                "line": line,
                "length": round(length, 2),
                "tags": tags,
            })

    city = {
        "cityId": city_id,
        "source": {
            "attribution": "© OpenStreetMap contributors",
            "license": "ODbL",
            "url": "https://www.openstreetmap.org/copyright",
        },
        "origin": {"lat": lat0, "lon": lon0},
        "roadNetwork": {
            "nodes": [{"id": key, "at": point} for key, point in network_nodes.items()],
            "segments": segments,
        },
        "buildings": buildings,
        "water": water,
        "skippedWays": skipped_ways,
    }
    if bounds is not None:
        city["bounds"] = {
            "west": round((float(bounds.attrib["minlon"]) - lon0) * longitude_scale, 2),
            "east": round((float(bounds.attrib["maxlon"]) - lon0) * longitude_scale, 2),
            "north": round((lat0 - float(bounds.attrib["maxlat"])) * metres_per_degree, 2),
            "south": round((lat0 - float(bounds.attrib["minlat"])) * metres_per_degree, 2),
        }
    return city


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path, help="Small .osm XML export, including referenced nodes")
    parser.add_argument("output", type=Path, help="New file for local city geometry")
    parser.add_argument("--city-id", required=True)
    args = parser.parse_args()
    try:
        city = import_city(args.input, args.city_id)
        with args.output.open("x", encoding="utf-8") as output:
            json.dump(city, output, ensure_ascii=False, indent=2)
            output.write("\n")
    except (OSError, ET.ParseError, KeyError, ValueError) as error:
        parser.exit(1, f"{parser.prog}: {error}\n")


if __name__ == "__main__":
    main()
