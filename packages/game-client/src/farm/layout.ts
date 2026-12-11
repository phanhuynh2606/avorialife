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

/** Sân gạch trước nhà rộng hơn thân nhà 2,5 m mỗi bên, từ chân tường tới cách rào trong 2,8 m; ngõ gạch rộng 2,2 m. */
export function courtyard(houseLevel: number) {
  const [hx, , hz] = FARM.house;
  const W = houseLevel === 1 ? 5 : 7.2,
    D = houseLevel === 1 ? 4 : 4.5;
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
  const W = level === 1 ? 5 : 7.2,
    D = level === 1 ? 4 : 4.5,
    porch = level === 1 ? 0.5 : 1.4;
  const main: [number, number, number, number] = [hx - W / 2 - 0.2, hz - D / 2 - 0.2, hx + W / 2 + 0.2, hz + D / 2 + porch + 0.2];
  // chái bếp cấp 3: rộng 2 m bên phải, chỉ sâu tới D/2 + 0,3 (không chặn khoảng sân trước chái)
  if (level !== 3) return [main];
  return [main, [hx + W / 2, hz - D / 2 - 0.2, hx + W / 2 + 2.2, hz + D / 2 + 0.5]];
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
  house: [-10, 0, -12] as [number, number, number],
  tree: [-18.3, 0, -8.6] as [number, number, number],
  // cây táo/cam mua ở bảng Nhà & Vườn: dãy trái vườn, tránh bụi tre và ao
  orchard: { tree_apple: [-18.8, 0, -1.5], tree_orange: [-19.3, 0, 9.5] } as Record<string, [number, number, number]>,
  pond: [-10.5, 0, 8.5] as [number, number, number],
  coop: [15, 0, 6] as [number, number, number],
  // khu chăn nuôi gom ở góc phải trước cùng chuồng gà: chuồng bò sát rào ngoài, quay cửa vào trong (xoay π);
  // chuồng lợn cạnh lối vào, trái chuồng gà
  cowBarn: [14, 0, 15.3] as [number, number, number],
  pigSty: [7, 0, 6] as [number, number, number],
  // giếng góc sân trước nhà, ngoài chân nhà mọi cấp và cách rào lối giữa > 2 m
  well: [-4.4, 0, -5.4] as [number, number, number],
  // nhà tắm 2×2 m ở sân gạch trước-trái nhà, cửa quay ra lối giữa (+z)
  bath: [-15, 0, -6.2] as [number, number, number],
  // rương Nhà kho hông trái nhà; bếp lò trước chái bếp nhà cấp 3 (chái chiếm x −6,4…−4,2, z tới −9,25);
  // bảng Nhật ký vườn mép phải sân gạch, giữa chái và giếng
  chest: [-14.4, 0, -11] as [number, number, number],
  stove: [-5.3, 0, -8.5] as [number, number, number],
  logBoard: [-3.6, 0, -8.4] as [number, number, number],
  // xuất hiện giữa lối đất, cách cổng 7 m: camera sau lưng (5,5 m) vẫn nằm trong sân, không lọt vào mái cổng
  spawn: [0, 0, 11] as [number, number, number],
  /** Tâm 48 ô đất theo thứ tự mở khóa (ô 0 sát lối đi). */
  plots: plotCenters,
  /** Cạnh ô đất (m). */
  plotSize: PLOT.size,
  /** Mặt luống sát sân để nhân vật đứng ở Y=0 không bị che chân. */
  plotSoilTop: 0.004,
};
