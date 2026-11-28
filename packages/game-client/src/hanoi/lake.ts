import * as THREE from "three/webgpu";
import { cameraPosition, dot, float, max, mix, mx_noise_float, normalWorld, normalize, oneMinus, positionWorld, pow, sin, time, uniform, vec3, vertexColor } from "three/tsl";
import { HANOI_SURFACE, type HanoiPoint as Point, type HanoiPolygon as Polygon } from "@avoria/game-config";
import { merge, paintGeometry } from "./geo-utils";
/** Mặt nước Hồ Gươm TSL: sóng 2 tầng + Fresnel phản chiếu trời ngày/đêm, roughness thấp. */
export function hanoiWaterMaterial() {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.08, metalness: 0.06, transparent: true, opacity: 0.94 });
  const nightU = uniform(0);
  const w1 = mx_noise_float(positionWorld.xz.mul(0.45).add(vec3(time.mul(0.28), time.mul(0.18), 0).xy));
  const w2 = mx_noise_float(positionWorld.xz.mul(1.25).sub(vec3(time.mul(0.4), time.mul(0.22), 0).xy));
  const ripple = w1.mul(0.6).add(w2.mul(0.4));
  const viewDir = normalize(cameraPosition.sub(positionWorld));
  const fresnel = pow(oneMinus(max(dot(normalWorld, viewDir), 0)), 3.2);
  const jade = vec3(0.17, 0.41, 0.36).mul(float(0.88).add(ripple.mul(0.24)));
  const skyRef = mix(vec3(0.6, 0.74, 0.85), vec3(0.08, 0.13, 0.22), nightU);
  m.colorNode = mix(jade, skyRef, fresnel.mul(0.55));
  return { material: m, night: nightU };
}

/** Dải đèn phản chiếu mặt hồ ban đêm (từ /lab/phocohen): ánh vàng ấm lấp lánh nhẹ theo sóng nước. */
export function hanoiLakeGlintsMaterial() {
  const m = new THREE.MeshStandardNodeMaterial({ transparent: true, opacity: 0.66, depthWrite: false, roughness: 1 });
  const nightU = uniform(0);
  const shimmer = sin(time.mul(2.4).add(positionWorld.x.mul(1.1)).add(positionWorld.z.mul(0.9))).mul(0.22).add(0.78);
  m.colorNode = vertexColor();
  m.emissiveNode = vertexColor().mul(float(2.2).mul(nightU).mul(shimmer));
  return { material: m, night: nightU };
}

/** Vạch rêu/ẩm dọc mép kè đá Hồ Gươm + dải đèn phản chiếu mặt hồ ban đêm (`lakeGlints`). */
export function buildLakeShoreDetails(water: Polygon | undefined) {
  if (!water) return { lakeMoss: null, lakeGlints: null };
  const mossParts: THREE.BufferGeometry[] = [];
  const glintParts: THREE.BufferGeometry[] = [];
  const inRing = (x: number, z: number, ring: readonly Point[]) => {
    let hit = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i]!,
        b = ring[j]!;
      if (a.y > z !== b.y > z && x < ((b.x - a.x) * (z - a.y)) / (b.y - a.y) + a.x) hit = !hit;
    }
    return hit;
  };
  const inLake = (x: number, z: number) =>
    inRing(x, z, water.outline) && !(water.holes ?? []).some((h) => inRing(x, z, h));
  const h01 = (n: number) => ((Math.imul(n + 0x9e3779b9, 2654435761) >>> 0) % 10000) / 10000;
  const pushPainted = (target: THREE.BufferGeometry[], g: THREE.BufferGeometry, color: string) => {
    const geo = g.index ? g.toNonIndexed() : g;
    geo.deleteAttribute("uv");
    target.push(paintGeometry(geo, color));
  };

  let seed = 1;
  // 1. Dải ẩm tối (#394f3d) + mảng rêu xanh (#455c39 / #50693e) dọc mép nước của kè đá bờ hồ & đảo
  for (const ring of [water.outline, ...(water.holes ?? [])]) {
    for (let i = 1; i < ring.length; i++) {
      const a = ring[i - 1]!,
        b = ring[i]!;
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len < 0.4) continue;
      const ux = (b.x - a.x) / len,
        uz = (b.y - a.y) / len;
      const mx = (a.x + b.x) / 2,
        mz = (a.y + b.y) / 2;
      // Chọn pháp tuyến hướng vào mặt nước
      let ix = -uz,
        iz = ux;
      if (!inLake(mx + ix * 0.6, mz + iz * 0.6)) {
        ix = -ix;
        iz = -iz;
      }
      const rotY = -Math.atan2(uz, ux);
      // Dải đá ẩm sát mép kè (nằm ngay cạnh nước của dải kè rộng 1,35 m)
      pushPainted(
        mossParts,
        new THREE.BoxGeometry(len + 0.08, 0.036, 0.34)
          .rotateY(rotY)
          .translate(mx + ix * 0.5, 0.06, mz + iz * 0.5),
        "#394f3d",
      );
      // Gờ bờ kè đá xanh Hồ Gươm: khối đá xanh vát mép trên bờ kèm mạch vữa mỗi 1,8 m (+0 draw call)
      const copingStep = 1.8;
      const blocks = Math.max(1, Math.round(len / copingStep));
      const bw = len / blocks;
      for (let bi = 0; bi < blocks; bi++) {
        const s = (bi + 0.5) * bw;
        const bx = a.x + ux * s + ix * 0.14;
        const bz = a.y + uz * s + iz * 0.14;
        const shade = (bi + i) % 2 === 0 ? "#6d7879" : "#788382";
        pushPainted(
          mossParts,
          new THREE.BoxGeometry(Math.max(0.25, bw - 0.045), 0.11, 0.44)
            .rotateY(rotY)
            .translate(bx, 0.095, bz),
          shade,
        );
      }
      // Mảng rêu bám từng cụm (~65% mỗi 1,7 m dọc kè)
      const step = 1.7;
      for (let s = 0.85; s < len - 0.3; s += step) {
        const k = seed++;
        if (h01(k * 13) >= 0.65) continue;
        const px = a.x + ux * s + ix * (0.34 + h01(k * 17) * 0.2);
        const pz = a.y + uz * s + iz * (0.34 + h01(k * 17) * 0.2);
        const mw = 0.55 + h01(k * 19) * 0.65;
        const md = 0.24 + h01(k * 23) * 0.22;
        pushPainted(
          mossParts,
          new THREE.BoxGeometry(mw, 0.022, md)
            .rotateY(rotY + (h01(k * 29) - 0.5) * 0.25)
            .translate(px, 0.072, pz),
          h01(k * 31) > 0.45 ? "#455c39" : "#516b3f",
        );
      }
    }
  }

  // 2. Dải đèn phản chiếu mặt hồ ban đêm (lakeGlints) mỗi ~18 m quanh bờ Hồ Gươm
  let walked = 0,
    next = 9,
    lampIdx = 1;
  const outline = water.outline;
  for (let i = 1; i < outline.length; i++) {
    const a = outline[i - 1]!,
      b = outline[i]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 0.2) continue;
    const ux = (b.x - a.x) / len,
      uz = (b.y - a.y) / len;
    while (next <= walked + len) {
      const t = (next - walked) / len;
      const sx = a.x + (b.x - a.x) * t,
        sz = a.y + (b.y - a.y) * t;
      let ix = -uz,
        iz = ux;
      if (!inLake(sx + ix * 1.2, sz + iz * 1.2)) {
        ix = -ix;
        iz = -iz;
      }
      const rotY = Math.atan2(ix, iz);
      const id = lampIdx++;
      for (let g = 0; g < 8; g++) {
        const f = g / 8;
        const dist = 1.6 + f * 10.8;
        const jitter = (h01(id * 97 + g * 13) - 0.5) * 0.55;
        const gx = sx + ix * dist + ux * jitter;
        const gz = sz + iz * dist + uz * jitter;
        if (!inLake(gx, gz)) continue;
        const w = (1.15 - f * 0.75) * (0.8 + h01(id * 53 + g * 7) * 0.4);
        const l = 0.24 + h01(id * 61 + g * 11) * 0.18;
        const intensity = 1 - f * 0.82;
        const col = new THREE.Color(1.0 * intensity, 0.56 * intensity, 0.16 * intensity);
        pushPainted(
          glintParts,
          new THREE.PlaneGeometry(w, l)
            .rotateX(-Math.PI / 2)
            .rotateY(rotY)
            .translate(gx, HANOI_SURFACE.water + 0.014, gz),
          `#${col.getHexString()}`,
        );
      }
      next += 18;
    }
    walked += len;
  }

  return { lakeMoss: merge(mossParts), lakeGlints: merge(glintParts) };
}
