import { HANOI_OFFSET, HANOI_SURFACE, serviceLots } from "@avoria/game-config";
import type { PropBox } from "./prop-colliders";

export const CITY_PROPS: {
  name: keyof typeof STALL_DEPTH;
  position: [number, number, number];
  size: number;
  rotationY?: number;
}[] = [
  // Đặt dọc vỉa hè Hàng Đào, cách lối vào chợ 7 m để chừa khoảng đi bộ.
  { name: "sap_hoa_qua", position: [33.51, HANOI_SURFACE.sidewalk, -490.57], size: 1.85, rotationY: -1.318 },
  // Sạp trái cây đặt ngay cạnh Tiệm Tiện Lợi Cô Mai
  { name: "sap_hoa_qua", position: [serviceLots.tiem_tien_loi[0] + 3.4, HANOI_SURFACE.footway, serviceLots.tiem_tien_loi[1] + 0.2], size: 2.05 },
  // Xe nước mía bên Quán Trà Đá Bà Tư & Quán Ăn Vặt
  { name: "xe_mia", position: [serviceLots.tra_da_ba_tu[0] + 3.2, HANOI_SURFACE.footway, serviceLots.tra_da_ba_tu[1] - 0.3], size: 1.75 },
  { name: "xe_mia", position: [serviceLots.quan_an_vat[0] - 2.5, HANOI_SURFACE.greenery, serviceLots.quan_an_vat[1] - 1.0], size: 1.75 },
];

export const DONG_KINH_SQUARE = { x: 61.5, y: -426.1 };

// Tỉ lệ sâu/rộng đo từ GLB: sạp 0,89 × 0,45, xe nước mía 0,73 × 0,47. Model được kéo ngang tới `size`.
const STALL_DEPTH = { sap_hoa_qua: 0.508, xe_mia: 0.637 } as const;

// Vị trí đã kiểm chứng hình học trên HANOI_MAP: không đè nhà OSM, không lấn lòng đường/mặt hồ, chừa sạch NPC & lối đi.
export const POLYFORK_MOPEDS: readonly (readonly [number, number, number, number])[] = [
  [-114, HANOI_SURFACE.sidewalk, 122.4, 1.4],
  [-74, HANOI_SURFACE.sidewalk, 114.8, -1.6],
  [268.5, HANOI_SURFACE.sidewalk, 244.5, -0.35],
  [221, HANOI_SURFACE.sidewalk, 328.5, 1.36],
  [348, HANOI_SURFACE.sidewalk, 145, -1.4],
  [-27, HANOI_SURFACE.sidewalk, 349, -0.31],
];

export const POLYFORK_BINS: readonly (readonly [number, number, number, number])[] = [
  [-107, HANOI_SURFACE.sidewalk, 121.5, 0.2],
  [-118, HANOI_SURFACE.sidewalk, 123.5, 0.1],
  [-92, HANOI_SURFACE.sidewalk, 118, 0.2],
  [48, HANOI_SURFACE.footway, -14, 1.5],
  [51.5, HANOI_SURFACE.footway, 38, 1.4],
  [116, HANOI_SURFACE.footway, 246, 0],
  [192, HANOI_SURFACE.footway, 256, -0.3],
  [238, HANOI_SURFACE.footway, 168, -1.6],
];

// Ghế viết tay quanh công viên, quảng trường và tuyến Hàng Trống.
export const CITY_BENCH_SPOTS = [
  [serviceLots.cong_vien[0] - 4, serviceLots.cong_vien[1] - 3, 0.4],
  [serviceLots.cong_vien[0] + 4, serviceLots.cong_vien[1] - 3, -0.4],
  [serviceLots.quang_truong[0] - 5, serviceLots.quang_truong[1] - 4, 0.5],
  [serviceLots.quang_truong[0] + 5, serviceLots.quang_truong[1] - 4, -0.5],
  [-120.2, 122.2, 0],
  [-96.5, 121.5, Math.PI],
  [148, 252, 0.1],
  [184, 266, -0.25],
  [388.5, 69.5, 0.25],
  [388.5, 106.5, -0.25],
  ...Array.from({ length: 4 }, (_, i) => {
    const angle = (i * Math.PI) / 2 + Math.PI / 4;
    return [
      DONG_KINH_SQUARE.x + 10.4 * Math.sin(angle),
      DONG_KINH_SQUARE.y + 10.4 * Math.cos(angle),
      angle + Math.PI,
    ] as const;
  }),
] as const;

// Kích thước đo từ GLB: xe máy 0,66 × 1,80, thùng rác 0,89 × 0,95 (rộng × sâu, mét).
const MOPED_FEET = { halfL: 0.33, halfD: 0.9 };
const BIN_FEET = { halfL: 0.45, halfD: 0.47 };
const placed = ([x, , z, yaw]: readonly [number, number, number, number], feet: { halfL: number; halfD: number }): PropBox => ({
  x: x + HANOI_OFFSET.x, z: z + HANOI_OFFSET.y, yaw, ...feet,
});

/** Chân các món đặt tay (toạ độ thế giới) để người đi bộ và xe không đi xuyên. */
export const CITY_PROP_BOXES: readonly PropBox[] = [
  // sạp/xe nước mía dựng ở toạ độ bản đồ, tâm hộp bao nằm ngay tại vị trí đặt
  ...CITY_PROPS.map(({ name, position: [x, , z], size, rotationY = 0 }): PropBox => ({
    x: x + HANOI_OFFSET.x, z: z + HANOI_OFFSET.y, yaw: rotationY, halfL: size / 2, halfD: (size * STALL_DEPTH[name]) / 2,
  })),
  ...POLYFORK_MOPEDS.map((moped) => placed(moped, MOPED_FEET)),
  ...POLYFORK_BINS.map((bin) => placed(bin, BIN_FEET)),
];
