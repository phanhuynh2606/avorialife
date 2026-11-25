import { useDispose } from "../hooks/use-dispose";
import { memo, useMemo } from "react";
import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import {
  attribute,
  cameraPosition,
  dot,
  float,
  floor,
  fract,
  max,
  mix,
  mx_noise_float,
  normalWorld,
  normalize,
  oneMinus,
  positionWorld,
  pow,
  sin,
  smoothstep,
  step,
  texture,
  time,
  uniform,
  vec3,
  vertexColor,
} from "three/tsl";
import {
  HANOI_GATES,
  HANOI_SURFACE,
  planHanoiStreets,
  planRoadMarkings,
  streetStrip,
  gateCourt,
  courtPoint,
  COURT_DEPTH,
  hanoiFootHeight,
  isPedestrianPath,
  roadWidth,
  type HanoiMap,
  type HanoiPoint as Point,
  type HanoiPolygon as Polygon,
} from "@avoria/game-config";
import {
  HANOI_SHOP_SIGNS,
  HOUSE_PALETTE,
  OPEN_SHOP,
  frontFrame,
  hasFlatRoof,
  houseHash,
  isOpenShop,
  frontagePaint,
  houseStyle,
  proceduralBuildings,
  isNhaOngLot,
  planHanoiFacade,
  facadeIsExposed,
  isOldQuarterSample,
} from "./hanoi-houses";
import { surfaceTextures, surfaceUV } from "./hanoi-surfaces";
import { CHUNK, ChunkedMesh } from "./ChunkedMesh";
/** Biển hiệu gộp 1 lưới + 1 ảnh atlas (mỗi mẫu 1 dải ngang): cả phố 1 lệnh vẽ, chỉ mặt trước nên không lật chữ. */
function signGeometry(signIndex: number, width: number, x: number, y: number, z: number, rotY: number) {
  const g = new THREE.PlaneGeometry(width, width * 0.22).rotateY(rotY).translate(x, y, z);
  const uv = g.getAttribute("uv");
  const n = HANOI_SHOP_SIGNS.length;
  for (let i = 0; i < uv.count; i++) uv.setY(i, (n - 1 - signIndex + uv.getY(i)) / n);
  return g;
}

function frontageGeometry(map: HanoiMap) {
  const parts: THREE.BufferGeometry[] = [];
  const glass: THREE.BufferGeometry[] = [];
  // ô kính/đèn sáng về đêm (vật liệu phát sáng riêng, cường độ theo độ tối)
  const lit: THREE.BufferGeometry[] = [];
  const signs: THREE.BufferGeometry[] = [];
  // cạnh "id:edge" đã dựng mặt tiền chi tiết: shader cửa sổ bỏ qua để không vẽ chồng
  const faced = new Set<string>();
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
  for (const h of map.buildings) {
    const { id, outline, hidden3d, glb, minHeight, front, back } = h;
    if (hidden3d || glb || minHeight || back || isNhaOngLot(h)) continue;
    // nhà ống sinh theo mặt phố: biết sẵn cạnh nhìn ra phố, dựng chi tiết đủ
    if (front !== undefined) {
      streetFrontages.push([id, front, true]);
      continue;
    }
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
      if (
        !isCloseGate &&
        !closeSet.has(`${id}:${edge}`) &&
        nearRoad(mx, mz, nx, nz)
      ) {
        closeSet.add(`${id}:${edge}`);
        streetFrontages.push([
          id,
          edge,
          HANOI_GATES.some((g) => Math.hypot(g.x - mx, g.y - mz) < 65) ||
            Math.hypot(mx + 51, mz - 111) < 65 ||
            Math.hypot(mx - 44, mz - 5) < 45,
        ]);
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
    if (!house || !a || !b || !facadeIsExposed(house, edge, map.buildings))
      continue;
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (length < 2.3) continue;
    faced.add(`${id}:${edge}`);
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
      slot: "solid" | "glass" | "lit" = "solid",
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
      (slot === "glass" ? glass : slot === "lit" ? lit : parts).push(geometry);
    };
    const { kind, frames, trim, height, roof } = houseStyle(house);
    const width = length - 0.42;
    const {
      bays,
      bayWidth,
      floors: stories,
      floorHeight,
    } = planHanoiFacade(height, width, kind);
    const balconyClear = facadeIsExposed(house, edge, map.buildings, 0.72);
    const commercial = kind === "shophouse" || kind === "modern";
    const open = house.front === edge && isOpenShop(house);
    if (open) {
      // Tầng trệt mở: nhìn vào thấy tường hậu sáng ấm, quầy, kệ hàng, đèn tuýp; ngoài có 2 trụ, cửa cuốn kéo nửa, mái bạt sọc
      const R = OPEN_SHOP.recess,
        G = OPEN_SHOP.groundHeight;
      const warm = ["#f3dfb4", "#efe3c8", "#e9d2a6"][Math.floor(houseHash(house, 4) * 3)]!;
      add(0, G / 2, -R + 0.06, width, G - 0.1, 0.06, warm, "lit");
      add(0, 0.02, -R / 2, width, 0.04, R, "#b9a58c");
      add(0, 0.55, -R + 0.9, width * 0.6, 1.1, 0.55, "#7b5a3c");
      add(0, 1.12, -R + 0.9, width * 0.62, 0.05, 0.6, "#d8d2c4");
      for (const sx of [-1, 1]) add(sx * (width / 2 - 0.55), 1.1, -R + 0.32, 0.9, 2.0, 0.4, "#8c7a64");
      for (let lv = 0; lv < 3; lv++)
        for (const sx of [-1, 1])
          add(sx * (width / 2 - 0.55), 0.55 + lv * 0.6, -R + 0.55, 0.8, 0.22, 0.15, HOUSE_PALETTE.sign[(house.id + lv + sx + 2) % 6]!);
      add(0, G - 0.12, -R / 2, width * 0.5, 0.05, 0.09, "#fff6da", "lit");
      for (const sx of [-1, 1]) add(sx * (width / 2 - 0.14), G / 2, -0.05, 0.28, G, 0.3, trim);
      add(0, G - 0.45, 0.02, width - 0.56, 0.7, 0.06, "#7d8487");
      add(0, G - 0.06, 0.12, width - 0.4, 0.22, 0.32, "#6b7173");
      const stripe = ["#2f6fb0", "#c0392b", "#1e8e5a"][Math.floor(houseHash(house, 5) * 3)]!;
      const n = Math.max(4, Math.round(width / 0.5));
      for (let i = 0; i < n; i++)
        add(-width / 2 + (i + 0.5) * (width / n), G + 0.05, 0.6, width / n - 0.01, 0.04, 1.2, i % 2 ? "#f4f1ea" : stripe);
    }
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
      // ~65% nhịp nhà buôn mở cửa: lòng tiệm sáng ấm, cửa cuốn kéo lên còn 0,5 m, kệ hàng + quầy nhô ra hè
      const shopOpen = commercial && !open && houseHash(house, 60 + bay) < 0.65;
      if (!open) {
        add(x, 1.2, 0.04, door + 0.16, 2.4, 0.08, trim);
        if (shopOpen) {
          add(x, 1.05, 0.085, door, 2.1, 0.04, ["#f3dfb4", "#efe3c8", "#e9d2a6"][(id + bay) % 3]!, "lit");
          add(x, 2.15, 0.11, door, 0.5, 0.06, "#7d8487");
          for (let lv = 0; lv < 3; lv++)
            for (const hand of [-1, 1])
              add(x + hand * door * 0.3, 0.45 + lv * 0.55, 0.16, door * 0.34, 0.2, 0.12, HOUSE_PALETTE.sign[(id + bay + lv + hand + 2) % 6]!);
          add(x, 0.45, 0.45, door * 0.5, 0.9, 0.5, "#7b5a3c");
          add(x, 0.92, 0.45, door * 0.52, 0.05, 0.54, "#d8d2c4");
        } else add(x, 1.15, 0.085, door, 2.3, 0.04, commercial ? "#69746f" : frames);
      }
      if (detailed && balconyClear && !commercial) {
        add(
          x,
          2.57,
          0.32,
          Math.min(bayWidth - 0.15, door + 0.9),
          0.12,
          0.66,
          roof,
        );
        for (const hand of [-1, 1])
          add(
            x + hand * (door / 2 + 0.16),
            2.34,
            0.24,
            0.065,
            0.42,
            0.08,
            frames,
          );
      }
      if (commercial && !open) {
        const awningColors = ["#3c7a4c", "#b54c32", "#2f5f8a", "#c27430"] as const;
        const awning = awningColors[(id + bay) % awningColors.length]!;
        add(
          x,
          2.58,
          0.14,
          door + 0.34,
          0.34,
          0.24,
          kind === "modern" ? "#606969" : roof,
        );
        if (shopOpen) {
          // bạt sọc 2 màu như ảnh tham khảo street-target.png
          const n = Math.max(3, Math.round((door + 0.42) / 0.45));
          const sw = (door + 0.42) / n;
          for (let k = 0; k < n; k++)
            add(x - (door + 0.42) / 2 + sw * (k + 0.5), 2.38, 0.36, sw, 0.08, 0.64, k % 2 ? "#f4f1ea" : awning);
        } else add(x, 2.38, 0.36, door + 0.42, 0.08, 0.64, awning);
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
      // biển hiệu trên cửa: nhà buôn mỗi 2 nhịp 1 biển; dãy phố cổ đã có biển tên tiệm ở HanoiSigns

      if (commercial && bay % 2 === 0 && !isOldQuarterSample(house)) {
        const inset = 0.22;
        const signW = Math.min(2.6, Math.max(1.4, bayWidth * 0.8));
        signs.push(
          signGeometry(
            Math.floor(houseHash(house, 40 + bay) * HANOI_SHOP_SIGNS.length),
            signW,
            (a.x + b.x) / 2 + dx * x + dz * side * inset,
            2.86,
            (a.y + b.y) / 2 + dz * x - dx * side * inset,
            Math.atan2(dz * side, -dx * side),
          ),
        );
      }
      for (let floor = 1; floor < stories; floor++) {
        const base = floor * floorHeight;
        add(x, base, 0.075, bayWidth - 0.03, 0.09, 0.15, trim);
        const opening = bayWidth * (kind === "modern" ? 0.76 : 0.48);
        add(x, base + 0.94, 0.06, opening + 0.15, 1.58, 0.12, trim);
        add(
          x,
          base + 0.94,
          0.135,
          opening,
          1.42,
          0.045,
          kind === "modern" ? "#78939b" : "#526b6e",
          // ~45% cửa sổ có người ở bật đèn khi tối (cố định theo nhà/tầng/nhịp)
          houseHash(house, 100 + floor * 7 + bay) < 0.45 ? "lit" : "glass",
        );
        if (houseHash(house, 100 + floor * 7 + bay) < 0.45) {
          // rèm vải kéo lệch trước kính sáng: ô sáng không còn là mảng kem phẳng, mỗi ô một kiểu
          const r = houseHash(house, 300 + floor * 7 + bay);
          const cw = opening * (0.3 + r * 0.35);
          const curtain = ["#b8483a", "#3f6a8a", "#d9c58f", "#6d8a4e", "#8a5a7a"][Math.floor(r * 5)]!;
          add(x + (r < 0.5 ? -1 : 1) * (opening - cw) / 2, base + 0.94, 0.16, cw, 1.4, 0.02, curtain);
          if (r > 0.6) add(x, base + 1.55, 0.16, opening, 0.2, 0.02, curtain); // diềm rèm trên
        }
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
          if (detailed)
            for (const hand of [-1, 1])
              for (let slat = 0; slat < 5; slat++)
                add(
                  x + hand * opening * 0.43,
                  base + 0.46 + slat * 0.23,
                  0.214,
                  opening * 0.23,
                  0.025,
                  0.035,
                  trim,
                );
        } else {
          add(x, base + 0.94, 0.17, 0.055, 1.43, 0.04, trim);
          add(x, base + 1.29, 0.17, opening, 0.045, 0.04, trim);
        }
        add(x, base + 0.16, 0.16, opening + 0.23, 0.09, 0.32, trim);
        add(x, base + 1.79, 0.095, opening + 0.26, 0.09, 0.22, trim);
        if (
          balconyClear &&
          ((kind === "stucco" && floor === 1 && bay % 4 !== 3) ||
            (kind === "shophouse" && (bay + floor) % 4 !== 1))
        ) {
          const balconyWidth = bayWidth * 0.78;
          add(x, base + 0.15, 0.3, balconyWidth, 0.13, 0.61, trim);
          // cây rủ từ ban công (~40%): mảng lá xanh buông qua lan can
          if (houseHash(house, 50 + floor * 3 + bay) < 0.4)
            for (const hand of [-0.3, 0.25])
              add(x + hand * balconyWidth, base - 0.25 + hand * 0.4, 0.62, balconyWidth * 0.28, 0.9, 0.08, hand < 0 ? "#4f8a3a" : "#3f7a35");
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
          // chuồng cọp sắt hộp bao quanh ban công (≈35% số tầng có ban công)
          // cả dãy thường cũng có chuồng cọp; xa tuyến mẫu thì thưa nan (5 thay 9) cho nhẹ
          if (houseHash(house, 10 + floor * 3 + bay) < 0.35) {
            const bw = bayWidth * 0.82;
            const bars = detailed ? 8 : 4;
            for (let k = 0; k <= bars; k++) add(x - bw / 2 + (k * bw) / bars, base + 1.1, 0.62, 0.03, 1.9, 0.03, "#3b3f41");
            for (const hy of [0.3, 1.1, 2.0]) add(x, base + hy, 0.62, bw, 0.035, 0.035, "#3b3f41");
            add(x, base + 2.05, 0.35, bw, 0.03, 0.6, "#3b3f41");
          }
        } else if (kind === "modern") {
          add(x, base + 0.12, 0.11, bayWidth - 0.035, 0.14, 0.25, trim);
        } else if (detailed && houseHash(house, 30 + floor * 5 + bay) < 0.5) {
          // cục nóng máy lạnh treo cạnh cửa sổ ở tầng không có ban công
          add(x + bayWidth * 0.32, base + 0.45, 0.2, 0.75, 0.5, 0.32, "#d9dcd8");
          add(x + bayWidth * 0.32, base + 0.45, 0.37, 0.4, 0.4, 0.02, "#7d8285");
        }
      }
    }
    if (kind === "brick") add(0, height - 0.05, 0.19, width, 0.16, 0.42, roof);
    if (house.front === edge && commercial && stories >= 3 && houseHash(house, 6) < 0.45) {
      // biển vẫy: tấm đứng nhô 0,9 m ra phố ở tầng 2, nhìn dọc phố thấy cả dãy biển
      const col = HOUSE_PALETTE.sign[Math.floor(houseHash(house, 7) * 6)]!;
      const sx = width / 2 - 0.35;
      add(sx, floorHeight + 1.6, 0.6, 0.08, 1.7, 0.9, col);
      add(sx, floorHeight + 1.6, 0.6, 0.1, 1.45, 0.06, "#f4f1ea");
      add(sx, floorHeight + 2.5, 0.3, 0.06, 0.06, 0.6, "#3b3f41");
    }
  }
  return { solid: merge(parts), glass: merge(glass), lit: merge(lit), signs: merge(signs), faced };
}

/**
 * Mỗi tam giác tường đứng nhận (u dọc cạnh, độ dài cạnh, đỉnh nhà) để shader vẽ cửa sổ căn giữa cạnh;
 * mái, đáy và cạnh đã có mặt tiền chi tiết nhận 0 (không vẽ).
 */
function facadeAttribute(shape: THREE.BufferGeometry, poly: Polygon, top: number, faced: ReadonlySet<string>, covered: (e: number) => boolean) {
  const pos = shape.getAttribute("position"),
    nor = shape.getAttribute("normal");
  const out = new Float32Array(pos.count * 3);
  const ring = poly.outline;
  for (let t = 0; t + 2 < pos.count; t += 3) {
    if (Math.abs(nor.getY(t)) > 0.5) continue;
    const cx = (pos.getX(t) + pos.getX(t + 1) + pos.getX(t + 2)) / 3,
      cz = (pos.getZ(t) + pos.getZ(t + 1) + pos.getZ(t + 2)) / 3;
    for (let e = 0; e + 1 < ring.length; e++) {
      const a = ring[e]!,
        b = ring[e + 1]!;
      const L = Math.hypot(b.x - a.x, b.y - a.y);
      if (L < 0.01) continue;
      const ux = (b.x - a.x) / L,
        uy = (b.y - a.y) / L;
      if (Math.abs((cx - a.x) * uy - (cz - a.y) * ux) > 0.05) continue;
      const along = (cx - a.x) * ux + (cz - a.y) * uy;
      if (along < -0.05 || along > L + 0.05) continue;
      if (faced.has(`${poly.id}:${e}`) || covered(e)) break;
      for (let k = t; k < t + 3; k++)
        out.set([(pos.getX(k) - a.x) * ux + (pos.getZ(k) - a.y) * uy, L, top], k * 3);
      break;
    }
  }
  return new THREE.BufferAttribute(out, 3);
}

/** Tường nhà + cửa sổ vẽ bằng shader trên mọi mặt tường trơn (0 tam giác thêm); ô sáng về đêm theo `glow`. */
function buildingMaterial(maps: ReturnType<typeof surfaceTextures>) {
  const m = new THREE.MeshStandardNodeMaterial({ ...maps, roughness: 0.95 });
  const glow = uniform(0);
  const f = attribute<"vec3">("facade", "vec3");
  const L = f.y,
    top = f.z;
  const n = max(floor(L.div(WINDOW.bay)), 1);
  const cu = f.x.div(L.div(n));
  const fu = fract(cu);
  const yRow = positionWorld.y.sub(0.3).div(WINDOW.floor);
  const row = floor(yRow),
    fv = fract(yRow);
  // hàng cửa phải nằm trọn dưới đỉnh tường (nhà 1 tầng vẫn có cửa sổ trệt)
  const ok = step(0, row)
    .mul(step(row.add(1).mul(WINDOW.floor).add(0.3), top.sub(0.4)))
    .mul(step(2.5, L));
  const rect = (x0: number, x1: number, y0: number, y1: number) =>
    step(x0, fu).mul(step(fu, x1)).mul(step(y0, fv)).mul(step(fv, y1));
  // ô cửa xa > 70 m mờ dần về tường trơn: khung/bậu chỉ vài pixel sẽ răng cưa và nháy khi camera chạy
  const near = float(1).sub(smoothstep(WINDOW.fadeFrom, WINDOW.fadeTo, positionWorld.distance(cameraPosition)));
  const glass = rect(0.3, 0.7, 0.24, 0.68).mul(ok).mul(near);
  const frame = rect(0.27, 0.73, 0.2, 0.72).mul(ok).mul(near);
  const sill = rect(0.25, 0.75, 0.17, 0.2).mul(ok).mul(near);
  // băm chỉ từ số nguyên (L, top là varying nội suy, lệch vài ulp mỗi pixel → ô sáng/tối lấm tấm và nháy khi camera chạy)
  const seed = floor(cu).mul(12.9898).add(row.mul(78.233)).add(floor(L.add(0.5)).mul(3.17)).add(floor(top.add(0.5)).mul(1.7));
  const hash = fract(sin(seed.mod(628.3)).mul(43758.5453));
  const lit = step(hash, 0.42).mul(glass);
  const wall = texture(maps.map).rgb.mul(vertexColor());
  // Ẩm/rêu nhẹ chân tường (0..0.95 m) + mảng cũ theo vị trí thế giới để dãy phố hết bị trắng phẳng
  const damp = oneMinus(smoothstep(0.15, 0.95, positionWorld.y)).mul(0.18);
  let color = mix(wall, wall.mul(vec3(0.72, 0.76, 0.62)), damp);
  color = mix(color, color.mul(1.16), sill);
  color = mix(color, vec3(0.9, 0.88, 0.82), frame.sub(glass).max(0));
  color = mix(color, mix(vec3(0.2, 0.26, 0.3), vec3(0.95, 0.82, 0.58), lit.mul(glow)), glass);
  m.colorNode = color;
  m.roughnessNode = mix(float(0.94), float(0.28), glass);
  // Shop-spill vàng ấm tầng trệt ban đêm (0.4..4.6 m, loang theo noise, +0 PointLight)
  const spillBand = oneMinus(smoothstep(0.4, 4.6, positionWorld.y));
  const spillPools = smoothstep(-0.3, 0.55, mx_noise_float(positionWorld.mul(0.18))).mul(0.8).add(0.2);
  const shopSpill = color.mul(vec3(1.0, 0.62, 0.22)).mul(spillBand).mul(spillPools).mul(glow).mul(0.42);
  m.emissiveNode = vec3(1, 0.78, 0.45).mul(lit).mul(glow).mul(0.95).add(shopSpill);
  return { material: m, glow };
}

/** Mặt nước Hồ Gươm TSL: sóng 2 tầng + Fresnel phản chiếu trời ngày/đêm, roughness thấp. */
function hanoiWaterMaterial() {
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
function hanoiLakeGlintsMaterial() {
  const m = new THREE.MeshStandardNodeMaterial({ transparent: true, opacity: 0.66, depthWrite: false, roughness: 1 });
  const nightU = uniform(0);
  const shimmer = sin(time.mul(2.4).add(positionWorld.x.mul(1.1)).add(positionWorld.z.mul(0.9))).mul(0.22).add(0.78);
  m.colorNode = vertexColor();
  m.emissiveNode = vertexColor().mul(float(2.2).mul(nightU).mul(shimmer));
  return { material: m, night: nightU };
}

/** Vạch rêu/ẩm dọc mép kè đá Hồ Gươm + dải đèn phản chiếu mặt hồ ban đêm (`lakeGlints`). */
function buildLakeShoreDetails(water: Polygon | undefined) {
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
const WINDOW = { bay: 3.2, floor: 3.3, fadeFrom: 70, fadeTo: 110 } as const;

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

function paintGeometry(geometry: THREE.BufferGeometry, color: string) {
  const tint = new THREE.Color(color);
  const count = geometry.getAttribute("position").count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) tint.toArray(colors, i * 3);
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geometry;
}

function buildRoof(house: Polygon, height: number, kind: string, roof: string) {
  if (
    (kind !== "stucco" && kind !== "brick" && kind !== "shophouse") ||
    height > 14 ||
    house.minHeight
  )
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
  const geom = new THREE.CylinderGeometry(
    0.12,
    1,
    rise,
    4,
    1,
    false,
    Math.PI / 4,
  )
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

/**
 * Dải bóng tiếp xúc chân tường: băng rộng 1,4 m chạy quanh chân mỗi nhà, đen đậm sát tường (alpha 0,38) nhạt dần ra ngoài.
 * Gắn nhà xuống mặt đất như AO mà không cần SSAO.
 */
const CONTACT = { width: 1.4, alpha: 0.38, lift: 0.012 } as const;
function wallContactGeometry(houses: readonly Polygon[]) {
  const pos: number[] = [];
  const col: number[] = [];
  for (const h of houses) {
    if (h.minHeight) continue;
    const ring = h.outline;
    const area = ring.slice(1).reduce((a, p, i) => a + ring[i]!.x * p.y - p.x * ring[i]!.y, 0);
    const side = area > 0 ? 1 : -1;
    for (let i = 1; i < ring.length; i++) {
      const a = ring[i - 1]!,
        b = ring[i]!;
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len < 0.5) continue;
      // pháp tuyến ra ngoài nhà theo chiều vòng
      const nx = (side * (b.y - a.y)) / len,
        ny = (-side * (b.x - a.x)) / len;
      const W = CONTACT.width;
      const quad = [
        [a.x, a.y, CONTACT.alpha],
        [b.x, b.y, CONTACT.alpha],
        [b.x + nx * W, b.y + ny * W, 0],
        [a.x + nx * W, a.y + ny * W, 0],
      ] as const;
      for (const k of [0, 1, 2, 0, 2, 3]) {
        const [x, z, al] = quad[k]!;
        pos.push(x, hanoiFootHeight({ x, y: z }) + CONTACT.lift, z);
        col.push(0, 0, 0, al);
      }
    }
  }
  if (!pos.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 4));
  return g;
}

/** Nhựa đường + mảng vá lớn ~20 m (đậm/nhạt theo nhiễu thế giới) để mặt đường không lộ ô texture 4 m lặp lại. */
function asphaltMaterial(maps: ReturnType<typeof surfaceTextures>) {
  const m = new THREE.MeshStandardNodeMaterial({ ...maps, roughness: 0.96, side: THREE.DoubleSide });
  const P = positionWorld.xz;
  const wear = mx_noise_float(P.mul(0.05)).mul(0.5).add(0.5);
  // mảng vá: vùng nhiễu tần thấp vượt ngưỡng thì sẫm hơn, mép sắc như nhựa mới trám
  const patch = smoothstep(0.42, 0.46, mx_noise_float(P.mul(0.035).add(17.3)));
  const shade = mix(float(0.86), float(1.08), wear).mul(mix(float(1), float(0.78), patch));
  m.colorNode = texture(maps.map).rgb.mul(shade);
  return m;
}

const GUTTER = { width: 0.8, alpha: 0.3, lift: 0.006 } as const;
/** Vệt bẩn rãnh thoát nước sát bó vỉa: dải đen mờ dần vào lòng đường, chừa trống quanh giao lộ. */
function gutterGeometry(roads: HanoiMap["roads"]) {
  const vehicle = roads.filter((r) => !isPedestrianPath(r.kind) && r.line.length > 1);
  const key = (p: Point) => `${Math.round(p.x)}:${Math.round(p.y)}`;
  const reach = new Map<string, { n: number; w: number }>();
  for (const r of vehicle)
    for (const p of r.line) {
      const j = reach.get(key(p)) ?? { n: 0, w: 0 };
      reach.set(key(p), { n: j.n + 1, w: Math.max(j.w, roadWidth(r.kind)) });
    }
  // điểm gãy thường thuộc 1 đường; từ 2 đường trở lên là giao lộ -> lùi khỏi lòng ngã tư
  const clear = (p: Point) => {
    const j = reach.get(key(p))!;
    return j.n > 1 ? j.w / 2 + 1.5 : 0;
  };
  const pos: number[] = [],
    col: number[] = [];
  const y = HANOI_SURFACE.road + GUTTER.lift;
  for (const r of vehicle) {
    const half = roadWidth(r.kind) / 2;
    for (let i = 1; i < r.line.length; i++) {
      const a = r.line[i - 1]!,
        b = r.line[i]!;
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const s0 = clear(a),
        s1 = len - clear(b);
      if (s1 - s0 < 0.5) continue;
      const ux = (b.x - a.x) / len,
        uy = (b.y - a.y) / len;
      for (const side of [-1, 1]) {
        const at = (s: number, off: number) => [a.x + ux * s - uy * off * side, a.y + uy * s + ux * off * side] as const;
        const quad = [
          [...at(s0, half), GUTTER.alpha],
          [...at(s1, half), GUTTER.alpha],
          [...at(s1, half - GUTTER.width), 0],
          [...at(s0, half - GUTTER.width), 0],
        ] as const;
        for (const k of [0, 1, 2, 0, 2, 3]) {
          const [x, z, al] = quad[k]!;
          pos.push(x, y, z);
          col.push(0.05, 0.04, 0.03, al);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 4));
  return g;
}

/** Sân thượng mái bằng: lan can bao, + bồn nước inox / mái tôn che sân phơi / giàn hoa giấy (băm theo căn). */
function rooftop(house: Polygon, height: number, wall: string) {
  const out: THREE.BufferGeometry[] = [];
  const f = frontFrame(house);
  const depthEdge = house.outline[(house.front ?? 0) + 2]!;
  const depth = Math.hypot(depthEdge.x - f.b.x, depthEdge.y - f.b.y);
  const yaw = Math.atan2(f.nx, f.ny);
  // tâm mái + khung cục bộ: x dọc mặt tiền, z hướng ra phố
  const cx = (f.a.x + f.b.x) / 2 - f.nx * depth * 0.5,
    cz = (f.a.y + f.b.y) / 2 - f.ny * depth * 0.5;
  const m = new THREE.Matrix4().makeRotationY(yaw).setPosition(cx, height, cz);
  const put = (g: THREE.BufferGeometry, color: string) =>
    out.push(paintGeometry((g.index ? g.toNonIndexed() : g).applyMatrix4(m), color));
  const W = f.len,
    D = depth;
  const parapet = new THREE.Color(wall).multiplyScalar(0.92).getStyle();
  for (const [x, z, w, d] of [
    [0, D / 2 - 0.08, W, 0.16],
    [0, -D / 2 + 0.08, W, 0.16],
    [-W / 2 + 0.08, 0, 0.16, D],
    [W / 2 - 0.08, 0, 0.16, D],
  ] as const)
    put(new THREE.BoxGeometry(w, 0.9, d).translate(x, 0.45, z), parapet);
  const r = houseHash(house, 3);
  if (r < 0.45) {
    // bồn nước inox nằm ngang trên chân đế
    put(new THREE.BoxGeometry(1.2, 0.5, 0.9).translate(-W / 4, 0.25, -D / 4), "#8d8a82");
    put(new THREE.CylinderGeometry(0.42, 0.42, 1.5, 14).rotateZ(Math.PI / 2).translate(-W / 4, 0.95, -D / 4), "#d5dadf");
  }
  if (r > 0.35 && r < 0.75) {
    // mái tôn nghiêng che sân phơi trên 4 cột sắt
    for (const [x, z] of [[-W / 2 + 0.4, -D / 2 + 0.4], [W / 2 - 0.4, -D / 2 + 0.4], [-W / 2 + 0.4, -D / 2 + 4], [W / 2 - 0.4, -D / 2 + 4]] as const)
      put(new THREE.BoxGeometry(0.08, 2.4, 0.08).translate(x, 1.2, z), "#555a5e");
    put(new THREE.BoxGeometry(W - 0.4, 0.06, 4.2).rotateX(0.12).translate(0, 2.45, -D / 2 + 2.2), "#8f9aa0");
  }
  if (r > 0.55) {
    // quán cà phê sân thượng: 2 dù đỏ trên cột
    for (const x of [-W / 4, W / 4]) {
      put(new THREE.CylinderGeometry(0.03, 0.03, 2.2, 5).translate(x, 1.1, D / 4), "#d9d6cf");
      put(new THREE.ConeGeometry(1.2, 0.45, 8).translate(x, 2.25, D / 4), "#a3262a");
    }
  }
  if (r > 0.7) {
    // giàn hoa giấy + chậu cây sát lan can mặt tiền
    for (let i = 0; i < 4; i++) {
      const x = -W / 2 + 0.6 + (i * (W - 1.2)) / 3;
      put(new THREE.BoxGeometry(0.4, 0.35, 0.4).translate(x, 0.18, D / 2 - 0.5), "#a86647");
      put(new THREE.IcosahedronGeometry(0.42, 0).scale(1, 0.8, 1).translate(x, 0.75, D / 2 - 0.5), i % 2 ? "#c2327a" : "#4f8a3a");
    }
  }
  return out;
}

/** Sân thượng khối OSM lớn: tum cầu thang, bồn nước inox, giàn tôn — phá mặt mái phẳng nhìn từ trên cao. */
function roofClutter(house: Polygon, height: number, wall: string) {
  const ring = house.outline.slice(0, -1);
  if (ring.length < 3) return [];
  const xs = ring.map((p) => p.x),
    zs = ring.map((p) => p.y);
  const w = Math.max(...xs) - Math.min(...xs),
    d = Math.max(...zs) - Math.min(...zs);
  if (w * d < 40) return [];
  const out: THREE.BufferGeometry[] = [];
  // khối gộp chung lưới nhà (không chỉ mục) nên đổi sang non-indexed trước khi tô màu
  const put = (g: THREE.BufferGeometry, color: string) => out.push(paintGeometry(g.toNonIndexed(), color));
  const inside = (x: number, z: number) => {
    let hit = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++)
      if (ring[i]!.y > z !== ring[j]!.y > z && x < ((ring[j]!.x - ring[i]!.x) * (z - ring[i]!.y)) / (ring[j]!.y - ring[i]!.y) + ring[i]!.x)
        hit = !hit;
    return hit;
  };
  // rải 1 cụm mỗi ~120 m² ở điểm băm nằm trong đa giác (cách mép ≥1,5 m)
  const n = Math.min(6, Math.max(1, Math.round((w * d) / 120)));
  for (let i = 0, tries = 0; i < n && tries < n * 6; tries++) {
    const x = Math.min(...xs) + 1.5 + houseHash(house, 70 + tries) * Math.max(0.1, w - 3);
    const z = Math.min(...zs) + 1.5 + houseHash(house, 90 + tries) * Math.max(0.1, d - 3);
    if (![[0, 0], [1.5, 1.5], [-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5]].every(([ox, oz]) => inside(x + ox!, z + oz!))) continue;
    i++;
    const r = houseHash(house, 110 + i);
    if (r < 0.4) put(new THREE.BoxGeometry(2.4, 2.3, 2.2).translate(x, height + 1.15, z), wall);
    else if (r < 0.75) {
      put(new THREE.BoxGeometry(1.2, 0.5, 0.9).translate(x, height + 0.25, z), "#8d8a82");
      put(new THREE.CylinderGeometry(0.42, 0.42, 1.5, 10).rotateZ(Math.PI / 2).translate(x, height + 0.95, z), "#d5dadf");
    } else put(new THREE.BoxGeometry(3.2, 0.06, 2.6).rotateX(0.1).translate(x, height + 2.2, z), "#8f9aa0");
  }
  return out;
}

export function buildHanoiMeshes(map: HanoiMap) {
  const buildings: THREE.BufferGeometry[] = [];
  const visibleBuildings = proceduralBuildings(map.buildings);
  const facades = frontageGeometry({ ...map, buildings: visibleBuildings });
  // khối đùn + tô màu: mái/đáy theo màu mái, tường tối dần sát đất (AO giả 28%) để nhà "đứng" xuống mặt đường
  // Tường bị khối OSM khác đè trùng (2 đa giác chung cạnh) không vẽ cửa sổ: 2 mặt trùng z-fight,
  // mỗi mặt một kiểu ô sáng/tối → lấm tấm và nháy khi camera chạy
  const boxes = visibleBuildings.map((h) => {
    const xs = h.outline.map((p) => p.x),
      ys = h.outline.map((p) => p.y);
    return { h, x0: Math.min(...xs) - 1, x1: Math.max(...xs) + 1, y0: Math.min(...ys) - 1, y1: Math.max(...ys) + 1 };
  });
  const coveredCache = new Map<string, boolean>();
  const covered = (poly: Polygon, e: number) => {
    const k = `${poly.id}:${e}`;
    let v = coveredCache.get(k);
    if (v === undefined) {
      const a = poly.outline[e]!,
        b = poly.outline[e + 1]!;
      const near = boxes
        .filter((o) => o.x1 >= Math.min(a.x, b.x) && o.x0 <= Math.max(a.x, b.x) && o.y1 >= Math.min(a.y, b.y) && o.y0 <= Math.max(a.y, b.y))
        .map((o) => o.h);
      v = !facadeIsExposed(poly, e, near);
      coveredCache.set(k, v);
    }
    return v;
  };
  const block = (poly: Polygon, from: number, to: number, wall: string, roof: string, wallTop = to) => {
    const shape = new THREE.ExtrudeGeometry(polygon(poly), { depth: Math.max(0.2, to - from), bevelEnabled: false })
      .rotateX(-Math.PI / 2)
      .translate(0, from, 0);
    const normal = shape.getAttribute("normal"),
      position = shape.getAttribute("position");
    const colors = new Float32Array(normal.count * 3);
    const side = new THREE.Color(wall),
      top = new THREE.Color(roof),
      c = new THREE.Color();
    for (let i = 0; i < normal.count; i++) {
      if (Math.abs(normal.getY(i)) > 0.5) c.copy(top);
      else c.copy(side).multiplyScalar(0.72 + 0.28 * Math.min(1, Math.max(0, position.getY(i) / 1.4)));
      c.toArray(colors, i * 3);
    }
    shape.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    shape.setAttribute("facade", facadeAttribute(shape, poly, wallTop, facades.faced, (e) => covered(poly, e)));
    buildings.push(shape);
  };
  for (const house of visibleBuildings) {
    const { height, wall, roof, kind } = houseStyle(house);
    const minHeight = house.minHeight ?? 0;
    const base = minHeight || -0.12;
    const flat = hasFlatRoof(house);
    const pitched = flat ? null : buildRoof(house, height, kind, roof);
    // khối không lợp được mái ngói: sân thượng bê tông xám (không còn mảng đỏ trơn rộng hàng trăm m²) + tum/bồn nước
    const top = flat || pitched ? roof : ["#9d9a92", "#a9a59b", "#8f8d87"][Math.floor(houseHash(house, 8) * 3)]!;
    if (isOpenShop(house)) {
      // tầng trệt lùi vào OPEN_SHOP.recess m, phần trên nguyên khối đè lên làm trần hiên
      const f = frontFrame(house);
      const k = house.front!;
      const outline = house.outline.map((p, i) =>
        i === k || i === k + 1 || (k === 0 && i === house.outline.length - 1)
          ? { x: p.x - f.nx * OPEN_SHOP.recess, y: p.y - f.ny * OPEN_SHOP.recess }
          : p,
      );
      block({ ...house, outline }, base, OPEN_SHOP.groundHeight, wall, top, height);
      block(house, OPEN_SHOP.groundHeight, height, wall, top);
    } else block(house, base, height, wall, top);
    if (flat) buildings.push(...rooftop(house, height, wall));
    else if (pitched) buildings.push(pitched);
    else if (!minHeight) buildings.push(...roofClutter(house, height, wall));
  }
  const ramps = HANOI_GATES.map((g) =>
    streetStrip(courtPoint(g, 0, COURT_DEPTH / 2), g.entrance, 4.2),
  );
  const streets = planHanoiStreets(map.roads, ramps);
  const flatMesh = (rings: Point[][], height: number) => {
    const vertices: number[] = [];
    for (const ring of rings)
      for (let i = 1; i + 1 < ring.length; i++) {
        for (const p of [ring[0]!, ring[i + 1]!, ring[i]!])
          vertices.push(p.x, height, p.y);
      }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(vertices, 3),
    );
    geometry.computeVertexNormals();
    surfaceUV(geometry);
    return geometry;
  };
  const roadMesh = flatMesh(streets.roads, HANOI_SURFACE.road);
  // vạch sơn nổi 4 mm trên mặt nhựa: đủ tránh z-fighting, dưới mép vỉa hè
  const marks = planRoadMarkings(map.roads);
  const markingMesh = flatMesh([...marks.dashes, ...marks.zebras], HANOI_SURFACE.road + 0.004);
  const yellowMesh = flatMesh(marks.yellow, HANOI_SURFACE.road + 0.004);
  const sidewalkMesh = flatMesh(streets.sidewalks, HANOI_SURFACE.sidewalk);
  const footpathMesh = flatMesh(streets.footpaths, HANOI_SURFACE.footway);
  const courtsMesh = flatMesh(
    HANOI_GATES.map((g) => gateCourt(g).outline.slice(0, -1)),
    HANOI_SURFACE.court + 0.002,
  );
  const curbMesh = merge(
    streets.curbs.map((outline) =>
      new THREE.ExtrudeGeometry(
        polygon({ id: 0, outline: [...outline, outline[0]!] }),
        {
          depth: HANOI_SURFACE.sidewalk - HANOI_SURFACE.road,
          bevelEnabled: false,
        },
      )
        .rotateX(-Math.PI / 2)
        .translate(0, HANOI_SURFACE.road, 0),
    ),
  );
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
  const promenade: number[] = [];
  stripQuad(
    promenade,
    -68.86,
    117.84,
    -35.74,
    105.66,
    3.05,
    HANOI_SURFACE.footway,
  );
  const shore = [
    [52.15, -48],
    [48.5, -9],
    [47.6, 12],
    [48.15, 20],
    [52, 34],
    [54.9, 52],
  ] as const;
  for (let index = 1; index < shore.length; index++) {
    const [ax, az] = shore[index - 1]!;
    const [bx, bz] = shore[index]!;
    stripQuad(
      promenade,
      ax - 1.85,
      az,
      bx - 1.85,
      bz,
      3.55,
      HANOI_SURFACE.footway,
    );
  }
  const promenadeMesh = new THREE.BufferGeometry();
  promenadeMesh.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(promenade, 3),
  );
  promenadeMesh.computeVertexNormals();
  for (const geometry of [
    roadMesh,
    sidewalkMesh,
    embankmentMesh,
    promenadeMesh,
  ])
    surfaceUV(geometry);
  const { west, north, east, south } = map.bounds;
  const groundMesh = new THREE.PlaneGeometry(
    east - west + 80,
    south - north + 80,
  )
    .rotateX(-Math.PI / 2)
    .translate((west + east) / 2, HANOI_SURFACE.ground, (north + south) / 2);
  surfaceUV(groundMesh);
  // AO chân tường cả lô nhà đinh (dựng riêng nhưng vẫn cần chạm đất)
  const walls = wallContactGeometry(map.buildings.filter((h) => !h.hidden3d && !h.glb));
  const gutters = gutterGeometry(map.roads);
  const contact = walls ? mergeGeometries([walls, gutters]) : gutters;
  // mái/sân thượng không có cửa sổ: thêm thuộc tính facade = 0 để gộp chung được
  for (const g of buildings)
    if (!g.getAttribute("facade"))
      g.setAttribute("facade", new THREE.BufferAttribute(new Float32Array(g.getAttribute("position").count * 3), 3));
  const buildingMesh = merge(buildings);
  if (buildingMesh) {
    const positions = buildingMesh.getAttribute("position"),
      normals = buildingMesh.getAttribute("normal");
    const uv = new Float32Array(positions.count * 2);
    for (let i = 0; i < positions.count; i++) {
      const roof = Math.abs(normals.getY(i)) > 0.7;
      uv[i * 2] =
        (roof || Math.abs(normals.getZ(i)) > Math.abs(normals.getX(i))
          ? positions.getX(i)
          : positions.getZ(i)) / 4;
      uv[i * 2 + 1] = (roof ? positions.getZ(i) : positions.getY(i)) / 4;
    }
    buildingMesh.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  }
  return {
    ground: groundMesh,
    buildings: buildingMesh,
    promenade: promenadeMesh,
    roads: roadMesh,
    markings: markingMesh,
    yellowLines: yellowMesh,
    sidewalks: sidewalkMesh,
    footpaths: footpathMesh,
    curbs: curbMesh,
    courts: courtsMesh,
    embankment: embankmentMesh,
    frontages: facades.solid,
    contact,
    windows: facades.glass,
    litWindows: facades.lit,
    signs: facades.signs,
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
          .translate(0, HANOI_SURFACE.water, 0),
      ),
    ),
    ...buildLakeShoreDetails(map.water[0]),
  };
}

/** Biển hiệu cửa hàng phố cổ treo trên tuyến phố mẫu, dùng chung 10 texture cache. */
function StreetSignboards({ geometry }: { geometry: THREE.BufferGeometry }) {
  const atlas = useMemo(() => {
    const n = HANOI_SHOP_SIGNS.length;
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 112 * n;
    const g = c.getContext("2d")!;
    HANOI_SHOP_SIGNS.forEach(({ text, bg, fg }, i) => {
      const y = i * 112;
      g.fillStyle = bg;
      g.fillRect(0, y, 512, 112);
      g.strokeStyle = fg;
      g.lineWidth = 4;
      g.strokeRect(6, y + 6, 500, 100);
      g.fillStyle = fg;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.font = "bold 40px 'Be Vietnam Pro', Arial, sans-serif";
      g.fillText(text, 256, y + 58, 476);
    });
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }, []);
  useDispose(atlas, (t) => t.dispose());
  return (
    <ChunkedMesh geometry={geometry} maxDistance={CHUNK.detailDistance}>
      <meshBasicMaterial map={atlas} />
    </ChunkedMesh>
  );
}

export const HanoiGeometry = memo(function HanoiGeometry({
  map,
  lighting = false,
  night = 0,
}: {
  map: HanoiMap;
  lighting?: boolean;
  /** 0 = ngày, 1 = đêm hẳn: cửa sổ có người, đèn tuýp tiệm bật dần */
  night?: number;
}) {
  const glow = Math.min(1, Math.max(0, (night - 0.15) / 0.5));
  const meshes = useMemo(() => {
    const built = buildHanoiMeshes(map);
    if (built.grass) surfaceUV(built.grass);
    return built;
  }, [map]);
  const surfaces = useMemo(
    () => ({
      paving: surfaceTextures("paving"),
      asphalt: surfaceTextures("asphalt"),
      ground: surfaceTextures("ground"),
      court: surfaceTextures("court"),
      plaster: surfaceTextures("plaster"),
      grass: surfaceTextures("grass"),
    }),
    [],
  );
  const roadMaterial = useMemo(() => asphaltMaterial(surfaces.asphalt), [surfaces]);
  const wallMaterial = useMemo(() => buildingMaterial(surfaces.plaster), [surfaces]);
  const waterMat = useMemo(() => hanoiWaterMaterial(), []);
  const glintsMat = useMemo(() => hanoiLakeGlintsMaterial(), []);
  wallMaterial.glow.value = glow;
  waterMat.night.value = night;
  glintsMat.night.value = night;
  useDispose(wallMaterial, (w) => w.material.dispose());
  useDispose(waterMat, (w) => w.material.dispose());
  useDispose(glintsMat, (w) => w.material.dispose());
  useDispose(roadMaterial, (roadMaterial) => roadMaterial.dispose());
  useDispose(surfaces, () =>
      Object.values(surfaces).forEach((maps) =>
        Object.values(maps).forEach((texture) => texture.dispose()),
      ));
  useDispose(meshes, () =>
      Object.values(meshes).forEach((mesh) => {
        if (mesh instanceof THREE.BufferGeometry) mesh.dispose();
      }));
  return (
    <>
      {lighting && (
        <>
          <color attach="background" args={["#c5dae5"]} />
          <hemisphereLight args={["#edf4ff", "#928777", 2]} />
          <directionalLight position={[-100, 190, 40]} intensity={1.85} />
        </>
      )}
      <mesh geometry={meshes.ground} receiveShadow>
        <meshStandardMaterial {...surfaces.ground} roughness={1} />
      </mesh>
      {meshes.grass && (
        <mesh geometry={meshes.grass} receiveShadow>
          <meshStandardMaterial {...surfaces.grass} roughness={1} />
        </mesh>
      )}
      {meshes.flowers && (
        <mesh geometry={meshes.flowers}>
          <meshStandardMaterial color="#ae745c" />
        </mesh>
      )}
      <mesh geometry={meshes.courts} receiveShadow>
        <meshStandardMaterial {...surfaces.court} roughness={1} />
      </mesh>
      <mesh geometry={meshes.footpaths} receiveShadow>
        <meshStandardMaterial {...surfaces.paving} roughness={1} />
      </mesh>
      {meshes.curbs && (
        <mesh geometry={meshes.curbs} receiveShadow>
          <meshStandardMaterial color="#a7a69b" roughness={0.95} />
        </mesh>
      )}
      <mesh geometry={meshes.sidewalks} receiveShadow>
        <meshStandardMaterial
          {...surfaces.paving}
          roughness={0.95}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh geometry={meshes.roads} material={roadMaterial} receiveShadow />
      <mesh geometry={meshes.markings} receiveShadow>
        <meshStandardMaterial
          color="#eeeae0"
          roughness={0.7}
          emissive="#ffffff"
          emissiveIntensity={0.08}
          side={THREE.DoubleSide}
          polygonOffset
          polygonOffsetFactor={-2}
        />
      </mesh>
      <mesh geometry={meshes.yellowLines} receiveShadow>
        <meshStandardMaterial
          color="#f2c230"
          roughness={0.7}
          emissive="#ffcc33"
          emissiveIntensity={0.08}
          side={THREE.DoubleSide}
          polygonOffset
          polygonOffsetFactor={-2}
        />
      </mesh>
      <mesh geometry={meshes.embankment} receiveShadow>
        <meshStandardMaterial
          {...surfaces.paving}
          color="#b6b2a5"
          roughness={0.95}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh geometry={meshes.promenade} receiveShadow>
        <meshStandardMaterial
          {...surfaces.paving}
          roughness={0.95}
          side={THREE.DoubleSide}
        />
      </mesh>
      {meshes.water && <mesh geometry={meshes.water} material={waterMat.material} />}
      {meshes.lakeMoss && (
        <mesh geometry={meshes.lakeMoss} receiveShadow>
          <meshStandardMaterial vertexColors roughness={0.94} />
        </mesh>
      )}
      {meshes.lakeGlints && night > 0.05 && (
        <mesh geometry={meshes.lakeGlints} material={glintsMat.material} />
      )}
      {meshes.islands && (
        <mesh geometry={meshes.islands}>
          <meshStandardMaterial color="#728755" />
        </mesh>
      )}
      {/* nhà/mặt tiền/kính cắt theo ô 80 m: chỉ ô trong khung nhìn được vẽ, chi tiết ở xa ẩn, bóng chỉ ô gần */}
      <ChunkedMesh geometry={meshes.buildings} castShadow receiveShadow material={wallMaterial.material} />
      <ChunkedMesh geometry={meshes.contact} maxDistance={CHUNK.detailDistance}>
        <meshBasicMaterial vertexColors transparent depthWrite={false} side={THREE.DoubleSide} polygonOffset polygonOffsetFactor={-3} />
      </ChunkedMesh>
      <ChunkedMesh geometry={meshes.windows} maxDistance={CHUNK.detailDistance}>
        <meshStandardMaterial vertexColors roughness={0.38} metalness={0.08} />
      </ChunkedMesh>
      <ChunkedMesh geometry={meshes.litWindows} maxDistance={CHUNK.detailDistance}>
        <meshStandardMaterial
          vertexColors
          roughness={0.4}
          emissive="#ffd59a"
          emissiveIntensity={glow * 1.5}
        />
      </ChunkedMesh>
      <ChunkedMesh geometry={meshes.frontages} receiveShadow maxDistance={CHUNK.detailDistance}>
        <meshStandardMaterial vertexColors roughness={0.85} />
      </ChunkedMesh>
      {meshes.signs && <StreetSignboards geometry={meshes.signs} />}
    </>
  );
});
