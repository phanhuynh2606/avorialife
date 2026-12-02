import { useDispose } from "../hooks/use-dispose";
import { memo, useMemo } from "react";
import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { attribute, cameraPosition, float, floor, fract, max, mix, mx_noise_float, oneMinus, positionWorld, sin, smoothstep, step, texture, uniform, vec3, vertexColor } from "three/tsl";
import { HANOI_GATES, HANOI_SURFACE, planHanoiStreets, planRoadMarkings, planStreetLife, streetStrip, gateCourt, courtPoint, COURT_DEPTH, hanoiFootHeight, isPedestrianPath, roadWidth, type HanoiMap, type HanoiPoint as Point, type HanoiPolygon as Polygon } from "@avoria/game-config";
import { ALLEY_TINT, createDistrictSurfaceTextures, surfaceKindAt } from "./district-surfaces";
import { HANOI_SHOP_SIGNS, OPEN_SHOP, frontFrame, hasFlatRoof, hasSimpleFacade, houseHash, houseWallColor, isOpenShop, proceduralBuildings, facadeIsExposed, indexFacadeNeighbors } from "./hanoi-houses";
import { surfaceTextures, surfaceUV } from "./hanoi-surfaces";
import { CHUNK, ChunkedMesh } from "./ChunkedMesh";
import { merge, paintGeometry } from "./geo-utils";
import { buildMedianShrubs } from "./hanoi-median-shrubs";
import { frontageGeometry } from "./frontage";
import { WaitingPlots } from "./WaitingPlots";
import { buildLakeShoreDetails, hanoiLakeGlintsMaterial, hanoiWaterMaterial } from "./lake";
import { alleyParapet, buildRoof, roofClutter, rooftop, stripQuad } from "./roofs";
/**
 * Mỗi tam giác tường đứng nhận (u dọc cạnh, độ dài cạnh, đỉnh nhà) để shader vẽ cửa sổ căn giữa cạnh;
 * mái, đáy và cạnh đã có mặt tiền chi tiết nhận 0 (không vẽ).
 */
function finishBuilding(shape: THREE.BufferGeometry, poly: Polygon, top: number, faced: ReadonlySet<string>, covered: (e: number) => boolean, underside: boolean, simple?: { floors: number; windows: number; door: number }) {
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
      if (faced.has(`${poly.id}:${e}`)) break;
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

/** Tường nhà + cửa sổ vẽ bằng shader trên mọi mặt tường trơn (0 tam giác thêm); ô sáng về đêm theo `glow`. */
function buildingMaterial(maps: ReturnType<typeof surfaceTextures>) {
  const m = new THREE.MeshStandardNodeMaterial({ ...maps, roughness: 0.95 });
  const glow = uniform(0);
  const f = attribute<"vec3">("facade", "vec3");
  const flatFront = attribute<"vec3">("flatFront", "vec3");
  const flatFloors = floor(flatFront.x.add(0.5));
  const simple = step(1, flatFloors);
  const L = f.y,
    top = f.z;
  const n = max(floor(L.div(WINDOW.bay)), 1);
  const cu = f.x.div(max(L, 0.01).div(n));
  const storey = mix(float(WINDOW.floor), top.div(max(flatFloors, 1)), simple).max(0.01);
  const yRow = positionWorld.y.sub(mix(float(0.3), float(0), simple)).div(storey);
  const row = floor(yRow),
    fv = fract(yRow);
  // hàng cửa phải nằm trọn dưới đỉnh tường (nhà 1 tầng vẫn có cửa sổ trệt)
  const ok = step(0, row)
    .mul(mix(step(row.add(1).mul(WINDOW.floor).add(0.3), top.sub(0.4)), step(row.add(1), flatFloors), simple))
    .mul(step(mix(float(2.5), float(2.4), simple), L));
  // ô cửa xa > 70 m mờ dần về tường trơn: khung/bậu chỉ vài pixel sẽ răng cưa và nháy khi camera chạy
  const near = oneMinus(smoothstep(WINDOW.fadeFrom, mix(float(WINDOW.fadeTo), float(CHUNK.alleyDetailDistance), simple), positionWorld.distance(cameraPosition)));
  const ground = oneMinus(step(0.5, row));
  const windowWidth = flatFront.y.mul(0.045).add(0.15);
  const doorWidth = flatFront.z.mul(0.045).add(0.18);
  // Một cửa đi ở nhịp giữa mặt tiền, các nhịp bên và tầng trên là cửa sổ.
  const fromDoor = f.x.sub(L.mul(0.5)).div(WINDOW.bay);
  const entrance = ground.mul(simple).mul(oneMinus(step(0.5, fromDoor.abs())));
  const fu = mix(fract(cu), fromDoor.add(0.5), entrance);
  const rect = (x0: number | typeof fu, x1: number | typeof fu, y0: number | typeof fu, y1: number) =>
    step(x0, fu).mul(step(fu, x1)).mul(step(y0, fv)).mul(step(fv, y1));
  const opening = mix(float(0.2), mix(windowWidth, doorWidth, entrance), simple);
  const sillHeight = float(0.24).sub(entrance.mul(0.22));
  const glass = rect(float(0.5).sub(opening), float(0.5).add(opening), sillHeight, 0.68).mul(ok).mul(near);
  const frame = rect(0.27, 0.73, 0.2, 0.72).mul(ok).mul(near).mul(oneMinus(simple));
  const sill = rect(0.25, 0.75, 0.17, 0.2).mul(ok).mul(near).mul(oneMinus(simple));
  // băm chỉ từ số nguyên (L, top là varying nội suy, lệch vài ulp mỗi pixel → ô sáng/tối lấm tấm và nháy khi camera chạy)
  const seed = floor(cu).mul(12.9898).add(row.mul(78.233)).add(floor(L.add(0.5)).mul(3.17)).add(floor(top.add(0.5)).mul(1.7));
  const hash = fract(sin(seed.mod(628.3)).mul(43758.5453));
  const lit = step(hash, 0.42).mul(glass);
  const wall = texture(maps.map).rgb.mul(vertexColor());
  // Ẩm/rêu nhẹ chân tường (0..0.95 m) + mảng cũ theo vị trí thế giới để dãy phố hết bị trắng phẳng
  const damp = oneMinus(smoothstep(0.15, 0.95, positionWorld.y)).mul(0.18);
  let color = mix(wall, wall.mul(vec3(0.72, 0.76, 0.62)), damp);
  color = mix(color, color.mul(1.16), sill);
  color = mix(color, vec3(0.9, 0.88, 0.82), frame.sub(glass).max(0));
  color = mix(color, mix(vec3(0.2, 0.26, 0.3), vec3(0.95, 0.82, 0.58), lit.mul(glow)), glass);
  const reveal = rect(float(0.48).sub(opening), float(0.52).add(opening), sillHeight.sub(0.025), 0.705)
    .mul(simple).mul(near).mul(ok).sub(glass).max(0);
  color = mix(color, wall.mul(1.35), reveal);
  const joinery = step(fu.sub(0.5).abs(), 0.014).max(step(fv.sub(0.55).abs(), 0.014));
  color = mix(color, vec3(0.26, 0.22, 0.17), glass.mul(joinery).mul(simple));
  m.colorNode = color;
  m.roughnessNode = mix(float(0.94), float(0.28), glass);
  // Shop-spill vàng ấm tầng trệt ban đêm (0.4..4.6 m, loang theo noise, +0 PointLight)
  const spillBand = oneMinus(smoothstep(0.4, 4.6, positionWorld.y));
  const spillPools = smoothstep(-0.3, 0.55, mx_noise_float(positionWorld.mul(0.18))).mul(0.8).add(0.2);
  const shopSpill = color.mul(vec3(1.0, 0.62, 0.22)).mul(spillBand).mul(spillPools).mul(glow).mul(0.42);
  m.emissiveNode = vec3(1, 0.78, 0.45).mul(lit).mul(glow).mul(0.95).add(shopSpill);
  return { material: m, glow };
}

const WINDOW = { bay: 3.2, floor: 3.3, fadeFrom: 70, fadeTo: 110 } as const;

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

/** Nhựa đường + mảng vá lớn ~20 m (đậm/nhạt theo nhiễu thế giới) để mặt đường không lộ ô texture 4 m lặp lại. */
function asphaltMaterial(maps: ReturnType<typeof surfaceTextures>) {
  const m = new THREE.MeshStandardNodeMaterial({ ...maps, roughness: 0.96, side: THREE.DoubleSide });
  const P = positionWorld.xz;
  const wear = mx_noise_float(P.mul(0.05)).mul(0.5).add(0.5);
  // mảng vá: vùng nhiễu tần thấp vượt ngưỡng thì sẫm hơn, mép sắc như nhựa mới trám
  const patch = smoothstep(0.42, 0.46, mx_noise_float(P.mul(0.035).add(17.3)));
  const shade = mix(float(0.86), float(1.08), wear).mul(mix(float(1), float(0.78), patch));
  m.colorNode = texture(maps.map).rgb.mul(shade);
  return m;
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

/** Lòng đường/vỉa hè/lối đi tính một lần, dùng chung cho HanoiGeometry và phố cổ kiểu lab. */
const streetCache = new WeakMap<HanoiMap, ReturnType<typeof planHanoiStreets>>();
export function cityStreets(map: HanoiMap) {
  let s = streetCache.get(map);
  if (!s) {
    const ramps = HANOI_GATES.map((g) => streetStrip(courtPoint(g, 0, COURT_DEPTH / 2), g.entrance, 4.2));
    const { festiveLamps } = planStreetLife(HANOI_SURFACE.sidewalk, map);
    const maintenanceGaps = festiveLamps.map(({ x, z, yaw }) => {
      const dx = Math.sin(yaw) * 0.65, dy = Math.cos(yaw) * 0.65;
      return streetStrip({ x: x - dx, y: z - dy }, { x: x + dx, y: z + dy }, 3.2);
    });
    streetCache.set(map, (s = planHanoiStreets(map.roads, ramps, maintenanceGaps)));
  }
  return s;
}

export function buildHanoiMeshes(map: HanoiMap, compactFacades = false) {
  const buildings: THREE.BufferGeometry[] = [];
  const visibleBuildings = proceduralBuildings(map.buildings);
  const facades = frontageGeometry({ ...map, buildings: visibleBuildings }, compactFacades);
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
  const block = (poly: Polygon, from: number, to: number, wall: string, roof: string, wallTop = to) => {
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
    buildings.push(finishBuilding(shape, wallPolygon, wallTop, facades.faced, (e) => covered(poly, e, from, to), from > 0, simple));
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
    // khối không lợp được mái ngói: sân thượng bê tông xám (không còn mảng đỏ trơn rộng hàng trăm m²) + tum/bồn nước
    const top = pitched || (flat && !simple) ? roof : ["#9d9a92", "#a9a59b", "#8f8d87"][Math.floor(houseHash(house, 8) * 3)]!;
    if (!simple && !facades.flatFronts.has(house.id) && isOpenShop(house)) {
      // tầng trệt lùi vào OPEN_SHOP.recess m, phần trên nguyên khối đè lên làm trần hiên
      const f = frontFrame(house);
      const k = house.front!;
      const outline = house.outline.map((p, i) =>
        i === k || i === k + 1 || (k === 0 && i === house.outline.length - 1)
          ? { x: p.x - f.nx * OPEN_SHOP.recess, y: p.y - f.ny * OPEN_SHOP.recess }
          : p,
      );
      block({ ...house, outline }, base, OPEN_SHOP.groundHeight, wall, top, height);
      block(house, OPEN_SHOP.groundHeight, height, wall, top);
    } else block(house, base, height, wall, top);
    if (flat && !simple) buildings.push(...rooftop(house, height, wall, roofSideCovered));
    else if (flat && simple) buildings.push(...alleyParapet(house, height, styles.get(house.id)!.trim));
    else if (pitched) buildings.push(pitched);
    else if (!minHeight && !simple) buildings.push(...roofClutter(house, height, wall));
  }
  const streets = cityStreets(map);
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
  const footpathMesh = flatMesh(streets.footpaths, HANOI_SURFACE.footway);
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
  const curbMesh = merge(streets.curbs.map((ring) =>
    raisedStrip(ring, HANOI_SURFACE.sidewalk - HANOI_SURFACE.road, HANOI_SURFACE.road),
  ));
  const medianMesh = merge(streets.medianCurbPaint.map(({ outline, red }) =>
    paintGeometry(raisedStrip(outline, MEDIAN_CURB_HEIGHT, HANOI_SURFACE.road),
      red ? "#b7302c" : "#eee8d9"),
  ));
  const medianHedges = merge([
    ...streets.medianHedges.map((ring) =>
      paintGeometry(raisedStrip(ring, MEDIAN_PLANTER_HEIGHT, HANOI_SURFACE.sidewalk), "#9d9681"),
    ),
    ...buildMedianShrubs(streets.medianHedges, HANOI_SURFACE.sidewalk + MEDIAN_PLANTER_HEIGHT),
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
  const groundMesh = new THREE.PlaneGeometry(
    east - west + 80,
    south - north + 80,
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
      ? new THREE.ShapeGeometry(map.pavedCourts.map((area, id) => polygon({ ...area, id })))
        .rotateX(-Math.PI / 2)
        .translate(0, (HANOI_SURFACE.ground + HANOI_SURFACE.greenery) / 2, 0)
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
          new THREE.ShapeGeometry(polygon(area))
            .rotateX(-Math.PI / 2)
            .translate(0, HANOI_SURFACE.greenery, 0),
        ),
    ),
    flowers: merge(
      map.greenery
        .filter(({ kind }) => kind === "flowerbed")
        .map((area) =>
          new THREE.ShapeGeometry(polygon(area))
            .rotateX(-Math.PI / 2)
            .translate(0, HANOI_SURFACE.greenery + 0.006, 0),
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

/** Biển hiệu cửa hàng phố cổ treo trên tuyến phố mẫu, dùng chung 10 texture cache. */
function StreetSignboards({ geometry }: { geometry: THREE.BufferGeometry }) {
  const atlas = useMemo(() => {
    const n = HANOI_SHOP_SIGNS.length;
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 112 * n;
    const g = c.getContext("2d")!;
    HANOI_SHOP_SIGNS.forEach(({ text, bg, fg }, i) => {
      const y = i * 112;
      g.fillStyle = bg;
      g.fillRect(0, y, 512, 112);
      g.strokeStyle = fg;
      g.lineWidth = 4;
      g.strokeRect(6, y + 6, 500, 100);
      g.fillStyle = fg;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.font = "bold 40px 'Be Vietnam Pro', Arial, sans-serif";
      g.fillText(text, 256, y + 58, 476);
    });
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }, []);
  useDispose(atlas, (t) => t.dispose());
  return (
    <ChunkedMesh name="signs" geometry={geometry} maxDistance={CHUNK.detailDistance}>
      <meshBasicMaterial map={atlas} />
    </ChunkedMesh>
  );
}

export const HanoiGeometry = memo(function HanoiGeometry({
  map,
  lighting = false,
  night = 0,
  labDetail,
}: {
  map: HanoiMap;
  lighting?: boolean;
  labDetail?: "overview" | "street";
  /** 0 = ngày, 1 = đêm hẳn: cửa sổ có người, đèn tuýp tiệm bật dần */
  night?: number;
}) {
  const glow = Math.min(1, Math.max(0, (night - 0.15) / 0.5));
  const meshes = useMemo(() => {
    const built = buildHanoiMeshes(map, labDetail === "overview");
    if (built.grass) surfaceUV(built.grass);
    return built;
  }, [map, labDetail]);
  const CurbMesh = labDetail === "street" ? ChunkedMesh : "mesh";
  const surfaces = useMemo(
    () => ({
      paving: surfaceTextures("paving"),
      asphalt: surfaceTextures("asphalt"),
      ground: surfaceTextures("ground"),
      court: surfaceTextures("court"),
      plaster: surfaceTextures("plaster"),
      grass: surfaceTextures("grass"),
    }),
    [],
  );
  const roadMaterial = useMemo(() => asphaltMaterial(surfaces.asphalt), [surfaces]);
  const districtTex = useMemo(createDistrictSurfaceTextures, []);
  useDispose(districtTex, (t) => Object.values(t).forEach((x) => x.dispose()));
  const wallMaterial = useMemo(() => buildingMaterial(surfaces.plaster), [surfaces]);
  const waterMat = useMemo(() => hanoiWaterMaterial(), []);
  const glintsMat = useMemo(() => hanoiLakeGlintsMaterial(), []);
  wallMaterial.glow.value = glow;
  waterMat.night.value = night;
  glintsMat.night.value = night;
  useDispose(wallMaterial, (w) => w.material.dispose());
  useDispose(waterMat, (w) => w.material.dispose());
  useDispose(glintsMat, (w) => w.material.dispose());
  useDispose(roadMaterial, (roadMaterial) => roadMaterial.dispose());
  useDispose(surfaces, () =>
      Object.values(surfaces).forEach((maps) =>
        Object.values(maps).forEach((texture) => texture.dispose()),
      ));
  useDispose(meshes, () =>
      Object.values(meshes).forEach((mesh) => {
        if (mesh instanceof THREE.BufferGeometry) mesh.dispose();
      }));
  return (
    <>
      {lighting && (
        <>
          <color attach="background" args={["#c5dae5"]} />
          <hemisphereLight args={["#edf4ff", "#928777", 2]} />
          <directionalLight position={[-100, 190, 40]} intensity={1.85} />
        </>
      )}
      <mesh geometry={meshes.ground} receiveShadow>
        <meshStandardMaterial {...surfaces.ground} roughness={1} />
      </mesh>
      {meshes.grass && (
        <mesh geometry={meshes.grass} receiveShadow>
          <meshStandardMaterial {...surfaces.grass} roughness={1} />
        </mesh>
      )}
      {meshes.flowers && (
        <mesh geometry={meshes.flowers}>
          <meshStandardMaterial color="#ae745c" />
        </mesh>
      )}
      <mesh geometry={meshes.courts} receiveShadow>
        <meshStandardMaterial {...surfaces.court} roughness={1} />
      </mesh>
      {meshes.pavedCourts && (
        <mesh geometry={meshes.pavedCourts} receiveShadow>
          <meshStandardMaterial color="#baab95" roughness={1} />
        </mesh>
      )}
      <mesh geometry={meshes.footpaths} receiveShadow>
        <meshStandardMaterial {...surfaces.paving} roughness={1} />
      </mesh>
      {meshes.alleys && (
        <mesh name="Hanoi alleys" geometry={meshes.alleys} receiveShadow>
          <meshStandardMaterial {...surfaces.paving} roughness={1} vertexColors />
        </mesh>
      )}
      {meshes.curbs && (
        <CurbMesh name="curbs" geometry={meshes.curbs} receiveShadow>
          <meshStandardMaterial color="#a7a69b" roughness={0.95} />
        </CurbMesh>
      )}
      {meshes.medianCurbs && (
        <CurbMesh name="median curbs" geometry={meshes.medianCurbs} receiveShadow>
          <meshStandardMaterial vertexColors roughness={0.95} />
        </CurbMesh>
      )}
      {meshes.medianHedges && (
        <mesh name="median hedges" geometry={meshes.medianHedges} receiveShadow>
          <meshStandardMaterial vertexColors roughness={0.94} />
        </mesh>
      )}
      {meshes.sidewalksBy.map(({ finish, geometry }) => (
        <mesh key={finish} geometry={geometry} receiveShadow>
          <meshStandardMaterial map={districtTex[finish as keyof typeof districtTex]} roughness={0.95} side={THREE.DoubleSide} />
        </mesh>
      ))}
      {meshes.roadsBy.map(({ finish, geometry }) => (
        <mesh key={finish} geometry={geometry} receiveShadow>
          <meshStandardMaterial map={districtTex[finish as keyof typeof districtTex]} roughness={0.92} />
        </mesh>
      ))}
      <mesh geometry={meshes.markings} receiveShadow>
        <meshStandardMaterial
          color="#eeeae0"
          roughness={0.7}
          emissive="#ffffff"
          emissiveIntensity={0.08}
          side={THREE.DoubleSide}
          polygonOffset
          polygonOffsetFactor={-2}
        />
      </mesh>
      <mesh geometry={meshes.yellowLines} receiveShadow>
        <meshStandardMaterial
          color="#f2c230"
          roughness={0.7}
          emissive="#ffcc33"
          emissiveIntensity={0.08}
          side={THREE.DoubleSide}
          polygonOffset
          polygonOffsetFactor={-2}
        />
      </mesh>
      <mesh geometry={meshes.embankment} receiveShadow>
        <meshStandardMaterial
          {...surfaces.paving}
          color="#b6b2a5"
          roughness={0.95}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh geometry={meshes.promenade} receiveShadow>
        <meshStandardMaterial
          {...surfaces.paving}
          roughness={0.95}
          side={THREE.DoubleSide}
        />
      </mesh>
      {meshes.water && <mesh geometry={meshes.water} material={waterMat.material} />}
      {meshes.lakeMoss && (
        <mesh geometry={meshes.lakeMoss} receiveShadow>
          <meshStandardMaterial vertexColors roughness={0.94} />
        </mesh>
      )}
      {meshes.lakeGlints && (
        <mesh
          geometry={meshes.lakeGlints}
          material={glintsMat.material}
          visible={night > 0.05}
        />
      )}
      {meshes.islands && (
        <mesh geometry={meshes.islands}>
          <meshStandardMaterial color="#728755" />
        </mesh>
      )}
      {/* nhà/mặt tiền/kính cắt theo ô 80 m: chỉ ô trong khung nhìn được vẽ, chi tiết ở xa ẩn, bóng chỉ ô gần */}
      <WaitingPlots plots={map.plots ?? []} />
      <ChunkedMesh name="buildings" geometry={meshes.buildings} castShadow receiveShadow material={wallMaterial.material} />
      <ChunkedMesh name="contact" geometry={meshes.contact} maxDistance={CHUNK.detailDistance}>
        <meshBasicMaterial vertexColors transparent depthWrite={false} side={THREE.DoubleSide} polygonOffset polygonOffsetFactor={-3} />
      </ChunkedMesh>
      <ChunkedMesh name="windows" geometry={meshes.windows} maxDistance={CHUNK.detailDistance}>
        <meshStandardMaterial vertexColors roughness={0.38} metalness={0.08} />
      </ChunkedMesh>
      <ChunkedMesh name="windows" geometry={meshes.litWindows} maxDistance={CHUNK.detailDistance}>
        <meshStandardMaterial
          vertexColors
          roughness={0.4}
          emissive="#ffd59a"
          emissiveIntensity={glow * 1.5}
        />
      </ChunkedMesh>
      <ChunkedMesh name="frontages" geometry={meshes.frontages} receiveShadow maxDistance={CHUNK.detailDistance}>
        <meshStandardMaterial vertexColors roughness={0.85} />
      </ChunkedMesh>
      {meshes.signs && <StreetSignboards geometry={meshes.signs} />}
    </>
  );
});
