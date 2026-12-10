import * as THREE from "three/webgpu";

export type HanoiSurfaceKind =
  "ground" | "paving" | "court" | "asphalt" | "plaster" | "grass";
const SIZE = 512;
const METRES = 4;
const noise = (x: number, y: number) => {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
};

const vnoise = (x: number, y: number, periodX: number, periodY = periodX) => {
  const xi = Math.floor(x),
    yi = Math.floor(y);
  const fx = x - xi,
    fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx),
    sy = fy * fy * (3 - 2 * fy);
  const g = (a: number, b: number) =>
    noise(((a % periodX) + periodX) % periodX, ((b % periodY) + periodY) % periodY);
  const top = g(xi, yi) + (g(xi + 1, yi) - g(xi, yi)) * sx;
  const bot = g(xi, yi + 1) + (g(xi + 1, yi + 1) - g(xi, yi + 1)) * sx;
  return top + (bot - top) * sy;
};

// Pixel tính ~150 ms mỗi loại; giữ lại để mỗi lần vào phố/sân thi không phải tính lại.
const surfacePixels = new Map<HanoiSurfaceKind, ReturnType<typeof buildSurfacePixels>>();
export const HANOI_SURFACE_KINDS = ["paving", "asphalt", "ground", "court", "plaster", "grass"] as const;

export function missingSurfacePixels() {
  return HANOI_SURFACE_KINDS.filter((kind) => !surfacePixels.has(kind));
}

export function cacheSurfacePixels(kind: HanoiSurfaceKind, pixels: ReturnType<typeof buildSurfacePixels>) {
  surfacePixels.set(kind, pixels);
}

/** Color and relief share the same tile and feature boundaries. */
export function surfaceTextures(kind: HanoiSurfaceKind) {
  let pixels = surfacePixels.get(kind);
  if (!pixels) surfacePixels.set(kind, (pixels = buildSurfacePixels(kind)));
  const tileMetres = kind === "grass" ? METRES / 2 : METRES;
  const texture = (data: Uint8Array, colorMap = false) => {
    // Bản sao: nơi gọi được sửa pixel (vạch sân thi) mà không làm bẩn cache.
    const t = new THREE.DataTexture(data.slice(), SIZE, SIZE, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.setScalar(METRES / tileMetres);
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.anisotropy = 8;
    t.colorSpace = colorMap ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.needsUpdate = true;
    return t;
  };
  return {
    map: texture(pixels.color, true),
    normalMap: texture(pixels.normal),
    roughnessMap: texture(pixels.rough),
  };
}

export function buildSurfacePixels(kind: HanoiSurfaceKind) {
  const color = new Uint8Array(SIZE * SIZE * 4),
    rough = new Uint8Array(SIZE * SIZE * 4),
    normal = new Uint8Array(SIZE * SIZE * 4);
  const heights = new Float32Array(SIZE * SIZE);
  const stone = kind === "paving" || kind === "court";
  const grass = kind === "grass";
  const tileMetres = grass ? METRES / 2 : METRES;
  const base =
    grass
      ? [108, 128, 76]
      : kind === "plaster"
        ? [235, 230, 218]
        : kind === "asphalt"
          ? [54, 57, 58]
          : kind === "ground"
            ? [150, 147, 132]
            : kind === "court"
              ? [176, 162, 141]
              : [158, 157, 148];
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const i = y * SIZE + x,
        k = i * 4;
      const u = x / SIZE,
        v = y / SIZE;
      const grain = noise(x, y) - 0.5;
      const rowHeight = SIZE / (kind === "court" ? 8 : 10),
        tileWidth = SIZE / (kind === "court" ? 8 : 5);
      const row = Math.floor(y / rowHeight),
        shifted = x + ((row % 2) * tileWidth) / 2;
      const column = Math.floor(shifted / tileWidth);
      const sx = shifted % tileWidth,
        sy = y % rowHeight;
      const edge = Math.min(sx, tileWidth - sx, sy, rowHeight - sy);
      const joint = stone && edge < 1.1;
      // Vữa vôi loang nhẹ theo mảng, tránh vệt dọc lặp lại như vân gỗ.
      const plasterFbm =
        kind === "plaster"
          ? (vnoise(u * 4, v * 4, 4) * 0.5 + vnoise(u * 12 + 3.1, v * 12 + 1.7, 12) * 0.32 + vnoise(u * 32, v * 32, 32) * 0.18 - 0.5) * 24
          : 0;
      const variation = stone
        ? (noise(column, row) - 0.5) * 18
        : kind === "plaster"
          ? plasterFbm
          : kind === "ground" || grass
            ? (vnoise(u * 6, v * 6, 6) - 0.5) * 18
            : 0;
      // Bend the two directions with a periodic offset to break up straight streaks.
      const grassWarp = grass ? vnoise(u * 19, v * 19, 19) - 0.5 : 0;
      const grassDetail = grass
        ? (vnoise((u + v) * 64 + grassWarp * 5, v * 24, 64, 24) - 0.5) * 34 +
          (vnoise(u * 24 + 7, (v - u) * 64 - grassWarp * 4, 24, 64) - 0.5) * 22
        : 0;
      const fleck =
        kind === "asphalt" && noise(x + 25, y + 14) > 0.965 ? 13 : 0;
      const shade =
        variation +
        grassDetail +
        grain * (kind === "asphalt" ? 17 : grass ? 12 : kind === "plaster" ? 9 : 6) +
        fleck -
        (joint ? 25 : 0);
      for (let c = 0; c < 3; c++) color[k + c] = Math.max(0, Math.min(255, base[c]! + shade));
      color[k + 3] = 255;
      const r = joint
        ? 245
        : kind === "asphalt"
          ? 218 + grain * 12
          : stone
            ? 216 + variation
            : 239;
      rough[k] = rough[k + 1] = rough[k + 2] = r;
      rough[k + 3] = 255;
      heights[i] = stone
        ? (joint ? 0 : Math.min(1, (edge - 1.1) / 2) * 0.0035) + grain * 0.00015
        : grain * 0.0004 + grassDetail * 0.00005;
    }
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const index = (x: number, y: number) =>
        ((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE);
      const dx =
        (heights[index(x + 1, y)]! - heights[index(x - 1, y)]!) /
        ((2 * tileMetres) / SIZE);
      const dy =
        (heights[index(x, y + 1)]! - heights[index(x, y - 1)]!) /
        ((2 * tileMetres) / SIZE);
      const length = Math.hypot(dx, dy, 1),
        k = (y * SIZE + x) * 4;
      normal[k] = ((-dx / length) * 0.5 + 0.5) * 255;
      normal[k + 1] = ((-dy / length) * 0.5 + 0.5) * 255;
      normal[k + 2] = ((1 / length) * 0.5 + 0.5) * 255;
      normal[k + 3] = 255;
    }
  return { color, normal, rough };
}

export function surfaceUV(geometry: THREE.BufferGeometry) {
  const positions = geometry.getAttribute("position");
  const uv = new Float32Array(positions.count * 2);
  for (let i = 0; i < positions.count; i++) {
    uv[i * 2] = positions.getX(i) / METRES;
    uv[i * 2 + 1] = positions.getZ(i) / METRES;
  }
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}
