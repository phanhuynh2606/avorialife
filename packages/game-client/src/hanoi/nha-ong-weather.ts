import * as THREE from "three/webgpu";

const hash = (x: number, y: number) => {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
};
// value noise lặp liền mạch theo chu kỳ p ô
function vnoise(x: number, y: number, p: number) {
  const xi = Math.floor(x),
    yi = Math.floor(y);
  const fx = x - xi,
    fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx),
    sy = fy * fy * (3 - 2 * fy);
  const h = (a: number, b: number) =>
    hash(((a % p) + p) % p, ((b % p) + p) % p);
  const top = h(xi, yi) + (h(xi + 1, yi) - h(xi, yi)) * sx;
  const bot = h(xi, yi + 1) + (h(xi + 1, yi + 1) - h(xi, yi + 1)) * sx;
  return top + (bot - top) * sy;
}

let weatherTex: THREE.DataTexture | undefined;
let weatherPixels: Uint8Array | undefined;
export function cacheNhaOngWeatherPixels(pixels: Uint8Array) {
  weatherPixels = pixels;
}
export function buildNhaOngWeatherPixels(): Uint8Array {
  return nhaOngWeatherTexture().image.data as Uint8Array;
}
/** Texture phong hoá dùng chung mọi nhà đinh: RGB = hệ số nhân màu (loang ố, vệt chảy, mảng bong lộ gạch), A = mặt nạ rêu. */
export function nhaOngWeatherTexture() {
  if (weatherTex) return weatherTex;
  const S = 512;
  const data = weatherPixels ?? new Uint8Array(S * S * 4);
  if (!weatherPixels) {
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const u = x / S,
          v = y / S;
        const fbm =
          vnoise(u * 6, v * 6, 6) * 0.5 +
          vnoise(u * 14, v * 14, 14) * 0.3 +
          vnoise(u * 40, v * 40, 40) * 0.2;
        // vệt chảy dọc: nhiễu kéo dài theo trục đứng
        const streak = vnoise(u * 28, v * 3, 28) > 0.72 ? 0.12 : 0;
        // mảng bong nhỏ, thưa; viền quanh mảng tối hơn như vữa vỡ
        const pn =
          vnoise(u * 8 + 3.1, v * 8 + 1.7, 8) * 0.8 +
          vnoise(u * 30, v * 30, 30) * 0.2;
        const peel = pn > 0.8;
        const rim = pn > 0.76 && !peel;
        let r: number, g: number, b: number;
        if (peel) {
          // gạch thẻ 22×6,5 cm lộ ra, mạch vữa sáng
          const by = Math.floor((v * 2.5) / 0.065),
            bx = (u * 2.5 + (by % 2) * 0.11) / 0.22;
          const mortar = (v * 2.5) % 0.065 < 0.01 || bx % 1 < 0.05;
          const tone = 0.85 + hash(Math.floor(bx), by) * 0.15;
          [r, g, b] = mortar
            ? [0.8, 0.76, 0.68]
            : [0.82 * tone, 0.5 * tone, 0.4 * tone];
        } else {
          // ố loang đậm theo fbm, mảng ẩm tối ở vùng fbm cao
          const damp = fbm > 0.62 ? (fbm - 0.62) * 1.2 : 0;
          const k = 1.12 - fbm * 0.5 - streak - damp - (rim ? 0.18 : 0);
          [r, g, b] = [k, k * 0.98, k * 0.93];
        }
        const i = (y * S + x) * 4;
        data[i] = Math.min(255, r * 235);
        data[i + 1] = Math.min(255, g * 235);
        data[i + 2] = Math.min(255, b * 235);
        data[i + 3] = vnoise(u * 9, v * 9, 9) * 255;
      }
    weatherPixels = data;
  }
  const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return (weatherTex = t);
}

