// Hàng Đào: https://commons.wikimedia.org/wiki/File:H%C3%A0ng_%C4%90%C3%A0o,_one_of_36_streets_of_HaNoi.jpg
// Hàng Gai: https://commons.wikimedia.org/wiki/File:Hanoi_-_H%C3%A0ng_Gai_%26_L%C6%B0%C6%A1ng_V%C4%83n_Can_streets.jpg
// Hàng Bạc: https://commons.wikimedia.org/wiki/File:H%C3%A0ng_B%E1%BA%A1c_and_H%C3%A0ng_B%E1%BB%93_streets.jpg
// Mã Mây: https://vnanet.vn/en/anh/vna-photos-1027/hanoi-ancient-house-at-87-ma-may-street-5054544.html
// Tạ Hiện: https://commons.wikimedia.org/wiki/File:Ta-hien-street-3559133.jpg

import * as THREE from "three/webgpu";
import type { FacadeAdd, FacadeOptions } from "./facade-french";
import { kit } from "./landmark-kit";
import { OPEN_SHOP } from "./hanoi-houses";

const TUBE_FACADE = {
  // Dùng cùng độ lùi với khối nhà OSM để mảng hậu và đèn nằm trong ô tiệm thật.
  groundHeight: OPEN_SHOP.groundHeight,
  shopRecess: OPEN_SHOP.recess,
  floorHeight: 3.15,
  concrete: "#91867a",
  iron: "#3f4240",
  gate: "#777b73",
  timber: "#5a3a28",
  timberTrim: "#3f2619",
  shutterBox: "#b7bec2",
  awningColors: ["#2f6b55", "#964234", "#3d597a"],
  cable: "#302c29",
  shutters: ["#53694d", "#627568", "#725640"],
  signs: ["#973c31", "#2e5d52", "#385674", "#7b4c31"],
  signLettering: "#f2dda3",
  shopGlow: "#eed2a0",
  windowGlow: "#ebcb88",
  windowShade: "#364049",
  acBody: "#ccc5b7",
  tile: {
    courses: 4,
    pitch: 0.21,
    run: 0.3,
    rise: 0.16,
    colors: ["#743e31", "#92513e", "#aa6250"],
  },
} as const;

// Cùng mô-đun 4 m cho các nhà ngõ dùng cửa sổ shader, co ngang theo chiều rộng lô.
export function alleyFront(variant: number) {
  const k = kit();
  const iron = "#303b38", cream = "#eacf9d";
  const door = variant === 0 ? "#6f422b" : variant === 1 ? "#687a70" : "#365a4a";
  k.box(2.32, 2.42, 0.08, 0, 0, 0.04, "#342c25");
  for (const side of [-1, 1]) {
    k.box(0.14, 2.52, 0.17, side * 1.16, 0, 0.08, cream);
    if (variant !== 1) {
      k.box(1.06, 2.18, 0.07, side * 0.55, 0.08, 0.102, door);
      for (const y of [0.22, 1.2])
        k.box(0.82, 0.83, 0.045, side * 0.55, y, 0.15, "#30271d");
      for (let j = 0; j < 4; j++)
        k.box(0.18, 1.76, 0.04, side * (0.24 + j * 0.21), 0.24, 0.18, door);
    }
  }
  if (variant === 1) {
    k.box(2.16, 2.25, 0.04, 0, 0.08, 0.095, "#393d35");
    for (let i = 0; i < 15; i++)
      k.box(2.16, 0.144, 0.06, 0, 0.08 + i * 0.15, 0.12, door);
  }
  k.box(2.44, 0.14, 0.31, 0, 0.04, 0.15, "#8d8171");
  k.box(2.57, 0.18, 0.26, 0, 2.36, 0.13, cream);
  k.cyl(0.053, 0.053, 5.45, 6, 1.78, 0.12, 0.09, "#7e7661");
  k.box(3.94, 0.14, 0.21, 0, 2.96, 0.1, cream);
  if (variant === 0) {
    k.add(new THREE.BoxGeometry(3.55, 0.11, 0.84).rotateX(0.37).translate(0, 2.75, 0.36), "#98412c");
    for (let i = -9; i <= 9; i++)
      k.add(new THREE.CylinderGeometry(0.066, 0.066, 0.85, 6).rotateX(1.94).translate(i * 0.185, 2.81, 0.36), "#bc643e");
  } else {
    k.box(3.56, 0.17, 0.72, 0, 3.04, 0.35, "#b8a58b");
    k.rail(3.46, 0.85, 0, 3.2, 0.69, iron, 0.345);
    for (const x of [-1.72, 1.72]) k.box(0.06, 0.085, 0.7, x, 3.96, 0.35, iron);
    for (let i = -5; i < 5; i++)
      k.add(new THREE.TorusGeometry(0.15, 0.019, 3, 8).translate((i + 0.5) * 0.345, 3.62, 0.69), iron);
    k.box(0.98, 0.28, 0.26, -0.88, 3.21, 0.48, "#ac5935");
    for (let i = 0; i < 5; i++)
      k.add(new THREE.IcosahedronGeometry(0.23).translate(-1.26 + i * 0.19, 3.55 + 0.09 * (i % 2), 0.49), i % 2 ? "#849740" : "#427337");
    if (variant === 1) {
      k.box(0.82, 0.5, 0.34, 1.1, 3.26, 0.16, "#cfc8b9");
      k.add(new THREE.CylinderGeometry(0.2, 0.2, 0.04, 10).rotateX(Math.PI / 2).translate(1.1, 3.51, 0.35), "#53534c");
    }
  }
  return k.done();
}

export function tubeHouseFacade(add: FacadeAdd, o: FacadeOptions) {
  const T = TUBE_FACADE;
  const { width, height, wall, trim, detailed, hash, variant } = o;
  const stories = Math.max(1, Math.round(o.stories ?? height / T.floorHeight));
  const ground = Math.min(
    T.groundHeight,
    stories === 1 ? height : (height / stories) * 1.12,
  );
  const floorHeight = (height - ground) / Math.max(1, stories - 1);
  const side = hash(10) < 0.5 ? -1 : 1;
  const sign = T.signs[Math.floor(hash(11) * T.signs.length)]!;
  const shutter = T.shutters[variant?.door ?? Math.floor(hash(12) * T.shutters.length)]!;
  const shopWidth = width * (variant ? 0.72 + variant.door * 0.06 : 0.84);
  const opening = ground * 0.77;

  // Cửa tầng trệt đa dạng đúng phố cổ: cửa cuốn tôn, cửa gỗ bức bàn cổ hoặc cửa xếp sắt + bậc thềm & mái hiên.
  const doorKind = hash(13);
  add(
    0,
    opening / 2,
    -T.shopRecess + 0.06,
    shopWidth,
    opening,
    0.06,
    T.shopGlow,
    "lit",
  );
  add(0, 0.04, -T.shopRecess / 2, shopWidth, 0.08, T.shopRecess, T.concrete);
  for (const edge of [-1, 1]) {
    add(
      edge * width * 0.46,
      opening / 2,
      0.045,
      width * 0.08,
      opening,
      0.18,
      trim,
    );
  }
  if (doorKind < 0.34) {
    // Cửa cuốn tôn: hộp lô cuốn trên đỉnh + lá tôn cuốn dở + 2 ray dẫn hướng hai bên
    add(0, opening + ground * 0.04, 0.14, shopWidth, ground * 0.11, 0.24, T.shutterBox);
    add(0, opening - ground * 0.09, 0.09, shopWidth * 0.96, ground * 0.16, 0.05, T.gate);
    if (detailed) {
      for (const edge of [-1, 1]) {
        add(edge * (shopWidth * 0.48), opening / 2, 0.1, width * 0.025, opening, 0.05, T.iron);
      }
      for (let s = 0; s < 3; s++) {
        add(0, opening - ground * (0.04 + s * 0.045), 0.12, shopWidth * 0.94, 0.018, 0.02, T.iron);
      }
    }
  } else if (doorKind < 0.66) {
    // Cửa gỗ bức bàn cổ: xà ngang gỗ lim + 2 cánh xếp gọn hai bên đố cửa
    add(0, opening, 0.1, shopWidth, ground * 0.065, 0.2, T.timberTrim);
    for (const edge of [-1, 1]) {
      add(edge * shopWidth * 0.41, opening / 2, 0.08, shopWidth * 0.16, opening * 0.96, 0.08, T.timber);
      if (detailed) {
        add(edge * shopWidth * 0.41, opening * 0.3, 0.125, shopWidth * 0.12, opening * 0.36, 0.025, T.timberTrim);
        add(edge * shopWidth * 0.41, opening * 0.72, 0.125, shopWidth * 0.12, opening * 0.32, 0.025, T.timberTrim);
      }
    }
  } else {
    // Cửa xếp sắt Hà Nội dồn một bên
    add(0, opening, 0.1, shopWidth, ground * 0.055, 0.2, T.iron);
    add(
      side * width * 0.35,
      opening / 2,
      0.075,
      width * 0.14,
      opening,
      0.08,
      T.gate,
    );
    if (detailed) {
      for (let i = 0; i < 4; i++) {
        add(
          side * width * (0.295 + i * 0.035),
          opening / 2,
          0.12,
          width * 0.012,
          opening,
          0.035,
          T.iron,
        );
      }
    }
  }
  if (detailed) {
    // Bậc thềm đá trước cửa + đèn huỳnh quang trong ô tiệm + mái hiên di động (~45% căn)
    add(0, 0.06, 0.16, shopWidth * 0.96, 0.12, 0.24, T.concrete);
    add(
      0,
      opening * 0.97,
      -T.shopRecess * 0.45,
      shopWidth * 0.6,
      0.05,
      0.08,
      T.shopGlow,
      "lit",
    );
    if (hash(14) < 0.45) {
      const awning = T.awningColors[Math.floor(hash(15) * T.awningColors.length)]!;
      // Nối mép bạt vào mái và tường, tránh ba dải rời khi nhìn xiên từ vỉa hè.
      const span = shopWidth * 0.96;
      add(0, opening, 0.29, span, 0.075, 0.58, awning);
      add(0, opening - 0.1, 0.58, span, 0.23, 0.04, awning);
      add(0, opening - 0.22, 0.58, span, 0.035, 0.045, T.signLettering);
      if (hash(16) < 0.5) {
        for (let i = -3; i <= 3; i++)
          add(i * span / 7, opening - 0.1, 0.603, span / 15, 0.2, 0.012, T.signLettering);
      }
    }
  }

  // Hai lớp biển giao nhau và lệch tâm để tạo nhịp cửa hiệu khác nhau giữa các căn liền kề.
  add(0, ground * 0.89, 0.045, width, ground * 0.22, 0.16, wall);
  add(
    -side * width * 0.045,
    ground * 0.88,
    0.18,
    width * 0.82,
    ground * 0.16,
    0.14,
    sign,
  );
  add(
    side * width * 0.4,
    ground * 0.87,
    0.31,
    width * 0.14,
    ground * 0.24,
    0.16,
    T.iron,
  );
  add(
    side * width * 0.4,
    ground * 0.87,
    0.4,
    width * 0.11,
    ground * 0.21,
    0.04,
    sign,
    "lit",
  );
  if (detailed) {
    add(
      -side * width * 0.1,
      ground * 0.894,
      0.257,
      width * 0.5,
      ground * 0.023,
      0.02,
      T.signLettering,
    );
    add(
      -side * width * 0.17,
      ground * 0.85,
      0.257,
      width * 0.3,
      ground * 0.011,
      0.02,
      T.signLettering,
    );
    add(0, ground * 0.98, 0.155, width, 0.025, 0.025, T.cable);
    add(
      -side * width * 0.12,
      ground * 0.98 - 0.04,
      0.169,
      width * 0.76,
      0.022,
      0.02,
      T.cable,
    );
  }

  const firstStyle = variant?.windows ?? Math.floor(hash(13) * 3);
  for (let floor = 0; floor < stories - 1; floor++) {
    const base = ground + floor * floorHeight;
    const sill = base + floorHeight * 0.18;
    const mid = base + floorHeight * 0.51;
    const style = (firstStyle + floor) % 3;
    const windowWidth = width * 0.52;
    const windowHeight = floorHeight * 0.58;
    const lit = hash(20 + floor) < 0.28;
    add(
      0,
      mid,
      0.035,
      windowWidth + width * 0.064,
      windowHeight + floorHeight * 0.06,
      0.08,
      trim,
    );
    add(
      0,
      mid,
      0.085,
      windowWidth,
      windowHeight,
      0.04,
      lit ? T.windowGlow : T.windowShade,
      lit ? "lit" : "glass",
    );
    add(0, mid, 0.115, width * 0.023, windowHeight, 0.035, shutter);

    if (style === 2) {
      for (const edge of [-1, 1]) {
        const x = edge * width * 0.34;
        add(x, mid, 0.105, width * 0.14, windowHeight, 0.07, shutter);
        if (detailed) {
          for (let slat = 1; slat < 8; slat++) {
            add(
              x,
              mid + (slat / 8 - 0.5) * windowHeight,
              0.15,
              width * 0.12,
              0.024,
              0.024,
              T.iron,
            );
          }
        }
      }
      add(0, sill, 0.14, width * 0.85, 0.13, 0.28, trim);
    } else if (variant?.balcony ?? true) {
      const balconyWidth = width * 0.88;
      const cage = style === 0;
      const depth = cage ? 0.54 : 0.61;
      const railHeight = floorHeight * 0.28;
      add(0, sill, depth / 2, balconyWidth, 0.15, depth, "#64574c");
      if (cage) {
        const cageHeight = windowHeight + floorHeight * 0.05;
        const top = sill + cageHeight;
        add(0, top, depth / 2, balconyWidth, 0.065, depth, T.iron);
        add(0, sill + railHeight, depth, balconyWidth, 0.032, 0.045, T.iron);
        const bars = detailed ? 11 : 4;
        for (let bar = 0; bar < bars; bar++) {
          add(
            (bar / (bars - 1) - 0.5) * balconyWidth * 0.96,
            sill + cageHeight / 2,
            depth,
            width * 0.009,
            cageHeight,
            0.042,
            T.iron,
          );
        }
      } else {
        add(
          0,
          sill + railHeight / 2,
          depth,
          balconyWidth,
          railHeight,
          0.1,
          T.concrete,
        );
        add(0, sill + railHeight, depth, balconyWidth, 0.07, 0.14, trim);
        // Chậu tựa trên gờ lan can, dây leo rủ ra ngoài nhưng vẫn trong khoảng lùi ban công.
        if (detailed && hash(60 + floor) < 0.6) {
          const x = side * balconyWidth * 0.23;
          const y = sill + railHeight;
          add(x, y + 0.105, depth, width * 0.26, 0.14, 0.14, "#a95836");
          add(x, y + 0.24, depth, width * 0.29, 0.16, 0.21, "#547537");
          for (const edge of [-1, 1]) {
            const drop = edge === side ? 0.46 : 0.28;
            add(x + edge * width * 0.08, y + 0.22 - drop / 2, depth + 0.09, width * 0.065, drop, 0.04, "#759347");
          }
        }
      }
      for (const edge of [-1, 1]) {
        add(
          edge * balconyWidth * 0.48,
          sill + railHeight / 2,
          depth / 2,
          width * 0.027,
          railHeight,
          depth,
          cage ? T.iron : T.concrete,
        );
      }
    }

    if (detailed && style !== 0 && (variant?.balcony ?? hash(40 + floor) < 0.65)) {
      const x = side * width * 0.36;
      const y = base + floorHeight * 0.34;
      add(x, y, 0.17, width * 0.18, floorHeight * 0.15, 0.31, T.acBody);
      for (let vent = -1; vent <= 1; vent++) {
        add(
          x,
          y + vent * floorHeight * 0.034,
          0.336,
          width * 0.13,
          0.021,
          0.025,
          T.gate,
        );
      }
    }
  }

  if (stories > 2) {
    add(0, height - 0.09, 0.085, width, 0.18, 0.17, trim);
    return;
  }

  // Các hàng hộp gối theo bậc mái; dải sáng xen rãnh tối gợi các viên ngói âm dương.
  const { courses, pitch, run, rise, colors } = T.tile;
  const tiles = Math.max(1, Math.round(width / pitch));
  const tileWidth = width / tiles;
  add(0, height - 0.06, 0.13, width, 0.16, 0.27, shutter);
  for (let row = 0; row < courses; row++) {
    const y = height + row * rise;
    const z = run - row * run;
    add(0, y, z, width, rise, run + 0.04, colors[0]);
    if (detailed) {
      for (let tile = 0; tile < tiles; tile++) {
        const x = (tile + 0.5) * tileWidth - width / 2;
        add(
          x,
          y + rise * 0.54,
          z,
          tileWidth * 0.59,
          0.08,
          run + 0.06,
          colors[1 + ((tile + row) % 2)]!,
        );
      }
    }
  }
}
