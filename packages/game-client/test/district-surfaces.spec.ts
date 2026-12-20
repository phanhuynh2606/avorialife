import {
  BufferGeometry,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Shape,
  Vector2,
} from "three/webgpu";
import {
  HANOI_MAP,
  hanoiSurfaceAt,
  roadWidth,
  type HanoiPoint,
} from "@avoria/game-config";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  curbCenters,
  curbUV,
  CURB_PAINT,
  createDistrictSurfaceTextures,
  surfaceKindAt,
} from "../src/hanoi/district-surfaces";

const STREETS = [
  ["Phố Hàng Gai", "old_quarter", "oldBrick", "patchedAsphalt", "concreteCurb"],
  ["Phố Lê Thái Tổ", "lakeside", "granite", "asphalt", "stoneCurb"],
  ["Phố Nhà Thờ", "cathedral", "stonePavers", "asphalt", "stoneCurb"],
  ["Phố Tràng Tiền", "trang_tien", "terrazzo", "asphalt", "stoneCurb"],
  ["Phố Lý Thái Tổ", "french_east", "terrazzo", "asphalt", "stoneCurb"],
] as const;

function sampleSidewalks(street: string) {
  const points: HanoiPoint[] = [];
  for (const road of HANOI_MAP.roads) {
    if (road.name !== street) continue;
    for (let i = 1; i < road.line.length; i++) {
      const a = road.line[i - 1]!;
      const b = road.line[i]!;
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      if (length < 20) continue;
      const nx = (a.y - b.y) / length;
      const ny = (b.x - a.x) / length;
      for (const side of [-1, 1]) {
        const at = (offset: number) => ({
          x: (a.x + b.x) / 2 + nx * offset * side,
          y: (a.y + b.y) / 2 + ny * offset * side,
        });
        const offset = roadWidth(road.kind) / 2 + 1;
        if (
          [-0.6, 0, 0.6].every(
            (delta) => hanoiSurfaceAt(at(offset + delta)) === "sidewalk",
          )
        ) {
          points.push(at(offset));
        }
      }
    }
  }
  return points;
}

afterEach(() => vi.unstubAllGlobals());

describe("Hanoi district surfaces", () => {
  it.each(STREETS)(
    "selects the existing district for %s",
    (street, district, sidewalk, road, curb) => {
      const points = sampleSidewalks(street);
      expect(points.length).toBeGreaterThan(0);
      for (const point of points) {
        expect(hanoiSurfaceAt(point)).toBe("sidewalk");
        expect(surfaceKindAt(point)).toMatchObject({
          district,
          sidewalk,
          road,
          curb,
        });
      }
    },
  );

  it("generates opaque repeating surfaces", () => {
    const rasters: Uint8ClampedArray[] = [];
    vi.stubGlobal("document", {
      createElement: () => ({
        getContext: () => ({
          createImageData: (w: number, h: number) => ({
            data: new Uint8ClampedArray(w * h * 4),
          }),
          putImageData: ({ data }: { data: Uint8ClampedArray }) =>
            rasters.push(data),
        }),
      }),
    });
    const textures = createDistrictSurfaceTextures();
    const colors = new Map(
      Object.keys(textures).map((key, index) => [key, rasters[index]!]),
    );
    for (const [key, texture] of Object.entries(textures)) {
      expect(texture.isCanvasTexture).toBe(true);
      expect(texture.generateMipmaps).toBe(true);
      expect(texture.colorSpace).toBe("srgb");
      const raster = colors.get(key)!;
      const alpha = raster.filter((_, index) => index % 4 === 3);
      expect(new Set(raster).size).toBeGreaterThan(15);
      expect(new Set(alpha)).toEqual(new Set([255]));
      texture.dispose();
    }
  });
});

it("measures half-metre stripes along a diagonal curb at the bridge approach", () => {
  const a = { x: 255, y: -303 };
  const b = { x: 258, y: -299 };
  const centers = curbCenters([[a, b]], [{ x: 0, y: 0 }]);
  expect(centers.at(-1)).toEqual(a);
  const uv = sampleCurb([a, { x: 255.3, y: -302.6 }, b], centers);
  expect(uv.getX(2) - uv.getX(0)).toBeCloseTo(CURB_PAINT.stripe);
  expect(uv.getY(2)).toBe(1);
});

function sampleCurb(ring: HanoiPoint[], centers: HanoiPoint[]) {
  const mesh = new BufferGeometry();
  mesh.setAttribute(
    "position",
    new Float32BufferAttribute(
      ring.flatMap(({ x, y }) => [x, 0, y, x, 0.15, y]),
      3,
    ),
  );
  mesh.setAttribute(
    "uv",
    new Float32BufferAttribute(new Float32Array(4 * ring.length), 2),
  );
  const uv = curbUV(mesh, ring, centers).getAttribute("uv");
  mesh.dispose();
  return uv;
}

it("continues alternating stripes around an L bend at both heights", () => {
  const ring = [
    [0, 0],
    [0.5, 0],
    [1, 0],
    [1, 0.5],
    [1, 1],
    [0.8, 1],
    [0.8, 0.2],
    [0, 0.2],
  ].map(([x, y]) => ({ x: x!, y: y! }));
  const uv = sampleCurb(ring, [ring[0]!]);
  for (let i = 0; i < 5; i++) {
    for (const index of [2 * i, 2 * i + 1]) {
      expect(uv.getX(index)).toBe(i * CURB_PAINT.stripe);
      expect(uv.getY(index)).toBe(1);
    }
  }
});

it("paints both ends near separate junctions but keeps the middle grey", () => {
  const ring = [0, 24, 25, 40, 56, 80].map((x) => ({ x, y: 0 }));
  const uv = sampleCurb(ring, [ring[0]!, ring.at(-1)!]);
  expect(ring.map((_, i) => uv.getY(i * 2))).toEqual([1, 1, 0, 0, 1, 1]);
});

it("unwraps the closing wall without squeezing stripes across the curb cap", () => {
  const ring = [
    { x: 0, y: 0 },
    { x: 0, y: 0.18 },
    { x: 8, y: 0.18 },
    { x: 8, y: 0 },
  ];
  const outline = new Shape(ring.map((p) => new Vector2(p.x, -p.y)));
  const mesh = new ExtrudeGeometry(outline, {
    depth: 0.15,
    bevelEnabled: false,
  }).rotateX(-Math.PI / 2);
  curbUV(mesh, ring, [ring[0]!]);
  const position = mesh.getAttribute("position");
  const uv = mesh.getAttribute("uv");
  const offset = mesh.getAttribute("curbOffset");
  const normal = mesh.getAttribute("normal");
  const phase = (i: number) => uv.getX(i) + offset.getX(i);
  for (let i = 0; i < position.count; i += 3) {
    const points = [i, i + 1, i + 2];
    for (const j of points) {
      const x = position.getX(j);
      const z = position.getZ(j);
      const expected = x === 0 ? z : z > 0.1 ? 8.18 : 8.36;
      expect(uv.getX(j)).toBeCloseTo(expected);
      if (Math.abs(normal.getY(j)) > 0.5) expect(phase(j)).toBeCloseTo(x + z);
    }
    if (Math.abs(normal.getY(i)) < 0.5) {
      const span =
        Math.max(...points.map(phase)) - Math.min(...points.map(phase));
      expect(span).toBeCloseTo(Math.abs(normal.getZ(i)) > 0.5 ? 8 : 0.18);
    }
  }
  mesh.dispose();
});
