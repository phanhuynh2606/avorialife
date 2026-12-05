import { THE_HUC } from "./hanoi-bridge";
import { HANOI_LANDMARK_POSE } from "./hanoi-planning";
import type { Point, Polygon } from "./hanoi-walk";

export const NGOC_SON = { x: 144, y: -275, name: "Đền Ngọc Sơn" };
export const DAC_NGUYET_LAU = {
  x: 160.3,
  y: -282.65,
  rotY: Math.atan2(
    THE_HUC.shore.x - THE_HUC.island.x,
    THE_HUC.shore.y - THE_HUC.island.y,
  ),
} as const;

export const HANOI_PARK_LANDMARKS = {
  tuong_duc_me: { x: -171.5, y: -72.9, rotY: 1.9 },
  tuong_dai_ly_thai_to: { x: 364, y: 85, rotY: -Math.PI / 2 },
  nha_bat_giac: { x: 388, y: 85, rotY: 0 },
  thap_hoa_phong: { x: 240, y: 213, rotY: 0.15 },
  dai_vua_le: { x: -4.3, y: -89.6, rotY: Math.PI / 2 },
  cam_tu_quan: { x: 285, y: -313.4, rotY: -Math.PI / 2 },
} as const;

const PAVILION_RADIUS = 6.5;
const PAVILION_DECK_RADIUS = PAVILION_RADIUS + 0.2;
const PAVILION_PLINTH = 1.2;
const PAVILION_CAP = 0.15;
const PAVILION_STAIR_WIDTH = 2.4;
const PAVILION_TREAD = 0.6;
const PAVILION_ANGLE = Math.PI / 8;
const PAVILION_APOTHEM = PAVILION_DECK_RADIUS * Math.cos(PAVILION_ANGLE);
const PAVILION_HALF_EDGE = PAVILION_APOTHEM * Math.tan(PAVILION_ANGLE);
export const HANOI_PAVILION = {
  radius: PAVILION_RADIUS,
  deckRadius: PAVILION_DECK_RADIUS,
  plinth: PAVILION_PLINTH,
  cap: PAVILION_CAP,
  angle: PAVILION_ANGLE,
  stairs: Array.from({ length: 4 }, (_, i) => ({
    width: PAVILION_STAIR_WIDTH,
    depth: PAVILION_TREAD,
    z: PAVILION_APOTHEM + (i + 0.5) * PAVILION_TREAD,
    rise: PAVILION_PLINTH * (4 - i) / 4,
  })),
  rails: Array.from({ length: 8 }, (_, side) => side * 2 * PAVILION_ANGLE).flatMap((yaw) => {
    const z = PAVILION_APOTHEM - 0.13;
    const halfGap = PAVILION_STAIR_WIDTH / 2;
    if (yaw !== 0) return [{ yaw, z, from: -PAVILION_HALF_EDGE, to: PAVILION_HALF_EDGE }];
    return [
      { yaw, z, from: -PAVILION_HALF_EDGE, to: -halfGap },
      { yaw, z, from: halfGap, to: PAVILION_HALF_EDGE },
    ];
  }),
};

export function pavilionFootHeight(point: Point, baseY: number) {
  const { x, y } = HANOI_PARK_LANDMARKS.nha_bat_giac;
  const dx = Math.abs(point.x - x), dz = Math.abs(point.y - y);
  if (dx <= PAVILION_APOTHEM && dz <= PAVILION_APOTHEM &&
      dx + dz <= PAVILION_APOTHEM * Math.SQRT2) {
    return baseY + PAVILION_PLINTH + PAVILION_CAP;
  }
  const stair = HANOI_PAVILION.stairs.find(({ width, depth, z }) =>
    dx <= width / 2 && Math.abs(point.y - y - z) <= depth / 2 + 1e-7,
  );
  return stair && baseY + stair.rise;
}

// Meters in build-cong-chao.py. Only X scales to fit each boulevard.
export const HANOI_WELCOME_ARCH = {
  pierOffset: 8,
  pierHalfWidth: 0.4,
  pierHalfDepth: 0.63,
  beamBottom: 5.55,
} as const;

export const HANOI_WELCOME_ARCHES = [
  { street: "Phố Đinh Tiên Hoàng", x: 133.59, y: -393.88, rotY: -1.6999, span: 20.35,
    subtitle: "PHỐ ĐINH TIÊN HOÀNG · CỬA NGÕ HỒ HOÀN KIẾM" },
  { street: "Phố Lê Thái Tổ", x: 46.42, y: 151.04, rotY: 0.24381, span: 22.6,
    subtitle: "PHỐ LÊ THÁI TỔ · BỜ TÂY HỒ HOÀN KIẾM" },
  { street: "Phố Tràng Tiền", x: 171.58, y: 288.23, rotY: 1.26558, span: 11.7,
    subtitle: "PHỐ TRÀNG TIỀN · PHỐ VĂN HÓA & THƯƠNG MẠI" },
  { street: "Phố Đinh Tiên Hoàng", x: 258.16, y: 158.76, rotY: 2.98619, span: 11.56,
    subtitle: "PHỐ ĐINH TIÊN HOÀNG · KHÔNG GIAN VĂN HÓA HỒ GƯƠM" },
  { street: "Phố Lý Thái Tổ", x: 417.12, y: -209.35, rotY: 0.3254, span: 10.24,
    subtitle: "PHỐ LÝ THÁI TỔ · VƯỜN HOA & QUẢNG TRƯỜNG" },
  { street: "Phố Hàng Bài", x: 218.41, y: 371.51, rotY: 2.92743, span: 11.56,
    subtitle: "PHỐ HÀNG BÀI · QUẬN HOÀN KIẾM" },
] as const;

export const HANOI_WELCOME_ARCH_PIERS = HANOI_WELCOME_ARCHES.map((arch, index) => {
  const { pierHalfWidth, pierHalfDepth, pierOffset } = HANOI_WELCOME_ARCH;
  const scale = arch.span / (2 * pierOffset);
  return [-pierOffset, pierOffset].map((x, side): Polygon =>
    landmarkRectangle(arch, -430 - index * 2 - side, [
      (x - pierHalfWidth) * scale, -pierHalfDepth,
      (x + pierHalfWidth) * scale, pierHalfDepth,
    ]),
  );
});

function parkLandmarkObstacle(
  name: keyof typeof HANOI_PARK_LANDMARKS,
  id: number,
  points: readonly (readonly [number, number])[],
): Polygon {
  const { x, y, rotY } = HANOI_PARK_LANDMARKS[name];
  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);
  const outline = points.map(([u, v]) => ({
    x: x + u * cos + v * sin,
    y: y - u * sin + v * cos,
  }));
  return { id, outline: [...outline, outline[0]!] };
}

function parkLandmarkBase(
  name: keyof typeof HANOI_PARK_LANDMARKS,
  id: number,
  radius: number,
  sides: number,
  phase: number,
): Polygon {
  return parkLandmarkObstacle(name, id, Array.from({ length: sides }, (_, i) => {
    const angle = phase + (i * 2 * Math.PI) / sides;
    return [radius * Math.cos(angle), radius * Math.sin(angle)];
  }));
}

// Các đế GLB trong công viên nằm ngoài footprint nhà trong snapshot OSM.
export const PARK_LANDMARK_OBSTACLES = [
  parkLandmarkBase("tuong_duc_me", -420, 2.66, 32, 0),
  parkLandmarkBase("tuong_dai_ly_thai_to", -421, 7.6, 8, Math.PI / 8),
  parkLandmarkBase("thap_hoa_phong", -423, Math.hypot(3.3, 3.3), 4, Math.PI / 4),
  parkLandmarkBase("dai_vua_le", -424, 7, 8, Math.PI / 8),
  parkLandmarkObstacle("tuong_dai_ly_thai_to", -426, [[-7.8, -1.65], [7.8, -1.65], [7.8, 1.65], [-7.8, 1.65]]),
  parkLandmarkObstacle("tuong_dai_ly_thai_to", -427, [[-1.65, -7.8], [1.65, -7.8], [1.65, 7.8], [-1.65, 7.8]]),
  parkLandmarkObstacle("dai_vua_le", -428, [[-1.5, -7.2], [1.5, -7.2], [1.5, 7.2], [-1.5, 7.2]]),
  parkLandmarkObstacle("cam_tu_quan", -429, [[-6, -3.5], [6, -3.5], [6, 3.5], [-6, 3.5]]),
  // Sàn và bậc đi được, collider theo lan can chừa lối cầu thang.
  ...HANOI_PAVILION.rails.map(({ yaw, from, to, z }, i) =>
    landmarkRectangle({ ...HANOI_PARK_LANDMARKS.nha_bat_giac, rotY: yaw }, -450 - i,
      [from, z - 0.12, to, z + 0.12])),
];

// Bounds of solid pieces sampled from the placed GLBs at pedestrian height.
const LANDMARK_COLLISION: {
  pose: { x: number; y: number; rotY: number };
  rectangles: [number, number, number, number][];
}[] = [
  { pose: HANOI_LANDMARK_POSE.dinhTranBa, rectangles: [
    [-3.61, -3.42, -3.44, 3.42], [3.44, -3.42, 3.61, 3.42],
    [-3.52, -3.48, -1.43, -3.32], [1.43, -3.48, 3.52, -3.32],
    [-3.52, 3.32, -1.43, 3.48], [1.43, 3.32, 3.52, 3.48],
    ...[-1, 1].flatMap((s) => [-1, 1].flatMap((t): [number, number, number, number][] => ([
      [s * 1.33 - 0.30, t * 3.05 - 0.30, s * 1.33 + 0.30, t * 3.05 + 0.30],
      [s * 2.62 - 0.30, t * 2.53 - 0.30, s * 2.62 + 0.30, t * 2.53 + 0.30],
      [s * 3.23 - 0.31, t * 1.27 - 0.30, s * 3.23 + 0.31, t * 1.27 + 0.30],
    ]))),
  ] },
  { pose: HANOI_LANDMARK_POSE.kemTrangTien, rectangles: [[-6.06, -5.06, 6.06, 5.06]] },
  { pose: HANOI_LANDMARK_POSE.denBaKieu, rectangles: [
    [-5.12, -5.70, 5.12, 0.54], [-5.91, -6.45, -5.64, 5.75],
    [5.64, -6.45, 5.91, 5.75], [-5.55, -6.91, 5.55, -6.66],
    [-4.88, 5.36, -4.20, 6.07], [-1.88, 5.36, -1.20, 6.07],
    [1.20, 5.36, 1.88, 6.07], [4.20, 5.36, 4.88, 6.07],
    [-4.20, 5.65, -1.88, 5.85], [1.88, 5.65, 4.20, 5.85],
    [-0.30, 2.62, 0.30, 3.22],
  ] },
  { pose: { ...NGOC_SON, rotY: 0 }, rectangles: [
    [-8.60, -8.73, 8.47, 8.72],
    [-4.56, 8.72, 4.27, 9.56],
  ] },
  { pose: DAC_NGUYET_LAU, rectangles: [
    // Vách vòm, chân trụ và tường cánh theo build-dac-nguyet-lau.py sau khi scale GLB.
    [-2.56, -1.04, -1.17, 1.04], [1.17, -1.04, 2.56, 1.04],
    [-2.93, 0.70, -2.03, 1.47], [2.03, 0.70, 2.93, 1.47],
    [-4.20, -0.79, -2.48, 1.04], [2.48, -0.79, 4.20, 1.04],
  ] },
];
function landmarkRectangle(
  pose: { x: number; y: number; rotY: number },
  id: number,
  [left, back, right, front]: readonly [number, number, number, number],
): Polygon {
  const cos = Math.cos(pose.rotY);
  const sin = Math.sin(pose.rotY);
  return {
    id,
    outline: ([[left, back], [right, back], [right, front], [left, front], [left, back]] as const)
      .map(([x, z]) => ({ x: pose.x + x * cos + z * sin, y: pose.y - x * sin + z * cos })),
  };
}
export const ADJUSTED_LANDMARK_OBSTACLES = LANDMARK_COLLISION.flatMap(({ pose, rectangles }, group) =>
  rectangles.map((bounds, index) => landmarkRectangle(pose, -11200 - group * 100 - index, bounds)),
);
