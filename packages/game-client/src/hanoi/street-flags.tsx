// Ảnh mặt tiền và dây cờ dịp lễ ở Hà Nội, cùng quy cách cặp cờ tại trụ sở:
// https://apnews.com/article/62aab980b04bbd76fd59f700737b81d4
// https://giadinh.suckhoedoisong.vn/duong-pho-ha-noi-vang-ve-nhung-van-ruc-ro-co-do-sao-vang-trong-dip-quoc-khanh-dac-biet-172210901112543353.htm
// https://nguoihanoi.vn/pho-hang-ma-rop-sac-co-to-quoc-chao-mung-quoc-khanh-2-9-92531.html
// https://baoxaydung.vn/rop-troi-co-hoa-tu-quang-truong-ba-dinh-den-ho-guom-mung-quoc-khanh-2-9-192260827182856976.htm
// https://xaydungchinhsach.chinhphu.vn/quy-dinh-ve-quy-cach-co-dang-119230309172726915.htm
import { createContext, useContext, useMemo } from "react";
import {
  HANOI_MAP,
  HANOI_SURFACE,
  hanoiSurfaceAt,
  indexHanoiStreets,
  isPedestrianPath,
  LICENSE_CENTER_POI,
  NPC_EXTERIORS,
  planStreetLife,
  ROAD_MARKING,
  roadWidth,
  serviceBuildingFrame,
  type HanoiPoint as Point,
  type HanoiMap,
  type HanoiPolygon,
} from "@avoria/game-config";
import * as THREE from "three/webgpu";
import { useDispose } from "../hooks/use-dispose";
import { CHUNK, ChunkedMesh } from "./ChunkedMesh";
import { merge, paintGeometry } from "./geo-utils";
import type { AlleySignPositions } from "./alley-signs";
import {
  facadeIsExposed,
  frontFrame,
  HANOI_DISTRICT,
  hanoiDistrict,
  houseHash,
  indexFacadeNeighbors,
} from "./hanoi-houses";

// Phố cổ nhiều nhà ống liền vách nên cờ nối tiếp nhau, khu biệt thự và công sở treo thưa hơn.
const FACADE_RATE = {
  [HANOI_DISTRICT.OLD_QUARTER]: 0.72,
  [HANOI_DISTRICT.CATHEDRAL]: 0.39,
  [HANOI_DISTRICT.LAKESIDE]: 0.36,
  [HANOI_DISTRICT.TRANG_TIEN]: 0.22,
  [HANOI_DISTRICT.FRENCH_EAST]: 0.12,
};
// Móc trên tầng 2 và dây neo trực tiếp vào tường để chừa trọn bề rộng vỉa hè, kể cả trước cửa.
const WALL = {
  height: 3.65,
  poleOut: 0.88,
  poleRise: 0.85,
  clothWidth: 1.02,
  clothHeight: 0.68,
};
const LAMP_FLAG = {
  height: 3.05,
  poleOut: 0.56,
  poleRise: 1.02,
  clothWidth: 0.84,
  clothHeight: 0.58,
};
const LICENSE_CENTER_SIGN_CLEARANCE = 9;
const licenseCenterFront = serviceBuildingFrame(
  NPC_EXTERIORS.find(({ code }) => code === LICENSE_CENTER_POI.code)!,
).front;
const SPAN = {
  height: 6.5,
  sag: 0.6,
  pennantHeight: 0.52,
  maxReach: 17,
  spacing: 24,
  curbGap: 0.45,
  walkway: 1.2,
};
const FLAG_KIND = { NATIONAL: "national", PARTY: "party" } as const;
const PENNANT_COLORS = ["#da251d", "#f9bd24", "#e74835", "#2883ad", "#369363"];
const FESTIVE_STREETS = new Set([
  "Phố Hàng Đào",
  "Phố Hàng Gai",
  "Phố Cầu Gỗ",
  "Phố Hàng Trống",
  "Phố Lương Văn Can",
  "Phố Hàng Dầu",
  "Phố Tràng Tiền",
]);
// Khối HĐND cạnh UBND ven hồ, cạnh ngắn phía tây nhìn về Đinh Tiên Hoàng.
// shortcut: cạnh OSM hiện tại, cập nhật cùng footprint nếu nhập lại bản đồ.
const CIVIC_FRONT = { buildingId: 528, edge: 2, spacing: 2.35, scale: 1.45 };

type FlagKind = (typeof FLAG_KIND)[keyof typeof FLAG_KIND];
type Front = ReturnType<typeof frontFrame>;

interface FacadeFlag {
  buildingId: number;
  district: ReturnType<typeof hanoiDistrict>;
  kind: FlagKind;
  anchor: Point;
  outward: Point;
  height: number;
  bottom: number;
  scale: number;
}

interface FlagSpan {
  street: string;
  a: Point;
  b: Point;
  center: Point;
  height: number;
  bottom: number;
  sidewalkStarts: [Point, Point];
  sidewalkEnds: [Point, Point];
}

const offset = (p: Point, direction: Point, distance: number): Point => ({
  x: p.x + direction.x * distance,
  y: p.y + direction.y * distance,
});
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const cross = (a: Point, b: Point) => a.x * b.y - a.y * b.x;
const direction = (a: Point, b: Point): Point => ({
  x: b.x - a.x,
  y: b.y - a.y,
});
const ground = (p: Point, height: number) =>
  new THREE.Vector3(p.x, height, p.y);

function junctionDistance(p: Point, a: Point, b: Point) {
  const edge = direction(a, b);
  const lengthSquared = edge.x ** 2 + edge.y ** 2;
  if (!lengthSquared) return distance(p, a);
  const t = Math.max(
    0,
    Math.min(1, ((p.x - a.x) * edge.x + (p.y - a.y) * edge.y) / lengthSquared),
  );
  return distance(p, offset(a, edge, t));
}

function wallAcross(
  center: Point,
  ray: Point,
  fronts: readonly Front[],
  minReach: number,
) {
  let nearest = SPAN.maxReach;
  let wall: Point | undefined;
  for (const front of fronts) {
    const edge = direction(front.a, front.b);
    const denominator = cross(ray, edge);
    if (
      Math.abs(denominator) < 0.01 ||
      front.nx * ray.x + front.ny * ray.y > -0.55
    )
      continue;
    const delta = direction(center, front.a);
    const t = cross(delta, edge) / denominator;
    const u = cross(delta, ray) / denominator;
    if (t < minReach || t >= nearest || u < 0.08 || u > 0.92) continue;
    wall = offset(center, ray, t);
    nearest = t;
  }
  return wall;
}

export const HanoiFlagMapContext = createContext<HanoiMap & {
  alleySignPositions?: AlleySignPositions;
  compactOverview?: boolean;
}>(HANOI_MAP);

export function planFlags(map: HanoiMap = HANOI_MAP) {
  const surfaceAt = map === HANOI_MAP ? hanoiSurfaceAt : indexHanoiStreets(map.roads);
  const roads = map.roads.filter(
    (road) =>
      !isPedestrianPath(road.kind) &&
      road.kind !== "service" &&
      road.line.length > 1,
  );
  const degree = new Map<string, { point: Point; count: number }>();
  for (const road of roads) {
    road.line.forEach((p, index) => {
      const point = { x: Math.round(p.x), y: Math.round(p.y) };
      const key = `${point.x}:${point.y}`;
      const branches = index === 0 || index === road.line.length - 1 ? 1 : 2;
      degree.set(key, {
        point,
        count: (degree.get(key)?.count ?? 0) + branches,
      });
    });
  }
  const junctions = [...degree.values()]
    .filter(({ count }) => count >= 3)
    .map(({ point }) => point);
  const clearOfJunction = (a: Point, b: Point) =>
    junctions.every(
      (p) => junctionDistance(p, a, b) >= ROAD_MARKING.junctionClear,
    );

  const facades: FacadeFlag[] = [];
  const spans: FlagSpan[] = [];
  const spanFronts = new Map<string, Front[]>();
  const houses = map.buildings.filter(
    (house) => !house.hidden3d && !house.glb,
  );
  const addFacade = (
    house: HanoiPolygon,
    f: Front,
    along: number,
    kind: FlagKind,
    scale = 1,
  ) => {
    const anchor = offset(f.a, { x: f.ux, y: f.uy }, along);
    const outward = { x: f.nx, y: f.ny };
    const height = HANOI_SURFACE.ground + WALL.height;
    const radius =
      Math.hypot(
        WALL.poleOut + WALL.clothWidth * 0.23 + 0.095,
        WALL.clothWidth,
      ) * scale;
    if (
      junctions.every(
        (p) => distance(p, anchor) >= ROAD_MARKING.junctionClear + radius,
      )
    ) {
      facades.push({
        buildingId: house.id,
        district: hanoiDistrict(house),
        kind,
        anchor,
        outward,
        height,
        bottom: height,
        scale,
      });
    }
  };

  const neighborsAt = indexFacadeNeighbors(houses);
  for (const house of houses) {
    if (house.id === CIVIC_FRONT.buildingId) {
      const front = frontFrame({ ...house, front: CIVIC_FRONT.edge });
      addFacade(
        house,
        front,
        (front.len + CIVIC_FRONT.spacing) / 2,
        FLAG_KIND.PARTY,
        CIVIC_FRONT.scale,
      );
      addFacade(
        house,
        front,
        (front.len - CIVIC_FRONT.spacing) / 2,
        FLAG_KIND.NATIONAL,
        CIVIC_FRONT.scale,
      );
    }
    if (
      house.front === undefined ||
      house.back ||
      house.fill ||
      house.minHeight
    )
      continue;
    const height = house.height ?? 7;
    const front = frontFrame(house);
    if (front.len < 2.2 || height < WALL.height + WALL.poleRise + 0.25)
      continue;
    const a = house.outline[house.front]!;
    const b = house.outline[house.front + 1]!;
    if (!facadeIsExposed(house, house.front, neighborsAt(a, b, 0.2))) continue;
    if (
      house.street &&
      FESTIVE_STREETS.has(house.street) &&
      height > SPAN.height + 0.25
    ) {
      const fronts = spanFronts.get(house.street) ?? [];
      fronts.push(front);
      spanFronts.set(house.street, fronts);
    }
    if (houseHash(house, 17) < FACADE_RATE[hanoiDistrict(house)]) {
      addFacade(house, front, front.len * 0.73, FLAG_KIND.NATIONAL);
    }
  }

  for (const road of roads) {
    const street = road.name;
    const fronts = street ? spanFronts.get(street) : undefined;
    if (!street || !fronts) continue;
    const halfWidth = roadWidth(road.kind) / 2;
    const curb = halfWidth + SPAN.curbGap;
    const walkEnd = curb + SPAN.walkway;
    let walked = 0;
    let next = 8;
    for (let i = 1; i < road.line.length; i++) {
      const start = road.line[i - 1]!;
      const end = road.line[i]!;
      const length = distance(start, end);
      if (length < 0.01) continue;
      const tangent = {
        x: (end.x - start.x) / length,
        y: (end.y - start.y) / length,
      };
      const left = { x: -tangent.y, y: tangent.x };
      const right = { x: -left.x, y: -left.y };
      for (; next < walked + length; next += 4) {
        const center = offset(start, tangent, next - walked);
        if (spans.some((span) => distance(span.center, center) < SPAN.spacing))
          continue;
        if (surfaceAt(center) !== "road") continue;
        const hasClearSidewalk = (side: Point) =>
          [curb - 0.4, curb, curb + 0.4, curb + 0.8, walkEnd].every(
            (d) => surfaceAt(offset(center, side, d)) === "sidewalk",
          );
        if (!hasClearSidewalk(left) || !hasClearSidewalk(right)) continue;
        const a = wallAcross(center, left, fronts, walkEnd);
        const b = wallAcross(center, right, fronts, walkEnd);
        if (!a || !b || !clearOfJunction(a, b)) continue;
        spans.push({
          street,
          a,
          b,
          center,
          sidewalkStarts: [
            offset(center, left, curb),
            offset(center, right, curb),
          ],
          sidewalkEnds: [
            offset(center, left, walkEnd),
            offset(center, right, walkEnd),
          ],
          height: SPAN.height,
          bottom: SPAN.height - SPAN.sag - SPAN.pennantHeight,
        });
      }
      walked += length;
    }
  }
  const { festiveLamps } = planStreetLife(HANOI_SURFACE.sidewalk, map);
  // Giữ đèn chiếu vỉa hè, chừa biển trung tâm khỏi cụm cờ ngay phía trước.
  const lampFlags = festiveLamps.filter((lamp) =>
    distance({ x: lamp.x, y: lamp.z }, licenseCenterFront) > LICENSE_CENTER_SIGN_CLEARANCE,
  // Cách 2 cột mới treo một cặp cờ (quốc kỳ + cờ Đảng) dọc theo phố; cụm 4 lá xoè trên mọi cột trông như cánh quạt.
  ).filter((_, n) => n % 3 === 0).map((lamp) =>
    [1, 3].map((i) => {
      const angle = lamp.yaw + Math.PI / 4 + i * Math.PI / 2;
      const outward = { x: Math.sin(angle), y: Math.cos(angle) };
      const direction = i === 0 || i === 3 ? 1 : -1;
      const fly = { x: direction * Math.sin(lamp.yaw), y: direction * Math.cos(lamp.yaw) };
      return {
        anchor: { x: lamp.x, y: lamp.z },
        height: lamp.y + LAMP_FLAG.height,
        kind: i === 1 ? FLAG_KIND.NATIONAL : FLAG_KIND.PARTY,
        outward,
        fly,
        scale: 1,
      };
    }),
  );
  return { facades, spans, lampFlags };
}

interface HanoiFlagsProps {
  night?: boolean;
  lowDetail?: boolean;
}

export function HanoiFlags({
  night = false,
  lowDetail = false,
}: HanoiFlagsProps) {
  const map = useContext(HanoiFlagMapContext);
  const plan = useMemo(() => planFlags(map), [map]);
  const geometry = useMemo(
    () => buildGeometry(plan, lowDetail),
    [plan, lowDetail],
  );
  const atlas = useMemo(makeFlagAtlas, []);
  useDispose(geometry, (value) => value?.dispose());
  useDispose(atlas, (value) => value.dispose());
  if (!geometry) return null;

  return (
    <ChunkedMesh name="flags" geometry={geometry} maxDistance={CHUNK.streetDetailDistance} cell={32}>
      <meshStandardMaterial
        vertexColors
        map={atlas}
        color={night ? "#e3e3ed" : "#ffffff"}
        roughness={0.95}
        side={THREE.DoubleSide}
      />
    </ChunkedMesh>
  );
}

function makeFlagAtlas() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = "#da251d";
  ctx.fillRect(0, 0, 384, 128);
  ctx.fillStyle = "#ffcd00";
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const angle = (i * Math.PI) / 5 - Math.PI / 2;
    const radius = i % 2 ? 18.3 : 44;
    ctx.lineTo(96 + Math.cos(angle) * radius, 64 + Math.sin(angle) * radius);
  }
  ctx.closePath();
  ctx.fill();
  ctx.save();
  ctx.translate(288, 64);
  // Búa ở góc trái trên, lưỡi liềm quay lên và cán cắt chéo dưới tâm cờ.
  ctx.fill(
    new Path2D(
      "M -21 -37 C 24 -44 55 -9 40 20 C 28 45 -7 44 -24 21 L -39 36 L -47 27 L -24 7 C -10 27 14 33 26 13 C 40 -7 19 -34 -21 -37 Z",
    ),
  );
  ctx.fill(
    new Path2D(
      "M -44 -16 L -24 -35 L -10 -35 L -25 -20 L 34 28 L 25 37 L -31 -14 L -37 -8 Z",
    ),
  );
  ctx.restore();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function buildGeometry(
  { facades, spans, lampFlags }: ReturnType<typeof planFlags>,
  lowDetail: boolean,
) {
  const parts: THREE.BufferGeometry[] = [];
  const whiteUv = (geometry: THREE.BufferGeometry) => {
    const uv = geometry.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.875, 0.5);
  };
  const add = (geometry: THREE.BufferGeometry, color: string) => {
    const triangles = geometry.index ? geometry.toNonIndexed() : geometry;
    if (geometry !== triangles) geometry.dispose();
    parts.push(paintGeometry(triangles, color));
  };
  const rod = (
    a: THREE.Vector3,
    b: THREE.Vector3,
    radius: number,
    color: string,
  ) => {
    const axis = b.clone().sub(a);
    const geometry = new THREE.CylinderGeometry(
      radius,
      radius,
      axis.length(),
      lowDetail ? 3 : 5,
      1,
      true,
    );
    geometry.applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        axis.normalize(),
      ),
    );
    geometry.translate(...a.clone().lerp(b, 0.5).toArray());
    whiteUv(geometry);
    add(geometry, color);
  };
  for (const cluster of lampFlags) {
    const { anchor, height } = cluster[0]!;
    rod(ground(anchor, height - 0.055), ground(anchor, height + 0.055), 0.09, "#aa8a4b");
  }
  for (const flag of [...facades, ...lampFlags.flat()]) {
    const { anchor, outward, height, scale } = flag;
    const lamp = "fly" in flag;
    const size = lamp ? LAMP_FLAG : WALL;
    const fly = lamp ? flag.fly : { x: -outward.y, y: outward.x };
    const rise = size.poleRise * scale;
    const reach = size.poleOut * scale;
    rod(
      ground(anchor, height),
      ground(offset(anchor, outward, reach), height + rise),
      0.018 * scale,
      "#b2a48b",
    );
    const width = size.clothWidth * scale;
    const clothHeight = size.clothHeight * scale;
    const cloth = new THREE.PlaneGeometry(1, 1, lowDetail ? 1 : 6, 1);
    const position = cloth.getAttribute("position");
    const uv = cloth.getAttribute("uv");
    const weave = flag.kind === FLAG_KIND.PARTY ? 192 : 0;
    for (let i = 0; i < position.count; i++) {
      const u = uv.getX(i);
      const down = 1 - uv.getY(i);
      const along = u * width;
      const wave = lowDetail ? 0 : Math.sin(u * 7.5) * u * 0.095;
      const away =
        reach * (1 - (size.clothHeight / size.poleRise) * down) +
        (lamp ? 0 : along * 0.23) +
        wave;
      position.setXYZ(
        i,
        anchor.x + outward.x * away + fly.x * along,
        height + rise - down * clothHeight,
        anchor.y + outward.y * away + fly.y * along,
      );
      uv.setX(i, (weave + 2 + u * 188) / 512);
    }
    cloth.computeVertexNormals();
    add(cloth, "#ffffff");
  }
  for (const span of spans) {
    const width = distance(span.a, span.b);
    const edge = direction(span.a, span.b);
    const at = (t: number) =>
      ground(offset(span.a, edge, t), span.height - SPAN.sag * 4 * t * (1 - t));
    const segments = lowDetail ? 4 : 10;
    for (let i = 0; i < segments; i++)
      rod(at(i / segments), at((i + 1) / segments), 0.012, "#4e4035");
    const count = Math.floor(width / (lowDetail ? 1.75 : 1.1));
    for (let i = 1; i <= count; i++) {
      const t = i / (count + 1);
      const half = 0.22 / width;
      const a = at(t - half);
      const b = at(t + half);
      const tip = at(t + half * 0.35);
      tip.y -= SPAN.pennantHeight * 0.76;
      const pennant = new THREE.BufferGeometry();
      let vertices = [a, tip, b];
      if (i % 4 === 0 && !lowDetail) {
        const hem = a.y - SPAN.pennantHeight + Math.max(0, b.y - a.y);
        const leftTail = a.clone().setY(hem);
        const rightTail = b.clone().setY(hem);
        const notch = at(t).setY(hem + 0.13);
        vertices = [a, leftTail, notch, a, notch, b, b, notch, rightTail];
      }
      pennant.setAttribute(
        "position",
        new THREE.Float32BufferAttribute(
          vertices.flatMap((p) => p.toArray()),
          3,
        ),
      );
      pennant.setAttribute(
        "uv",
        new THREE.Float32BufferAttribute(
          new Float32Array(vertices.length * 2),
          2,
        ),
      );
      pennant.computeVertexNormals();
      whiteUv(pennant);
      add(pennant, PENNANT_COLORS[i % PENNANT_COLORS.length]!);
    }
  }
  return merge(parts);
}
