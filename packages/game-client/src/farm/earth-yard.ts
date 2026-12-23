// Sân đất nện trước nhà tranh cấp 1: một ảnh vẽ riêng cho đúng hình sân và ngõ (không lặp ô), mép đất lấn lởm chởm vào cỏ.
import * as THREE from "three/webgpu";
import { FARM, PATH, courtyard, smooth } from "./layout";

const PX = 64; // điểm ảnh mỗi mét
const SOFT = 20; // phần loang màu và mép đất tính ở cỡ nhỏ rồi phóng lên, vẽ cả sân ở cỡ đủ làm khựng gần nửa giây
const SPILL = 0.8; // phần đất loang ra ngoài khung sân

const hash = (x: number, y: number) => {
  const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return h - Math.floor(h);
};
/** Nhiễu mềm 0–1 theo lưới 1 đơn vị. */
function noise(x: number, y: number) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const u = smooth(0, 1, x - ix), w = smooth(0, 1, y - iy);
  const top = hash(ix, iy) * (1 - u) + hash(ix + 1, iy) * u;
  const bottom = hash(ix, iy + 1) * (1 - u) + hash(ix + 1, iy + 1) * u;
  return top * (1 - w) + bottom * w;
}

let canvas: HTMLCanvasElement | undefined;

function paint(x0: number, z0: number, width: number, depth: number) {
  const yard = courtyard(1);
  const [hx] = FARM.house;
  const c = document.createElement("canvas");
  c.width = Math.round(width * PX);
  c.height = Math.round(depth * PX);
  const g = c.getContext("2d")!;
  const soft = document.createElement("canvas");
  soft.width = Math.round(width * SOFT);
  soft.height = Math.round(depth * SOFT);
  const sg = soft.getContext("2d")!;
  const image = sg.createImageData(soft.width, soft.height);
  const rectOut = (x: number, z: number, ax: number, az: number, bx: number, bz: number) => Math.max(ax - x, x - bx, az - z, z - bz);
  for (let py = 0; py < soft.height; py++)
    for (let px = 0; px < soft.width; px++) {
      const x = x0 + px / SOFT, z = z0 + py / SOFT;
      const big = noise(x * 0.7, z * 0.7), mid = noise(x * 2.3 + 9, z * 2.3), fine = noise(x * 9, z * 9 + 4), grain = hash(px, py);
      // Khoảng cách ra ngoài hình sân + ngõ; nhiễu nhiều cỡ làm mép đất chỗ thò chỗ thụt, cỏ mọc xen vào
      const out = Math.min(
        rectOut(x, z, yard.x0 + 0.25, yard.z0 - 0.5, yard.x1 - 0.25, yard.z1 - 0.2),
        rectOut(x, z, hx - yard.walkW / 2 + 0.1, yard.z1 - 1, hx + yard.walkW / 2 - 0.1, -PATH + 1),
      );
      const edge = out + (big - 0.5) * 0.7 + (mid - 0.5) * 0.45 + (fine - 0.5) * 0.35;
      // Lối mòn từ cửa ra ngõ bị giẫm nhẵn nên sáng và mịn hơn; đất ít người đi sẫm, xốp
      const trail = 1 - smooth(0.35, 1.5, Math.abs(x - hx + (big - 0.5) * 0.9));
      const damp = smooth(0.55, 0.85, noise(x * 0.45 + 20, z * 0.55 + 7)) * (1 - trail);
      const k = 0.83 + big * 0.12 + mid * 0.1 + (fine - 0.5) * (0.17 - trail * 0.1) + (grain - 0.5) * 0.11 + trail * 0.08 - damp * 0.2 - smooth(-0.5, 0.1, edge) * 0.13;
      const i = (py * soft.width + px) * 4;
      image.data[i] = 205 * k;
      image.data[i + 1] = (155 + trail * 6) * k;
      image.data[i + 2] = (105 + trail * 10 - damp * 6) * k;
      image.data[i + 3] = 255 * (1 - smooth(-0.12, 0.14, edge));
    }
  sg.putImageData(image, 0, 0);
  g.drawImage(soft, 0, 0, c.width, c.height);
  g.globalCompositeOperation = "source-atop"; // chi tiết chỉ nằm trên phần có đất

  let s = 1973;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  // Hạt đất mịn
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = i % 2 ? "rgba(74,46,24,0.16)" : "rgba(255,230,190,0.16)";
    g.fillRect(r() * c.width, r() * c.height, 1 + r() * 1.6, 1 + r() * 1.6);
  }
  // Vết nứt đất khô: đường gãy khúc mảnh dần, thỉnh thoảng tách nhánh
  const crack = (x: number, y: number, angle: number, life: number) => {
    for (let k = life; k > 0; k--) {
      const nx = x + Math.cos(angle) * (4 + r() * 6), ny = y + Math.sin(angle) * (4 + r() * 6);
      g.lineWidth = 0.5 + (k / 26) * 1.5;
      g.strokeStyle = "rgba(255,226,180,0.22)";
      g.beginPath();
      g.moveTo(x + 1, y + 1.3);
      g.lineTo(nx + 1, ny + 1.3);
      g.stroke();
      g.strokeStyle = "rgba(74,44,22,0.5)";
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(nx, ny);
      g.stroke();
      if (k > 6 && r() < 0.14) crack(nx, ny, angle + (r() > 0.5 ? 1 : -1) * (0.7 + r() * 0.6), Math.floor(k * 0.55));
      x = nx;
      y = ny;
      angle += (r() - 0.5) * 1.1;
    }
  };
  for (let i = 0; i < 26; i++) crack(r() * c.width, r() * c.height, r() * 6.3, 10 + Math.floor(r() * 14));
  // Vệt chổi tre quét sân: chùm cung mảnh song song
  for (let i = 0; i < 20; i++) {
    const x = r() * c.width, y = r() * c.height, a = r() * 6.3, R = 45 + r() * 35;
    for (let k = 0; k < 7; k++) {
      g.strokeStyle = k % 2 ? "rgba(90,58,30,0.1)" : "rgba(255,232,196,0.12)";
      g.lineWidth = 1 + r();
      g.beginPath();
      g.arc(x, y, R + k * 3.2, a, a + 0.7 + r() * 0.3);
      g.stroke();
    }
  }
  // Sỏi vụn có bóng, rơm và lá khô rơi
  for (let i = 0; i < 520; i++) {
    const x = r() * c.width, y = r() * c.height, k = 0.7 + r() * 1.9;
    g.fillStyle = "rgba(62,38,20,0.4)";
    g.beginPath();
    g.ellipse(x + k * 0.5, y + k * 0.6, k * 1.15, k * 0.9, 0, 0, 6.3);
    g.fill();
    g.fillStyle = ["#c9b391", "#a08a70", "#b59a78", "#8c7760"][i % 4]!;
    g.beginPath();
    g.ellipse(x, y, k, k * 0.75, r() * 3, 0, 6.3);
    g.fill();
  }
  for (let i = 0; i < 150; i++) {
    const x = r() * c.width, y = r() * c.height, a = r() * 6.3, l = 4 + r() * 9;
    g.strokeStyle = i % 4 ? "rgba(236,206,130,0.75)" : "rgba(122,92,44,0.7)";
    g.lineWidth = 0.9 + r() * 0.6;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }
  return c;
}

/** Tấm sân đất: tâm, kích thước (mét) và ảnh có nền trong suốt ở ngoài mép đất. */
export function earthYard() {
  const yard = courtyard(1);
  const x0 = yard.x0 - SPILL, z0 = yard.z0 - SPILL, w = yard.x1 - yard.x0 + 2 * SPILL, d = -PATH + 0.45 - z0;
  canvas ??= paint(x0, z0, w, d);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return { x: x0 + w / 2, z: z0 + d / 2, w, d, tex };
}
