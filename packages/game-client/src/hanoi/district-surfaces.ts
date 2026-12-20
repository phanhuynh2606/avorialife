// Ảnh tham khảo mặt đường, gạch lát và bó vỉa Hoàn Kiếm
// https://english.hanoi.gov.vn/direction-of-hanoi-peoples-committee/hanoi-restricts-16-passenger-cars-into-hoan-kiem-areas-2655250211173756074.htm
// https://vov.gov.vn/can-canh-cai-tao-via-he-lat-da-hoa-cuong-quanh-ho-hoan-kiem-dtnew-177762?keyDevice=true
// https://nhandan.vn/ho-hoan-kiem-thay-ao-moi-post619517.html
// https://tienphong.vn/can-canh-tuyen-pho-dac-biet-co-mai-che-via-he-lau-doi-va-duy-nhat-o-thu-do-post1522275.tpo
// https://tienphong.vn/nhip-song-thu-do/can-canh-via-he-moi-tren-nhung-tuyen-pho-trung-tam-cua-thu-do-1649397.tpo
import {
  HANOI_MAP,
  SIDEWALK_WIDTH,
  THE_HUC,
  isPedestrianPath,
  roadWidth,
  type HanoiPoint,
} from "@avoria/game-config";
import * as THREE from "three/webgpu";
import {
  HANOI_DISTRICT,
  hanoiDistrict,
  type HanoiDistrict,
} from "./hanoi-houses";

// Ô 4 m khớp surfaceUV hiện có. Mipmap làm mờ mạch và hạt ở xa, không cần thêm mesh.
export const DISTRICT_SURFACE_SCALE = {
  repeatMetres: 4,
} as const;
// Màu nhân với texture gạch lát để mặt ngõ tối hơn nền đất và viền vẫn rõ.
export const ALLEY_TINT = { paving: "#99918b", edge: "#b2aaa2" } as const;
const TILE_SIZE = 256;
const DISTRICT_REACH = SIDEWALK_WIDTH + 10;

const FINISH = {
  OLD_BRICK: "oldBrick",
  GRANITE: "granite",
  STONE_PAVERS: "stonePavers",
  TERRAZZO: "terrazzo",
  PAINTED_CURB: "paintedCurb",
  STONE_CURB: "stoneCurb",
  CONCRETE_CURB: "concreteCurb",
  ASPHALT: "asphalt",
  PATCHED_ASPHALT: "patchedAsphalt",
} as const;

export const CURB_PAINT = {
  finish: FINISH.PAINTED_CURB,
  radius: 25,
  stripe: 0.5,
} as const;

// The pedestrian bridge ends on the plaza. Start paint at its nearest street curb.
export function curbCenters(curbs: HanoiPoint[][], junctions: HanoiPoint[]) {
  let landing: HanoiPoint | undefined;
  let nearest = Infinity;
  for (const ring of curbs) for (const p of ring) {
    const distance = Math.hypot(p.x - THE_HUC.shore.x, p.y - THE_HUC.shore.y);
    if (distance < nearest) {
      nearest = distance;
      landing = p;
    }
  }
  return landing ? [...junctions, landing] : junctions;
}

// Extrusion reorders and duplicates vertices. Recover their distance along the original ring in XZ.
export function curbUV(mesh: THREE.BufferGeometry, ring: HanoiPoint[], centers: HanoiPoint[]) {
  const uv = mesh.getAttribute("uv");
  const position = mesh.getAttribute("position");
  const arc = [0];
  for (let i = 1; i < ring.length; i++) {
    const a = ring[i - 1]!, b = ring[i]!;
    arc.push(arc[i - 1]! + Math.hypot(b.x - a.x, b.y - a.y));
  }
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getZ(i);
    let along = 0, nearest = Infinity;
    ring.forEach((p, j) => {
      const squared = (x - p.x) ** 2 + (y - p.y) ** 2;
      if (squared >= nearest) return;
      nearest = squared;
      along = arc[j]!;
    });
    const painted = centers.some((p) => (x - p.x) ** 2 + (y - p.y) ** 2 < CURB_PAINT.radius ** 2);
    uv.setXY(i, along, painted ? 1 : 0);
  }

  // Across the cap the two sides run in opposite directions. Fold the arc at the ends
  // before interpolation so the full perimeter isn't squeezed into the 18 cm width.
  const first = ring[0]!, last = ring.at(-1)!;
  const perimeter = arc.at(-1)! + Math.hypot(last.x - first.x, last.y - first.y);
  const offset = new Float32Array(position.count);
  const normal = mesh.getAttribute("normal");
  for (let i = 0; normal && i < position.count; i += 3) {
    const cap = Math.abs(normal.getY(i)) > 0.5;
    const end = Math.max(uv.getX(i), uv.getX(i + 1), uv.getX(i + 2));
    for (let j = i; j < i + 3; j++) {
      const u = uv.getX(j);
      if (cap) offset[j] = Math.min(0, perimeter - 2 * u);
      else if (end - u > perimeter / 2) offset[j] = perimeter;
    }
  }
  mesh.setAttribute("curbOffset", new THREE.BufferAttribute(offset, 1));
  return mesh;
}

const DISTRICT_FINISHES = {
  [HANOI_DISTRICT.OLD_QUARTER]: [
    FINISH.OLD_BRICK,
    FINISH.PATCHED_ASPHALT,
    FINISH.CONCRETE_CURB,
  ],
  [HANOI_DISTRICT.LAKESIDE]: [
    FINISH.GRANITE,
    FINISH.ASPHALT,
    FINISH.STONE_CURB,
  ],
  [HANOI_DISTRICT.CATHEDRAL]: [
    FINISH.STONE_PAVERS,
    FINISH.ASPHALT,
    FINISH.STONE_CURB,
  ],
  [HANOI_DISTRICT.TRANG_TIEN]: [
    FINISH.TERRAZZO,
    FINISH.ASPHALT,
    FINISH.STONE_CURB,
  ],
  [HANOI_DISTRICT.FRENCH_EAST]: [
    FINISH.TERRAZZO,
    FINISH.ASPHALT,
    FINISH.STONE_CURB,
  ],
} as const satisfies Record<HanoiDistrict, readonly [string, string, string]>;

type Rgb = readonly [number, number, number];
interface Paving {
  tiles: readonly [number, number];
  base: Rgb;
  joint: number;
  wear: number;
  grain: number;
}

const PAVING = {
  [FINISH.OLD_BRICK]: {
    tiles: [16, 16],
    base: [152, 106, 92],
    joint: 0.05,
    wear: 28,
    grain: 12,
  },
  [FINISH.GRANITE]: {
    tiles: [8, 8],
    base: [150, 152, 151],
    joint: 0.025,
    wear: 9,
    grain: 23,
  },
  [FINISH.STONE_PAVERS]: {
    tiles: [10, 10],
    base: [142, 138, 130],
    joint: 0.038,
    wear: 19,
    grain: 17,
  },
  [FINISH.TERRAZZO]: {
    tiles: [8, 12],
    base: [179, 176, 166],
    joint: 0.018,
    wear: 6,
    grain: 24,
  },
  [FINISH.STONE_CURB]: {
    tiles: [4, 0],
    base: [142, 145, 143],
    joint: 0.017,
    wear: 11,
    grain: 24,
  },
  [FINISH.CONCRETE_CURB]: {
    tiles: [8, 0],
    base: [123, 119, 111],
    joint: 0.022,
    wear: 18,
    grain: 13,
  },
} as const satisfies Record<string, Paving>;

// Tên phố xử lý hai bờ hồ theo OSM. Toạ độ trong hanoiDistrict dùng cho phần không gần phố có tên.
const NAMED_SEGMENTS = HANOI_MAP.roads.flatMap((road) => {
  if (!road.name || isPedestrianPath(road.kind)) return [];
  const reach = roadWidth(road.kind) / 2 + DISTRICT_REACH;
  const district = hanoiDistrict({
    id: road.id,
    outline: road.line,
    street: road.name,
  });
  return road.line.slice(1).flatMap((b, i) => {
    const a = road.line[i]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lengthSquared = dx * dx + dy * dy;
    return lengthSquared > 0
      ? [{ a, dx, dy, lengthSquared, reach, district }]
      : [];
  });
});

/** Lấy bộ vật liệu ở tâm đoạn/patch trước khi gộp geometry theo từng loại mặt. */
export function surfaceKindAt(p: HanoiPoint) {
  let district: HanoiDistrict | undefined;
  let nearestSquared = Infinity;
  for (const {
    a,
    dx,
    dy,
    lengthSquared,
    reach,
    district: candidate,
  } of NAMED_SEGMENTS) {
    const x = p.x - a.x;
    const y = p.y - a.y;
    const t = Math.max(0, Math.min(1, (x * dx + y * dy) / lengthSquared));
    const distanceSquared = (x - t * dx) ** 2 + (y - t * dy) ** 2;
    if (distanceSquared < nearestSquared && distanceSquared <= reach ** 2) {
      nearestSquared = distanceSquared;
      district = candidate;
    }
  }

  district ??= hanoiDistrict({ id: 0, outline: [p] });
  const [sidewalk, road, curb] = DISTRICT_FINISHES[district];
  return { district, road, sidewalk, footway: sidewalk, curb };
}

const fract = (n: number) => n - Math.floor(n);
const hash = (x: number, y: number) => {
  const n = Math.imul(x + 197, 0x1f123bb5) ^ Math.imul(y + 311, 0x5f356495);
  return (Math.imul(n ^ (n >>> 16), 0x45d9f3b) >>> 0) / 0x100000000;
};
const smooth = (n: number) => n * n * (3 - 2 * n);

function noise(u: number, v: number, period: number) {
  const x = u * period;
  const y = v * period;
  const column = Math.floor(x);
  const row = Math.floor(y);
  const dx = smooth(fract(x));
  const dy = smooth(fract(y));
  const a = hash(column, row);
  const b = hash((column + 1) % period, row);
  const c = hash(column, (row + 1) % period);
  const d = hash((column + 1) % period, (row + 1) % period);
  return THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(a, b, dx),
    THREE.MathUtils.lerp(c, d, dx),
    dy,
  );
}

// Ghi màu theo pixel để mạch, độ loang và hạt đá đều lặp được ở ranh giới UV.
type DistrictPixels = Record<string, Uint8ClampedArray>;
const districtPixels: DistrictPixels = {};

export function cacheDistrictSurfacePixels(pixels: DistrictPixels) {
  Object.assign(districtPixels, pixels);
}

export function buildDistrictSurfacePixels(): DistrictPixels {
  const textures = createDistrictSurfaceTextures();
  Object.values(textures).forEach((texture) => texture.dispose());
  return districtPixels;
}

function canvasTexture(
  name: string,
  size: number,
  pixel: (
    u: number,
    v: number,
    grain: number,
  ) => readonly [number, number, number, number],
) {
  let data = districtPixels[name];
  if (!data) {
    data = new Uint8ClampedArray(size * size * 4);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        data.set(
          pixel((x + 0.5) / size, (y + 0.5) / size, hash(x, y)),
          (y * size + x) * 4,
        );
      }
    }
    districtPixels[name] = data;
  }
  if (typeof document === "undefined")
    return new THREE.DataTexture(data, size, size);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx)
    throw new Error("Cannot create Hanoi surface texture without Canvas 2D");
  const image = ctx.createImageData(size, size);
  image.data.set(data);
  ctx.putImageData(image, 0, 0);
  const map = new THREE.CanvasTexture(canvas);
  map.name = `Hanoi surface / ${name}`;
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;
  return map;
}

function pavingTexture(kind: keyof typeof PAVING) {
  const {
    tiles: [columns, rows],
    base,
    joint,
    wear,
    grain: grainAmount,
  } = PAVING[kind];
  return canvasTexture(kind, TILE_SIZE, (u, v, grain) => {
    const row = Math.floor(v * rows);
    const x = u * columns + (row % 2) * 0.5;
    const tone = hash(Math.floor(x) % columns, row);
    const dx = fract(x);
    const dy = rows ? fract(v * rows) : 0.5;
    const edge = Math.min(dx, 1 - dx, dy, 1 - dy);
    const loam = (noise(u, v, 5) - 0.5) * wear;
    const chip =
      kind === FINISH.OLD_BRICK ? (noise(u, v, 21) - 0.35) * 0.055 : 0;
    const gray = kind === FINISH.OLD_BRICK && tone < 0.32;
    const [r, g, b] = gray ? [126, 124, 116] : base;
    const shade = (tone - 0.5) * 22 + loam + (grain - 0.5) * grainAmount;
    const face = THREE.MathUtils.smoothstep(
      edge,
      joint + chip,
      joint + chip + 0.025,
    );
    const mortar =
      (kind === FINISH.OLD_BRICK ? 89 : 104) + loam + (grain - 0.5) * 8;
    return [
      THREE.MathUtils.lerp(mortar, r + shade, face),
      THREE.MathUtils.lerp(mortar, g + shade, face),
      THREE.MathUtils.lerp(mortar, b + shade, face),
      255,
    ];
  });
}

function asphaltTexture(
  kind: typeof FINISH.ASPHALT | typeof FINISH.PATCHED_ASPHALT,
) {
  return canvasTexture(kind, TILE_SIZE, (u, v, grain) => {
    const age = noise(u, v, 5);
    const gravel = (grain - 0.5) * 19 + (grain > 0.94 ? 9 : 0);
    const field = noise(u, v, 3) + (noise(u, v, 17) - 0.5) * 0.12;
    const patch =
      kind === FINISH.PATCHED_ASPHALT
        ? THREE.MathUtils.smoothstep(field, 0.57, 0.59) * 15 +
          THREE.MathUtils.smoothstep(field, 0.71, 0.72) * 9
        : 0;
    const shade = 57 + age * 15 + gravel - patch;
    return [shade, shade * 0.99, shade * 0.96, 255];
  });
}

// Hai decal dùng alpha để vạch bạc vẫn theo layout OSM, nắp gang có thể đặt rời, thưa.
/** Gọi một lần trên client; nơi mount sở hữu và dispose từng texture. */
export function createDistrictSurfaceTextures() {
  return {
    [FINISH.OLD_BRICK]: pavingTexture(FINISH.OLD_BRICK),
    [FINISH.GRANITE]: pavingTexture(FINISH.GRANITE),
    [FINISH.STONE_PAVERS]: pavingTexture(FINISH.STONE_PAVERS),
    [FINISH.TERRAZZO]: pavingTexture(FINISH.TERRAZZO),
    [FINISH.STONE_CURB]: pavingTexture(FINISH.STONE_CURB),
    [FINISH.CONCRETE_CURB]: pavingTexture(FINISH.CONCRETE_CURB),
    [FINISH.ASPHALT]: asphaltTexture(FINISH.ASPHALT),
    [FINISH.PATCHED_ASPHALT]: asphaltTexture(FINISH.PATCHED_ASPHALT),
  };
}
