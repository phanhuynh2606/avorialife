import {
  HANOI_MAP,
  hanoiSurfaceAt,
  roadWidth,
  type HanoiPoint,
} from "@avoria/game-config";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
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

  it("generates opaque repeating surfaces and transparent paint and iron decals", () => {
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
      if (key === "manhole" || key === "wornPaint") {
        expect(alpha).toContain(0);
        expect(alpha.some((value) => value > 140)).toBe(true);
      } else {
        expect(new Set(alpha)).toEqual(new Set([255]));
      }
      texture.dispose();
    }
  });
});
