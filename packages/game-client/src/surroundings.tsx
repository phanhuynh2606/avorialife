// Cảnh quanh vườn riêng (Notion 28.6: vườn là không gian riêng trong Xóm Vườn, phố Z1 là zone khác).
// Gần: ngõ bê tông Xóm Vườn trước cổng + cổng vườn nhà bên kia ngõ; sau/hông là vườn hàng xóm (bờ dâm bụt, nhà cấp 4 mái ngói,
// tre, chuối, cây tán tròn). Xa (90–160 m): dải mái nhà ống + khối nhà cao mờ trong sương, chỉ để nhìn.
// Phố thật (nhà ống chi tiết, cột điện) dựng ở zone Z1 khi làm task 23, không đặt ở đây.
import { useDispose } from "./hooks/use-dispose";
import { Suspense, useEffect, useMemo, useRef } from "react";
import * as THREE from "three/webgpu";
import { useFrame } from "@react-three/fiber";
import { useTexture } from "@react-three/drei";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { FARM_NPCS } from "@avoria/game-config";
import { E, makeKit, v } from "./kit";
import { CardsMesh, card, foliage, Tree, type TreeKind } from "./trees";

const HW = 22,
  HD = 18;
// Ngõ bê tông 5,5 m sát rào trước (đủ 2 người đứng nói chuyện + 1 xe máy đi qua); trước cổng nới thành khoảng sân
export const LANE = { z0: HD + 0.8, z1: HD + 6.3 };
// Cổng sắt hai cột trắng mũ ngói đỏ đối diện ngõ (lô bên phải, x ≈ 18,26): dùng chung cho cổng "Ra Phố" và vùng đi qua cổng
// Ghế đá trước cổng vườn: mặt ghế quay về phía vườn (-Z) để bấm "Ngồi" như ghế ngoài phố.
export const GARDEN_BENCH_SEATS = [-7.3, -2.8].map((x) => ({ x, z: LANE.z1 - 0.7, yaw: Math.PI }));
export const CITY_GATE = { x: 18.26, z: LANE.z1 + 0.9, halfW: 1.05 } as const;
// Cây đa đầu xóm: bên kia ngõ, chếch góc trái vườn; quanh gốc là sân đất trống (bán kính ~7 m), không lô nhà nào lấn
const BANYAN = { x: -27, z: HD + 6.3 + 5 };
// Khoảng x tiệm Chú Sáu / lán Anh Tín (rộng 4 m + xe ba gác) đứng sau lưng NPC
// chỉ NPC có tiệm ngoài ngõ (Bà Tư đứng trong vườn, không có tiệm)
const SHOPS = [FARM_NPCS.sau, FARM_NPCS.tin].map(
  (n) => [n.position[0] - 3.4, n.position[0] + 3.4] as const,
);

const COLORS = {
  hedgeCards: "#bfe09a",
  hedgeCore: "#456f2c",
  hibiscusCards: "#ffffff",
  wall: "#efd9a0",
  wallB: "#e7c58e",
  tile: "#b65a35",
  bamboo: "#9fb53c",
  leaf: "#6aa338",
  trunk: "#6b5236",
  fence: "#b07a45",
  post: "#8a5a34",
  far: "#a9b8bf",
  farRoof: "#9aa9b0",
  oldRoof: "#a8705a",
  pillar: "#e9e2d2",
  pillarBase: "#b9b0a0",
  gate: "#2f5a46",
  gateBlue: "#35607a",
  gateRust: "#7a3f2c",
  bambooFence: "#c9a55a",
  stoneBench: "#b8b2a6",
} as const;

function build() {
  const { add, box, rod, rnd, finish } = makeKit(COLORS, 53);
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

  /** Nhà cấp 4 hàng xóm: thân vôi vàng, mái ngói 2 mái. */
  const cottage = (x: number, z: number, yaw: number) => {
    const w = 6 + r01() * 2,
      d = 5,
      h = 3;
    const R = E(0, yaw, 0);
    add(r01() > 0.5 ? "wall" : "wallB", box(w, h, d), [x, h / 2, z], R, 0.06);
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
        "wall",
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
    for (const s of [-1, 1]) {
      const wv = new THREE.Vector3(s * w * 0.3, 0, d / 2 + 0.02).applyEuler(R);
      add("gate", box(0.9, 0.9, 0.05), [x + wv.x, 1.6, z + wv.z], R, 0.05); // cửa sổ
    }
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

  return { geos: finish(), plants };
}

type PlantSpot = {
  kind: TreeKind;
  x: number;
  z: number;
  yaw: number;
  s: number;
};

// Ánh xạ sang 4 cột hàng đầu trong cay_ve_tay.webp: 0 = tán tròn, 1 = chuối, 2 = tre, 3 = đu đủ
const SPRITE_SPEC: Record<
  string,
  { col: number; w: number; h: number; tint?: string }
> = {
  mango: { col: 0, w: 3.1, h: 4.1, tint: "#84bd6c" },
  longan: { col: 0, w: 3.1, h: 4.1, tint: "#7ab464" },
  sau: { col: 0, w: 3.2, h: 4.3, tint: "#72aa5e" },
  banana: { col: 1, w: 2.3, h: 3.2 },
  bamboo: { col: 2, w: 3.2, h: 4.6 },
  papaya: { col: 3, w: 2.7, h: 3.8 },
};

/** Tạo 2 tấm giao chữ thập neo sát gốc (y=0) theo khung UV trong atlas cay_ve_tay.webp. */
function makeCrossedPlantGeo(col: number, w: number, h: number) {
  const u0 = col * 0.25 + 0.002;
  const u1 = (col + 1) * 0.25 - 0.002;
  const v0 = 0.746;
  const v1 = 0.994;
  const makeQuad = (ry: number) => {
    const g = new THREE.PlaneGeometry(w, h);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) > 0.5 ? u1 : u0, uv.getY(i) > 0.5 ? v1 : v0);
    }
    if (ry) g.rotateY(ry);
    g.translate(0, h * 0.45, 0);
    return g;
  };
  const a = makeQuad(0);
  const b = makeQuad(Math.PI / 2);
  const merged = mergeGeometries([a, b]);
  a.dispose();
  b.dispose();
  return merged;
}

/** Toàn bộ cây nền ngoài hàng rào gộp thành tối đa 4 InstancedMesh (không đổ bóng) để giảm draw call. */
function BackgroundPlants({ plants }: { plants: PlantSpot[] }) {
  const tex = useTexture("/textures/surroundings/cay_ve_tay.webp");
  tex.colorSpace = THREE.SRGBColorSpace;
  const groups = useMemo(() => {
    const byCol = new Map<
      number,
      { spot: PlantSpot; w: number; h: number; tint?: string }[]
    >();
    for (const spot of plants) {
      const spec = SPRITE_SPEC[spot.kind] ?? SPRITE_SPEC.mango!;
      const arr = byCol.get(spec.col) ?? [];
      arr.push({ spot, w: spec.w, h: spec.h, tint: spec.tint });
      byCol.set(spec.col, arr);
    }
    return [...byCol.entries()].map(([col, items]) => ({
      col,
      items,
      geo: makeCrossedPlantGeo(col, items[0]!.w, items[0]!.h),
    }));
  }, [plants]);

  useDispose(groups, (groups) => groups.forEach((g) => g.geo.dispose()));

  return (
    <>
      {groups.map(({ col, items, geo }) => (
        <PlantBatch key={col} geo={geo} tex={tex} items={items} />
      ))}
    </>
  );
}

function PlantBatch({
  geo,
  tex,
  items,
}: {
  geo: THREE.BufferGeometry;
  tex: THREE.Texture;
  items: { spot: PlantSpot; tint?: string }[];
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    const m = ref.current;
    if (!m) return;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    items.forEach(({ spot, tint }, i) => {
      dummy.position.set(spot.x, 0, spot.z);
      dummy.rotation.set(0, spot.yaw, 0);
      dummy.scale.setScalar(spot.s);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
      m.setColorAt(i, color.set(tint ?? "#ffffff"));
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [items]);
  return (
    <instancedMesh ref={ref} args={[geo, undefined, items.length]}>
      <meshStandardMaterial
        map={tex}
        alphaTest={0.5}
        side={THREE.DoubleSide}
        roughness={0.95}
      />
    </instancedMesh>
  );
}

/** Dải đường chân trời 2.5D ở xa (~122 m) thay cho hàng trăm khối hộp: 1 trụ hở, phản ứng sương & ngày/đêm tự nhiên. */
function skylineTexture() {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.clearRect(0, 0, 512, 128);
  let seed = 91;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // Lớp nhà cao mờ xa
  for (let x = 0; x < 512;) {
    const w = 14 + rnd() * 24;
    const h = 24 + rnd() * 58;
    g.fillStyle = rnd() > 0.5 ? "#9aa9b2" : "#a7b6be";
    g.fillRect(x, 128 - h, w - 2, h);
    x += w + rnd() * 8;
  }
  // Lớp mái ngói & rặng cây thấp phía trước
  for (let x = 0; x < 512;) {
    const w = 16 + rnd() * 18;
    const h = 14 + rnd() * 20;
    g.fillStyle = "#95a3aa";
    g.fillRect(x, 128 - h, w, h);
    if (rnd() > 0.45) {
      g.fillStyle = "#996957";
      g.fillRect(x - 1, 128 - h - 5, w + 2, 6);
    }
    x += w + 3 + rnd() * 10;
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.repeat.set(6, 1);
  return t;
}

/** Đom đóm bay nhẹ quanh vườn & bờ ao khi trời tối, chỉ dùng 1 InstancedMesh. */
function Fireflies({ night }: { night: number }) {
  const tex = useTexture("/textures/surroundings/particle_dom_dom.png");
  tex.colorSpace = THREE.SRGBColorSpace;
  const ref = useRef<THREE.InstancedMesh>(null);
  const seeds = useMemo(() => {
    let s = 37;
    const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    return Array.from({ length: 28 }, () => ({
      x: (r() - 0.5) * 38,
      y: 0.7 + r() * 2.1,
      z: (r() - 0.5) * 32,
      p: r() * Math.PI * 2,
      sp: 0.6 + r() * 0.9,
    }));
  }, []);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  useEffect(() => {
    const m = ref.current;
    if (!m) return;
    dummy.scale.setScalar(0);
    dummy.updateMatrix();
    for (let i = 0; i < seeds.length; i++) m.setMatrixAt(i, dummy.matrix);
    m.instanceMatrix.needsUpdate = true;
  }, [dummy, seeds.length, night]);
  useFrame(({ clock, camera }) => {
    const m = ref.current;
    if (!m || night <= 0.15) return;
    const t = clock.elapsedTime;
    for (let i = 0; i < seeds.length; i++) {
      const f = seeds[i]!;
      const pulse = 0.55 + 0.45 * Math.sin(t * f.sp * 2.2 + f.p);
      dummy.position.set(
        f.x + Math.sin(t * f.sp + f.p) * 0.6,
        f.y + Math.sin(t * f.sp * 1.4 + f.p) * 0.25,
        f.z + Math.cos(t * f.sp * 0.8 + f.p) * 0.6,
      );
      dummy.quaternion.copy(camera.quaternion);
      dummy.scale.setScalar((0.14 + 0.08 * pulse) * Math.min(1, night * 1.4));
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh
      ref={ref}
      args={[undefined, undefined, seeds.length]}
      visible={night > 0.15}
      frustumCulled={false}
    >
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial
        map={tex}
        transparent
        opacity={0.9}
        blending={THREE.AdditiveBlending}
        depthWrite={false}
        side={THREE.DoubleSide}
      />
    </instancedMesh>
  );
}

/** Bê tông ngõ đổ từng tấm 3 m, khe co giãn sẫm. */
function laneTexture(len: number) {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#b8b4ac";
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = i % 2 ? "#a6a29a" : "#c8c4bc";
    g.fillRect(Math.random() * 128, Math.random() * 128, 1.5, 1.5);
  }
  g.fillStyle = "#8c8880";
  g.fillRect(0, 0, 2, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(len / 3, 1);
  return t;
}

// Ngõ quanh vườn không đổi: dựng một lần cho cả phiên, vào lại vườn không tính lại (~0,4 s).
let built: ReturnType<typeof build> | undefined;

export function Surroundings({ night = 0 }: { night?: number }) {
  const { geos, plants } = (built ??= build());
  const laneTex = useMemo(() => laneTexture(140), []);
  const skyTex = useMemo(skylineTexture, []);
  return (
    <>
      <mesh
        rotation-x={-Math.PI / 2}
        position={[0, 0.03, (LANE.z0 + LANE.z1) / 2]}
        receiveShadow
      >
        <planeGeometry args={[140, LANE.z1 - LANE.z0]} />
        <meshStandardMaterial map={laneTex} roughness={0.95} />
      </mesh>
      <mesh position={[0, 12, 0]}>
        <cylinderGeometry args={[122, 122, 26, 36, 1, true]} />
        <meshStandardMaterial
          map={skyTex}
          alphaTest={0.5}
          side={THREE.BackSide}
          roughness={1}
        />
      </mesh>
      {geos.map(([p, g]) =>
        p.endsWith("Cards") ? (
          <Suspense key={p} fallback={null}>
            <CardsMesh g={g} part={p} castShadow={false} />
          </Suspense>
        ) : (
          // Đồ ở xa và nhà hàng xóm không đổ bóng: vùng bóng chỉ bao vườn, bóng xa bị cắt cạnh
          <mesh
            key={p}
            geometry={g}
            castShadow={
              p === "hedgeCore" ||
              p === "pillar" ||
              p.startsWith("gate") ||
              p === "stoneBench"
            }
            receiveShadow
          >
            <meshStandardMaterial
              vertexColors
              roughness={0.9}
              flatShading={p !== "far" && p !== "farRoof"}
            />
          </mesh>
        ),
      )}
      {/* Miếu dưới gốc đa quay ra ngõ (mặt trước mô hình là +z, ngõ nằm phía -z) */}
      <Tree
        kind="banyan"
        position={[BANYAN.x, 0, BANYAN.z]}
        rotationY={Math.PI}
        castShadow={false}
      />
      <Suspense fallback={null}>
        <BackgroundPlants plants={plants} />
        <Fireflies night={night} />
      </Suspense>
    </>
  );
}
