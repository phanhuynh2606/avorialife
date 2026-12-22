export const HW = 22, // nửa rộng
  HD = 18, // nửa sâu
  PATH = 1.5; // nửa bề rộng lối đất

// Ruộng: lưới 8 × 6 = 48 ô riêng (tối đa Lv 20), mỗi ô 1 cây; thứ tự mở từ hàng sát lối đi chính ra sau
export const PLOT = { size: 1.1, gap: 0.25, cols: 8, rows: 6, cx: 11.75, cz: -9.75 };
export const plotCenters = Array.from({ length: PLOT.cols * PLOT.rows }, (_, i) => {
  const step = PLOT.size + PLOT.gap;
  return [
    PLOT.cx + ((i % PLOT.cols) - (PLOT.cols - 1) / 2) * step,
    PLOT.cz + ((PLOT.rows - 1) / 2 - Math.floor(i / PLOT.cols)) * step,
  ] as [number, number];
});

// Mép ao lượn tự nhiên (bầu dục + 2 nhịp sóng); `extra` > 0 ra ngoài bờ, < 0 vào trong nước. Trả [x, z] tương đối tâm ao
const POND_R = 4.6;
export function pondEdge(a: number, extra = 0): [number, number] {
  const r = POND_R * (1 + 0.1 * Math.sin(3 * a + 1) + 0.06 * Math.sin(5 * a + 2)) + extra;
  return [Math.cos(a) * r * 1.15, Math.sin(a) * r];
}

/** Số đo nhà theo cấp (m): thân rộng × sâu, hiên trước, chái bếp bên phải, cao tới nóc. Mọi nơi cần kích thước nhà đọc ở đây. */
const HOUSE_SIZES = [
  { W: 6, D: 4.5, porch: 0.6, wing: 0, height: 4.3 },
  { W: 9, D: 5.5, porch: 1.6, wing: 0, height: 4.9 },
  { W: 10, D: 6, porch: 1.6, wing: 2.2, height: 7.4 },
] as const;
export const houseSize = (level: number) => HOUSE_SIZES[Math.min(3, Math.max(1, level)) - 1]!;
/** Chậu cây hai bên bậc thềm: sát chân bệ đá hiên. */
export const potLine = (level: number) => {
  const { D, porch } = houseSize(level);
  return FARM.house[2] + D / 2 + porch + 0.65;
};
/** Hai chum nước [x, z] hông trái nhà, sau lưng rương để không chặn lối tới rương. */
export const yardJars = (level: number) => [0, 1].map((k) => [courtyard(level).x0 + 0.6 + k * 0.95, FARM.chest[2] - 1.35 + k * 0.15] as const);
/** Đôi đèn sân nhà cấp 3: lệch tâm nhà theo x, cách mép hiên ra sân. */
export const YARD_LAMP = { x: 3.4, out: 0.55 };
// Chuối sau nhà, đu đủ hông trái: đứng ngoài chân nhà mọi cấp, không che chái bếp
export const HOUSE_TREES = { banana: [[-4.7, -17.1], [-2.7, -17]], papaya: [[-17.3, -15.3], [-19.3, -13.6]] } as const;
/** Dây phơi quần áo: x và hai đầu z, ở góc trái sau cây khế. */
export const CLOTHESLINE = { x: -20.7, z0: -12.9, z1: -9.9 };

/** Sân gạch trước nhà rộng hơn thân nhà 2,5 m mỗi bên, từ chân tường tới cách rào trong 2,8 m; ngõ gạch rộng 2,2 m. */
export function courtyard(houseLevel: number) {
  const [hx, , hz] = FARM.house;
  const { W, D } = houseSize(houseLevel);
  return { x0: hx - W / 2 - 2.5, x1: hx + W / 2 + 2.5, z0: hz + D / 2, z1: -PATH - 2.8, walkW: 2.2 };
}

type FenceSeg = [[number, number], [number, number], [number, number][]];
export const FARM_FENCE_MAX_HEIGHT = 1.2;
export const FARM_FENCE_RAIL_TOP = 0.76;
/** Rào trong (đầu mút x,z + khe theo t 0–1); dùng chung cho dựng hình và va chạm người chơi (player.tsx). */
export function innerFences(houseLevel: number): FenceSeg[] {
  const zl = HW - PATH,
    zd = HD - PATH;
  const gap = (len: number, at: number, w = 3): [number, number] => [(at - w / 2) / len, (at + w / 2) / len];
  return [
    [[-HW, -PATH], [-PATH, -PATH], [gap(zl, FARM.house[0] + HW, courtyard(houseLevel).walkW + 0.2)]],
    [[PATH, -HD], [PATH, -PATH], [gap(zd, zd - 4)]],
    [[PATH, -PATH], [HW, -PATH], [gap(zl, zl / 2)]],
    [[PATH, PATH], [HW, PATH], []],
    [[PATH, PATH], [PATH, HD], [gap(zd, zd / 2)]],
  ];
}

/** Chân nhà theo cấp (thân + hiên + bệ đá; cấp 3 thêm chái bếp riêng), các hình chữ nhật [x0, z0, x1, z1]; khớp house.tsx. */
export function houseFootprint(level: number): [number, number, number, number][] {
  const [hx, , hz] = FARM.house;
  const { W, D, porch, wing } = houseSize(level);
  const main: [number, number, number, number] = [hx - W / 2 - 0.2, hz - D / 2 - 0.2, hx + W / 2 + 0.2, hz + D / 2 + porch + 0.2];
  // chái bếp chỉ sâu tới D/2 + 0,3 (không chặn khoảng sân trước chái)
  if (!wing) return [main];
  return [main, [hx + W / 2, hz - D / 2 - 0.2, hx + W / 2 + wing + 0.2, hz + D / 2 + 0.5]];
}

/** Kích thước vườn dùng chung cho dựng hình và va chạm: nửa rộng/nửa sâu rào ngoài, nửa bề rộng lối, khe cổng chính & cửa hông trái. */
export const FARM_BOUNDS = { HW, HD, PATH, gateW: 3.4, sideGateZ: 12.5, sideGateW: 2.4 };

// Đa giác mép bờ đất ao (cách mép nước danh nghĩa 0,5 m), đỉnh theo toạ độ tương đối tâm ao
const POND_POLY = Array.from({ length: 64 }, (_, i) => pondEdge((i / 64) * Math.PI * 2, 0.5));
/** Khoảng cách vuông góc từ (x, z) vào trong mép bờ đất ao (âm = ở ngoài ao). */
export function pondInset(x: number, z: number) {
  const px = x - FARM.pond[0],
    pz = z - FARM.pond[2];
  let inside = false,
    near = Infinity;
  for (let i = 0, j = POND_POLY.length - 1; i < POND_POLY.length; j = i++) {
    const [ax, az] = POND_POLY[i]!,
      [bx, bz] = POND_POLY[j]!;
    if (az > pz !== bz > pz && px < ((bx - ax) * (pz - az)) / (bz - az) + ax) inside = !inside;
    const dx = bx - ax,
      dz = bz - az;
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz)));
    near = Math.min(near, Math.hypot(px - ax - dx * t, pz - az - dz * t));
  }
  return inside ? near : -near;
}
/** Điểm (x, z) nằm trong bờ ao, hoặc cách mép bờ (khoảng cách vuông góc tới cạnh đa giác) dưới `margin`. */
export const insidePond = (x: number, z: number, margin = 0) => pondInset(x, z) > -margin;

// Lòng ao: bờ thoai thoải từ mép bờ đất xuống đáy bùn sâu 0,9 m cách mép 2,4 m; mặt nước thấp hơn mặt cỏ 12 cm
// nên mép nước tự nằm trên dốc bờ (~0,6 m trong mép bờ đất), không còn đường cắt cứng
export const POND_LEVEL = -0.12;
const POND_DEEP = 0.9;
export const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const pondFloor = (x: number, z: number) => {
  const t = pondInset(x, z);
  return t <= 0 ? 0 : -POND_DEEP * smooth(0, 2.4, t);
};

// Bụi tre 4 góc vườn: dùng chung cho dựng hình (farm.tsx) và va chạm (player-walk.ts)
export const BAMBOO_SPOTS: readonly (readonly [number, number])[] = [
  [-20, -16],
  [-20.3, 3],
  [20, -16.3],
  [20.3, 9],
];

/** Vị trí đặt công trình theo khu; trang chơi và trang thử dùng chung để khỏi lệch nhau. */
export const FARM = {
  house: [-10, 0, -13] as [number, number, number],
  tree: [-18.3, 0, -8.6] as [number, number, number],
  // cây táo/cam mua ở bảng Nhà & Vườn: dãy trái vườn, tránh bụi tre và ao
  orchard: { tree_apple: [-18.8, 0, -1.5], tree_orange: [-19.3, 0, 9.5] } as Record<string, [number, number, number]>,
  pond: [-10.5, 0, 8.5] as [number, number, number],
  coop: [15, 0, 6] as [number, number, number],
  // khu chăn nuôi gom ở góc phải trước cùng chuồng gà: chuồng bò sát rào ngoài, quay cửa vào trong (xoay π);
  // chuồng lợn cạnh lối vào, trái chuồng gà
  cowBarn: [14, 0, 15.3] as [number, number, number],
  pigSty: [7, 0, 6] as [number, number, number],
  // giếng góc phải trước sân, ngoài chân nhà mọi cấp
  well: [-4.2, 0, -4.9] as [number, number, number],
  // nhà tắm 2×2 m sát rào trái, sau bàn trà, cửa quay ra lối giữa (+z); không che mặt tiền nhà
  bath: [-19.7, 0, -5.3] as [number, number, number],
  // rương Nhà kho hông trái nhà; bếp lò trước chái bếp nhà cấp 3 (chái chiếm x −5…−2,6, z tới −9,5);
  // bảng Nhật ký vườn mép phải sân, giữa chái và giếng
  chest: [-16.3, 0, -9.8] as [number, number, number],
  stove: [-3.9, 0, -8.4] as [number, number, number],
  logBoard: [-2.7, 0, -6.7] as [number, number, number],
  // xuất hiện giữa lối đất, cách cổng 7 m: camera sau lưng (5,5 m) vẫn nằm trong sân, không lọt vào mái cổng
  spawn: [0, 0, 11] as [number, number, number],
  /** Tâm 48 ô đất theo thứ tự mở khóa (ô 0 sát lối đi). */
  plots: plotCenters,
  /** Cạnh ô đất (m). */
  plotSize: PLOT.size,
  /** Mặt luống sát sân để nhân vật đứng ở Y=0 không bị che chân. */
  plotSoilTop: 0.004,
};
