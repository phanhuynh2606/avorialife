import type { HanoiPoint, HanoiPolygon } from "@avoria/game-config";
import type { FacadeAdd } from "./facade-french";

// Khoảng cách tới tim trục Hàng Khay – Tràng Tiền và Hàng Bài.
// Nhiều lô lớn và cả dãy Hàng Khay không có street trong snapshot.
export function retailFront(a: HanoiPoint, b: HanoiPoint, side: number) {
  const x = (a.x + b.x) / 2,
    z = (a.y + b.y) / 2;
  const dx = b.x - a.x,
    dz = b.y - a.y;
  const len = Math.hypot(dx, dz);
  if (len < 3) return false;
  const facing = (rx: number, rz: number) =>
    (dz * rx - dx * rz) * side > len * Math.hypot(rx, rz) * 0.78;
  if (x > 68 && x < 496) {
    const line =
      x < 233 ? 256.38 + (x - 70.48) * 0.315 : 315.46 + (x - 248.28) * 0.302;
    if (Math.abs(z - line) < 17 && facing(0.31 * (z - line), line - z))
      return true;
  }
  const axis = 228.78 - (z - 323.83) * 0.2175;
  if (
    z > 324 &&
    z < 416 &&
    Math.abs(x - axis) < 15 &&
    facing(axis - x, (axis - x) * 0.2175)
  )
    return true;
  const r = Math.hypot(x - 61.5, z + 426);
  return r < 54 && facing(61.5 - x, -426 - z);
}

export function retailFacade(
  add: FacadeAdd,
  width: number,
  height: number,
  variant: number,
  clear: boolean,
  terrace: boolean,
) {
  const bays = Math.max(1, Math.round(width / 3.3)),
    span = width / bays;
  const stone = ["#eee3cd", "#d7c4a7", "#edeae2"][variant]!;
  const metal = ["#715442", "#28443f", "#3d4954"][variant]!;
  const ground = Math.min(4.1, height * 0.58);
  const floors = Math.max(1, Math.round((height - ground) / 3.5));
  const pitch = (height - ground) / floors;
  const canopy = clear ? 0.63 : 0.16;
  add(0, height / 2, 0.019, width, height, 0.038, stone);
  for (let i = 0; i < bays; i++) {
    const center = span * (i + 0.5) - width / 2;
    const pane = span - 0.26;
    add(
      center,
      ground * 0.4,
      0.064,
      pane,
      ground * 0.76,
      0.055,
      "#34505b",
      "glass",
    );
    // Tủ trưng bày có hậu tường ấm và chân đế, khung tối ở hai cạnh.
    const display = pane * 0.35;
    const offset = center + (i % 2 === 0 ? -1 : 1) * pane * 0.235;
    add(
      offset,
      ground * 0.42,
      0.102,
      display,
      ground * 0.49,
      0.025,
      "#ddc29b",
      "glass",
    );
    add(
      offset,
      ground * 0.38,
      0.124,
      display * 0.42,
      ground * 0.29,
      0.025,
      variant === 1 ? "#9a654c" : "#f3e5c7",
    );
    add(offset, ground * 0.22, 0.14, display, 0.13, 0.07, "#ffdfa7", "lit");
    // Kệ có chiều sâu và từng chồng hàng sau khung kính thay cho tấm trưng bày trống.
    if (clear && display > 0.55) {
      for (let row = 0; row < 3; row++) {
        const y = ground * (0.25 + row * 0.125);
        add(offset, y, 0.205, display, 0.055, 0.22, "#845637");
        for (let col = 0; col < 3; col++) {
          const h = 0.18 + ((row + col + i) % 3) * 0.06;
          const tint = ["#c07546", "#e5bd62", "#6e9679", "#ae4241"][(i + col + row * 3) % 4]!;
          add(offset + (col - 1) * display * 0.3, y + 0.025 + h / 2, 0.21, display * 0.26, h, 0.13, tint);
        }
      }
    }
    add(center, ground * 0.4, 0.1, 0.055, ground * 0.76, 0.065, metal);
    add(center, 0.26, 0.11, pane, 0.24, 0.14, metal);
    add(center, ground * 0.75, 0.11, pane, 0.055, 0.07, "#fbe2bc", "lit");
    if (variant !== 0)
      add(offset, ground * 0.63, 0.13, display, 0.08, 0.06, "#fee2a9", "lit");
    for (let j = 0; j < floors; j++) {
      const y = ground + (j + 0.5) * pitch;
      const w = variant === 2 ? span - 0.09 : pane * 0.87;
      add(
        center,
        y,
        0.065,
        w,
        pitch * 0.74,
        0.065,
        (i + j) % 2 ? "#68828a" : "#435e68",
        "glass",
      );
      add(center, y, 0.11, 0.065, pitch * 0.75, 0.09, metal);
      add(center, y - pitch * 0.37, 0.13, w + 0.06, 0.12, 0.24, stone);
      if ((i + j + variant) % 3 === 0)
        add(
          center,
          y + pitch * 0.28,
          0.11,
          w - 0.12,
          0.09,
          0.05,
          "#ffe5aa",
          "lit",
        );
    }
  }
  add(0, ground - 0.37, 0.11, width, 0.72, 0.15, metal);
  add(0, ground + 0.08, canopy / 2, width, 0.16, canopy, stone);
  add(0, ground + 0.04, canopy, width, 0.045, 0.04, "#fff1d0", "lit");
  add(0, height - 0.11, 0.14, width, 0.19, 0.3, stone);
  if (terrace && width > 4) {
    // Lan can sân thượng và bồn cây lùi sau mép tường.
    add(0, height + 0.68, -0.13, width, 0.075, 0.1, metal);
    for (let i = 0; i <= bays; i++)
      add(
        (i / bays - 0.5) * (width - 0.1),
        height + 0.33,
        -0.13,
        0.07,
        0.68,
        0.09,
        metal,
      );
    for (let i = 0; i < bays; i++) {
      const x = (i + 0.5) * span - width / 2;
      add(x, height + 0.22, -0.48, span * 0.82, 0.44, 0.52, stone);
      add(x, height + 0.52, -0.48, span * 0.73, 0.33, 0.42, "#557947");
    }
  }
  if (clear && variant !== 2 && pitch > 2.6) {
    add(0, ground + 0.17, 0.35, width, 0.12, 0.7, metal);
    for (const y of [0.43, 1.08])
      add(0, ground + y, 0.66, width, 0.055, 0.055, metal);
    const posts = Math.ceil(width / 0.72);
    for (let i = 0; i <= posts; i++)
      add(
        (i / posts - 0.5) * (width - 0.05),
        ground + 0.65,
        0.66,
        0.042,
        0.86,
        0.042,
        metal,
      );
  }
}

/** Các cạnh dùng chung cao độ để diềm nối tiếp qua góc vát Ngô Quyền. */
// Dãy nhà trắng nhìn ra đài phun. Tầng trên lùi theo footprint lô phía sau.
function squareFacade(add: FacadeAdd, width: number, height: number, upper: boolean) {
  const stone = "#fff8e9", rail = "#313e38", glass = "#96acaf";
  const base = upper ? 19 : 0;
  add(0, (height + base) / 2, 0.06, width, height - base, 0.12, stone);
  const bays = upper ? 8 : 10;
  const step = width / bays;
  for (let i = 0; i < bays; i++) {
    const x = (i + 0.5) * step - width / 2;
    if (upper) {
      add(x, 21.8, 0.16, step * 0.73, 3.4, 0.1, "#725d4a", "glass");
      add(x, 21, 0.25, step * 0.75, 0.12, 0.1, rail);
      add(x, 25.1, 0.35, step, 1.85, 0.52, "#485055");
      add(x, 25, 0.65, 1.6, 1.25, 0.16, stone);
      add(x, 24.98, 0.76, 1.34, 1, 0.1, glass, "glass");
    } else {
      const red = i === 2;
      add(x, 2.4, 0.18, step - 0.16, 4.8, 0.12, red ? "#b62126" : "#d6cabb");
      add(x, 1.93, 0.27, step - 0.62, 3.56, 0.12, i % 3 === 0 ? "#cca675" : glass, i % 3 === 0 ? "lit" : "glass");
      add(x + 0.16, 1.58, 0.43, 0.055, 0.68, 0.09, "#d8bd96");
      if (i >= 4) {
        add(x, 3.78, 0.72, step, 0.14, 1.44, i < 8 ? "#a92325" : "#d5ac42");
        add(x, 3.62, 0.93, step * 0.78, 0.08, 0.23, "#f8cf8a", "lit");
      }
      add(x, 1.93, 0.37, 0.1, 3.56, 0.09, rail);
      add(x, 3.28, 0.37, step - 0.6, 0.1, 0.1, rail);
      add(x, 4.34, 0.38, step, 1.12, 0.28, red ? "#ad161c" : stone);
      if (red || i === 3) {
        add(x, 7.12, 0.22, step, 4.48, 0.26, red ? "#c5232c" : stone);
        if (red) add(x, 7.03, 0.42, step - 0.84, 3.54, 0.13, "#61453c", "glass");
      } else {
        // Cửa vòm có đố dọc và ô thoáng.
        add(x, 6.68, 0.19, 1.78, 2.76, 0.13, glass, "glass");
        for (let j = 1; j <= 4; j++)
          add(x, 8.06 + (j - 0.5) * 0.2, 0.19, 1.78 * Math.sqrt(1 - ((j - 0.5) / 4) ** 2), 0.2, 0.13, glass, "glass");
        add(x, 7, 0.29, 0.09, 3.7, 0.09, stone);
        add(x, 7.99, 0.29, 1.85, 0.12, 0.09, stone);
      }
      add(x, 10.78, 0.74, step - 0.48, 0.52, 0.4, "#507443");
      add(x, 14.05, 0.64, step, 0.35, 1.32, i < 4 ? stone : "#275b39");
      add(x, 12.14, 0.2, step - 0.32, 3.42, 0.16, glass, "glass");
      add(x, 16.32, 0.18, step - 0.68, 2.56, 0.15, "#65584b", "glass");
      add(x, 16, 0.32, step - 0.65, 0.14, 0.12, rail);
    }
    add(x, height - 0.26, 0.85, step * 0.88, 0.58 + (i % 3) * 0.21, 0.64,
      i % 2 ? "#437041" : "#627d38");
  }
  for (const y of upper ? [19.32, 24.1] : [5, 9.65, 14.33, 18.8]) {
    add(0, y, 0.47, width + 0.2, 0.34, 1, stone);
    add(0, y - 0.22, 0.46, width, 0.1, 0.97, "#aa9e88");
    for (let i = 0; i <= bays * 2; i++)
      add((i - bays) * step / 2, y + 0.61, 0.8, 0.074, 1.14, 0.074, rail);
    for (const dy of [0.5, 1.15]) add(0, y + dy, 0.8, width, 0.09, 0.09, rail);
  }
}

export function mappedFacade(
  add: FacadeAdd,
  width: number,
  height: number,
  style: NonNullable<HanoiPolygon["mappedFacade"]>,
  clear: boolean,
) {
  if (style === "coffee-club" || style === "terrace") {
    if (width > 15) squareFacade(add, width, height, style === "terrace");
    else add(0, height / 2, 0.06, width, height, 0.12, "#fff8e9");
    return;
  }
  const office = style === "office";
  if (style === "arcade") {
    const variant = Math.round(width) % 2;
    retailFacade(add, width, height, variant, clear, true);
    if (height < 18 && width > 5 && clear) {
      const span = Math.min(8, width * 0.72);
      add(0, height + 1.35, -2.7, span, 2.7, 3.6, "#e2d6bd");
      add(0, height + 1.35, -0.86, span - 0.5, 1.85, 0.12, "#45616b", "glass");
      add(0, height + 2.72, -2.7, span + 0.26, 0.18, 4.1, "#62645d");
    }
    return;
  }
  const corner = style === "international";
  const stone = corner ? "#fff3df" : office ? "#c6d1ce" : "#f1e4ce";
  const bronze = corner ? "#ad8050" : "#38515a";
  const glass = office ? "#618595" : "#627477";
  const bays = Math.max(1, Math.round(width / (corner ? 3.7 : 4.2)));
  const span = width / bays;
  const base = corner ? 6 : 4.3;
  const crown = corner ? height - 8.2 : height;
  const projection = clear ? 0.45 : 0.12;
  add(0, height / 2, 0.025, width, height, 0.05, stone);
  add(0, base / 2, 0.06, width, base - 0.32, 0.07, "#293d42", "glass");
  add(0, base - 0.44, 0.12, width, 0.64, 0.09, bronze);
  const tiers = corner ? 2 : Math.round((crown - base) / 3.6);
  const pitch = (crown - base) / tiers;
  for (let j = 0; j < tiers; j++) {
    const y = base + (j + 0.5) * pitch;
    add(
      0,
      y,
      0.075,
      width,
      pitch * (office ? 0.77 : 0.89),
      0.08,
      glass,
      "glass",
    );
    if (!office) {
      add(0, y - pitch * 0.44, projection / 2, width, 0.18, projection, stone);
      add(0, y - pitch * 0.32, projection, width, 0.09, 0.04, bronze);
    }
  }
  for (let i = 0; i <= bays; i++) {
    const x = (i / bays - 0.5) * width;
    add(
      x,
      crown / 2,
      0.145,
      corner ? 0.62 : office ? 0.12 : 0.35,
      crown,
      0.28,
      stone,
    );
    if (i === bays) break;
    const center = x + span / 2;
    add(center, base * 0.45, 0.15, 0.07, base * 0.85, 0.06, bronze);
    // Rèm và ô sáng lệch nhịp, tránh dải kính đen đặc chạy hết mặt bên.
    for (let j = 0; j < tiers; j++) {
      const y = base + (j + 0.5) * pitch;
      if ((i * 3 + j * 7 + bays) % 5 === 0) {
        add(
          center,
          y,
          0.122,
          span * 0.65,
          pitch * 0.48,
          0.012,
          "#e7c08a",
          "lit",
        );
      } else if ((i + j) % 3 === 1) {
        add(
          center,
          y + pitch * 0.16,
          0.122,
          span * 0.79,
          pitch * 0.31,
          0.012,
          "#a6b4b0",
          "glass",
        );
      }
    }
    if (corner) {
      add(center, 2.45, 0.126, span * 0.74, 4.34, 0.04, "#c8a274", "glass");
      add(center, 2.16, 0.16, span * 0.51, 2.9, 0.04, "#e6c798", "glass");
      add(center, 4.52, 0.16, span * 0.68, 0.12, 0.05, "#ffe3bd", "lit");
      add(center, crown / 2 + base / 2, 0.13, 0.1, crown - base, 0.07, bronze);
      for (const y of [crown + 2, crown + 5.7]) {
        add(
          center,
          y,
          0.09,
          span * 0.54,
          2.24,
          0.1,
          glass,
          (i + Math.floor(y)) % 4 === 0 ? "lit" : "glass",
        );
        add(center, y - 1.14, 0.14, span * 0.69, 0.2, 0.32, stone);
      }
    }
  }
  for (const y of corner
    ? [base, crown, height - 0.38]
    : [base, height - 0.38]) {
    add(0, y, projection / 2, width + 0.32, 0.36, projection, stone);
    add(0, y - 0.2, projection, width, 0.055, 0.045, "#ffe2ac", "lit");
  }
}
