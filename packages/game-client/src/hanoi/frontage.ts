import * as THREE from "three/webgpu";
import { HANOI_GATES, JOB_CENTER_LOT_ID, type HanoiMap, type HanoiPoint as Point } from "@avoria/game-config";
import { hasFlatRoof, HANOI_SHOP_SIGNS, HOUSE_PALETTE, OPEN_SHOP, houseHash, houseWallColor, hasSimpleFacade, isOpenShop, frontagePaint, planHouseStyles, isLandmarkReplacedBuilding, isNhaOngLot, planHanoiFacade, facadeIsExposed, indexFacadeNeighbors, isOldQuarterSample } from "./hanoi-houses";
import { merge } from "./geo-utils";
import { mappedFacade, retailFacade, retailFront } from "./facade-retail";
import { frenchFacade } from "./facade-french";
import { villaFacade } from "./facade-villa";
import { cathedralFacade } from "./facade-cathedral";
import { lakesideFacade } from "./facade-lakeside";
import { tubeHouseFacade } from "./facade-tube";

/** Mặt tiền theo khu (houseStyle().kind): mỗi bộ dựng trọn mặt tiền thay cho cửa sổ/ban công chung. */
const DISTRICT_BUILDERS = {
  french: frenchFacade,
  villa: villaFacade,
  cathedral: cathedralFacade,
  lakeside: lakesideFacade,
  tube: tubeHouseFacade,
} as const;
/** Biển hiệu gộp 1 lưới + 1 ảnh atlas (mỗi mẫu 1 dải ngang): cả phố 1 lệnh vẽ, chỉ mặt trước nên không lật chữ. */
export function signGeometry(signIndex: number, width: number, x: number, y: number, z: number, rotY: number) {
  const g = new THREE.PlaneGeometry(width, width * 0.22).rotateY(rotY).translate(x, y, z);
  const uv = g.getAttribute("uv");
  const n = HANOI_SHOP_SIGNS.length;
  for (let i = 0; i < uv.count; i++) uv.setY(i, (n - 1 - signIndex + uv.getY(i)) / n);
  return g;
}

export function frontageGeometry(map: HanoiMap, compact = false,
  facadeScale?: (a: Point, b: Point, nx: number, ny: number) => number) {
  const parts: THREE.BufferGeometry[] = [];
  const glass: THREE.BufferGeometry[] = [];
  // ô kính/đèn sáng về đêm (vật liệu phát sáng riêng, cường độ theo độ tối)
  const lit: THREE.BufferGeometry[] = [];
  const signs: THREE.BufferGeometry[] = [];
  // cạnh "id:edge" đã dựng mặt tiền chi tiết: shader cửa sổ bỏ qua để không vẽ chồng
  const faced = new Set<string>();
  const alleyNames = new Set(map.roads.flatMap(({ kind, name }) =>
    name && (kind === "ngo" || kind === "ngach") ? [name] : []));
  const signedArea = (ring: Point[]) =>
    ring
      .slice(1)
      .reduce((area, p, i) => area + ring[i]!.x * p.y - p.x * ring[i]!.y, 0);
  const distanceToStreet = (mx: number, mz: number, nx: number, nz: number) => {
    let best = 144;
    for (const { line, kind, name } of map.roads) {
      if (!name || kind === "ngo" || kind === "ngach") continue;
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
        if (rx * nx + rz * nz > 0) best = Math.min(best, rx * rx + rz * rz);
      }
    }
    return best;
  };
  const streetFrontages: (readonly [number, number, boolean])[] = [];
  for (const h of map.buildings) {
    const { id, outline, hidden3d, glb, minHeight, front, back } = h;
    if (hidden3d || glb || minHeight || isLandmarkReplacedBuilding(id) || isNhaOngLot(h)) continue;
    if (h.mappedFacade && !compact && !isOpenShop(h)) {
      // Dựng cả cạnh góc và mặt hông dài của các lô lớn thay vì chọn một cạnh gần đường.
      for (let e = 0; e + 1 < outline.length; e++) {
        const a = outline[e]!, b = outline[e + 1]!;
        if (Math.hypot(a.x - b.x, a.y - b.y) >= 3) streetFrontages.push([id, e, true]);
      }
      continue;
    }
    if (!compact && !isOpenShop(h)) {
      const side = Math.sign(signedArea(outline));
      for (let e = 0; e + 1 < outline.length; e++) {
        if (retailFront(outline[e]!, outline[e + 1]!, side))
          streetFrontages.push([id, e, true]);
      }
      if (streetFrontages.at(-1)?.[0] === id &&
          (front === undefined || retailFront(outline[front]!, outline[front + 1]!, side))) continue;
    }
    if (back) continue;
    if (hasSimpleFacade(h, alleyNames)) continue;
    // nhà ống sinh theo mặt phố: biết sẵn cạnh nhìn ra phố, dựng chi tiết đủ
    if (front !== undefined) {
      streetFrontages.push([id, front, true]);
      continue;
    }
    const side = Math.sign(signedArea(outline));
    if (!side) continue;
    let bestGateEdge = -1;
    let closestGate = 60;
    let bestStreetEdge = -1;
    let bestStreetDistance = 144;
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
      const distance = distanceToStreet(mx, mz, nx, nz);
      if (!isCloseGate && distance < bestStreetDistance) {
        bestStreetDistance = distance;
        bestStreetEdge = edge;
      }
    }
    if (bestGateEdge !== -1) {
      streetFrontages.push([id, bestGateEdge, true]);
    } else if (bestStreetEdge !== -1) {
      streetFrontages.push([id, bestStreetEdge, false]);
    }
  }
  const styles = planHouseStyles(map.buildings, new Map(streetFrontages.map(([id, edge]) => [id, edge])), alleyNames);
  const flatFronts = new Map<number, number>();
  // Chỉ có sáu cách bỏ mặt khuất. Dùng lại UV và index khi gộp các chi tiết tĩnh.
  const box = new THREE.BoxGeometry();
  const indicesByFace = new Map<number, THREE.BufferAttribute>();
  const houses = new Map(map.buildings.map((house) => [house.id, house]));
  const neighborsAt = indexFacadeNeighbors(map.buildings);
  for (const [id, edge, detailed] of streetFrontages) {
    const house = houses.get(id);
    const a = house?.outline[edge];
    const b = house?.outline[edge + 1];
    if (!house || !a || !b) continue;
    const neighbors = neighborsAt(a, b, 0.72);
    // Phần trên cao của lô sau vẫn lộ ra phía quảng trường.
    const terrace = house.mappedFacade === "terrace" && b.y - a.y < -15;
    if (!terrace && !facadeIsExposed(house, edge, neighbors)) continue;
    if (compact && !house.big) {
      flatFronts.set(id, edge);
      continue;
    }
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (length < 2.3) continue;
    faced.add(`${id}:${edge}`);
    const dx = (b.x - a.x) / length;
    const dz = (b.y - a.y) / length;
    const side = signedArea(house.outline) > 0 ? 1 : -1;
    const open = house.front === edge && isOpenShop(house);
    const angle = -Math.atan2(dz, dx);
    const scale = facadeScale?.(a, b, dz * side, -dx * side) ?? 1;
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
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", box.getAttribute("position").clone());
      geometry.setAttribute("normal", box.getAttribute("normal").clone());
      geometry.setAttribute("uv", box.getAttribute("uv"));
      const partRear = inset >= 0 && inset <= 0.12 && inset - d / 2 <= 0 &&
        (!open || y - h / 2 >= OPEN_SHOP.groundHeight);
      const partBottom = y - h / 2 <= 0.001;
      const rear = partRear ? (side > 0 ? 5 : 4) : -1;
      const key = rear * 2 + Number(partBottom);
      let index = indicesByFace.get(key);
      if (!index) {
        const indices = box.index!.array;
        index = new THREE.Uint16BufferAttribute(box.groups.flatMap(({ start, count }, face) =>
          face === rear || (partBottom && face === 3)
            ? [] : Array.from(indices.subarray(start, start + count))), 1);
        indicesByFace.set(key, index);
      }
      geometry.setIndex(index);
      inset *= scale;
      geometry.scale(w, h, d * scale).rotateY(angle)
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
    const { kind, frames, trim, height, roof, wall: base, door: doorStyle, windows, balcony, floors } = styles.get(id)!;
    const wall = houseWallColor(house, base);
    const width = length - 0.42;
    const balconyClear = facadeIsExposed(house, edge, neighbors, 0.72);
    if (!open && house.mappedFacade && house.mappedFacade !== "street") {
      mappedFacade(add, width, height, house.mappedFacade, balconyClear);
      continue;
    }
    if (!open && retailFront(a, b, side)) {
      // Giữ các ô kính bán lẻ xen kẽ dãy cửa vòm trên trục Tràng Tiền.
      if (a.y > 250 && height >= 8.8 && width > 4 && (kind === "french" || width >= 12)) {
        add(0, height / 2, 0.012, width, height, 0.024, "#e6bf73");
        frenchFacade(add, {
          width, height, wall: "#e6bf73", trim: "#f8e6c0", detailed: width < 22,
          variant: { door: doorStyle, windows, balcony: balconyClear },
          hash: salt => houseHash(house, salt),
        });
      } else retailFacade(add, width, height, windows, balconyClear, hasFlatRoof(house) && house.front === edge);
      // Lô OSM không có biển theo phố. Dùng cùng atlas, đặt giữa diềm trên cửa kính.
      if (!house.street && width > 3.4) {
        const signWidth = Math.min(3, width * 0.72);
        signs.push(signGeometry(
          Math.floor(houseHash(house, 54 + edge) * HANOI_SHOP_SIGNS.length),
          signWidth, (a.x + b.x) / 2 + dz * side * 0.21 * scale,
          Math.min(4.1, height * 0.58) - 0.37,
          (a.y + b.y) / 2 - dx * side * 0.21 * scale, Math.atan2(dz * side, -dx * side),
        ));
      }
      continue;
    }
    const facade = DISTRICT_BUILDERS[kind as keyof typeof DISTRICT_BUILDERS];
    if (facade) {
      if (kind === "tube" && width > 7.5) {
        // Khối nhà lớn ở Phố cổ: tách thành các lô nhà ống ~4,8 m để không bị kéo giãn 1 cửa suốt mặt phố
        const segments = Math.max(2, Math.round(width / 4.8));
        const segW = width / segments;
        for (let seg = 0; seg < segments; seg++) {
          const offset = -width / 2 + segW * (seg + 0.5);
          const segWall = HOUSE_PALETTE.oldQuarter[
            Math.floor(houseHash(house, 17 + seg * 13) * HOUSE_PALETTE.oldQuarter.length)
          ]!;
          const segAdd: typeof add = (ox, y, z, w, h, d, c, slot) => add(offset + ox, y, z, w, h, d, c, slot);
          segAdd(0, height / 2, 0.015, segW - 0.02, height - 0.04, 0.03, segWall);
          facade(segAdd, {
            width: segW - 0.08,
            height,
            wall: segWall,
            trim,
            detailed,
            stories: floors || undefined,
            variant: {
              door: (doorStyle + seg) % 3,
              windows: (windows + seg) % 3,
              balcony: balconyClear && houseHash(house, 40 + seg) < 0.72,
            },
            hash: (salt) => houseHash(house, salt + seg * 37),
          });
        }
      } else {
        facade(add, {
          width, height, wall, trim, detailed, stories: floors || undefined,
          variant: { door: doorStyle, windows, balcony: balcony && balconyClear },
          hash: (salt) => houseHash(house, salt),
        });
      }
      continue;
    }
    const {
      bays,
      bayWidth,
      floors: stories,
      floorHeight,
    } = planHanoiFacade(height, width, kind);
    const commercial = kind === "shophouse" || kind === "modern";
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
          add(sx * (width / 2 - 0.55), 0.55 + lv * 0.6, -R + 0.55, 0.8, 0.22, 0.15, HOUSE_PALETTE.sign[(Math.abs(id) + lv + sx + 2) % 6]!);
      add(0, G - 0.12, -R / 2, width * 0.5, 0.05, 0.09, "#fff6da", "lit");
      for (const sx of [-1, 1]) add(sx * (width / 2 - 0.14), G / 2, -0.05, 0.28, G, 0.3, trim);
      add(0, G - 0.45, 0.02, width - 0.56, 0.7, 0.06, "#7d8487");
      // DistrictSigns bỏ qua nhà lấp. Gắn biển vào diềm dưới bạt của gian mở.
      signs.push(signGeometry(
        Math.floor(houseHash(house, 40) * HANOI_SHOP_SIGNS.length),
        Math.min(3, width - 0.6), (a.x + b.x) / 2 + dz * side * 0.1 * scale,
        G - 0.48, (a.y + b.y) / 2 - dx * side * 0.1 * scale, Math.atan2(dz * side, -dx * side),
      ));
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
      const bayWall = paint
        ? paint[bay % paint.length]!
        : bays > 1 && commercial
          ? HOUSE_PALETTE.pastel[Math.floor(houseHash(house, 20 + Math.floor(bay / 2)) * HOUSE_PALETTE.pastel.length)]!
          : undefined;
      if (bayWall) {
        add(
          x,
          height / 2,
          0.016,
          bayWidth + 0.002,
          height - 0.07,
          0.035,
          bayWall,
        );
        if (bays > 1 && bay > 0 && bay % 2 === 0)
          add(x - bayWidth / 2, height / 2, 0.06, 0.14, height - 0.16, 0.1, trim);
      }
      const door = bayWidth * (commercial ? 0.66 : 0.38) + doorStyle * 0.08;
      // Đa dạng mặt tiền trệt theo từng nhịp: kính showroom/quán cà phê, cửa cuốn mở quầy, hoặc cửa đóng có đèn tường
      const shopRoll = houseHash(house, 60 + bay);
      const shopOpen = commercial && !open && shopRoll < 0.72;
      const glassFront = shopOpen && shopRoll < 0.36;
      if (!open) {
        add(x, 1.2, 0.04, door + 0.16, 2.4, 0.08, trim);
        if (glassFront) {
          add(x, 1.2, 0.085, door, 2.25, 0.04, ["#7aa0aa", "#eed8aa", "#e6d8bd"][(id + bay) % 3]!, bay % 3 === 1 ? "lit" : "glass");
          add(x, 1.2, 0.115, 0.045, 2.25, 0.03, frames);
          add(x - 0.09, 1.05, 0.145, 0.025, 0.34, 0.03, "#d5b474");
          add(x + 0.09, 1.05, 0.145, 0.025, 0.34, 0.03, "#d5b474");
        } else if (shopOpen) {
          add(x, 1.05, 0.085, door, 2.1, 0.04, ["#f3dfb4", "#efe3c8", "#e9d2a6"][(id + bay) % 3]!, "lit");
          add(x, 2.15, 0.11, door, 0.5, 0.06, "#7d8487");
          for (let lv = 0; lv < 3; lv++)
            for (const hand of [-1, 1])
              add(x + hand * door * 0.3, 0.45 + lv * 0.55, 0.16, door * 0.34, 0.2, 0.12, HOUSE_PALETTE.sign[(Math.abs(id) + bay + lv + hand + 2) % 6]!);
          add(x, 0.45, 0.45, door * 0.5, 0.9, 0.5, "#7b5a3c");
          add(x, 0.92, 0.45, door * 0.52, 0.05, 0.54, "#d8d2c4");
        } else {
          add(x, 1.15, 0.085, door, 2.3, 0.04, commercial ? "#69746f" : frames);
          if (detailed) add(x - door * 0.42, 1.85, 0.13, 0.09, 0.14, 0.08, "#f0cf8c", "lit");
        }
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
        if (detailed && !shopOpen)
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

      // Trung tâm Việc làm đã treo biển riêng trên căn này.
      if (commercial && bay % 2 === 0 && id !== JOB_CENTER_LOT_ID && !isOldQuarterSample(house)) {
        const inset = 0.22 * scale;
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
        const winVariant = Math.floor(houseHash(house, 80 + bay * 5 + floor) * 3);
        add(x, base, 0.075, bayWidth - 0.03, 0.09, 0.15, trim);
        const opening = bayWidth * ((kind === "modern" ? (winVariant === 0 ? 0.68 : 0.48) : 0.4) + windows * 0.04);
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
        if ((windows !== 0 && (kind === "stucco" || kind === "brick")) || (kind === "modern" && winVariant === 1)) {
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
          if (kind === "modern" && winVariant === 0 && detailed) {
            // lam chắn nắng ngang hiện đại
            for (let l = 0; l < 3; l++) add(x, base + 1.45 - l * 0.2, 0.22, opening + 0.08, 0.03, 0.14, frames);
          }
        }
        add(x, base + 0.16, 0.16, opening + 0.23, 0.09, 0.32, trim);
        add(x, base + 1.79, 0.095, opening + 0.26, 0.09, 0.22, trim);
        if (
          balconyClear && balcony &&
          ((kind === "stucco" && floor === 1 && bay % 4 !== 3) ||
            (kind === "shophouse" && (bay + floor) % 4 !== 1) ||
            (kind === "modern" && winVariant === 2))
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
  return { solid: merge(parts), glass: merge(glass), lit: merge(lit), signs: merge(signs), faced, styles, alleyNames, flatFronts };
}

