import { memo, useMemo, useEffect } from "react";
import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import {
  HANOI_GATES,
  HANOI_SURFACE,
  planHanoiStreets,
  planRoadMarkings,
  streetStrip,
  gateCourt,
  courtPoint,
  COURT_DEPTH,
  hanoiFootHeight,
  type HanoiMap,
  type HanoiPoint as Point,
  type HanoiPolygon as Polygon,
} from "@avoria/game-config";
import {
  HANOI_SHOP_SIGNS,
  frontagePaint,
  houseStyle,
  isOldQuarterSample,
  proceduralBuildings,
  planHanoiFacade,
  facadeIsExposed,
} from "./hanoi-houses";
import { surfaceTextures, surfaceUV } from "./hanoi-surfaces";
import { CHUNK, ChunkedMesh } from "./ChunkedMesh";
interface StreetSignSpec {
  readonly signIndex: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly rotY: number;
  readonly width: number;
}

function frontageGeometry(map: HanoiMap) {
  const parts: THREE.BufferGeometry[] = [];
  const glass: THREE.BufferGeometry[] = [];
  const signs: StreetSignSpec[] = [];
  const signedArea = (ring: Point[]) =>
    ring
      .slice(1)
      .reduce((area, p, i) => area + ring[i]!.x * p.y - p.x * ring[i]!.y, 0);
  const nearRoad = (mx: number, mz: number, nx: number, nz: number) => {
    for (const { line } of map.roads) {
      for (let i = 1; i < line.length; i++) {
        const p = line[i - 1]!;
        const q = line[i]!;
        const vx = q.x - p.x;
        const vz = q.y - p.y;
        const lenSq = vx * vx + vz * vz;
        if (!lenSq) continue;
        const t = Math.max(
          0,
          Math.min(1, ((mx - p.x) * vx + (mz - p.y) * vz) / lenSq),
        );
        const rx = p.x + t * vx - mx;
        const rz = p.y + t * vz - mz;
        if (rx * rx + rz * rz < 144 && rx * nx + rz * nz > 0) return true;
      }
    }
    return false;
  };
  const closeSet = new Set<string>();
  const streetFrontages: (readonly [number, number, boolean])[] = [];
  for (const { id, outline, hidden3d, glb, minHeight, front, back } of map.buildings) {
    if (hidden3d || glb || minHeight || back) continue;
    // nhà ống sinh theo mặt phố: biết sẵn cạnh nhìn ra phố, dựng chi tiết đủ
    if (front !== undefined) {
      streetFrontages.push([id, front, true]);
      continue;
    }
    const side = Math.sign(signedArea(outline));
    if (!side) continue;
    let bestGateEdge = -1;
    let closestGate = 60;
    for (let edge = 0; edge + 1 < outline.length; edge++) {
      const a = outline[edge]!;
      const b = outline[edge + 1]!;
      const dx = b.x - a.x;
      const dz = b.y - a.y;
      const len = Math.hypot(dx, dz);
      if (len < 3.2) continue;
      const mx = (a.x + b.x) / 2;
      const mz = (a.y + b.y) / 2;
      const nx = (side * dz) / len;
      const nz = (-side * dx) / len;
      let isCloseGate = false;
      for (const gate of HANOI_GATES) {
        const gx = gate.x - mx;
        const gz = gate.y - mz;
        const distance = Math.hypot(gx, gz);
        if (distance < closestGate && gx * nx + gz * nz > 0) {
          closestGate = distance;
          bestGateEdge = edge;
          isCloseGate = true;
        }
      }
      if (
        !isCloseGate &&
        !closeSet.has(`${id}:${edge}`) &&
        nearRoad(mx, mz, nx, nz)
      ) {
        closeSet.add(`${id}:${edge}`);
        streetFrontages.push([
          id,
          edge,
          HANOI_GATES.some((g) => Math.hypot(g.x - mx, g.y - mz) < 65) ||
            Math.hypot(mx + 51, mz - 111) < 65 ||
            Math.hypot(mx - 44, mz - 5) < 45,
        ]);
      }
    }
    if (bestGateEdge !== -1 && !closeSet.has(`${id}:${bestGateEdge}`)) {
      closeSet.add(`${id}:${bestGateEdge}`);
      streetFrontages.push([id, bestGateEdge, true]);
    }
  }
  const houses = new Map(map.buildings.map((house) => [house.id, house]));
  for (const [id, edge, detailed] of streetFrontages) {
    const house = houses.get(id);
    const a = house?.outline[edge];
    const b = house?.outline[edge + 1];
    if (!house || !a || !b || !facadeIsExposed(house, edge, map.buildings))
      continue;
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (length < 2.3) continue;
    const dx = (b.x - a.x) / length;
    const dz = (b.y - a.y) / length;
    const side = signedArea(house.outline) > 0 ? 1 : -1;
    const add = (
      offset: number,
      y: number,
      inset: number,
      w: number,
      h: number,
      d: number,
      color: string,
      slot: "solid" | "glass" = "solid",
    ) => {
      const geometry = new THREE.BoxGeometry(w, h, d)
        .rotateY(-Math.atan2(dz, dx))
        .translate(
          (a.x + b.x) / 2 + dx * offset + dz * side * inset,
          y,
          (a.y + b.y) / 2 + dz * offset - dx * side * inset,
        );
      const colors = new Float32Array(
        geometry.getAttribute("position").count * 3,
      );
      const tint = new THREE.Color(color);
      for (let i = 0; i < colors.length; i += 3) tint.toArray(colors, i);
      geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      (slot === "glass" ? glass : parts).push(geometry);
    };
    const { kind, frames, trim, height, roof } = houseStyle(house);
    const width = length - 0.42;
    const {
      bays,
      bayWidth,
      floors: stories,
      floorHeight,
    } = planHanoiFacade(height, width, kind);
    const balconyClear = facadeIsExposed(house, edge, map.buildings, 0.72);
    const commercial = kind === "shophouse" || kind === "modern";
    add(0, 0.14, 0.03, width, 0.25, 0.08, "#817469");
    add(0, height - 0.11, 0.09, width, 0.17, 0.25, trim);
    for (let bay = 0; bay < bays; bay++) {
      const x = -width / 2 + bayWidth * (bay + 0.5);
      const paint = frontagePaint[id];
      if (paint)
        add(
          x,
          height / 2,
          0.016,
          bayWidth + 0.002,
          height - 0.07,
          0.035,
          paint[bay % paint.length]!,
        );
      const door = bayWidth * (commercial ? 0.71 : 0.43);
      add(x, 1.2, 0.04, door + 0.16, 2.4, 0.08, trim);
      add(x, 1.15, 0.085, door, 2.3, 0.04, commercial ? "#69746f" : frames);
      if (detailed && balconyClear && !commercial) {
        add(
          x,
          2.57,
          0.32,
          Math.min(bayWidth - 0.15, door + 0.9),
          0.12,
          0.66,
          roof,
        );
        for (const hand of [-1, 1])
          add(
            x + hand * (door / 2 + 0.16),
            2.34,
            0.24,
            0.065,
            0.42,
            0.08,
            frames,
          );
      }
      if (commercial) {
        const awningColors = ["#3c7a4c", "#b54c32", "#2f5f8a", "#c27430"] as const;
        const awning = awningColors[(id + bay) % awningColors.length]!;
        add(
          x,
          2.58,
          0.14,
          door + 0.34,
          0.34,
          0.24,
          kind === "modern" ? "#606969" : roof,
        );
        add(x, 2.38, 0.36, door + 0.42, 0.08, 0.64, awning);
        if (detailed)
          for (let slat = 1; slat <= 9; slat++)
            add(x, slat * 0.23, 0.11, door * 0.94, 0.017, 0.02, "#78817c");
      } else if (kind === "stucco") {
        add(
          x - bayWidth / 2 + 0.11,
          height / 2,
          0.075,
          0.19,
          height - 0.2,
          0.15,
          trim,
        );
      }
      // Gắn biển hiệu cửa hàng phố cổ trên tuyến phố mẫu (tối đa 1 biển mỗi 2 nhịp để thoáng mắt)
      if (
        detailed &&
        isOldQuarterSample(house) &&
        balconyClear &&
        bay % 2 === 0 &&
        signs.length < 90
      ) {
        const yaw = -Math.atan2(dz, dx) + (side > 0 ? 0 : Math.PI);
        const inset = 0.28;
        signs.push({
          signIndex: (id + bay) % HANOI_SHOP_SIGNS.length,
          x: (a.x + b.x) / 2 + dx * x + dz * side * inset,
          y: 2.74,
          z: (a.y + b.y) / 2 + dz * x - dx * side * inset,
          rotY: yaw,
          width: Math.min(2.6, Math.max(1.5, bayWidth * 0.72)),
        });
      }
      for (let floor = 1; floor < stories; floor++) {
        const base = floor * floorHeight;
        add(x, base, 0.075, bayWidth - 0.03, 0.09, 0.15, trim);
        const opening = bayWidth * (kind === "modern" ? 0.76 : 0.48);
        add(x, base + 0.94, 0.06, opening + 0.15, 1.58, 0.12, trim);
        add(
          x,
          base + 0.94,
          0.135,
          opening,
          1.42,
          0.045,
          kind === "modern" ? "#78939b" : "#526b6e",
          "glass",
        );
        if (kind === "stucco" || kind === "brick") {
          for (const hand of [-1, 1])
            add(
              x + hand * opening * 0.43,
              base + 0.94,
              0.165,
              opening * 0.24,
              1.37,
              0.08,
              frames,
            );
          add(x, base + 0.94, 0.165, 0.055, 1.4, 0.08, trim);
          if (detailed)
            for (const hand of [-1, 1])
              for (let slat = 0; slat < 5; slat++)
                add(
                  x + hand * opening * 0.43,
                  base + 0.46 + slat * 0.23,
                  0.214,
                  opening * 0.23,
                  0.025,
                  0.035,
                  trim,
                );
        } else {
          add(x, base + 0.94, 0.17, 0.055, 1.43, 0.04, trim);
          add(x, base + 1.29, 0.17, opening, 0.045, 0.04, trim);
        }
        add(x, base + 0.16, 0.16, opening + 0.23, 0.09, 0.32, trim);
        add(x, base + 1.79, 0.095, opening + 0.26, 0.09, 0.22, trim);
        if (
          balconyClear &&
          ((kind === "stucco" && floor === 1 && bay % 4 !== 3) ||
            (kind === "shophouse" && (bay + floor) % 4 !== 1))
        ) {
          const balconyWidth = bayWidth * 0.78;
          add(x, base + 0.15, 0.3, balconyWidth, 0.13, 0.61, trim);
          add(x, base + 0.88, 0.57, balconyWidth, 0.055, 0.055, frames);
          if (detailed) {
            for (let rail = -3; rail <= 3; rail++)
              add(
                x + (rail * balconyWidth) / 7,
                base + 0.52,
                0.57,
                0.033,
                0.72,
                0.038,
                frames,
              );
            if ((id + bay + floor) % 3 === 0) {
              add(
                x + balconyWidth * 0.31,
                base + 0.27,
                0.33,
                0.32,
                0.2,
                0.27,
                "#a86647",
              );
              add(
                x + balconyWidth * 0.31,
                base + 0.48,
                0.33,
                0.29,
                0.29,
                0.26,
                "#627e43",
              );
            }
          }
        } else if (kind === "modern") {
          add(x, base + 0.12, 0.11, bayWidth - 0.035, 0.14, 0.25, trim);
        }
      }
    }
    if (kind === "brick") add(0, height - 0.05, 0.19, width, 0.16, 0.42, roof);
  }
  return { solid: merge(parts), glass: merge(glass), signs };
}

function polygon({ outline, holes }: Polygon) {
  const vertices = (ring: Point[]) =>
    ring.slice(0, -1).map(({ x, y }) => new THREE.Vector2(x, -y));
  const shape = new THREE.Shape(vertices(outline));
  shape.holes = (holes ?? []).map((ring) => new THREE.Path(vertices(ring)));
  return shape;
}

function merge(parts: THREE.BufferGeometry[]) {
  if (!parts.length) return null;
  const result = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  return result;
}

function paintGeometry(geometry: THREE.BufferGeometry, color: string) {
  const tint = new THREE.Color(color);
  const count = geometry.getAttribute("position").count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) tint.toArray(colors, i * 3);
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geometry;
}

function buildRoof(house: Polygon, height: number, kind: string, roof: string) {
  if (
    (kind !== "stucco" && kind !== "brick" && kind !== "shophouse") ||
    height > 14 ||
    house.minHeight
  )
    return null;
  const ring = house.outline;
  if (ring.length < 4) return null;
  let bestLen = 0;
  let ux = 1;
  let uz = 0;
  let area = 0;
  for (let i = 1; i < ring.length; i++) {
    const a = ring[i - 1]!;
    const b = ring[i]!;
    area += a.x * b.y - b.x * a.y;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len > bestLen) {
      bestLen = len;
      ux = (b.x - a.x) / len;
      uz = (b.y - a.y) / len;
    }
  }
  area = Math.abs(area) / 2;
  if (area < 9) return null;
  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  for (const p of ring) {
    const u = p.x * ux + p.y * uz;
    const v = -p.x * uz + p.y * ux;
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  const spanU = maxU - minU;
  const spanV = maxV - minV;
  if (spanU < 2.6 || spanV < 2.6 || area / (spanU * spanV) < 0.72) return null;
  const cx = ((minU + maxU) / 2) * ux - ((minV + maxV) / 2) * uz;
  const cz = ((minU + maxU) / 2) * uz + ((minV + maxV) / 2) * ux;
  const rise = Math.min(2.1, Math.max(0.85, Math.min(spanU, spanV) * 0.28));
  const geom = new THREE.CylinderGeometry(
    0.12,
    1,
    rise,
    4,
    1,
    false,
    Math.PI / 4,
  )
    .toNonIndexed()
    .scale(spanU / Math.SQRT2 + 0.25, 1, spanV / Math.SQRT2 + 0.25)
    .rotateY(-Math.atan2(uz, ux))
    .translate(cx, height + rise / 2 - 0.02, cz);
  return paintGeometry(geom, roof);
}

function stripQuad(
  target: number[],
  ax: number,
  az: number,
  bx: number,
  bz: number,
  width: number,
  y: number,
) {
  const length = Math.hypot(bx - ax, bz - az);
  if (!length) return;
  const x = ((bz - az) * width) / (2 * length);
  const z = ((ax - bx) * width) / (2 * length);
  target.push(
    ax + x,
    y,
    az + z,
    bx - x,
    y,
    bz - z,
    ax - x,
    y,
    az - z,
    ax + x,
    y,
    az + z,
    bx + x,
    y,
    bz + z,
    bx - x,
    y,
    bz - z,
  );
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
      for (const k of [0, 1, 2, 0, 2, 3]) {
        const [x, z, al] = quad[k]!;
        pos.push(x, hanoiFootHeight({ x, y: z }) + CONTACT.lift, z);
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

function build(map: HanoiMap) {
  const buildings: THREE.BufferGeometry[] = [];
  const visibleBuildings = proceduralBuildings(map.buildings);
  for (const house of visibleBuildings) {
    const { height, wall, roof, kind } = houseStyle(house);
    const minHeight = house.minHeight ?? 0;
    const depth = Math.max(0.2, height - minHeight);
    const base = minHeight || -0.12;
    const shape = new THREE.ExtrudeGeometry(polygon(house), {
      depth: depth + (minHeight ? 0 : 0.12),
      bevelEnabled: false,
    })
      .rotateX(-Math.PI / 2)
      .translate(0, base, 0);
    const normal = shape.getAttribute("normal");
    const colors = new Float32Array(normal.count * 3);
    const side = new THREE.Color(wall);
    const top = new THREE.Color(roof);
    for (let index = 0; index < normal.count; index++) {
      (normal.getY(index) > 0.5 ? top : side).toArray(colors, index * 3);
    }
    shape.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    buildings.push(shape);
    const pitched = buildRoof(house, height, kind, roof);
    if (pitched) buildings.push(pitched);
  }
  const ramps = HANOI_GATES.map((g) =>
    streetStrip(courtPoint(g, 0, COURT_DEPTH / 2), g.entrance, 4.2),
  );
  const streets = planHanoiStreets(map.roads, ramps);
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
  const roadMesh = flatMesh(streets.roads, HANOI_SURFACE.road);
  // vạch sơn nổi 4 mm trên mặt nhựa: đủ tránh z-fighting, dưới mép vỉa hè
  const marks = planRoadMarkings(map.roads);
  const markingMesh = flatMesh([...marks.dashes, ...marks.zebras], HANOI_SURFACE.road + 0.004);
  const yellowMesh = flatMesh(marks.yellow, HANOI_SURFACE.road + 0.004);
  const sidewalkMesh = flatMesh(streets.sidewalks, HANOI_SURFACE.sidewalk);
  const footpathMesh = flatMesh(streets.footpaths, HANOI_SURFACE.footway);
  const courtsMesh = flatMesh(
    HANOI_GATES.map((g) => gateCourt(g).outline.slice(0, -1)),
    HANOI_SURFACE.court + 0.002,
  );
  const curbMesh = merge(
    streets.curbs.map((outline) =>
      new THREE.ExtrudeGeometry(
        polygon({ id: 0, outline: [...outline, outline[0]!] }),
        {
          depth: HANOI_SURFACE.sidewalk - HANOI_SURFACE.road,
          bevelEnabled: false,
        },
      )
        .rotateX(-Math.PI / 2)
        .translate(0, HANOI_SURFACE.road, 0),
    ),
  );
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
  const facades = frontageGeometry({ ...map, buildings: visibleBuildings });
  const contact = wallContactGeometry(visibleBuildings);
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
    markings: markingMesh,
    yellowLines: yellowMesh,
    sidewalks: sidewalkMesh,
    footpaths: footpathMesh,
    curbs: curbMesh,
    courts: courtsMesh,
    embankment: embankmentMesh,
    frontages: facades.solid,
    contact,
    windows: facades.glass,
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
          .translate(0, 0.05, 0),
      ),
    ),
  };
}

/** Biển hiệu cửa hàng phố cổ treo trên tuyến phố mẫu, dùng chung 10 texture cache. */
function StreetSignboards({ signs }: { signs: readonly StreetSignSpec[] }) {
  const textures = useMemo(() => {
    return HANOI_SHOP_SIGNS.map(({ text, bg, fg }) => {
      const c = document.createElement("canvas");
      c.width = 512;
      c.height = 112;
      const g = c.getContext("2d")!;
      g.fillStyle = bg;
      g.fillRect(0, 0, 512, 112);
      g.strokeStyle = fg;
      g.lineWidth = 4;
      g.strokeRect(6, 6, 500, 100);
      g.fillStyle = fg;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.font = "bold 40px 'Be Vietnam Pro', Arial, sans-serif";
      g.fillText(text, 256, 58, 476);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    });
  }, []);
  useEffect(() => () => textures.forEach((t) => t.dispose()), [textures]);
  return (
    <>
      {signs.map((s, idx) => (
        <mesh
          key={idx}
          position={[s.x, s.y, s.z]}
          rotation-y={s.rotY}
        >
          <planeGeometry args={[s.width, s.width * 0.22]} />
          <meshBasicMaterial map={textures[s.signIndex]!} side={THREE.DoubleSide} />
        </mesh>
      ))}
    </>
  );
}

export const HanoiGeometry = memo(function HanoiGeometry({
  map,
  lighting = false,
}: {
  map: HanoiMap;
  lighting?: boolean;
}) {
  const meshes = useMemo(() => {
    const built = build(map);
    if (built.grass) surfaceUV(built.grass);
    return built;
  }, [map]);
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
  useEffect(
    () => () =>
      Object.values(surfaces).forEach((maps) =>
        Object.values(maps).forEach((texture) => texture.dispose()),
      ),
    [surfaces],
  );
  useEffect(
    () => () =>
      Object.values(meshes).forEach((mesh) => {
        if (mesh instanceof THREE.BufferGeometry) mesh.dispose();
      }),
    [meshes],
  );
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
      <mesh geometry={meshes.footpaths} receiveShadow>
        <meshStandardMaterial {...surfaces.paving} roughness={1} />
      </mesh>
      {meshes.curbs && (
        <mesh geometry={meshes.curbs} receiveShadow>
          <meshStandardMaterial color="#a7a69b" roughness={0.95} />
        </mesh>
      )}
      <mesh geometry={meshes.sidewalks} receiveShadow>
        <meshStandardMaterial
          {...surfaces.paving}
          roughness={0.95}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh geometry={meshes.roads} receiveShadow>
        <meshStandardMaterial
          {...surfaces.asphalt}
          roughness={0.96}
          side={THREE.DoubleSide}
        />
      </mesh>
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
      {meshes.water && (
        <mesh geometry={meshes.water}>
          <meshStandardMaterial
            color="#367270"
            roughness={0.22}
            metalness={0.12}
          />
        </mesh>
      )}
      {meshes.islands && (
        <mesh geometry={meshes.islands}>
          <meshStandardMaterial color="#728755" />
        </mesh>
      )}
      {/* nhà/mặt tiền/kính cắt theo ô 80 m: chỉ ô trong khung nhìn được vẽ, chi tiết ở xa ẩn, bóng chỉ ô gần */}
      <ChunkedMesh geometry={meshes.buildings} castShadow receiveShadow>
        <meshStandardMaterial {...surfaces.plaster} vertexColors roughness={0.95} />
      </ChunkedMesh>
      <ChunkedMesh geometry={meshes.contact} maxDistance={CHUNK.detailDistance}>
        <meshBasicMaterial vertexColors transparent depthWrite={false} side={THREE.DoubleSide} polygonOffset polygonOffsetFactor={-3} />
      </ChunkedMesh>
      <ChunkedMesh geometry={meshes.windows} maxDistance={CHUNK.detailDistance}>
        <meshStandardMaterial vertexColors roughness={0.38} metalness={0.08} />
      </ChunkedMesh>
      <ChunkedMesh geometry={meshes.frontages} receiveShadow maxDistance={CHUNK.detailDistance}>
        <meshStandardMaterial vertexColors roughness={0.85} />
      </ChunkedMesh>
      {meshes.signs.length > 0 && <StreetSignboards signs={meshes.signs} />}
    </>
  );
});
