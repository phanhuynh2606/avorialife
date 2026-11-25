import type { Point, Rect } from "./world";

export const HANG_HANH = "hang_hanh";
export const HANG_HANH_NAME = "Phố cổ Hàng Hành";
export const HANG_HANH_ENTRY = { x: 24, y: 36 };
export const HANG_HANH_ORIGIN = { x: 72, y: 76 };
export const HANG_HANH_SHORE = 27.8;
export const HANG_HANH_SIZE = {
  w: 144,
  d: HANG_HANH_ORIGIN.y + HANG_HANH_SHORE,
};

export const h01 = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h / 4294967296;
};

export interface PlotDef {
  id: string;
  /** Tâm cạnh mặt tiền trên mặt phẳng XZ */
  x: number;
  z: number;
  /** Hướng pháp tuyến mặt tiền nhìn ra phố (radian, 0 = +Z) */
  yaw: number;
  w: number;
  d: number;
  alley?: boolean;
  far?: boolean;
}

/** Danh sách lô gọn: Phố chính dài 72 m (2 bên), Ngõ 42 Tây (chữ L), Ngõ Phở Đông, dãy chặn Bắc & bờ đối diện Hồ. */
export function buildCompactLayout(): PlotDef[] {
  const plots: PlotDef[] = [];

  // Helper xếp 1 dãy nhà sát vai nhau (bít kín khe hở), chừa đúng khoảng gap làm ngõ
  const addRow = (
    prefix: string,
    start: number,
    end: number,
    fixed: number,
    axis: "z" | "x",
    yaw: number,
    depth: number,
    gaps: readonly [number, number][],
    opts: { alley?: boolean; far?: boolean; minW?: number; maxW?: number } = {},
  ) => {
    let cur = start;
    let idx = 0;
    const minW = opts.minW ?? 3.6;
    const maxW = opts.maxW ?? 5.2;
    while (cur < end - 2.4) {
      const hitGap = gaps.find(([g0, g1]) => cur >= g0 - 0.5 && cur < g1);
      if (hitGap) {
        cur = hitGap[1];
        continue;
      }
      const nextGap = gaps.find(([g0]) => g0 > cur);
      const limit = nextGap ? Math.min(end, nextGap[0]) : end;
      const rem = limit - cur;
      if (rem < 2.4) break;
      let w = minW + h01(`${prefix}_${idx}_w`) * (maxW - minW);
      if (rem - w < 2.6) w = rem; // co giãn nhẹ để chạm khít mép ngõ/góc phố, không để khe trống chết
      const mid = cur + w / 2;
      plots.push({
        id: `${prefix}_${idx}`,
        x: axis === "z" ? fixed : mid,
        z: axis === "z" ? mid : fixed,
        yaw,
        w,
        d: depth,
        alley: opts.alley,
        far: opts.far,
      });
      cur += w;
      idx++;
    }
  };

  // 1. Dãy Tây phố chính (x = -6.3, mặt tiền hướng +X = Math.PI/2), mở Ngõ 42 tại z = [-24, -21.2]
  addRow("mainW", -56, 15, -6.3, "z", Math.PI / 2, 9.5, [[-24, -21.2]]);
  // 2. Dãy Đông phố chính (x = +6.3, mặt tiền hướng -X = -Math.PI/2), mở Ngõ Phở tại z = [-38, -35.4]
  addRow("mainE", -56, 15, 6.3, "z", -Math.PI / 2, 9.5, [[-38, -35.4]]);

  // 3. Ngõ 42 Hàng Hành (bên Tây, đi sâu vào -X từ x=-15.8 đến -36, lòng ngõ rộng 2.8 m: z=-24..-21.2)
  addRow("ngo42N", -36, -15.8, -24.0, "x", 0, 7.5, [], {
    alley: true,
    minW: 3.4,
    maxW: 4.5,
  });
  addRow("ngo42S", -36, -15.8, -21.2, "x", Math.PI, 7.5, [], {
    alley: true,
    minW: 3.4,
    maxW: 4.5,
  });
  // Nhà chặn cuối Ngõ 42 (x=-36, hướng +X) tạo ngõ cụt/chữ L ấm cúng không hở khoảng trắng
  plots.push({
    id: "ngo42_end",
    x: -36,
    z: -22.6,
    yaw: Math.PI / 2,
    w: 6.0,
    d: 7.0,
    alley: true,
  });

  // 4. Ngõ Phở (bên Đông, x=+15.8..+32, lòng ngõ rộng 2.6 m: z=-38..-35.4)
  addRow("ngoPN", 15.8, 32, -38.0, "x", 0, 7.0, [], {
    alley: true,
    minW: 3.4,
    maxW: 4.4,
  });
  addRow("ngoPS", 15.8, 32, -35.4, "x", Math.PI, 7.0, [], {
    alley: true,
    minW: 3.4,
    maxW: 4.4,
  });
  plots.push({
    id: "ngoP_end",
    x: 32,
    z: -36.7,
    yaw: -Math.PI / 2,
    w: 5.5,
    d: 7.0,
    alley: true,
  });

  // 5. Dãy phố cắt ngang phía Bắc (Hàng Gai, z = -64, mặt tiền hướng +Z) chặn kín tầm nhìn cuối phố
  addRow("north", -32, 32, -64, "x", 0, 10, [], { minW: 4.0, maxW: 5.6 });

  // 6. Dãy nhà ven hồ phía Tây & Đông đường ven hồ (z = 15, mặt tiền nhìn ra Hồ Gươm hướng +Z)
  addRow("lakeW", -48, -15.8, 15, "x", 0, 10, [], { minW: 4.2, maxW: 5.8 });
  addRow("lakeE", 15.8, 48, 15, "x", 0, 10, [], { minW: 4.2, maxW: 5.8 });

  // 7. Dãy nhà bờ đối diện Hồ Gươm (z = 92, mặt tiền hướng -Z) khóa kín đường chân trời qua hồ
  addRow("farShore", -62, 62, 92, "x", Math.PI, 12, [], {
    far: true,
    minW: 5.5,
    maxW: 8.0,
  });

  return plots;
}

export function hangHanhPoint(x: number, z: number): Point {
  return { x: x + HANG_HANH_ORIGIN.x, y: z + HANG_HANH_ORIGIN.y };
}

export function isHangHanhShop(plot: PlotDef) {
  return !plot.far && h01(plot.id + "sp") < (plot.alley ? 0.28 : 0.68);
}

export function hangHanhShopDepth(plot: PlotDef) {
  return isHangHanhShop(plot) && plot.w >= 2.8
    ? Math.min(3.8, plot.d - 1.2)
    : 0;
}

export function hangHanhSolids(): Rect[] {
  // Các mặt tiền của layout xoay theo bội số 90°, nên va chạm vẫn là hình chữ nhật.
  return buildCompactLayout()
    .filter((plot) => !plot.far)
    .flatMap((plot) => {
      const sin = Math.round(Math.sin(plot.yaw));
      const cos = Math.round(Math.cos(plot.yaw));
      const box = (
        left: number,
        right: number,
        back: number,
        front: number,
      ) => {
        const a = hangHanhPoint(
          plot.x + cos * left + sin * back,
          plot.z - sin * left + cos * back,
        );
        const b = hangHanhPoint(
          plot.x + cos * right + sin * front,
          plot.z - sin * right + cos * front,
        );
        return {
          x: Math.min(a.x, b.x),
          y: Math.min(a.y, b.y),
          w: Math.abs(a.x - b.x),
          h: Math.abs(a.y - b.y),
        };
      };
      const half = plot.w / 2;
      const recess = hangHanhShopDepth(plot);
      const rear = box(-half, half, -plot.d, -recess);
      if (!recess) return [rear];
      return [
        rear,
        box(-half, -half + 0.22, -recess, 0),
        box(half - 0.22, half, -recess, 0),
        box(-half + 0.38, half * 0.38, -recess + 0.82, -recess + 1.42),
      ];
    });
}
