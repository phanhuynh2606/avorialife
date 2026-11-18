import * as THREE from "three/webgpu";

export type HanoiSurfaceKind =
  "ground" | "paving" | "court" | "asphalt" | "plaster" | "grass";
const SIZE = 512;
const METRES = 4;
const noise = (x: number, y: number) => {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
};

/** One four-metre tile per material; color and relief share the same stone boundaries. */
export function surfaceTextures(kind: HanoiSurfaceKind) {
  const color = new Uint8Array(SIZE * SIZE * 4),
    rough = new Uint8Array(SIZE * SIZE * 4),
    normal = new Uint8Array(SIZE * SIZE * 4);
  const heights = new Float32Array(SIZE * SIZE);
  const stone = kind === "paving" || kind === "court";
  const base =
    kind === "grass"
      ? [114, 135, 80]
      : kind === "plaster"
        ? [242, 241, 236]
        : kind === "asphalt"
          ? [61, 65, 65]
          : kind === "ground"
            ? [156, 153, 138]
            : kind === "court"
              ? [180, 166, 145]
              : [165, 164, 155];
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const i = y * SIZE + x,
        k = i * 4;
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
      const variation = stone
        ? (noise(column, row) - 0.5) * 15
        : kind === "ground" || kind === "plaster" || kind === "grass"
          ? Math.sin(x * 0.035) * Math.cos(y * 0.027) * 5
          : 0;
      const fleck =
        kind === "asphalt" && noise(x + 25, y + 14) > 0.965 ? 13 : 0;
      const shade =
        variation +
        grain * (kind === "asphalt" ? 17 : 6) +
        fleck -
        (joint ? 25 : 0);
      for (let c = 0; c < 3; c++) color[k + c] = base[c]! + shade;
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
        : grain * 0.0004;
    }
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const index = (x: number, y: number) =>
        ((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE);
      const dx =
        (heights[index(x + 1, y)]! - heights[index(x - 1, y)]!) /
        ((2 * METRES) / SIZE);
      const dy =
        (heights[index(x, y + 1)]! - heights[index(x, y - 1)]!) /
        ((2 * METRES) / SIZE);
      const length = Math.hypot(dx, dy, 1),
        k = (y * SIZE + x) * 4;
      normal[k] = ((-dx / length) * 0.5 + 0.5) * 255;
      normal[k + 1] = ((-dy / length) * 0.5 + 0.5) * 255;
      normal[k + 2] = ((1 / length) * 0.5 + 0.5) * 255;
      normal[k + 3] = 255;
    }
  const texture = (data: Uint8Array, colorMap = false) => {
    const t = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.anisotropy = 8;
    t.colorSpace = colorMap ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.needsUpdate = true;
    return t;
  };
  return {
    map: texture(color, true),
    normalMap: texture(normal),
    roughnessMap: texture(rough),
  };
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
