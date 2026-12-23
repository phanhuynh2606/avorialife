import * as T from "three/webgpu";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  decorRect,
  furniture,
  roomSize,
  type RoomPiece,
} from "@avoria/game-config";

const wood = 0x864727,
  dark = 0x552c21,
  gold = 0xe8a643,
  cream = 0xffe6af,
  jade = 0x428679,
  red = 0xb54432;
export function roomMaterials() {
  return [
    new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 }),
    new T.MeshStandardMaterial({
      vertexColors: true,
      emissive: 0xffbb65,
      emissiveIntensity: 0.55,
    }),
    new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.12,
      emissive: 0x167f95,
      emissiveIntensity: 0.65,
      transparent: true,
      opacity: 0.77,
    }),
    new T.MeshStandardMaterial({
      vertexColors: true,
      metalness: 0.46,
      roughness: 0.34,
    }),
    new T.MeshStandardMaterial({ vertexColors: true, roughness: 1 }),
  ];
}
export function roomGeometry(
  level: number,
  pieces: RoomPiece[],
  shell = true,
  floor = 0,
  editing = false,
) {
  const { width: n, depth } = roomSize(level, floor),
    batches: T.BufferGeometry[][] = [[], [], [], [], []];
  let model = "";
  let frame = new T.Matrix4();
  function shape(
    g: T.BufferGeometry,
    x: number,
    y: number,
    z: number,
    c: number,
  ) {
    if (g.index) g = g.toNonIndexed();
    const colors = new Float32Array(g.getAttribute("position").count * 3),
      color = new T.Color(c);
    for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i);
    g.setAttribute("color", new T.BufferAttribute(colors, 3));
    const material =
      c === 0xff6521 ||
      c === 0xffcf56 ||
      c === 0x879895 ||
      (c === cream && (model === "lamp" || model === "light"))
        ? 1
        : c === 0x60caca
          ? 2
          : c === gold
            ? 3
            : model === "bed" && c !== wood && c !== dark
              ? 4
              : 0;
    batches[material]!.push(g.translate(x, y, z).applyMatrix4(frame));
  }
  let soften = false;
  const box = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    c = wood,
  ) =>
    shape(
      soften
        ? new RoundedBoxGeometry(w, h, d, 2, 0.065)
        : new T.BoxGeometry(w, h, d),
      x,
      y,
      z,
      c,
    );
  const round = (
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    c: number,
    top = r,
  ) => shape(new T.CylinderGeometry(top, r, h, 20), x, y, z, c);
  const oval = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    c: number,
  ) => shape(new T.SphereGeometry(1, 16, 10).scale(w, h, d), x, y, z, c);
  const hut = level === 1;
  if (shell) {
    const plaster = hut ? 0xe09a5b : 0xffd57b,
      trim = hut ? 0x986332 : dark,
      fabric = 0xffedd0;
    // Sàn tầng trên chừa ô cầu thang x 12–15, z 2–7, khớp roomFixtures.
    for (const [l, t, r, b] of floor
      ? [
          [-0.3, -0.3, 12, depth + 0.3],
          [15, -0.3, n + 0.3, depth + 0.3],
          [12, -0.3, 15, 2],
          [12, 7, 15, depth + 0.3],
        ]
      : [[-0.3, -0.3, n + 0.3, depth + 0.3]])
      box(
        (l! + r!) / 2,
        -0.18,
        (t! + b!) / 2,
        r! - l!,
        0.34,
        b! - t!,
        hut ? 0xb07543 : 0x864737,
      );
    for (let i = 0; i < depth; i++)
      for (let x = 0; x < n; x++) {
        if (floor && x >= 12 && x < 15 && i >= 2 && i < 7) continue;
        if (hut) {
          if ((x * 5 + i * 3) % 7 === 0)
            oval(x + 0.45, -0.01, i + 0.21, 0.15, 0.009, 0.05, 0x996035);
        } else if (level === 2)
          box(
            x + 0.5,
            -0.05,
            i + 0.5,
            0.98,
            0.1,
            0.98,
            [0xbb5e3b, 0xce6845, 0xc56643][(i + x * x) % 3]!,
          );
        else {
          box(x + 0.5, -0.05, i + 0.5, 0.985, 0.1, 0.985, 0xf5e5c8);
          for (let k = 0; k < 4; k++)
            shape(
              new T.BoxGeometry(0.115, 0.012, 0.26).rotateY(
                (k * Math.PI) / 2 + 0.78,
              ),
              x + 0.5 + Math.sin((k * Math.PI) / 2 + 0.78) * 0.28,
              0.01,
              i + 0.5 + Math.cos((k * Math.PI) / 2 + 0.78) * 0.23,
              0xa5ae8c,
            );
          round(x + 0.5, 0.01, i + 0.5, 0.078, 0.02, 0xbeab84);
        }
      }
    const height = 5.9;
    for (const x of [0, n]) {
      box(x, height / 2, depth / 2, 0.25, height, depth, plaster);
      box(x, 0.72, depth / 2, 0.32, 1.44, depth, trim);
      for (const y of [0.18, 1.42, 5.62])
        box(x, y, depth / 2, 0.52, 0.18, depth, dark);
      for (let z = 0; z < depth; z += 4)
        box(x, 2.95, z, 0.42, height, 0.32, trim);
    }
    if (level === 2 || floor) {
      if (floor) {
        for (const side of [-1,1]) {
          box(9+side*5.25,.8,-.15,7.5,1.6,.3,plaster)
          box(9+side*5.25,.63,.03,7.5,1.26,.2,trim)
          box(9+side*1.52,2.21,.04,.18,4.42,.34,dark)
        }
        box(9,4.41,.04,3.26,.2,.34,dark)
      } else box(9, 0.8, -0.15, 6, 1.6, 0.3, plaster);
      box(n / 2, -0.15, -1.9, n, 0.27, 3.8, wood);
      for (const x of [1, 5, 13, 17]) round(x, 2.4, -2.85, 0.16, 4.8, dark);
      for (const x of [3, 15]) {
        box(x, 1.15, -2.85, 4, 0.14, 0.18, wood);
        for (let k = -5; k <= 5; k++)
          round(x + k * 0.33, 0.56, -2.85, 0.058, 1.12, trim);
      }
    } else box(n / 2, 0.8, -0.15, n, 1.6, 0.3, plaster);
    box(n / 2, 5.13, -0.15, n, 1.56, 0.3, plaster);
    if (!floor && level !== 2) box(n / 2, 0.63, 0.03, n, 1.26, 0.2, trim);
    for (const y of [5.56, 5.86]) box(n / 2, y, 0.12, n, 0.16, 0.34, dark);
    let prev = 0;
    for (const x of level === 2 ? [3, 15] : [n * 0.235, n * 0.765]) {
      const l = x - 1.78;
      if (floor && prev) {
        for (const side of [-1, 1])
          box(n / 2 + side * 2.22, 2.18, -0.15, 1.5, 4.36, 0.3, plaster);
      } else box((prev + l) / 2, 2.975, -0.15, l - prev, 2.75, 0.3, plaster);
      prev = x + 1.78;
      for (const dx of [-1.78, 1.78])
        box(x + dx, 3, 0.04, 0.17, 3.12, 0.34, dark);
      for (const y of level === 2 ? [4.38] : [1.57, 4.38])
        box(x, y, 0.12, 3.92, 0.18, 0.46, wood);
      if (level !== 2)
        for (const dx of [-0.92, 0, 0.92])
          box(x + dx, 3, 0.04, 0.07, 2.8, 0.1, trim);
      box(x, 3.77, 0.05, 3.55, 0.08, 0.12, trim);
      box(x, 4.67, 0.29, 4.4, 0.11, 0.13, dark);
      if (level === 3)
        for (const sign of [-1, 1]) {
          for (let j = 0; j < 13; j++)
            box(
              x + sign * 2.16,
              1.71 + j * 0.21,
              0.26,
              0.68,
              0.16,
              0.19,
              0x497338,
            );
          for (let k = 0; k < 5; k++) {
            const u = x + sign * (1.27 + k * 0.17);
            round(
              u,
              3.63,
              0.37 + 0.08 * (k % 2),
              0.095,
              2.02,
              k % 2 ? fabric : 0xead5ae,
              0.18,
            );
            round(
              u,
              2.04,
              0.37 + 0.08 * (k % 2),
              0.17,
              1.16,
              k % 2 ? fabric : 0xead5ae,
              0.1,
            );
          }
          box(x + sign * 1.62, 2.62, 0.54, 0.89, 0.13, 0.15, gold);
        }
      for (let k = -4; k <= 4; k++) {
        if (floor && k % 3 !== 0) continue;
        oval(
          x + k * 0.95,
          1.05,
          -2.5 - (k % 2),
          1.2,
          0.95,
          1,
          k % 2 ? 0x7caa4a : 0x508454,
        );
        if (k % 3 === 0) {
          round(x + k, 1.6, -4, 0.18, 3.2, wood);
          oval(x + k, 3.65, -4, 1.8, 1.57, 1.68, 0x5b9344);
          oval(x + k + 0.6, 4.12, -3.5, 1.35, 1.16, 1.3, 0x9bbf52);
          for (let j = 0; j < 5; j++)
            oval(
              x + k + Math.sin(j),
              3.4 + Math.cos(j) * 0.6,
              -2.62,
              0.16,
              0.16,
              0.16,
              gold,
            );
        }
      }
    }
    box((n + prev) / 2, 2.975, -0.15, n - prev, 2.75, 0.3, plaster);
    box(n / 2, floor ? -3.5 : -0.16, -4, n + 16, 0.2, 8, 0x9cbd5e);
    if (hut) {
      for (const x of [0.29, n - 0.29])
        for (const z of [0.38, 4, 8, 11.8]) {
          round(x, 2.9, z, 0.16, 5.8, 0xc58939);
          for (let j = 1; j < 8; j++)
            round(x, 0.72 * j, z, 0.18, 0.064, 0x855525);
        }
      for (const x of [0.56, 4.6, 7.4, 11.44])
        for (let j = 0; j < 5; j++)
          shape(
            new T.BoxGeometry(0.024, 0.33, 0.016).rotateZ(j % 2 ? 0.52 : -0.4),
            x + (j % 2) * 0.14,
            3.84 - j * 0.28,
            0.018,
            0xb97344,
          );
      const x = n - 1.2;
      oval(x, 0.84, 1.47, 0.7, 0.86, 0.7, 0x9d4222);
      round(x, 1.5, 1.47, 0.53, 0.18, wood);
      round(x, 1.64, 1.47, 0.59, 0.13, 0x71311c);
      round(x, 1.71, 1.47, 0.46, 0.01, 0x38271e);
      for (let j = 0; j < 86; j++)
        round(
          j * 0.14,
          5.68,
          0.28,
          0.09,
          0.67 + (j % 5) * 0.09,
          j % 2 ? 0xe2a747 : 0xbd7732,
        );
    }
    for (const cx of floor ? [] : level === 2 ? [3, 9, 15] : [n / 2]) {
      for (const side of [-1, 1]) {
        const x = cx + side * (level === 2 && cx !== 9 ? 2.05 : 0.74);
        box(x, 1.95, 0.18, 1.46, 3.9, 0.21, dark);
        for (const y of [0.91, 2.87]) {
          box(x, y, 0.32, 1.22, 1.63, 0.16, wood);
          box(x, y, 0.41, 1.02, 1.42, 0.035, 0x9c522b);
        }
        shape(
          new T.TorusGeometry(0.14, 0.033, 8, 18),
          x - side * 0.47,
          1.94,
          0.55,
          gold,
        );
      }
      box(cx, 4.07, 0.26, 3.43, 0.22, 0.42, trim);
      for (const x of [cx - 1.55, cx + 1.55])
        box(x, 2, 0.24, 0.19, 4, 0.4, trim);
    }
    if (level === 2)
      for (const x of [6, 12])
        for (const z of [2.5]) {
          box(x, 0.29, z, 0.94, 0.58, 0.94, 0x968a7b);
          round(x, 0.64, z, 0.46, 0.2, 0xb9a58a);
          round(x, 3.25, z, 0.32, 5.2, dark);
          for (const y of [0.88, 5.42]) round(x, y, z, 0.36, 0.14, wood);
        }
    if (level === 3 && floor) {
      // Bậc xuống dần về phía camera, đầu cầu thang ở sát cửa ban công.
      for (let k = 0; k < 9; k++) {
        const top = -0.44 * (k + 1);
        box(13.5, (top - 4.7) / 2, 2.27 + k * 0.52, 2.98, top + 4.7, 0.54, k % 2 ? wood : 0x9c522b);
        box(13.5, top + 0.02, 2.5 + k * 0.52, 2.98, 0.07, 0.1, gold);
      }
      for (const x of [11.95, 15.05]) {
        box(x, -2.5, 4.5, 0.1, 4.4, 5, plaster);
        for (let z = 2; z <= 7; z++) round(x, 0.73, z, 0.065, 1.46, wood);
        box(x, 1.51, 4.5, 0.12, 0.14, 5.2, dark);
      }
      for (const x of [13, 14]) round(x, 0.73, 7, 0.065, 1.46, wood);
      box(13.5, 1.51, 7, 3.2, 0.14, 0.12, dark);
      box(13.5, -4.65, 4.5, 3, 0.1, 5, 0xf5e5c8);
      // Mặt trước che phần hốc cầu thang dưới sàn.
      box(n / 2, -2.5, depth + 0.25, n + 0.6, 4.5, 0.1, plaster);
      for (let x = 0; x < n; x += 0.44)
        round(x, 0.83, -1.7, 0.09, 1.66, 0xffffee);
      box(n / 2, 1.72, -1.7, n, 0.19, 0.25, 0xffffee);
      for (let j = 0; j < 100; j++)
        oval(
          (j * .17) % 18,
          1.65 + Math.sin(j * .6) * 0.16,
          -1.43,
          0.22,
          0.21,
          0.2,
          j % 2 ? 0xdf3976 : 0x549344,
        );
    }
    if (level === 3 && !floor) {
      for (let k = 0; k < 11; k++) {
        box(
          13.35,
          0.21 + k * 0.22,
          7 - k * 0.52,
          2.66,
          0.42 + k * 0.44,
          0.54,
          wood,
        );
        round(12.02, 1 + k * 0.44, 7 - k * 0.52, 0.06, 1.6, dark);
      }
      shape(
        new T.BoxGeometry(0.16, 0.18, 7.65).rotateX(0.7),
        12.02,
        4.02,
        4.38,
        dark,
      );
      for (let j = 0; j < 6; j++)
        for (let k = 0; k < 5; k++)
          box(
            14.92 + k * 0.58,
            0.16 + 0.31 * j,
            2.86,
            0.555,
            0.286,
            1.76,
            (j + k) % 2 ? red : 0xb65935,
          );
      box(16.08, 0.68, 3.78, 1.36, 1.33, 0.1, 0x341f1a);
      for (let k = -2; k <= 2; k++)
        oval(
          16.08 + k * 0.22,
          0.41,
          3.87,
          0.17,
          0.6 - 0.12 * Math.abs(k),
          0.09,
          k % 2 ? gold : 0xff6521,
        );
      oval(16, 2.13, 2.7, 0.78, 0.46, 0.72, 0x363232);
      round(16, 2.54, 2.7, 0.68, 0.12, dark);
    }
    if (level > 1 && !editing) {
      for (let z = 1; z < depth; z += 4)
        box(n / 2, 5.76, z, n, 0.37, 0.4, dark);
      for (const x of [1, n - 1])
        for (let z = 3; z < depth; z += 4)
          oval(x, 5.12, z, 0.39, 0.53, 0.39, red);
    }

    // Lịch treo tường và giá nón.
    box(0.24, 3.24, 4.4, 0.09, 1.92, 1.32, red);
    box(0.3, 3.04, 4.4, 0.06, 1.43, 1.16, cream);
    for (let row = 0; row < 4; row++)
      for (let col = 0; col < 5; col++)
        box(
          0.34,
          3.39 - row * 0.21,
          4 + col * 0.2,
          0.02,
          0.11,
          0.09,
          col === 0 ? red : dark,
        );
    box(n - 0.25, 3.4, 5.4, 0.16, 0.21, 2.3, wood);
    for (const z of [4.8, 6])
      shape(
        new T.ConeGeometry(0.62, 0.54, 24).rotateZ(1.38),
        n - 0.6,
        3.1,
        z,
        0xe2b46c,
      );
    if (hut && !editing)
      for (let z = 1; z < depth; z += 3) {
        shape(
          new T.CylinderGeometry(0.12, 0.12, n, 12).rotateZ(Math.PI / 2),
          n / 2,
          5.36,
          z,
          0x8f5729,
        );
      }
    if (!hut)
      for (const x of [1, n - 1]) {
        round(x, 4.72, 0.7, 0.045, 2.5, dark);
        oval(x, 3.18, 0.7, 0.45, 0.58, 0.45, red);
        for (const y of [2.65, 3.7]) round(x, y, 0.7, 0.22, 0.13, gold);
        round(x, 2.35, 0.7, 0.07, 0.5, red);
      }
    box(n / 2, 0.02, 0.97, 2.3, 0.05, 1.15, jade);
    for (const z of [0.58, 1.35]) box(n / 2, 0.055, z, 2.2, 0.02, 0.06, cream);
  }
  soften = true;
  for (const p of pieces) {
    const i = furniture(p.code)!;
    const [x, z, a, b] = decorRect(i, p.x, p.z, p.rot);
    frame = new T.Matrix4()
      .makeRotationY((-p.rot * Math.PI) / 2)
      .setPosition((a + x) / 2, 0, (z + b) / 2);
    const w = i.w - 0.25,
      d = i.d - 0.25;
    function legs(h: number) {
      for (const u of [-1, 1])
        for (const v of [-1, 1])
          round(
            u * (w / 2 - 0.16),
            h / 2,
            v * (d / 2 - 0.16),
            0.1,
            h,
            dark,
            0.14,
          );
    }
    model = p.code;
    switch (p.code) {
      case "bed":
        legs(0.62);
        box(0, 0.65, 0, w, 0.32, d);
        box(0, 1, -2.18, w, 1.6, 0.23, dark);
        for (let j = -3; j <= 3; j++)
          box(j * 0.45, 1.37, -2.04, 0.31, 0.56, 0.08, wood);
        box(0, 0.92, 0, w - 0.14, 0.3, d - 0.16, cream);
        for (const x of [-0.83, 0.83])
          oval(x, 1.2, -1.4, 0.76, 0.24, 0.46, 0xfff5ce);
        box(0, 1.12, 0.79, w, 0.23, 3, jade);
        for (const z of [-0.52, 1.9, 2.08])
          box(0, 1.245, z, w, 0.03, 0.08, cream);
        for (const x of [-1, 0, 1])
          for (const z of [0.2, 1.15]) oval(x, 1.25, z, 0.17, 0.02, 0.17, gold);
        break;
      case "chair":
        legs(0.95);
        box(0, 0.95, 0, w, 0.18, d);
        for (const x of [-0.7, 0, 0.7]) round(x, 1.5, 0.72, 0.08, 1.2, dark);
        box(0, 2, 0.72, w, 0.35, 0.18);
        break;
      case "mat":
        for (const x of [-1.15, 1.15])
          for (const dx of [-0.06, 0.06])
            box(x + dx, 0.17, 0, 0.045, 0.055, 1.48, dark);
        box(0, 0.05, 0, w, 0.08, d, gold);
        for (let j = -6; j <= 6; j++)
          box(0, 0.1, j * 0.2, w, 0.015, 0.045, Math.abs(j) > 4 ? red : cream);
        round(0, 0.15, 0, 1, 0.09, dark);
        for (const x of [-0.6, 0, 0.6])
          for (const z of [-0.35, 0.35]) {
            round(x, 0.31, z, 0.1, 0.23, cream, 0.24);
            oval(x, 0.42, z, 0.2, 0.08, 0.2, x ? jade : red);
          }
        break;
      case "books":
      case "cabinet":
        box(0, 1.5, -0.3, w, 3, 0.12, dark);
        for (const x of [-1, 1]) box(x * (w / 2 - 0.08), 1.5, 0, 0.15, 3, d);
        for (let j = 0; j < 4; j++) {
          box(0, 0.15 + j * 0.95, 0, w, 0.15, d);
          if (j === 3) break;
          if (p.code === "books") {
            for (let k = -5; k < 6; k++)
              box(
                k * 0.21,
                0.55 + j * 0.95,
                0,
                0.18,
                0.56 + 0.08 * ((k + 6) % 4),
                0.52,
                [red, jade, gold, cream][(k + j + 8) % 4]!,
              );
          } else
            for (const x of [-1, 0, 1]) {
              if (j === 2) round(x, 2.46, 0, 0.22, 0.6, cream, 0.12);
              else {
                box(x, 0.64 + j * 0.95, 0.72, 0.94, 0.83, 0.2, dark);
                oval(x, 0.64 + j * 0.95, 0.84, 0.09, 0.08, 0.08, gold);
              }
            }
        }
        break;
      case "lamp":
        round(0, 0.1, 0, 0.36, 0.18, dark);
        round(0, 0.67, 0, 0.07, 1.2, gold);
        round(0, 1.4, 0, 0.48, 0.6, cream, 0.24);
        break;
      case "platform":
      case "tea":
        legs(0.6);
        box(0, 0.57, 0, w, 0.35, d, dark);
        box(0, 0.78, 0, w, 0.12, d);
        for (const x of [-1, 0, 1]) oval(x, 0.56, d / 2, 0.16, 0.1, 0.04, gold);
        if (p.code === "tea") {
          oval(0, 1.07, 0, 0.35, 0.28, 0.34, cream);
          round(0, 1.38, 0, 0.13, 0.1, jade);
          for (const x of [-0.8, 0.8])
            round(x, 0.98, 0.25, 0.1, 0.26, cream, 0.16);
        }
        break;
      case "tv":
        for (let j = 0; j < 5; j++)
          box(1.03, 0.67 + j * 0.048, 0.925, 0.32, 0.026, 0.055, dark);
        legs(0.46);
        box(0, 1.28, 0, w, 1.72, d);
        box(-0.25, 1.28, 0.89, 2.02, 1.43, 0.1, dark);
        oval(-0.25, 1.28, 0.9, 0.98, 0.68, 0.16, 0x879895);
        for (const y of [1, 1.55]) oval(1.03, y, 0.93, 0.15, 0.15, 0.1, gold);
        for (const x of [-1, 1])
          shape(
            new T.CylinderGeometry(0.024, 0.03, 1).rotateZ(-x * 0.65),
            x * 0.3,
            2.5,
            0,
            dark,
          );
        break;
      case "print":
        box(0, 2.38, 0, w, 1.94, 0.1, dark);
        box(0, 2.38, 0.07, w - 0.18, 1.75, 0.05, cream);
        for (const x of [-0.58, 0.58]) {
          oval(x, 2.34, 0.12, 0.56, 0.43, 0.04, x > 0 ? jade : red);
          oval(x - 0.27, 2.7, 0.14, 0.16, 0.21, 0.04, gold);
          oval(x - 0.32, 2.38, 0.16, 0.05, 0.05, 0.02, dark);
          for (let j = 0; j < 13; j++)
            oval(
              x + 0.19 * Math.cos(j),
              2.33 + 0.19 * Math.sin(j),
              0.18,
              0.05,
              0.05,
              0.03,
              gold,
            );
        }
        break;
      case "fish":
        for (let j = -4; j <= 4; j++) {
          oval(j * 0.28, 1.29, 0.15, 0.15, 0.09, 0.12, j % 2 ? cream : gold);
          if (j % 3 === 0) oval(j * 0.28, 1.55, -0.17, 0.09, 0.37, 0.11, jade);
        }
        box(0, 0.6, 0, w, 1.2, d, dark);
        box(0, 1.9, 0, w, 1.4, d, 0x60caca);
        for (const x of [-0.8, 0, 0.8]) {
          oval(x, 1.9 + x * 0.4, 0.38, 0.23, 0.15, 0.07, red);
          oval(x + 0.24, 1.9 + x * 0.4, 0.38, 0.08, 0.17, 0.06, gold);
        }
        box(0, 2.65, 0, w, 0.13, d, wood);
        break;
      case "record":
        legs(0.88);
        box(0, 0.95, 0, w, 0.34, d);
        round(0, 1.18, 0, 0.68, 0.08, 0x242026);
        round(0, 1.23, 0, 0.18, 0.03, red);
        round(0.62, 1.58, -0.62, 0.07, 1, gold);
        shape(
          new T.CylinderGeometry(0.56, 0.08, 0.9, 24).rotateZ(0.69),
          0.35,
          2.25,
          -0.48,
          gold,
        );
        break;
      case "screen":
        for (let j = -2; j <= 2; j++) {
          const x = j * 0.74,
            z = (j % 2) * 0.18;
          box(x, 1.6, z, 0.74, 3.2, 0.1, dark);
          box(x, 1.72, z + 0.06, 0.62, 2.6, 0.05, cream);
          for (let k = 0; k < 5; k++)
            oval(
              x + 0.13 * Math.sin(k),
              0.85 + k * 0.36,
              z + 0.1,
              0.12,
              0.18,
              0.03,
              j % 2 ? jade : red,
            );
        }
        break;
      case "clock":
        box(0, 1.8, 0, 1.35, 3.6, d, dark);
        box(0, 1.25, 0.39, 0.88, 1.94, 0.06, wood);
        box(0, 1.54, 0.46, 0.06, 1.5, 0.07, gold);
        oval(0, 0.81, 0.47, 0.28, 0.28, 0.09, gold);
        oval(0, 2.92, 0.41, 0.64, 0.64, 0.12, cream);
        box(0, 3.1, 0.55, 0.06, 0.42, 0.05, dark);
        box(0.16, 2.92, 0.55, 0.38, 0.06, 0.05, dark);
        break;
      case "light":
        round(0, 3.68, 0, 0.05, 0.86, gold);
        for (let j = 0; j < 6; j++) {
          const x = Math.cos((j * Math.PI) / 3),
            z = Math.sin((j * Math.PI) / 3);
          oval(x * 0.4, 3.18, z * 0.4, 0.32, 0.08, 0.32, gold);
          oval(x * 0.72, 3.43, z * 0.72, 0.22, 0.33, 0.22, cream);
        }
        break;
      case "table":
        if (hut) {
          round(-0.91, 1.61, 0.17, 0.16, 0.35, dark);
          oval(-0.91, 1.95, 0.17, 0.13, 0.23, 0.13, 0xffcf56);
        }
        legs(1.22);
        box(0, 1.2, 0, w, 0.22, d, dark);
        box(0, 1.35, 0, w, 0.12, d);
        round(0, 1.68, 0, 0.19, 0.6, jade, 0.29);
        for (const x of [-0.3, 0, 0.3])
          oval(x, 2.08, 0, 0.24, 0.25, 0.23, x ? gold : red);
        break;
    }
  }
  const geometry = mergeGeometries(batches.flat())!;
  let offset = 0;
  batches.forEach((batch, index) => {
    const size = batch.reduce(
      (sum, part) => sum + part.getAttribute("position").count,
      0,
    );
    if (size) geometry.addGroup(offset, size, index);
    offset += size;
  });
  return geometry;
}
