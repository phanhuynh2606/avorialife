import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { HANOI_MAP, HANOI_GATES, HANOI_SURFACE, planHanoiMapStreets, planRoadMarkings, gateCourt, hanoiFootHeight, groundFloorOutline, isPedestrianPath, roadWidth, type HanoiMap, type HanoiPoint as Point, type HanoiPolygon as Polygon } from "@avoria/game-config";
import { ALLEY_TINT, curbCenters, curbUV, surfaceKindAt } from "./district-surfaces";
import type { CameraFootprint } from "./camera-footprints";
import { OPEN_SHOP, hasFlatRoof, hasSimpleFacade, houseHash, houseWallColor, isOpenShop, proceduralBuildings, facadeIsExposed, indexFacadeNeighbors } from "./hanoi-houses";
import { surfaceUV } from "./hanoi-surfaces";
import { merge, paintGeometry } from "./geo-utils";
import { frontageGeometry } from "./frontage";
import { buildLakeShoreDetails } from "./lake";
import { alleyParapet, buildRoof, fitsRoofTerrace, roofClutter, rooftop, stripQuad } from "./roofs";
import { createRoadMeshCut } from "./road-cut";

const GROUND_CELL_SIZE = 32;

/**
 * Mỗi tam giác tường đứng nhận (u dọc cạnh, độ dài cạnh, đỉnh nhà) để shader vẽ cửa sổ căn giữa cạnh;
 * mái, đáy và cạnh đã có mặt tiền chi tiết nhận 0 (không vẽ).
 */
function finishBuilding(shape: THREE.BufferGeometry, poly: Polygon, top: number, faced: ReadonlySet<string>, covered: (e: number) => boolean, underside: boolean, tube: { clear: (edge: number) => boolean; windows: number; balcony: boolean; floors: number } | undefined, simple?: { floors: number; windows: number; door: number }) {
  const pos = shape.getAttribute("position"),
    nor = shape.getAttribute("normal");
  const out = new Float32Array(pos.count * 3);
  const flatFront = new Float32Array(pos.count * 3);
  const kept: number[] = [];
  const ring = poly.outline;
  for (let t = 0; t + 2 < pos.count; t += 3) {
    if (nor.getY(t) < -0.5 && !underside) continue;
    kept.push(t, t + 1, t + 2);
    if (Math.abs(nor.getY(t)) > 0.5) continue;
    const cx = (pos.getX(t) + pos.getX(t + 1) + pos.getX(t + 2)) / 3,
      cz = (pos.getZ(t) + pos.getZ(t + 1) + pos.getZ(t + 2)) / 3;
    for (let e = 0; e + 1 < ring.length; e++) {
      const a = ring[e]!,
        b = ring[e + 1]!;
      const L = Math.hypot(b.x - a.x, b.y - a.y);
      if (L < 0.01) continue;
      const ux = (b.x - a.x) / L,
        uy = (b.y - a.y) / L;
      if (Math.abs((cx - a.x) * uy - (cz - a.y) * ux) > 0.05) continue;
      const along = (cx - a.x) * ux + (cz - a.y) * uy;
      if (along < -0.05 || along > L + 0.05) continue;
      if (covered(e)) {
        kept.length -= 3;
        break;
      }
      if (faced.has(`${poly.id}:${e}`)) {
        // Negative floor count marks a detailed front. Reuse the unused window parameters.
        if (tube && L <= 7.92 && top > OPEN_SHOP.groundHeight) {
          const floors = tube.floors || Math.round(top / 3.15);
          const tile = Math.floor(houseHash(poly, 93) * 4);
          const balcony = tube.balcony && tube.clear(e);
          const color = shape.getAttribute("color");
          for (let k = t; k < t + 3; k++) {
            const u = ((pos.getX(k) - a.x) * ux + (pos.getZ(k) - a.y) * uy) / L;
            out[k * 3] = top;
            flatFront.set([-floors, (tile + 0.02 + u * 0.96) / 4, balcony ? tube.windows + 1 : 0], k * 3);
            if (balcony && tube.windows !== 2 && floors > 1 && Math.abs(pos.getY(k) - OPEN_SHOP.groundHeight) < 0.01) {
              color.setXYZ(k, color.getX(k) * 0.8, color.getY(k) * 0.8, color.getZ(k) * 0.8);
            }
          }
        }
        break;
      }
      for (let k = t; k < t + 3; k++) {
        out.set([(pos.getX(k) - a.x) * ux + (pos.getZ(k) - a.y) * uy, L, top], k * 3);
        if (simple && e === poly.front) flatFront.set([simple.floors || Math.max(1, Math.round(top / 3.1)), simple.windows, simple.door], k * 3);
      }
      break;
    }
  }
  shape.setAttribute("facade", new THREE.BufferAttribute(out, 3));
  shape.setAttribute("flatFront", new THREE.BufferAttribute(flatFront, 3));
  shape.setIndex(kept);
  const result = shape.toNonIndexed();
  shape.dispose();
  return result;
}

function polygon({ outline, holes }: Polygon) {
  const vertices = (ring: Point[]) =>
    ring.slice(0, -1).map(({ x, y }) => new THREE.Vector2(x, -y));
  const shape = new THREE.Shape(vertices(outline));
  shape.holes = (holes ?? []).map((ring) => new THREE.Path(vertices(ring)));
  return shape;
}

/**
 * Dải bóng tiếp xúc chân tường: băng rộng 1,4 m chạy quanh chân mỗi nhà, đen đậm sát tường (alpha 0,38) nhạt dần ra ngoài.
 * Gắn nhà xuống mặt đất như AO mà không cần SSAO.
 */
const CONTACT = { width: 1.4, alpha: 0.38, lift: 0.012 } as const;
function wallContactGeometry(houses: readonly Polygon[]) {
  const pos: number[] = [];
  const col: number[] = [];
  for (const h of houses) {
    if (h.minHeight) continue;
    const ring = h.outline;
    const area = ring.slice(1).reduce((a, p, i) => a + ring[i]!.x * p.y - p.x * ring[i]!.y, 0);
    const side = area > 0 ? 1 : -1;
    for (let i = 1; i < ring.length; i++) {
      const a = ring[i - 1]!,
        b = ring[i]!;
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len < 0.5) continue;
      // pháp tuyến ra ngoài nhà theo chiều vòng
      const nx = (side * (b.y - a.y)) / len,
        ny = (-side * (b.x - a.x)) / len;
      const W = CONTACT.width;
      const quad = [
        [a.x, a.y, CONTACT.alpha],
        [b.x, b.y, CONTACT.alpha],
        [b.x + nx * W, b.y + ny * W, 0],
        [a.x + nx * W, a.y + ny * W, 0],
      ] as const;
      const heights = quad.map(([x, z]) => hanoiFootHeight({ x, y: z }) + CONTACT.lift);
      for (const k of [0, 1, 2, 0, 2, 3]) {
        const [x, z, al] = quad[k]!;
        pos.push(x, heights[k]!, z);
        col.push(0, 0, 0, al);
      }
    }
  }
  if (!pos.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 4));
  return g;
}

const GUTTER = { width: 0.8, alpha: 0.3, lift: 0.006 } as const;
const MEDIAN_CURB_HEIGHT = 0.28;
const MEDIAN_PLANTER_HEIGHT = 0.12;
/** Vệt bẩn rãnh thoát nước sát bó vỉa: dải đen mờ dần vào lòng đường, chừa trống quanh giao lộ. */
function gutterGeometry(roads: HanoiMap["roads"]) {
  const vehicle = roads.filter((r) => !isPedestrianPath(r.kind) && r.line.length > 1);
  const key = (p: Point) => `${Math.round(p.x)}:${Math.round(p.y)}`;
  const reach = new Map<string, { n: number; w: number }>();
  for (const r of vehicle)
    for (const p of r.line) {
      const j = reach.get(key(p)) ?? { n: 0, w: 0 };
      reach.set(key(p), { n: j.n + 1, w: Math.max(j.w, roadWidth(r.kind)) });
    }
  // điểm gãy thường thuộc 1 đường; từ 2 đường trở lên là giao lộ -> lùi khỏi lòng ngã tư
  const clear = (p: Point) => {
    const j = reach.get(key(p))!;
    return j.n > 1 ? j.w / 2 + 1.5 : 0;
  };
  const pos: number[] = [],
    col: number[] = [];
  const y = HANOI_SURFACE.road + GUTTER.lift;
  for (const r of vehicle) {
    const half = roadWidth(r.kind) / 2;
    for (let i = 1; i < r.line.length; i++) {
      const a = r.line[i - 1]!,
        b = r.line[i]!;
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const s0 = clear(a),
        s1 = len - clear(b);
      if (s1 - s0 < 0.5) continue;
      const ux = (b.x - a.x) / len,
        uy = (b.y - a.y) / len;
      for (const side of [-1, 1]) {
        const at = (s: number, off: number) => [a.x + ux * s - uy * off * side, a.y + uy * s + ux * off * side] as const;
        const quad = [
          [...at(s0, half), GUTTER.alpha],
          [...at(s1, half), GUTTER.alpha],
          [...at(s1, half - GUTTER.width), 0],
          [...at(s0, half - GUTTER.width), 0],
        ] as const;
        for (const k of [0, 1, 2, 0, 2, 3]) {
          const [x, z, al] = quad[k]!;
          pos.push(x, y, z);
          col.push(0.05, 0.04, 0.03, al);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 4));
  return g;
}

export { planHanoiMapStreets as cityStreets } from "@avoria/game-config";

export function buildHanoiMeshes(map: HanoiMap, compactFacades = false, cameraFootprints?: CameraFootprint[]) {
  const buildings: THREE.BufferGeometry[] = [];
  const visibleBuildings = proceduralBuildings(map.buildings);
  const streets = planHanoiMapStreets(map);
  const cutRoad = createRoadMeshCut(streets.roads);
  const facades = frontageGeometry({ ...map, buildings: visibleBuildings }, compactFacades, cutRoad.facadeScale);
  const { styles, alleyNames } = facades;
  // khối đùn + tô màu: mái/đáy theo màu mái, tường tối dần sát đất (AO giả 28%) để nhà "đứng" xuống mặt đường
  // Tường bị khối OSM khác đè trùng (2 đa giác chung cạnh) không vẽ cửa sổ: 2 mặt trùng z-fight,
  // mỗi mặt một kiểu ô sáng/tối → lấm tấm và nháy khi camera chạy
  const neighborsAt = indexFacadeNeighbors(visibleBuildings);
  const coveredCache = new Map<string, boolean>();
  const covered = (poly: Polygon, e: number, from: number, to: number) => {
    const k = `${poly.id}:${e}:${from}:${to}`;
    let v = coveredCache.get(k);
    if (v === undefined) {
      const a = poly.outline[e]!,
        b = poly.outline[e + 1]!;
      const near = neighborsAt(a, b, 1)
        .filter((house) => (house.minHeight || -0.12) <= from && styles.get(house.id)!.height >= to && !isOpenShop(house));
      v = !facadeIsExposed(poly, e, near, 0.3, true);
      coveredCache.set(k, v);
    }
    return v;
  };
  const block = (poly: Polygon, from: number, to: number, wall: string, roof: string, wallTop = to, cameraTop = to) => {
    cameraFootprints?.push({ outline: poly.outline, holes: poly.holes, bottom: from, top: cameraTop });
    const shape = new THREE.ExtrudeGeometry(polygon(poly), { depth: Math.max(0.2, to - from), bevelEnabled: false })
      .rotateX(-Math.PI / 2)
      .translate(0, from, 0);
    const normal = shape.getAttribute("normal"),
      position = shape.getAttribute("position");
    const colors = new Float32Array(normal.count * 3);
    const side = new THREE.Color(wall),
      top = new THREE.Color(roof),
      c = new THREE.Color();
    for (let i = 0; i < normal.count; i++) {
      if (Math.abs(normal.getY(i)) > 0.5) c.copy(top);
      else c.copy(side).multiplyScalar(0.72 + 0.28 * Math.min(1, Math.max(0, position.getY(i) / 1.4)));
      c.toArray(colors, i * 3);
    }
    shape.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    const flatFront = facades.flatFronts.get(poly.id);
    const wallPolygon = flatFront === undefined ? poly : { ...poly, front: flatFront };
    const simple = flatFront !== undefined || hasSimpleFacade(poly, alleyNames) ? styles.get(poly.id) : undefined;
    const style = styles.get(poly.id);
    const tube = style?.kind === "tube" ? { windows: style.windows, floors: style.floors, balcony: style.balcony, clear: (edge: number) => facadeIsExposed(poly, edge, neighborsAt(poly.outline[edge]!, poly.outline[edge + 1]!, 0.72), 0.72) } : undefined;
    buildings.push(finishBuilding(shape, wallPolygon, wallTop, facades.faced, (e) => covered(poly, e, from, to), from > 0, tube, simple));
  };
  for (const house of visibleBuildings) {
    const { height, wall: baseWall, roof, kind } = styles.get(house.id)!;
    const wall = houseWallColor(house, baseWall);
    const minHeight = house.minHeight ?? 0;
    const base = minHeight || -0.12;
    const simple = hasSimpleFacade(house, alleyNames);
    const flat = hasFlatRoof(house);
    const roofSideCovered = (edge: number, top: number) => covered(house, edge, height, top);
    const pitched = flat ? null : buildRoof(house, height, kind, roof, roofSideCovered);
    if (cameraFootprints) pitched?.computeBoundingBox();
    const cameraTop = Math.max(height, pitched?.boundingBox?.max.y ?? height);
    // khối không lợp được mái ngói: sân thượng bê tông xám (không còn mảng đỏ trơn rộng hàng trăm m²) + tum/bồn nước
    const top = pitched || (flat && !simple) ? roof : ["#9d9a92", "#a9a59b", "#8f8d87"][Math.floor(houseHash(house, 8) * 3)]!;
    if (!simple && isOpenShop(house)) {
      // tầng trệt lùi vào OPEN_SHOP.recess m, phần trên nguyên khối đè lên làm trần hiên
      block({ ...house, outline: groundFloorOutline(house) }, base, OPEN_SHOP.groundHeight, wall, top, height);
      block(house, OPEN_SHOP.groundHeight, height, wall, top, height, cameraTop);
    } else block(house, base, height, wall, top, height, cameraTop);
    if (house.mappedFacade) buildings.push(...alleyParapet(house, height, styles.get(house.id)!.trim));
    else if (flat && (!simple || fitsRoofTerrace(house))) buildings.push(...rooftop(house, height, wall, roofSideCovered));
    else if (flat && simple) buildings.push(...alleyParapet(house, height, styles.get(house.id)!.trim));
    else if (pitched) buildings.push(pitched);
    else if (!minHeight && !simple) buildings.push(...roofClutter(house, height, wall));
  }
  const flatMesh = (rings: Point[][], height: number) => {
    const vertices: number[] = [];
    for (const ring of rings)
      for (let i = 1; i + 1 < ring.length; i++) {
        for (const p of [ring[0]!, ring[i + 1]!, ring[i]!])
          vertices.push(p.x, height, p.y);
      }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(vertices, 3),
    );
    geometry.computeVertexNormals();
    surfaceUV(geometry);
    return geometry;
  };
  // mặt đường/vỉa hè khu Phố cổ do old-quarter-lab.tsx vẽ bằng texture của lab
  // mặt đường/vỉa hè chia theo loại hoàn thiện của khu (district-surfaces.ts): mỗi loại một mesh, một texture
  const byFinish = (rings: Point[][], pick: "road" | "sidewalk", y: number) => {
    const groups = new Map<string, Point[][]>();
    for (const r of rings) {
      const c = r.reduce((t, p) => ({ x: t.x + p.x / r.length, y: t.y + p.y / r.length }), { x: 0, y: 0 });
      const f = surfaceKindAt(c)[pick];
      let group = groups.get(f);
      if (!group) groups.set(f, (group = []));
      group.push(r);
    }
    return [...groups].map(([finish, list]) => {
      const g = flatMesh(list, y);
      surfaceUV(g);
      return { finish, geometry: g };
    });
  };
  const roadsBy = byFinish(streets.roads, "road", HANOI_SURFACE.road);
  const sidewalksBy = byFinish(streets.sidewalks, "sidewalk", HANOI_SURFACE.sidewalk);
  const roadMesh = flatMesh([], HANOI_SURFACE.road);
  // vạch sơn nổi 4 mm trên mặt nhựa: đủ tránh z-fighting, dưới mép vỉa hè
  const marks = planRoadMarkings(map.roads);
  const markingMesh = flatMesh([...marks.dashes, ...marks.zebras], HANOI_SURFACE.road + 0.004);
  const yellowMesh = flatMesh(marks.yellow, HANOI_SURFACE.road + 0.004);
  const sidewalkMesh = flatMesh([], HANOI_SURFACE.sidewalk);
  // Lát sân phía bắc đài phun nước, mép nam lùi theo vòng xuyến.
  const plaza = map.cityId === HANOI_MAP.cityId ? [
    [{ x: 41.5, y: -444 }, { x: 90, y: -441.5 }, { x: 57, y: -428 }, { x: 41.5, y: -428 }],
    [{ x: 90, y: -441.5 }, { x: 90, y: -412 }, { x: 63, y: -412 }, { x: 57, y: -428 }],
  ] : [];
  const footpathMesh = flatMesh([...streets.footpaths, ...plaza], HANOI_SURFACE.footway);
  const alleyLayers = [
    { rings: streets.alleys, height: HANOI_SURFACE.footway, tint: ALLEY_TINT.paving },
    { rings: streets.alleyEdges, height: HANOI_SURFACE.footway + 0.004, tint: ALLEY_TINT.edge },
  ].map(({ rings, height, tint }) => {
    const geometry = flatMesh(rings, height);
    const count = geometry.getAttribute("position").count;
    const color = new THREE.Color(tint);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) color.toArray(colors, i * 3);
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    return geometry;
  });
  const alleyMesh = mergeGeometries(alleyLayers);
  for (const layer of alleyLayers) layer.dispose();
  const courtsMesh = flatMesh(
    HANOI_GATES.map((g) => gateCourt(g).outline.slice(0, -1)),
    HANOI_SURFACE.court + 0.002,
  );
  const raisedStrip = (outline: Point[], depth: number, base: number) =>
    new THREE.ExtrudeGeometry(
      polygon({ id: 0, outline: [...outline, outline[0]!] }),
      { depth, bevelEnabled: false },
    ).rotateX(-Math.PI / 2).translate(0, base, 0);
  const centers = curbCenters(streets.curbs, marks.majorJunctions);
  const curbMesh = merge(streets.curbs.map((ring) => curbUV(
    raisedStrip(ring, HANOI_SURFACE.sidewalk - HANOI_SURFACE.road, HANOI_SURFACE.road), ring, centers,
  )));
  const medianMesh = merge(streets.medianCurbPaint.map(({ outline, red }) =>
    paintGeometry(raisedStrip(outline, MEDIAN_CURB_HEIGHT, HANOI_SURFACE.road),
      // Bó vỉa đá xám như dải phân cách Hà Nội; hai tông lệch nhẹ để thấy mạch nối từng viên.
      red ? "#9a958b" : "#a8a397"),
  ));
  const medianHedges = merge([
    ...streets.medianHedges.map((ring) =>
      paintGeometry(raisedStrip(ring, MEDIAN_PLANTER_HEIGHT, HANOI_SURFACE.sidewalk), "#5f7a3c"),
    ),
  ]);
  const embankment: number[] = [];
  for (const water of map.water) {
    for (const ring of [water.outline, ...(water.holes ?? [])]) {
      for (let i = 1; i < ring.length; i++) {
        const a = ring[i - 1]!;
        const b = ring[i]!;
        stripQuad(embankment, a.x, a.y, b.x, b.y, 1.35, 0.072);
      }
    }
  }
  const embankmentMesh = new THREE.BufferGeometry();
  embankmentMesh.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(embankment, 3),
  );
  embankmentMesh.computeVertexNormals();
  const promenade: number[] = [];
  stripQuad(
    promenade,
    -68.86,
    117.84,
    -35.74,
    105.66,
    3.05,
    HANOI_SURFACE.footway,
  );
  const shore = [
    [52.15, -48],
    [48.5, -9],
    [47.6, 12],
    [48.15, 20],
    [52, 34],
    [54.9, 52],
  ] as const;
  for (let index = 1; index < shore.length; index++) {
    const [ax, az] = shore[index - 1]!;
    const [bx, bz] = shore[index]!;
    stripQuad(
      promenade,
      ax - 1.85,
      az,
      bx - 1.85,
      bz,
      3.55,
      HANOI_SURFACE.footway,
    );
  }
  const promenadeMesh = new THREE.BufferGeometry();
  promenadeMesh.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(promenade, 3),
  );
  promenadeMesh.computeVertexNormals();
  for (const geometry of [
    roadMesh,
    sidewalkMesh,
    embankmentMesh,
    promenadeMesh,
  ])
    surfaceUV(geometry);
  const { west, north, east, south } = map.bounds;
  const groundWidth = east - west + 80;
  const groundDepth = south - north + 80;
  // Chia nền trước khi cắt để mỗi tam giác chỉ xét các đoạn đường gần nó.
  const groundMesh = new THREE.PlaneGeometry(
    groundWidth,
    groundDepth,
    Math.ceil(groundWidth / GROUND_CELL_SIZE),
    Math.ceil(groundDepth / GROUND_CELL_SIZE),
  )
    .rotateX(-Math.PI / 2)
    .translate((west + east) / 2, HANOI_SURFACE.ground, (north + south) / 2);
  surfaceUV(groundMesh);
  // AO chân tường cả lô nhà đinh (dựng riêng nhưng vẫn cần chạm đất)
  const walls = wallContactGeometry(map.buildings.filter((h) => !h.hidden3d && !h.glb));
  const gutters = gutterGeometry(map.roads);
  const contact = walls ? mergeGeometries([walls, gutters]) : gutters;
  // mái/sân thượng không có cửa sổ: thêm thuộc tính facade = 0 để gộp chung được
  for (const g of buildings) {
    for (const name of ["facade", "flatFront"]) {
      if (!g.getAttribute(name))
        g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(g.getAttribute("position").count * 3), 3));
    }
  }
  const buildingMesh = merge(buildings);
  if (buildingMesh) {
    const positions = buildingMesh.getAttribute("position"),
      normals = buildingMesh.getAttribute("normal");
    const uv = new Float32Array(positions.count * 2);
    for (let i = 0; i < positions.count; i++) {
      const roof = Math.abs(normals.getY(i)) > 0.7;
      uv[i * 2] =
        (roof || Math.abs(normals.getZ(i)) > Math.abs(normals.getX(i))
          ? positions.getX(i)
          : positions.getZ(i)) / 4;
      uv[i * 2 + 1] = (roof ? positions.getZ(i) : positions.getY(i)) / 4;
    }
    buildingMesh.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  }
  for (const geometry of [groundMesh, buildingMesh, facades.solid, facades.glass, facades.lit, facades.signs]) {
    if (geometry) cutRoad(geometry);
  }
  return {
    ground: groundMesh,
    buildings: buildingMesh,
    promenade: promenadeMesh,
    roads: roadMesh,
    roadsBy,
    sidewalksBy,
    markings: markingMesh,
    yellowLines: yellowMesh,
    sidewalks: sidewalkMesh,
    footpaths: footpathMesh,
    alleys: alleyMesh,
    curbs: curbMesh,
    medianCurbs: medianMesh,
    medianHedges,
    courts: courtsMesh,
    pavedCourts: map.pavedCourts?.length
      ? cutRoad(new THREE.ShapeGeometry(map.pavedCourts.map((area, id) => polygon({ ...area, id })))
        .rotateX(-Math.PI / 2)
        .translate(0, (HANOI_SURFACE.ground + HANOI_SURFACE.greenery) / 2, 0))
      : undefined,
    embankment: embankmentMesh,
    frontages: facades.solid,
    contact,
    windows: facades.glass,
    litWindows: facades.lit,
    signs: facades.signs,
    grass: merge(
      map.greenery
        .filter(({ kind }) => kind !== "flowerbed")
        .map((area) =>
          cutRoad(new THREE.ShapeGeometry(polygon(area))
            .rotateX(-Math.PI / 2)
            .translate(0, HANOI_SURFACE.greenery, 0)),
        ),
    ),
    flowers: merge(
      map.greenery
        .filter(({ kind }) => kind === "flowerbed")
        .map((area) =>
          cutRoad(new THREE.ShapeGeometry(polygon(area))
            .rotateX(-Math.PI / 2)
            .translate(0, HANOI_SURFACE.greenery + 0.006, 0)),
        ),
    ),
    islands: merge(
      (map.water[0]?.holes ?? []).map((outline) =>
        new THREE.ShapeGeometry(polygon({ id: 0, outline }))
          .rotateX(-Math.PI / 2)
          .translate(0, 0.055, 0),
      ),
    ),
    water: merge(
      map.water.map((area) =>
        new THREE.ShapeGeometry(polygon(area))
          .rotateX(-Math.PI / 2)
          .translate(0, HANOI_SURFACE.water, 0),
      ),
    ),
    ...buildLakeShoreDetails(map.water[0]),
  };
}

