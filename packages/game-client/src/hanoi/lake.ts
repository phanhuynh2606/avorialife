import * as THREE from "three/webgpu";
import { cameraPosition, color, cos, dot, float, length, max, mix, mx_noise_float, normalize, oneMinus, positionLocal, positionWorld, pow, sin, smoothstep, time, uniform, uv, vec2, vec3, vertexColor } from "three/tsl";
import { HANOI_MAP, HANOI_SURFACE, lakeBoardwalkHeight, LAKE_BOARDWALK_ENTRY, LAKE_BOARDWALK_PANELS, THE_HUC, TURTLE_TOWER, type HanoiPoint as Point, type HanoiPolygon as Polygon } from "@avoria/game-config";
import { merge, paintGeometry } from "./geo-utils";
import { kit } from "./landmark-kit";

// Cùng hệ số cho GLB, gò đất và bóng nước khi nhìn từ bờ.
export const TOWER_SCALE = 1.7;

export function floweringBranch() {
  const k = kit();
  k.add(new THREE.CylinderGeometry(0.065, 0.17, 3.6, 6).rotateX(1.24).translate(0, 2.55, 1.64), "#583d2a");
  for (let i = 0; i < 5; i++) {
    const x = (i - 2) * 0.56, z = 3.2 - x * x * 0.45;
    k.add(new THREE.IcosahedronGeometry(1).scale(0.78, 0.32, 0.66).translate(x, 3.22, z), i % 2 ? "#749337" : "#466b34");
    for (let j = 0; j < 5; j++) {
      const length = 0.65 + 1.2 * Math.abs(Math.sin(i * 5 + j * 3.7));
      const dx = x + j * 0.13 - 0.26, dz = z + 0.18 + Math.sin(j) * 0.28;
      k.cyl(0.012, 0.005, length, 3, dx, 3.2 - length, dz, "#66752d");
      for (let n = 0; n < 7; n++)
        k.add(new THREE.ConeGeometry(0.063, 0.086, 5, 1, true).rotateZ(Math.sin(n * 4) * 0.64)
          .translate(dx + Math.cos(n * 4) * 0.027, 3.2 - length + n * 0.057, dz), (i + j + n) % 3 ? "#e62932" : "#ff7a46");
    }
  }
  return k.done();
}

export function fountainWaterMaterial() {
  // Mọi tia trong GLB đều chảy từ tâm ra ngoài, kể cả khi đổi hướng ở đỉnh.
  const radius = length(positionLocal.xz);
  const flow = sin(radius.mul(24).sub(time.mul(23)).add(positionLocal.x.mul(3)));
  const foam = smoothstep(-0.65, 0.9, flow);
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  material.colorNode = mix(color("#69b8cf"), color("#e3fbff"), foam);
  material.opacityNode = foam.mul(0.55).add(0.38);
  return material;
}

/** Mặt nước Hồ Gươm TSL: sóng 2 tầng + Fresnel phản chiếu trời ngày/đêm, roughness thấp. */
export function hanoiWaterMaterial() {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.08, metalness: 0.06, transparent: true, opacity: 0.94 });
  // Mặt nước tự tính ánh trời bên dưới, nhận thêm phản chiếu chung nữa là bạc màu.
  m.envNode = vec3(0);
  const nightU = uniform(0);
  const w1 = mx_noise_float(positionWorld.xz.mul(0.45).add(vec3(time.mul(0.28), time.mul(0.18), 0).xy));
  const w2 = mx_noise_float(positionWorld.xz.mul(1.25).sub(vec3(time.mul(0.4), time.mul(0.22), 0).xy));
  const ripple = w1.mul(0.6).add(w2.mul(0.4));
  const viewDir = normalize(cameraPosition.sub(positionWorld));
  // Normal-only waves keep the shoreline and dock at the authored water level.
  const swell = cos(positionWorld.x.mul(1.6).add(positionWorld.z.mul(0.6)).sub(time.mul(1.05))).mul(0.045);
  const cross = cos(positionWorld.z.mul(2.9).sub(positionWorld.x.mul(0.85)).add(time.mul(1.4))).mul(0.026);
  const surfaceNormal = normalize(vec3(swell.sub(cross.mul(0.29)), 1, swell.mul(0.38).add(cross)));
  const fresnel = pow(oneMinus(max(dot(surfaceNormal, viewDir), 0)), 3.2);
  const jade = mix(vec3(0.055, 0.24, 0.155), vec3(0.024, 0.08, 0.085), nightU)
    .mul(float(0.93).add(ripple.mul(0.22)).add(swell.mul(0.28)));
  const skyRef = mix(vec3(0.42, 0.68, 0.92), vec3(0.08, 0.13, 0.22), nightU);
  // Chiếu bóng tháp và nhịp cầu theo hướng nhìn để tránh render lại cả phố vào texture.
  const horizontal = max(length(viewDir.xz), 0.001);
  const ray = viewDir.xz.negate().div(horizontal);
  const slope = viewDir.y.div(horizontal);
  // Cả thành phố nằm trong nhóm bị dời gốc, nên so với toạ độ bản đồ phải dùng vị trí cục bộ.
  const tower = vec2(TURTLE_TOWER.x, TURTLE_TOWER.y).sub(positionLocal.xz);
  const along = dot(tower, ray);
  const elevation = along.mul(slope).add(ripple.mul(0.8)).div(TOWER_SCALE);
  const width = float(3.4).sub(smoothstep(2, 7, elevation).mul(1.9));
  const offset = dot(tower, vec2(ray.y, ray.x.negate())).add(ripple.mul(2.8)).div(TOWER_SCALE);
  const silhouette = oneMinus(smoothstep(width, width.add(0.6), offset.abs()))
    .mul(smoothstep(0, 0.6, elevation)).mul(oneMinus(smoothstep(6.3, 7, elevation)));
  const { island, shore } = THE_HUC;
  const span = vec2(shore.x - island.x, shore.y - island.y);
  const normal = normalize(vec2(span.y, span.x.negate()));
  const start = vec2(island.x, island.y).sub(positionLocal.xz);
  const facing = dot(ray, normal);
  const distance = dot(start, normal).mul(facing).div(max(facing.mul(facing), 0.001));
  const t = dot(ray.mul(distance).sub(start), span).div(dot(span, span));
  const deck = sin(t.mul(Math.PI)).mul(1.2).add(0.24);
  const bridge = oneMinus(smoothstep(0.35, 0.9, distance.mul(slope).sub(deck).add(ripple).abs()))
    .mul(smoothstep(0, 2, distance)).mul(smoothstep(0, 0.04, t)).mul(oneMinus(smoothstep(0.96, 1, t)));
  // Dải tán cây ở góc nhìn sát mặt nước, mép phản chiếu vỡ theo sóng.
  const horizon = smoothstep(0.72, 0.97, fresnel.add(ripple.mul(0.14)));
  const canopy = vec3(0.055, 0.135, 0.062).mul(oneMinus(nightU.mul(0.85)));
  const water = mix(jade, mix(skyRef, canopy, horizon.mul(0.84)), fresnel.mul(0.52));
  const glimmer = ripple.mul(0.56).add(swell.mul(2)).add(0.5).clamp();
  m.colorNode = mix(mix(water, vec3(0.16, 0.12, 0.065), silhouette.mul(glimmer)), vec3(0.45, 0.045, 0.018), bridge.mul(glimmer));
  m.emissiveNode = vec3(1, 0.48, 0.12).mul(silhouette).add(vec3(0.85, 0.055, 0.012).mul(bridge))
    .mul(nightU).mul(glimmer).mul(0.48);
  return { material: m, night: nightU };
}

/** Đá Tháp Rùa: vữa xám loang rêu mốc theo mưa chảy; ban đêm đèn hắt từ chân mỗi tầng lên, mái chìm vào tối. */
export function turtleTowerMaterial() {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.94, side: THREE.DoubleSide });
  const night = uniform(0);
  const p = positionWorld;
  const height = p.y.sub(0.33).div(TOWER_SCALE);
  const blotch = mx_noise_float(p.mul(0.9)).mul(0.5).add(mx_noise_float(p.mul(3.1)).mul(0.3)).add(0.5);
  // Vệt mốc kéo dọc: nhiễu nén theo chiều cao
  const streak = smoothstep(0.05, 0.5, mx_noise_float(p.mul(vec3(2.6, 0.32, 2.6))));
  const foot = oneMinus(smoothstep(0, 1.1, height));
  const stone = mix(vec3(0.36, 0.35, 0.29), vec3(0.6, 0.58, 0.49), blotch.clamp());
  const mould = mix(stone, vec3(0.13, 0.14, 0.11), streak.mul(0.55));
  const aged = mix(mould, vec3(0.17, 0.23, 0.11), foot.mul(blotch).clamp().mul(0.75));
  m.colorNode = aged.mul(vertexColor().rgb.div(0.62).clamp(0.35, 1.25));
  const storey = (base: number, reach: number) => smoothstep(base - 0.15, base + 0.1, height).mul(oneMinus(smoothstep(base, base + reach, height)));
  const wash = storey(0, 2.9).add(storey(2.7, 2)).add(storey(4.5, 1.3).mul(0.7));
  m.emissiveNode = aged.mul(vec3(1, 0.62, 0.28)).mul(wash.mul(0.95).add(0.05)).mul(night)
    // Ban ngày mặt khuất nắng vẫn nhận ánh trời và nước hắt lên
    .add(aged.mul(vec3(0.9, 1, 0.98)).mul(0.2).mul(oneMinus(night)));
  return { material: m, night };
}

/** Dải đèn phản chiếu mặt hồ ban đêm (từ /lab/phocohen): ánh vàng ấm lấp lánh nhẹ theo sóng nước. */
export function hanoiLakeGlintsMaterial() {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  const nightU = uniform(0);
  const shimmer = sin(time.mul(2.4).add(positionWorld.x.mul(1.1)).add(positionWorld.z.mul(0.9))).mul(0.22).add(0.78);
  const edge = length(uv().sub(vec2(0.5)).mul(2));
  const profile = oneMinus(smoothstep(0.14, 1, edge));
  m.colorNode = vertexColor().mul(1.15);
  m.opacityNode = profile.mul(shimmer).mul(nightU).mul(0.52);
  return { material: m, night: nightU };
}

const BOARDWALK_PLANKS = ["#795831", "#886239", "#946c42"].map((color) => new THREE.Color(color));
const BOARDWALK_FRAME = new THREE.Color("#54381e");

function buildBoardwalk() {
  const positions: number[] = [];
  const colors: number[] = [];
  type Vertex = readonly [number, number, number];
  const at = (a: Point, b: Point, ay: number, by: number, t: number): Vertex =>
    [a.x + (b.x - a.x) * t, ay + (by - ay) * t, a.y + (b.y - a.y) * t];
  const lift = ([x, y, z]: Vertex, height: number): Vertex => [x, y + height, z];
  const quad = (a: Vertex, b: Vertex, c: Vertex, d: Vertex, color: THREE.Color) => {
    for (const v of [a, b, c, a, c, d]) {
      positions.push(...v);
      colors.push(color.r, color.g, color.b);
    }
  };
  function timber(a: Vertex, b: Vertex, c: Vertex, d: Vertex, depth: number) {
    const e = lift(a, -depth), f = lift(b, -depth), g = lift(c, -depth), h = lift(d, -depth);
    quad(a, b, c, d, BOARDWALK_FRAME);
    quad(a, e, f, b, BOARDWALK_FRAME);
    quad(b, f, g, c, BOARDWALK_FRAME);
    quad(c, g, h, d, BOARDWALK_FRAME);
    quad(d, h, e, a, BOARDWALK_FRAME);
  }
  function rail(a: Vertex, b: Vertex, cap: boolean) {
    const length = Math.hypot(b[0] - a[0], b[2] - a[2]);
    const nx = (b[2] - a[2]) / length * 0.06;
    const nz = (a[0] - b[0]) / length * 0.06;
    const offset = ([x, y, z]: Vertex, sign: number, rise: number): Vertex => [x + sign * nx, y + rise, z + sign * nz];
    for (const height of [0.48, 0.94]) {
      timber(offset(a, -1, height), offset(b, -1, height), offset(b, 1, height), offset(a, 1, height), 0.09);
    }
    if (cap) {
      const [x, y, z] = a;
      timber([x - 0.075, y + 0.97, z - 0.075], [x - 0.075, y + 0.97, z + 0.075],
        [x + 0.075, y + 0.97, z + 0.075], [x + 0.075, y + 0.97, z - 0.075], 1.82);
    }
  }
  [...LAKE_BOARDWALK_PANELS, ...LAKE_BOARDWALK_ENTRY].forEach(({ edge: [a, b, c, d], heights, outerRail, innerRail, stone }, i) => {
    if (stone) return;
    const y = heights.map((h) => h + 0.014);
    const outer = (t: number) => at(a, b, y[0]!, y[1]!, t);
    const inner = (t: number) => at(d, c, y[3]!, y[2]!, t);
    timber(lift(outer(0), -0.02), lift(outer(1), -0.02), lift(inner(1), -0.02), lift(inner(0), -0.02), 0.15);
    const planks = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / 0.32));
    for (let j = 0; j < planks; j++) {
      const start = (j + 0.018) / planks, end = (j + 0.982) / planks;
      quad(outer(start), outer(end), inner(end), inner(start), BOARDWALK_PLANKS[(i * 5 + j) % 3]!);
    }
    if (outerRail) rail(outer(0), outer(1), i % 2 === 0);
    if (innerRail) rail(inner(1), inner(0), i % 2 === 0);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** Kè đá, ván lối dạo và phản chiếu đèn dọc hồ. */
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
  const pushPainted = (target: THREE.BufferGeometry[], g: THREE.BufferGeometry, color: string, keepUv = false) => {
    const geo = g.index ? g.toNonIndexed() : g;
    if (!keepUv) geo.deleteAttribute("uv");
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
        // At a ramp, the deck replaces the coping rather than cutting through it.
        if (ring === water.outline && water.id === HANOI_MAP.water[0]?.id &&
            [-0.4, 0, 0.4].some((t) => lakeBoardwalkHeight({ x: bx + ux * bw * t, y: bz + uz * bw * t }) !== undefined))
          continue;
        const shade = (bi + i) % 2 === 0 ? "#6d7879" : "#788382";
        if (ring === water.outline) {
          pushPainted(mossParts, new THREE.BoxGeometry(bw - 0.018, 0.075, 0.62)
            .rotateY(rotY).translate(bx - ix * 0.53, 0.075, bz - iz * 0.53),
            (bi + i) % 3 ? "#a45e43" : "#b77959");
        }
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
        const l = 0.38 + h01(id * 61 + g * 11) * 0.25;
        const intensity = 1 - f * 0.82;
        const col = new THREE.Color(1.0 * intensity, 0.56 * intensity, 0.16 * intensity);
        pushPainted(
          glintParts,
          new THREE.PlaneGeometry(w, l)
            .rotateX(-Math.PI / 2)
            .rotateY(rotY)
            .translate(gx, HANOI_SURFACE.water + 0.014, gz),
          `#${col.getHexString()}`,
          true,
        );
      }
      next += 18;
    }
    walked += len;
  }

  if (water.id === HANOI_MAP.water[0]?.id) mossParts.push(buildBoardwalk());
  return { lakeMoss: merge(mossParts), lakeGlints: merge(glintParts) };
}
