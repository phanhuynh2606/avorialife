"use client";

import { OrbitControls } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import * as THREE from "three/webgpu";
import { HanoiDetails } from "./HanoiDetails";
import { HanoiWalker } from "./HanoiWalker";
import { frontagePaint, houseStyle } from "./hanoi-houses";
import {
  COURT_OBSTACLES,
  HANOI_GATES,
  HANOI_SERVICES,
  HANOI_SURFACE,
  NGOC_SON,
  THE_HUC,
  TREE_OBSTACLES,
  TURTLE_TOWER,
  courtPoint,
  gateCourt,
  gateSpawn,
  type HanoiGate,
} from "./hanoi-layout";
import {
  createHanoiWalk,
  HANOI_LAKE,
  HANOI_WALK_BOUNDS,
  type Point,
  type Polygon,
} from "./hanoi-walk";
import styles from "./hanoi.module.css";

type HanoiMap = {
  bounds: { west: number; south: number; east: number; north: number };
  buildings: Polygon[];
  water: Polygon[];
  roads: { id: number; line: Point[]; kind: string }[];
  greenery: (Polygon & { kind: string })[];
  context?: HanoiMap;
};

const source = "/maps/hanoi-preview.json";
const overviewCamera = {
  position: [380, 760, 650] as [number, number, number],
  near: 8,
  far: 1700,
  fov: 48,
};
const destinations = [
  { ...HANOI_LAKE, name: "Bờ Tây Hồ Gươm", code: "lake" },
  { ...THE_HUC.viewpoint, name: "Đầu cầu Thê Húc", code: "the-huc" },
  ...HANOI_SERVICES,
];
const streetViews = [
  {
    id: "street",
    name: "Dãy phố",
    start: { x: -51, y: 111.25 },
    eye: { x: -59, y: 114.16 },
  },
  { id: "shore", name: "Ven hồ", start: HANOI_LAKE, eye: { x: 37.9, y: 2.9 } },
  {
    id: "temple",
    name: "Đền Ngọc Sơn",
    start: THE_HUC.viewpoint,
    eye: { x: 224.3, y: -277.12 },
  },
] as const;
type HanoiView = HanoiGate | (typeof streetViews)[number];

// Mặt tiền trên các lô sát tuyến thử; ID thuộc snapshot Hồ Gươm trong public/maps.
const walkFrontages = [
  [261, 4],
  [338, 0],
  [340, 6],
  [337, 1],
  [400, 1],
  [401, 5],
  [405, 4],
  [405, 5],
  [405, 6],
  [406, 0],
  [406, 1],
  [452, 5],
  [452, 6],
  [453, 1],
  [454, 2],
] as const;

function frontageGeometry(map: HanoiMap) {
  const parts: THREE.BufferGeometry[] = [];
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
  for (const [id, edge] of walkFrontages) {
    closeSet.add(`${id}:${edge}`);
    streetFrontages.push([id, edge, true]);
  }
  for (const { id, outline, hidden3d, minHeight } of map.buildings) {
    if (hidden3d || minHeight) continue;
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
      if (!isCloseGate && !closeSet.has(`${id}:${edge}`) && nearRoad(mx, mz, nx, nz)) {
        closeSet.add(`${id}:${edge}`);
        streetFrontages.push([id, edge, false]);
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
    if (!house || !a || !b) continue;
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
      parts.push(geometry);
    };
    const { kind, frames, trim, height, roof } = houseStyle(house);
    const width = length - 0.42;
    const bays = Math.max(
      1,
      Math.round(width / (kind === "stucco" ? 4.6 : 3.8)),
    );
    const bayWidth = width / bays;
    const stories = Math.min(5, Math.floor(height / 2.35));
    const floorHeight = height / stories;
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
      add(x, 1.15, 0.085, door, 2.3, 0.04, commercial ? "#53615f" : frames);
        if (commercial) {
          add(
            x,
            2.55,
            0.13,
            door + 0.3,
            0.29,
            0.26,
            kind === "modern" ? "#606969" : roof,
          );
          add(x, 2.46, 0.24, door + 0.36, 0.09, 0.43, bay % 2 ? "#bec5ab" : roof);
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
      for (let floor = 1; floor < stories; floor++) {
        const base = floor * floorHeight;
        const opening = bayWidth * (kind === "modern" ? 0.76 : 0.48);
        add(x, base + 0.94, 0.06, opening + 0.15, 1.58, 0.12, trim);
        add(x, base + 0.94, 0.135, opening, 1.42, 0.045, frames);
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
        } else {
          add(x, base + 0.94, 0.17, 0.055, 1.43, 0.04, trim);
          add(x, base + 1.29, 0.17, opening, 0.045, 0.04, trim);
        }
        if (
          (kind === "stucco" && floor === 1 && bay % 4 !== 3) ||
          (kind === "shophouse" && (bay + floor) % 4 !== 1)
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
  return merge(parts);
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

function roadWidth(kind: string) {
  if (["footway", "path", "steps", "cycleway"].includes(kind)) return 1.8;
  if (["primary", "secondary", "tertiary", "trunk", "motorway"].includes(kind))
    return 7;
  return kind === "service" ? 3 : 4.5;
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
  if ((kind !== "stucco" && kind !== "brick") || height > 16 || house.minHeight)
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
  const geom = new THREE.CylinderGeometry(0.12, 1, rise, 4, 1, false, Math.PI / 4)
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

function build(map: HanoiMap) {
  const buildings: THREE.BufferGeometry[] = [];
  for (const house of map.buildings) {
    if (
      house.hidden3d ||
      [0, 7, 9, 10, 515, 571, 572, 573, 581].includes(house.id)
    )
      continue;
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
  const roads: number[] = [];
  const sidewalks: number[] = [];
  const joints = new Map<string, { x: number; z: number; radius: number }>();
  for (const { id, line, kind } of map.roads) {
    if (id === 464) continue; // Cầu thay mặt đường phẳng của ô dữ liệu.
    const width = roadWidth(kind);
    const walkWidth = width + 2.4;
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1]!;
      const b = line[i]!;
      stripQuad(roads, a.x, a.y, b.x, b.y, width, HANOI_SURFACE.road);
      stripQuad(
        sidewalks,
        a.x,
        a.y,
        b.x,
        b.y,
        walkWidth,
        HANOI_SURFACE.road - 0.014,
      );
      for (const p of [a, b]) {
        const key = `${p.x},${p.y}`;
        if ((joints.get(key)?.radius ?? 0) < width / 2)
          joints.set(key, { x: p.x, z: p.y, radius: width / 2 });
      }
    }
  }
  for (const { x, z, radius } of joints.values()) {
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const b = ((i + 1) * Math.PI) / 4;
      roads.push(
        x,
        HANOI_SURFACE.road,
        z,
        x + Math.cos(b) * radius,
        HANOI_SURFACE.road,
        z + Math.sin(b) * radius,
        x + Math.cos(a) * radius,
        HANOI_SURFACE.road,
        z + Math.sin(a) * radius,
      );
      const walkRadius = radius + 1.2;
      sidewalks.push(
        x,
        HANOI_SURFACE.road - 0.014,
        z,
        x + Math.cos(b) * walkRadius,
        HANOI_SURFACE.road - 0.014,
        z + Math.sin(b) * walkRadius,
        x + Math.cos(a) * walkRadius,
        HANOI_SURFACE.road - 0.014,
        z + Math.sin(a) * walkRadius,
      );
    }
  }
  const roadMesh = new THREE.BufferGeometry();
  roadMesh.setAttribute("position", new THREE.Float32BufferAttribute(roads, 3));
  roadMesh.computeVertexNormals();
  const sidewalkMesh = new THREE.BufferGeometry();
  sidewalkMesh.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(sidewalks, 3),
  );
  sidewalkMesh.computeVertexNormals();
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
  return {
    buildings: merge(buildings),
    roads: roadMesh,
    sidewalks: sidewalkMesh,
    embankment: embankmentMesh,
    frontages: frontageGeometry(map),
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

const City = memo(function City({ map }: { map: HanoiMap }) {
  const meshes = useMemo(() => build(map), [map]);
  const { west, north, east, south } = map.bounds;
  useEffect(
    () => () => Object.values(meshes).forEach((mesh) => mesh?.dispose()),
    [meshes],
  );
  return (
    <>
      <color attach="background" args={["#c5dae5"]} />
      <hemisphereLight args={["#edf4ff", "#928777", 2]} />
      <directionalLight
        position={[-100, 190, 40]}
        color="#fff3dc"
        intensity={1.85}
      />
      <mesh
        rotation-x={-Math.PI / 2}
        position={[
          (west + east) / 2,
          HANOI_SURFACE.ground,
          (north + south) / 2,
        ]}
      >
        <planeGeometry args={[east - west + 80, south - north + 80]} />
        <meshStandardMaterial color="#9e9980" />
      </mesh>
      {meshes.grass && (
        <mesh geometry={meshes.grass}>
          <meshStandardMaterial color="#738850" />
        </mesh>
      )}
      {meshes.flowers && (
        <mesh geometry={meshes.flowers}>
          <meshStandardMaterial color="#ae745c" />
        </mesh>
      )}
      <mesh geometry={meshes.sidewalks}>
        <meshBasicMaterial color="#c4baa4" side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={meshes.roads}>
        <meshBasicMaterial color="#706b61" side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={meshes.embankment}>
        <meshBasicMaterial color="#b4aa92" side={THREE.DoubleSide} />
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
      {meshes.buildings && (
        <mesh geometry={meshes.buildings}>
          <meshStandardMaterial vertexColors roughness={0.9} />
        </mesh>
      )}
      {meshes.frontages && (
        <mesh geometry={meshes.frontages}>
          <meshStandardMaterial vertexColors roughness={0.85} />
        </mesh>
      )}
    </>
  );
});

const MapSurface = memo(function MapSurface({ map }: { map: HanoiMap }) {
  const { west, north, east, south } = map.bounds;
  const points = (line: Point[]) =>
    line.map(({ x, y }) => `${x},${y}`).join(" ");
  const path = ({ outline, holes }: Polygon) =>
    [outline, ...(holes ?? [])].map((ring) => `M ${points(ring)} Z`).join(" ");
  return (
    <>
      <rect
        x={west}
        y={north}
        width={east - west}
        height={south - north}
        fill="#d8ddbb"
      />
      {map.water.map((area) => (
        <path key={area.id} d={path(area)} fillRule="evenodd" fill="#679992" />
      ))}
      {map.greenery.map((area) => (
        <path key={area.id} d={path(area)} fillRule="evenodd" fill="#92a771" />
      ))}
      {map.roads.map((segment) => (
        <polyline
          key={segment.id}
          points={points(segment.line)}
          fill="none"
          stroke="#7d776a"
          strokeWidth={roadWidth(segment.kind)}
          strokeLinejoin="round"
        />
      ))}
      {map.buildings.map((house) => (
        <path
          key={house.id}
          d={path(house)}
          fillRule="evenodd"
          fill="#a6745d"
        />
      ))}
    </>
  );
});

function MiniMap({
  map,
  player,
  route,
}: {
  map: HanoiMap;
  player?: Point & { heading: number };
  route: Point[];
}) {
  const { west, north, east, south } = player ? HANOI_WALK_BOUNDS : map.bounds;
  return (
    <svg
      viewBox={`${west} ${north} ${east - west} ${south - north}`}
      aria-label="Mặt bằng Hà Nội từ OpenStreetMap"
    >
      <MapSurface map={map} />
      <line
        x1={THE_HUC.island.x}
        y1={THE_HUC.island.y}
        x2={THE_HUC.shore.x}
        y2={THE_HUC.shore.y}
        stroke="#a3372e"
        strokeWidth={6}
      />
      <text
        x={NGOC_SON.x - 7}
        y={NGOC_SON.y - 12}
        textAnchor="end"
        fill="#143e40"
        fontSize={13}
      >
        {NGOC_SON.name}
      </text>
      {HANOI_GATES.map((gate) => (
        <g key={gate.id}>
          <title>{gate.name}</title>
          <polygon
            points={gateCourt(gate)
              .outline.map(({ x, y }) => `${x},${y}`)
              .join(" ")}
            fill="#325f49"
            stroke="#fff3ce"
            strokeWidth={2}
          />
        </g>
      ))}
      {destinations.map(({ x, y, code, name }) => (
        <circle
          key={code}
          cx={x}
          cy={y}
          r={code === "lake" ? 6 : 3.2}
          fill="#f5d07a"
        >
          <title>{name}</title>
        </circle>
      ))}
      <text x={78} y={-92} fill="#143e40" fontSize={21}>
        Hồ Gươm
      </text>
      <text
        x={TURTLE_TOWER.x + 6}
        y={TURTLE_TOWER.y}
        fill="#143e40"
        fontSize={13}
      >
        Tháp Rùa
      </text>
      {player && (
        <>
          {route.length > 1 && (
            <polyline
              data-walk-route
              points={route.map(({ x, y }) => `${x},${y}`).join(" ")}
              fill="none"
              stroke="#1b654b"
              strokeWidth={4}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          <g
            aria-label="Vị trí nhân vật"
            transform={`translate(${player.x} ${player.y}) rotate(${(player.heading * 180) / Math.PI})`}
          >
            <path
              d="M 0 -9 L 5 5 L 0 3 L -5 5 Z"
              fill="#fff"
              stroke="#284538"
              strokeWidth={2}
            />
          </g>
        </>
      )}
    </svg>
  );
}

function WalkTrail({ route }: { route: Point[] }) {
  return route.slice(1).map((to, index) => {
    const from = route[index]!;
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    return (
      <mesh
        key={index}
        position={[
          (from.x + to.x) / 2,
          HANOI_SURFACE.guide,
          (from.y + to.y) / 2,
        ]}
        rotation-y={Math.atan2(to.x - from.x, to.y - from.y)}
      >
        <boxGeometry args={[0.23, 0.012, length]} />
        <meshBasicMaterial color="#f8c661" />
      </mesh>
    );
  });
}

export default function HanoiPreview() {
  const [map, setMap] = useState<HanoiMap>();
  const [error, setError] = useState(false);
  const [view, setView] = useState<HanoiView>();
  const [player, setPlayer] = useState({
    ...gateSpawn(HANOI_GATES[0]),
    heading: 0,
  });
  const [destination, setDestination] = useState("lake");
  const [route, setRoute] = useState<Point[]>([]);
  const [noRoute, setNoRoute] = useState(false);
  const target =
    destinations.find(({ code }) => code === destination) ?? destinations[0]!;
  const walking = !!view;
  const nearbyGate = walking
    ? HANOI_GATES.find(
        ({ x, y }) => Math.hypot(x - player.x, y - player.y) < 35,
      )?.id
    : undefined;
  const start = useMemo(
    () => view && ("start" in view ? view.start : gateSpawn(view)),
    [view],
  );
  const camera = useMemo(() => {
    if (!view) return overviewCamera;
    const eye = "eye" in view ? view.eye : courtPoint(view, 0, 9.8);
    return {
      position: [eye.x, "eye" in view ? 2.35 : 3.25, eye.y] as [
        number,
        number,
        number,
      ],
      near: 0.6,
      far: 470,
      fov: 65,
    };
  }, [view]);
  function selectView(next?: HanoiView) {
    if (view?.id === next?.id) return;
    setView(next);
    if (next)
      setPlayer({
        ...("start" in next ? next.start : gateSpawn(next)),
        heading: 0,
      });
    setRoute([]);
    setNoRoute(false);
  }
  const walk = useMemo(
    () =>
      map &&
      createHanoiWalk([
        ...map.buildings,
        ...map.water,
        ...COURT_OBSTACLES,
        ...TREE_OBSTACLES,
      ]),
    [map],
  );
  const scenery = useMemo(() => {
    if (!map?.context) return map;
    const context = map.context;
    return {
      bounds: context.bounds,
      buildings: [...map.buildings, ...context.buildings],
      water: [...map.water, ...context.water],
      roads: [...map.roads, ...context.roads],
      greenery: [...map.greenery, ...context.greenery],
    };
  }, [map]);
  const onMove = useCallback((point: Point, heading: number) => {
    setPlayer((current) =>
      current.x === point.x &&
      current.y === point.y &&
      current.heading === heading
        ? current
        : { ...point, heading },
    );
  }, []);
  useEffect(() => {
    const request = new AbortController();
    fetch(source, { signal: request.signal })
      .then((response) => {
        if (!response.ok) throw new Error("Hanoi data unavailable");
        return response.json() as Promise<HanoiMap>;
      })
      .then(setMap)
      .catch(() => {
        if (!request.signal.aborted) setError(true);
      });
    return () => request.abort();
  }, []);
  return (
    <main className={styles.scene}>
      {scenery && (
        <Canvas
          key={view?.id ?? "overview"}
          frameloop={walking ? "always" : "demand"}
          dpr={[1, 1.5]}
          camera={camera}
          gl={async (props) => {
            const renderer = new THREE.WebGPURenderer({
              ...(props as object),
              antialias: true,
            });
            await renderer.init();
            return renderer as never;
          }}
        >
          {walking && <fog attach="fog" args={["#c5dae5", 145, 430]} />}
          <City map={scenery} />
          <HanoiDetails nearbyGate={nearbyGate} />
          {start && walk ? (
            <>
              <HanoiWalker
                start={start}
                walkable={walk.walkable}
                onMove={onMove}
              />
              <WalkTrail route={route} />
              {route.length > 0 && (
                <mesh
                  position={[target.x, HANOI_SURFACE.guide, target.y]}
                  rotation-x={-Math.PI / 2}
                >
                  <ringGeometry args={[1.5, 1.65, 32]} />
                  <meshBasicMaterial color="#f8c661" />
                </mesh>
              )}
            </>
          ) : (
            <OrbitControls
              minDistance={35}
              maxDistance={1050}
              maxPolarAngle={Math.PI / 2.15}
              enableDamping={false}
            />
          )}
        </Canvas>
      )}
      <section className={styles.panel}>
        <h1>Hà Nội · Hồ Gươm</h1>
        {error ? (
          <p>Chưa tải được dữ liệu bản đồ.</p>
        ) : !scenery ? (
          <p>Đang tải mặt bằng…</p>
        ) : (
          <>
            <p>
              {walking
                ? "WASD hoặc phím mũi tên để đi. Kéo chuột để đổi hướng."
                : "Kéo để xoay, cuộn để phóng to."}
            </p>
            <MiniMap
              map={scenery}
              player={walking ? player : undefined}
              route={route}
            />
            <div className={styles.actions}>
              {HANOI_GATES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={view?.id === item.id}
                  onClick={() => selectView(item)}
                >
                  {item.name}
                </button>
              ))}
              {streetViews.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={view?.id === item.id}
                  onClick={() => selectView(item)}
                >
                  {item.name}
                </button>
              ))}
              {walking && (
                <>
                  <button type="button" onClick={() => selectView()}>
                    Xem từ trên
                  </button>
                  <select
                    aria-label="Điểm đến"
                    value={destination}
                    onChange={(event) => {
                      setDestination(event.target.value);
                      setRoute([]);
                      setNoRoute(false);
                    }}
                  >
                    {destinations.map((poi) => (
                      <option key={poi.code} value={poi.code}>
                        {poi.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      const points = walk?.route(player, target) ?? [];
                      setRoute(points);
                      setNoRoute(points.length === 0);
                    }}
                  >
                    Chỉ đường
                  </button>
                </>
              )}
            </div>
            {walking &&
            route.length > 0 &&
            Math.hypot(player.x - target.x, player.y - target.y) < 2 ? (
              <p>Đã đến {target.name}.</p>
            ) : noRoute ? (
              <p>Chưa tìm được lối từ vị trí này.</p>
            ) : null}
          </>
        )}
        <a href="https://www.openstreetmap.org/copyright">
          © OpenStreetMap contributors
        </a>
        {" · "}
        <a href="https://openfreemap.org/">OpenFreeMap</a>
        {" · "}
        <a href="https://openmaptiles.org/">OpenMapTiles</a>
      </section>
    </main>
  );
}
