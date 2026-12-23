import * as T from "three";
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
export function roomGeometry(level: number, pieces: RoomPiece[], shell = true) {
  const n = roomSize(level),
    parts: T.BufferGeometry[] = [];
  let frame = new T.Matrix4();
  function shape(
    g: T.BufferGeometry,
    x: number,
    y: number,
    z: number,
    c: number,
  ) {
    const colors = new Float32Array(g.getAttribute("position").count * 3),
      color = new T.Color(c);
    for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i);
    g.setAttribute("color", new T.BufferAttribute(colors, 3));
    parts.push(g.translate(x, y, z).applyMatrix4(frame));
  }
  const box = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    c = wood,
  ) => shape(new T.BoxGeometry(w, h, d), x, y, z, c);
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
  if (shell) {
    box(n / 2, -0.28, n / 2, n + 0.6, 0.42, n + 0.6, dark);
    for (let i = 0; i < n; i++)
      box(
        n / 2,
        -0.05,
        i + 0.5,
        n,
        0.1,
        0.98,
        [0xd99155, 0xe3a465, 0xe9ad72][i % 3]!,
      );
    box(n / 2, 2, -0.15, n, 4, 0.3, cream);
    for (const x of [0, n]) {
      box(x, 1, n / 2, 0.25, 2, n, cream);
      box(x, 2, n / 2, 0.34, 0.2, n, wood);
      for (const z of [0, n])
        box(x, z ? 1 : 2, z, 0.42, z ? 2.3 : 4.5, 0.42, dark);
    }
    for (const y of [0.25, 3.95]) box(n / 2, y, 0, n, 0.32, 0.33, wood);
    for (const x of [n * 0.22, n * 0.78]) {
      box(x, 2.2, 0.03, 3.2, 2.6, 0.2, wood);
      box(x, 2.2, 0.15, 2.9, 2.3, 0.1, 0x99daca);
      for (const dx of [-0.75, 0, 0.75])
        box(x + dx, 2.2, 0.25, 0.08, 2.3, 0.08, wood);
      for (const y of [1.6, 2.8]) box(x, y, 0.25, 3, 0.09, 0.08, wood);
    }
    for (const x of [1, n - 1]) {
      round(x, 3.95, 0.7, 0.045, 0.9, dark);
      oval(x, 3.18, 0.7, 0.45, 0.58, 0.45, red);
      for (const y of [2.65, 3.7]) round(x, y, 0.7, 0.22, 0.13, gold);
      round(x, 2.35, 0.7, 0.07, 0.5, red);
    }
    box(n / 2, 0.02, n - 0.55, 3.7, 0.05, 1.15, jade);
    for (const z of [n - 0.94, n - 0.17])
      box(n / 2, 0.055, z, 3.6, 0.02, 0.06, cream);
  }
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
        legs(1.22);
        box(0, 1.2, 0, w, 0.22, d, dark);
        box(0, 1.35, 0, w, 0.12, d);
        round(0, 1.68, 0, 0.19, 0.6, jade, 0.29);
        for (const x of [-0.3, 0, 0.3])
          oval(x, 2.08, 0, 0.24, 0.25, 0.23, x ? gold : red);
        break;
    }
  }
  return mergeGeometries(parts)!;
}
