import { FARM_NPCS } from "@avoria/game-config/farm-npcs";
import * as THREE from "three/webgpu";
import { E, makeKit, v } from "../kit";
import type { Surface } from "../surface-textures";
import { card, foliage, type TreeKind } from "../trees";

const HW = 22,
  HD = 18;
// Ngõ bê tông 5,5 m sát rào trước (đủ 2 người đứng nói chuyện + 1 xe máy đi qua); trước cổng nới thành khoảng sân
export const LANE = { z0: HD + 0.8, z1: HD + 6.3 };
// Cổng sắt hai cột trắng mũ ngói đỏ đối diện ngõ (lô bên phải, x ≈ 18,26): dùng chung cho cổng "Ra Phố" và vùng đi qua cổng
// Ghế đá trước cổng vườn: mặt ghế quay về phía vườn (-Z) để bấm "Ngồi" như ghế ngoài phố.
export const GARDEN_BENCH_SEATS = [-7.3, -2.8].map((x) => ({ x, z: LANE.z1 - 0.7, yaw: Math.PI }));
export const CITY_GATE = { x: 18.26, z: LANE.z1 + 0.9, halfW: 1.05 } as const;
// Cây đa đầu xóm: bên kia ngõ, chếch góc trái vườn; quanh gốc là sân đất trống (bán kính ~7 m), không lô nhà nào lấn
export const BANYAN = { x: -27, z: HD + 6.3 + 5 };
// Khoảng x tiệm Chú Sáu / lán Anh Tín (rộng 4 m + xe ba gác) đứng sau lưng NPC
// chỉ NPC có tiệm ngoài ngõ (Bà Tư đứng trong vườn, không có tiệm)
const SHOPS = [FARM_NPCS.sau, FARM_NPCS.tin].map(
  (n) => [n.position[0] - 3.4, n.position[0] + 3.4] as const,
);

const COLORS = {
  hedgeCards: "#bfe09a",
  hedgeCore: "#456f2c",
  hibiscusCards: "#ffffff",
  wall: "#fbe3a6",
  wallB: "#f8cf74",
  tile: "#b65a35",
  bamboo: "#9fb53c",
  leaf: "#6aa338",
  trunk: "#6b5236",
  fence: "#b07a45",
  post: "#8a5a34",
  far: "#a9b8bf",
  farRoof: "#9aa9b0",
  oldRoof: "#a8705a",
  pillar: "#f6efdf",
  pillarBase: "#b9b0a0",
  gate: "#2f5a46",
  gateBlue: "#35607a",
  gateRust: "#7a3f2c",
  bambooFence: "#c9a55a",
  stoneBench: "#b8b2a6",
} as const;

export const SURROUNDINGS_SURFACES: Partial<Record<string, Surface>> = {
  wall: "plaster", wallB: "plaster", tile: "plaster", oldRoof: "plaster", pillar: "plaster", pillarBase: "stone", post: "wood", stoneBench: "stone",
};

export function buildSurroundingsGeometry() {
  const { add, box, rod, rnd, finish } = makeKit(COLORS, 53, SURROUNDINGS_SURFACES);
  const plants: {
    kind: TreeKind;
    x: number;
    z: number;
    yaw: number;
    s: number;
  }[] = [];
  const r01 = () => rnd() + 0.5;

  // Bờ dâm bụt: lõi hộp sẫm (che khe) + chuỗi cụm tấm lá vẽ tay như tán cây, cụm to nhỏ cao thấp ngẫu nhiên nên mép trên
  // gồ ghề tự nhiên; hoa 5 cánh đỏ nhụy vàng cài trên mặt lá hai bên.
  const hedge = (ax: number, az: number, bx: number, bz: number) => {
    const len = Math.hypot(bx - ax, bz - az);
    const yaw = Math.atan2(bx - ax, bz - az);
    const along = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const side = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const P = (t: number, s: number, y: number) =>
      v(ax + along.x * t + side.x * s, y, az + along.z * t + side.z * s);
    add(
      "hedgeCore",
      box(0.55, 0.85, len),
      P(len / 2, 0, 0.47).toArray(),
      E(0, yaw, 0),
      0.04,
    );
    for (let t = 0.2; t < len; t += 0.45 + r01() * 0.25) {
      const R = 0.55 + r01() * 0.18;
      // cụm thấp sát đất phủ chân + cụm trên tạo mép gồ ghề; dày gấp 3 tán cây để không lộ lõi
      foliage(
        add,
        rnd,
        P(t, rnd() * 0.1, 0.4),
        R * 0.9,
        { core: "hedgeCore", cards: "hedgeCards" },
        0.9,
        3,
      );
      foliage(
        add,
        rnd,
        P(t + 0.2, rnd() * 0.12, 0.85 + r01() * 0.15),
        R,
        { core: "hedgeCore", cards: "hedgeCards" },
        0.9,
        3,
      );
      if (r01() > 0.4) {
        const s = r01() > 0.5 ? 0.55 : -0.55; // nhô ra ngoài mặt tấm lá, không bị lá che
        const at = P(t + rnd() * 0.3, s, 0.4 + r01() * 0.6);
        const n = side
          .clone()
          .multiplyScalar(Math.sign(s))
          .add(v(0, 0.3, 0))
          .normalize();
        add(
          "hibiscusCards",
          card(n, 0.3 + r01() * 0.08, rnd() * 1.2),
          at,
          new THREE.Quaternion(),
          0.06,
        );
      }
    }
  };
  hedge(-HW - 1.2, -HD - 1.2, HW + 1.2, -HD - 1.2);
  // Bờ dâm bụt hông trái vòng qua khoảng sân Lán xe (z = 6,5..17,5, x = -31,5..-23,2) để mở lối ra ngõ
  hedge(-HW - 1.2, -HD - 1.2, -HW - 1.2, 6.5);
  hedge(-HW - 1.2, 6.5, -31.5, 6.5);
  hedge(-31.5, 6.5, -31.5, HD - 0.5);
  hedge(HW + 1.2, -HD - 1.2, HW + 1.2, HD - 0.5);

  // Chi tiết nhà dựng sau cùng: add() tiêu số ngẫu nhiên nên chen vào giữa sẽ xáo vị trí cây và nhà phía sau
  const trims: (() => void)[] = [];
  /** Nhà cấp 4 hàng xóm: thân vôi vàng, mái ngói 2 mái. */
  const cottage = (x: number, z: number, yaw: number) => {
    const w = 6 + r01() * 2,
      d = 5,
      h = 3;
    const R = E(0, yaw, 0);
    const body = r01() > 0.5 ? "wall" : "wallB";
    add(body, box(w, h, d), [x, h / 2, z], R, 0.06);
    const roof = r01() > 0.3 ? "tile" : "oldRoof";
    // 2 mái dốc 0,5 rad gặp nhau ở nóc; mép ngoài hạ đúng đỉnh tường, chìa 0,6 m
    for (const s of [-1, 1]) {
      const off = new THREE.Vector3(0, 0, (s * d) / 4).applyEuler(R);
      add(
        roof,
        box(w + 0.5, 0.12, d / 2 + 0.6),
        [x + off.x, h + 0.7, z + off.z],
        new THREE.Euler(s * 0.5, yaw, 0, "YXZ"),
        0.06,
      );
    }
    // Đầu hồi tam giác 2 đầu nhà, cùng màu tường
    const gable = new THREE.Shape([
      new THREE.Vector2(-d / 2, 0),
      new THREE.Vector2(d / 2, 0),
      new THREE.Vector2(0, 1.35),
    ]);
    for (const s of [-1, 1]) {
      const off = new THREE.Vector3(
        (s * w) / 2 - (s > 0 ? 0.1 : 0),
        h,
        0,
      ).applyEuler(R);
      add(
        body,
        new THREE.ExtrudeGeometry(gable, {
          depth: 0.1,
          bevelEnabled: false,
        }).rotateY(Math.PI / 2),
        [x + off.x, off.y, z + off.z],
        R,
        0.04,
      );
    }
    const front = new THREE.Vector3(0, 0, d / 2 + 0.02).applyEuler(R);
    add("post", box(1.1, 2.1, 0.06), [x + front.x, 1.05, z + front.z], R, 0.05); // cửa gỗ
    trims.push(() => {
      // Cửa sổ cả hai mặt: từ vườn nhìn sang chủ yếu thấy lưng nhà
      for (const face of [-1, 1])
        for (const s of face > 0 ? [-1, 1] : [-1, 0, 1]) {
          const at = (out: number) => new THREE.Vector3(s * w * 0.3, 0, face * (d / 2 + out)).applyEuler(R);
          const glass = at(0.02), sill = at(0.08);
          add("gate", box(0.9, 0.9, 0.05), [x + glass.x, 1.6, z + glass.z], R, 0);
          add("post", box(0.06, 0.9, 0.08), [x + glass.x, 1.6, z + glass.z], R, 0);
          for (const y of [1.12, 2.08]) add("post", box(1.1, 0.08, 0.14), [x + sill.x, y, z + sill.z], R, 0);
        }
      add("post", box(w + 0.08, 0.35, d + 0.08), [x, 0.17, z], R, 0); // chân tường
      add(roof, box(w + 0.6, 0.16, 0.3), [x, h + 1.44, z], R, 0); // bờ nóc
      const at = (dx: number, y: number, dz: number) => {
        const o = new THREE.Vector3(dx, 0, dz).applyEuler(R);
        return v(x + o.x, y, z + o.z);
      };
      // Gân ngói thưa cho mái nhìn từ xa, mái hiên trước trên ba cột, ô thoáng đầu hồi
      const ribs = Math.round(w / 0.45);
      for (const s of [-1, 1])
        for (let i = 0; i <= ribs; i++)
          add(roof, new THREE.CylinderGeometry(0.07, 0.07, d / 2 + 0.6, 5, 1, true).rotateX(Math.PI / 2), at(-w / 2 + (i * w) / ribs, h + 0.7 + 0.08 * Math.cos(0.5), s * (d / 4 + 0.08 * Math.sin(0.5))), new THREE.Euler(s * 0.5, yaw, 0, "YXZ"), 0.12);
      add(roof, box(w * 0.8, 0.1, 1.7), at(0, 2.5, d / 2 + 0.75), new THREE.Euler(0.24, yaw, 0, "YXZ"), 0.05);
      for (let i = 0; i <= ribs - 3; i++)
        add(roof, new THREE.CylinderGeometry(0.06, 0.06, 1.7, 5, 1, true).rotateX(Math.PI / 2), at(-w * 0.4 + (i * w * 0.8) / (ribs - 3), 2.57, d / 2 + 0.75), new THREE.Euler(0.24, yaw, 0, "YXZ"), 0.12);
      for (const dx of [-w * 0.37, 0.75, w * 0.37]) add("post", box(0.12, 2.3, 0.12), at(dx, 1.15, d / 2 + 1.42), R, 0.06);
      add("pillarBase", box(w * 0.84, 0.16, 1.7), at(0, 0.08, d / 2 + 0.8), R, 0.04);
      for (const s of [-1, 1]) add("gate", box(0.03, 0.3, 0.6), at(s * (w / 2 + 0.01), h + 0.5, 0), R, 0);
    });
  };

  const bamboo = (x: number, z: number) =>
    plants.push({
      kind: "bamboo",
      x,
      z,
      yaw: rnd() * 6,
      s: 0.9 + r01() * 0.35,
    });
  // Chuối/đu đủ dùng mô hình chung (trees.tsx), ở đây chỉ ghi vị trí để Surroundings vẽ
  const banana = (x: number, z: number) =>
    plants.push({
      kind: r01() > 0.35 ? "banana" : "papaya",
      x,
      z,
      yaw: rnd() * 6,
      s: 0.8 + r01() * 0.35,
    });
  // Cây nền dùng mô hình chung (xoài / nhãn / sấu, trees.tsx); ở đây chỉ ghi vị trí, cỡ, hướng ngẫu nhiên
  const roundTree = (x: number, z: number) =>
    plants.push({
      kind: (["mango", "longan", "sau"] as const)[Math.floor(r01() * 3)]!,
      x,
      z,
      yaw: rnd() * 6,
      s: 0.8 + r01() * 0.45,
    });
  // Vườn hàng xóm sau và hai hông: nhà cấp 4 xen tre, chuối, cây tán tròn, cách rào 6–35 m
  const around = (x: number, z: number) => {
    const roll = r01();
    if (roll < 0.22) cottage(x, z, Math.round(r01() * 3) * (Math.PI / 2));
    else if (roll < 0.5) bamboo(x, z);
    else if (roll < 0.7) banana(x, z);
    else roundTree(x, z);
  };
  for (let i = 0; i < 70; i++) {
    const side = i % 3;
    const t = rnd() * 2;
    const out = 6 + r01() * 29;
    if (side === 0) around(t * (HW + 30), -HD - out);
    else if (side === 1) {
      const nx = -HW - out;
      const nz = t * (HD + 4) - 4;
      // Không đặt nhà/cây hàng xóm đè lên sân Lán xe ngoài rào trái
      if (nx <= -35 || nz <= 3 || nz >= 20) around(nx, nz);
    } else around(HW + out, t * (HD + 4) - 4);
  }

  // Bên kia ngõ: các lô rộng 11–26 m ngẫu nhiên; mỗi lô một kiểu mặt tiền (bờ dâm bụt / tường thấp quét vôi có gờ ngói /
  // rào tre đan), cổng đặt lệch ngẫu nhiên trong lô, màu cổng và độ hé mở khác nhau — tránh cảnh lặp như đóng dấu
  const zf = LANE.z1 + 0.9;
  const lowWall = (ax: number, bx: number) => {
    add(
      "pillar",
      box(bx - ax, 1.1, 0.22),
      [(ax + bx) / 2, 0.55, zf],
      E(0, 0, 0),
      0.06,
    );
    add(
      "tile",
      box(bx - ax + 0.1, 0.1, 0.36),
      [(ax + bx) / 2, 1.15, zf],
      E(0, 0, 0),
      0.05,
    );
    trims.push(() => {
      // Chân tường đá, trụ gạch mũ ngói cách đều, vài đám dây leo rủ từ đỉnh tường
      add("pillarBase", box(bx - ax + 0.04, 0.28, 0.3), [(ax + bx) / 2, 0.14, zf], E(0, 0, 0), 0.04);
      const n = Math.max(1, Math.round((bx - ax) / 2.4));
      for (let i = 0; i <= n; i++) {
        const x = ax + ((bx - ax) * i) / n;
        add("pillar", box(0.32, 1.28, 0.32), [x, 0.64, zf], E(0, 0, 0), 0.05);
        add("tile", new THREE.ConeGeometry(0.33, 0.2, 4).rotateY(Math.PI / 4), [x, 1.38, zf], E(0, 0, 0), 0.05);
      }
      for (let x = ax + 0.8; x < bx - 0.5; x += 1.8 + r01() * 2.2)
        for (const [dx, y, R] of [[0, 1.12, 0.42], [0.28, 0.86, 0.34], [-0.2, 0.66, 0.26]] as const)
          foliage(add, rnd, v(x + dx, y, zf - 0.12), R, { core: "hedgeCore", cards: "hedgeCards" }, 0.8, 2);
    });
  };
  const bambooFence = (ax: number, bx: number) => {
    for (let x = ax; x < bx; x += 0.12 + r01() * 0.05)
      rod(
        "bambooFence",
        v(x, 0, zf),
        v(x + rnd() * 0.03, 1.1 + rnd() * 0.12, zf),
        0.025,
      );
    for (const y of [0.35, 0.8])
      rod("post", v(ax, y, zf + 0.05), v(bx, y, zf + 0.05), 0.02);
  };
  // Tách PRNG riêng cho dãy lô bên kia ngõ để việc sửa bờ dâm bụt / cây quanh sân Lán xe không làm lệch cổng Ra Phố
  let ls = 755372283;
  const lr01 = () => (ls = (ls * 16807) % 2147483647) / 2147483647;
  for (let lot = -70; lot < 66;) {
    // Chừa sân gốc đa: lô nào chạm khoảng x của sân thì nhảy qua
    if (lot < BANYAN.x + 7 && lot + 11 > BANYAN.x - 7) {
      lot = BANYAN.x + 7;
      continue;
    }
    const w = Math.min(
      11 + lr01() * 15,
      lot < BANYAN.x ? BANYAN.x - 7 - lot : 99,
    );
    let gx = lot + 3 + lr01() * (w - 6); // cổng lệch ngẫu nhiên trong lô
    // Lô chứa cổng Ra Phố luôn ghim đúng tâm CITY_GATE.x để khớp trụ đèn và luồng sáng
    if (lot + 3 < CITY_GATE.x && lot + w - 3 > CITY_GATE.x) gx = CITY_GATE.x;
    const kind = lr01();
    const raw =
      kind < 0.5
        ? (a: number, b: number) => hedge(a, zf, b, zf)
        : kind < 0.8
          ? lowWall
          : bambooFence;
    // chừa khoảng tiệm/lán của NPC (shops.tsx): cắt hàng rào, bỏ cổng rơi vào đó
    const front = (a: number, b: number) => {
      for (const [s0, s1] of SHOPS) {
        if (b <= s0 || a >= s1) continue;
        if (a < s0 - 0.5) front(a, s0);
        if (b > s1 + 0.5) front(s1, b);
        return;
      }
      raw(a, b);
    };
    if (gx - 1.9 > lot + 0.4) front(lot + 0.4, gx - 1.9);
    if (lot + w - 0.4 > gx + 1.9) front(gx + 1.9, lot + w - 0.4);
    if (SHOPS.some(([s0, s1]) => gx + 1.9 > s0 && gx - 1.9 < s1)) {
      lot += w;
      continue;
    }
    const gateColor = (["gate", "gateBlue", "gateRust"] as const)[
      Math.floor(lr01() * 3)
    ]!;
    const pillarH = 1.7 + lr01() * 0.6;
    // Trụ cổng: chân đế đá, thân vôi trắng, gờ + mũ ngói; cánh cổng sắt: khung, song dọc đầu nhọn, 3 thanh ngang
    for (const s2 of [-1, 1]) {
      const px = gx + s2 * 1.55;
      add("pillarBase", box(0.6, 0.35, 0.6), [px, 0.17, zf], E(0, 0, 0), 0.04);
      add(
        "pillar",
        box(0.48, pillarH, 0.48),
        [px, 0.35 + pillarH / 2, zf],
        E(0, 0, 0),
        0.04,
      );
      add(
        "pillarBase",
        box(0.62, 0.12, 0.62),
        [px, 0.4 + pillarH, zf],
        E(0, 0, 0),
        0.03,
      );
      add(
        "tile",
        new THREE.ConeGeometry(0.46, 0.35, 4).rotateY(Math.PI / 4),
        [px, 0.63 + pillarH, zf],
        E(0, 0, 0),
        0.05,
      );
      const hinge = gx + s2 * 1.3,
        leafW = 1.25;
      const randOpen = lr01();
      const open = gx === CITY_GATE.x ? s2 * -0.85 : s2 * -(randOpen * 0.9); // cổng Ra Phố mở sẵn để đi qua mượt mà
      // Điểm cách bản lề u mét dọc cánh: cánh chạy về phía tâm cổng (-s2 theo x), xoay quanh trục đứng tại bản lề
      const L = (u: number): [number, number, number] => [
        hinge - s2 * Math.cos(open) * u,
        0,
        zf + s2 * Math.sin(open) * u,
      ];
      for (const y of [0.15, 0.95, 1.75]) {
        const [x0, , z0] = L(leafW / 2);
        add(
          gateColor,
          box(leafW, 0.06, 0.05),
          [x0, y, z0],
          E(0, open, 0),
          0.03,
        );
      }
      for (let b = 0; b <= 8; b++) {
        const [x, , z] = L(0.04 + (b / 8) * (leafW - 0.08));
        add(
          gateColor,
          box(0.03, 1.75, 0.03),
          [x, 0.95, z],
          E(0, open, 0),
          0.03,
        );
        add(
          gateColor,
          new THREE.ConeGeometry(0.035, 0.12, 4),
          [x, 1.9, z],
          E(0, open, 0),
          0.03,
        );
      }
    }
    lot += w;
  }
  // Trước cổng vườn mình: 2 ghế đá cạnh ngõ — chỗ khách/NPC đứng chờ. Cây cổ thụ che bóng sẽ đặt khi có mô hình (prompt cổ thụ).
  for (const { x: bx } of GARDEN_BENCH_SEATS) {
    add(
      "stoneBench",
      box(1.5, 0.12, 0.45),
      [bx, 0.45, LANE.z1 - 0.7],
      E(0, 0, 0),
      0.04,
    );
    for (const s2 of [-1, 1])
      add(
        "stoneBench",
        box(0.15, 0.45, 0.4),
        [bx + s2 * 0.6, 0.22, LANE.z1 - 0.7],
        E(0, 0, 0),
        0.04,
      );
  }
  for (let x = -66; x < 66; x += 3 + r01() * 9)
    if (Math.abs(x - BANYAN.x) > 9)
      around(x + rnd() * 2, LANE.z1 + 5 + r01() * 16);

  for (const trim of trims) trim();
  return { geos: finish(), plants };
}
