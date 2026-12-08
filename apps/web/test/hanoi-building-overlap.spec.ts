import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { HANOI_MAP, planHanoiMapStreets } from "@avoria/game-config";

const audit = String.raw`
import json, subprocess, sys
from shapely.geometry import LineString, Polygon
from shapely.strtree import STRtree

data = json.load(open(sys.argv[1], encoding="utf-8"))
landmark_ids = set(json.loads(subprocess.check_output(["node", sys.argv[2], "--landmarks"], text=True)))
houses = [h for h in data["buildings"] if not h.get("hidden3d") and not h.get("glb") and h["id"] not in landmark_ids]
polygons = [Polygon([(p["x"], p["y"]) for p in h["outline"]],
                    [[(p["x"], p["y"]) for p in ring] for ring in h.get("holes", [])]).buffer(0) for h in houses]
tree = STRtree(polygons)
pairs = [(houses[i]["id"], houses[int(j)]["id"]) for i, p in enumerate(polygons)
         for j in tree.query(p, predicate="intersects")
         if int(j) > i and p.intersection(polygons[int(j)]).area > 0.1]
widths = {"primary": 12, "trunk": 12, "motorway": 12, "secondary": 10, "tertiary": 8,
          "minor": 5, "service": 3, "path": 1.8, "footway": 1.8, "steps": 1.8,
          "cycleway": 1.8, "ngo": 3, "ngach": 2}
roads = [(r["id"], LineString([(p["x"], p["y"]) for p in r["line"]]).buffer(
          widths.get(r["kind"], 5) / 2, cap_style="flat")) for r in data["roads"] if len(r["line"]) > 1]
road_tree = STRtree([r[1] for r in roads])
road_hits = [(houses[i]["id"], roads[int(j)][0]) for i, p in enumerate(polygons)
             for j in road_tree.query(p, predicate="intersects") if p.intersection(roads[int(j)][1]).area > 0.1]
landmarks = [Polygon([(p["x"], p["y"]) for p in h["outline"]]).buffer(0)
             for h in data["buildings"] if h["id"] in landmark_ids]
landmark_tree = STRtree(landmarks)
landmark_hits = [(houses[i]["id"], int(j)) for i, p in enumerate(polygons) if houses[i].get("fill")
                 for j in landmark_tree.query(p, predicate="intersects") if p.intersection(landmarks[int(j)]).area > 0.1]
new_road_hits = [(r["id"], int(j)) for r in data["roads"] if r["kind"] in ("ngo", "ngach")
                 for p in [LineString([(q["x"], q["y"]) for q in r["line"]]).buffer(widths[r["kind"]] / 2, cap_style="flat")]
                 for j in landmark_tree.query(p, predicate="intersects") if p.intersection(landmarks[int(j)]).area > 0.1]
print(json.dumps({"pairs": pairs, "road_hits": road_hits, "landmark_hits": landmark_hits, "new_road_hits": new_road_hits}))
`;

const carriagewayAudit = String.raw`
import json, sys
from shapely.geometry import Polygon
from shapely.strtree import STRtree

def ring(points):
    return [(point['x'], point['y']) for point in points]

data = json.load(sys.stdin.buffer)
roads = [Polygon(ring(outline)).buffer(0) for outline in data['roads']]
tree = STRtree(roads)
hits = []
for house in data['buildings']:
    footprint = Polygon(ring(house['outline']), [ring(hole) for hole in house.get('holes', [])]).buffer(0)
    if any(footprint.intersection(roads[i]).area > 1e-7 for i in tree.query(footprint)):
        hits.append(house['id'])
print(json.dumps(hits))
`;

describe("Mặt bằng nhà Hà Nội", () => {
  it("giữ footprint bản đồ đang chơi ngoài lòng đường ở đúng bề rộng render", () => {
    const { roads } = planHanoiMapStreets(HANOI_MAP);
    expect(JSON.parse(execFileSync("python", ["-c", carriagewayAudit], {
      input: JSON.stringify({ roads, buildings: HANOI_MAP.buildings }), encoding: "utf8",
    }))).toEqual([]);
  }, 30000);

  it("không chồng nhà và không lấn lòng đường", () => {
    const path = resolve(__dirname, "../public/maps/hanoi-preview.json");
    const script = resolve(__dirname, "../../../scripts/hanoi-fill-reserved.cjs");
    const result = JSON.parse(execFileSync("python", ["-c", audit, path, script], { encoding: "utf8" })) as {
      pairs: number[][];
      road_hits: number[][];
      landmark_hits: number[][];
      new_road_hits: number[][];
    };
    expect(result.pairs).toEqual([]);
    expect(result.road_hits).toEqual([]);
    expect(result.landmark_hits).toEqual([]);
    expect(result.new_road_hits).toEqual([]);
  }, 30000);
});
