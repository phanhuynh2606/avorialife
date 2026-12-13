import * as THREE from "three/webgpu";
import { kit } from "./landmark-kit";

// Chi tiết theo trục +Z của từng GLB, cùng kích thước với scripts/build-*.py.
// Mỗi công trình dùng một mesh, không thêm nguồn sáng hoặc shadow map.
function plaza() {
  const k = kit(),
    gold = "#ffe4aa",
    white = "#fff4d7";
  for (const side of [-1, 1]) {
    for (const y of [5.69, 20.12]) {
      k.box(10.7, 0.105, 0.11, side * 11.52, y, 38.16, white);
      k.box(0.11, 0.105, 75.45, side * 17.47, y, 0, white);
    }
    for (let i = -7; i <= 7; i++) {
      k.box(0.09, 13.65, 0.13, side * 17.04, 5.93, i * 5, gold);
    }
    for (const x of [7.18, 11.97, 16.58]) {
      k.box(0.1, 13.65, 0.1, x * side, 5.93, 37.81, gold);
    }
  }
  for (const y of [5.69, 20.12]) {
    const r = 7.29;
    for (let i = -12; i < 12; i++) {
      const a = (i + 0.5) * 0.11;
      k.at(a, r * Math.sin(a), 35.8 + r * Math.cos(a), () =>
        k.box(0.82, 0.105, 0.09, 0, y, 0, white),
      );
    }
  }
  for (const a of [-1.21, -0.735, -0.245, 0.245, 0.735, 1.21]) {
    k.at(a, 7.17 * Math.sin(a), 35.8 + 7.17 * Math.cos(a), () =>
      k.box(0.09, 12.22, 0.09, 0, 7.28, 0, gold),
    );
  }
  return k.done();
}
function postOffice() {
  const k = kit();
  k.box(31.8, 0.11, 0.08, 0, 4.76, 14.16, "#ffe6b7");
  for (const side of [-1, 1]) {
    for (const x of [17, 22.45, 27.72]) {
      k.box(4.18, 0.15, 0.11, x * side, 4.18, 9.32, "#fff2d4");
      for (const y of [5, 9.15, 13.3])
        k.box(0.15, 3.73, 0.22, (x + 2.2) * side, y, 10.25, "#feebcb");
    }
  }
  return k.done();
}
function cathedral() {
  const k = kit();
  for (const r of [0.46, 1.69]) {
    k.add(
      new THREE.TorusGeometry(r, 0.052, 5, 32).translate(0, 13.35, 19.44),
      "#ffcb83",
    );
  }
  for (let i = 0; i < 12; i++) {
    k.add(
      new THREE.BoxGeometry(0.065, 0.94, 0.065)
        .translate(0, 1, 0)
        .rotateZ((i * Math.PI) / 6)
        .translate(0, 13.35, 19.43),
      i % 2 ? "#eda35b" : "#ffda9e",
    );
  }
  return k.done();
}
function iceCream() {
  const k = kit();
  // Đá nâu ôm ba cửa kính dưới biển xanh Hàng Bài.
  k.box(11.96, 3.25, 0.07, 0, 0.12, 5.23, "#48382c");
  for (const x of [-3.85, 0, 3.85]) {
    k.archWin(x, 0.22, 5.31, 3.06, 1.7, "#273b3c", "#af8051");
    k.box(2.93, 0.72, 0.14, x, 0.23, 5.42, "#356152");
    k.box(3.04, 0.105, 0.21, x, 0.95, 5.47, "#e0bc7a");
    k.box(2.62, 0.4, 0.07, x, 1.75, 5.42, "#f9e4af");
    for (const dx of [-0.86, 0, 0.86])
      k.box(0.055, 0.4, 0.07, x + dx, 1.75, 5.47, "#365b50");
    for (const dx of [-1.28, 1.28])
      k.box(0.08, 1.36, 0.12, x + dx, 1.02, 5.46, "#b07c4b");
  }
  return k.done();
}
export const LANDMARK_TRIM: Readonly<
  Record<string, (() => THREE.BufferGeometry) | undefined>
> = {
  kem_trang_tien: iceCream,
  trang_tien_plaza: plaza,
  buu_dien_ha_noi: postOffice,
  nha_tho_lon: cathedral,
};
