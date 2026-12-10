// Texture procedural 512x512 cho khu Hàng Hành: vữa loang tương phản rõ (kiểu LIME_TEX),
// nhựa đường sẫm nhám, đá lát vỉa hè 4x4, đá kè hồ, và atlas biển hiệu 4 kiểu + biển ngõ.
import * as THREE from "three/webgpu";

const h2 = (x: number, y: number) => {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
};

function vnoise(x: number, y: number, p: number) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const g = (a: number, b: number) => h2(((a % p) + p) % p, ((b % p) + p) % p);
  const top = g(xi, yi) + (g(xi + 1, yi) - g(xi, yi)) * sx;
  const bot = g(xi, yi + 1) + (g(xi + 1, yi + 1) - g(xi, yi + 1)) * sx;
  return top + (bot - top) * sy;
}

function makeDataTex(data: Uint8Array, size: number, srgb = true) {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 8;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

/** Vữa vôi loang 512x512 (tương phản sáng-tối rõ để nhân màu ochre không bị phẳng như nhựa). */
export function createLimewashTexture(pixels?: Uint8Array) {
  if (pixels) return makeDataTex(pixels, 512, true);
  const S = 512;
  const data = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const v = y / S;
      const low = vnoise(u * 4, v * 4, 4);
      const mid = vnoise(u * 12 + 3.7, v * 12 + 1.3, 12);
      const hi = vnoise(u * 36 + 7.1, v * 36 + 5.9, 36);
      const grain = h2(x, y) - 0.5;
      // vệt chảy mưa mờ dọc trục Y
      const drip = vnoise(u * 18, v * 3, 18) > 0.68 ? -0.09 : 0;
      const fbm = low * 0.5 + mid * 0.32 + hi * 0.18;
      // dải nhân 0.72..1.05 tạo mảng loang ẩm/bạc rõ ngay ở khoảng cách 3-15 m
      const k = Math.max(0.62, Math.min(1.04, 0.74 + fbm * 0.32 + grain * 0.05 + drip));
      const i = (y * S + x) * 4;
      data[i] = Math.round(Math.min(255, k * 246));
      data[i + 1] = Math.round(Math.min(255, k * 240));
      data[i + 2] = Math.round(Math.min(255, k * 226));
      data[i + 3] = 255;
    }
  }
  return makeDataTex(data, S, true);
}

/** Nhựa đường Hà Nội cũ sẫm màu, có hạt sỏi & mảng vá nhẹ. */
export function createAsphaltTexture(pixels?: Uint8Array) {
  if (pixels) return makeDataTex(pixels, 512, true);
  const S = 512;
  const data = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const v = y / S;
      const m = vnoise(u * 6, v * 6, 6) * 0.6 + vnoise(u * 20, v * 20, 20) * 0.4;
      const g = (h2(x, y) - 0.5) * 26;
      const speck = h2(x + 19, y + 7) > 0.94 ? 18 : 0;
      const base = 44 + m * 24 + g + speck;
      const i = (y * S + x) * 4;
      data[i] = Math.max(18, Math.min(115, base));
      data[i + 1] = Math.max(18, Math.min(115, base * 0.99));
      data[i + 2] = Math.max(18, Math.min(115, base * 0.96));
      data[i + 3] = 255;
    }
  }
  return makeDataTex(data, S, true);
}

/** Đá lát vỉa hè & đường dạo ven hồ: ô vuông granite xám 4x4 có mạch tối & lệch sắc từng viên. */
export function createSidewalkTexture(pixels?: Uint8Array) {
  if (pixels) return makeDataTex(pixels, 512, true);
  const S = 512;
  const data = new Uint8Array(S * S * 4);
  const N = 4;
  const cell = S / N;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const cx = Math.floor(x / cell);
      const cy = Math.floor(y / cell);
      const sx = x % cell;
      const sy = y % cell;
      const edge = Math.min(sx, cell - sx, sy, cell - sy);
      const joint = edge < 2.2;
      const tileTone = (h2(cx + 3, cy + 11) - 0.5) * 20;
      const m = (vnoise((x / S) * 16, (y / S) * 16, 16) - 0.5) * 16;
      const g = (h2(x, y) - 0.5) * 10;
      const v = (joint ? 92 : 148 + tileTone + m + g);
      const i = (y * S + x) * 4;
      data[i] = Math.max(55, Math.min(200, v));
      data[i + 1] = Math.max(55, Math.min(198, v * 0.99));
      data[i + 2] = Math.max(55, Math.min(192, v * 0.95));
      data[i + 3] = 255;
    }
  }
  return makeDataTex(data, S, true);
}

export interface SignEntry {
  text: string;
  sub: string;
  bg: string;
  fg: string;
  border: string;
  kind: "son" | "hopden" | "go" | "chunoi";
}

export const LAB_SIGNS: readonly SignEntry[] = [
  { text: "PHỞ BÒ GIA TRUYỀN", sub: "Tái · Chín · Nạm · Gầu", bg: "#9e241c", fg: "#ffe28a", border: "#e6b84c", kind: "son" },
  { text: "CÀ PHÊ TRỨNG 42", sub: "Từ 1988 · Ngõ Hàng Hành", bg: "#274734", fg: "#f7e8c4", border: "#c8a35a", kind: "go" },
  { text: "BÚN CHẢ HÀ NỘI", sub: "Nem cua bể · Bún thang", bg: "#b53622", fg: "#fff0b8", border: "#f0c850", kind: "hopden" },
  { text: "HẺM JAZZ · BIA HƠI", sub: "Bia tươi mỗi ngày", bg: "#c94a1c", fg: "#fff3d6", border: "#f5b858", kind: "hopden" },
  { text: "TẠP HÓA CÔ LAN", sub: "Trà đá · Bánh kẹo · Nước", bg: "#234670", fg: "#ffffff", border: "#d6e4f2", kind: "son" },
  { text: "HIỆU SÁCH CŨ", sub: "Sách cũ · Tranh cổ động", bg: "#4e3322", fg: "#f4dca8", border: "#b58b4e", kind: "go" },
  { text: "LỤA TƠ TẰM HÀNG GAI", sub: "Áo dài · Khăn lụa", bg: "#7d2230", fg: "#ffe6a8", border: "#d9a94e", kind: "chunoi" },
  { text: "TRÀ CHANH VỈA HÈ", sub: "Hướng dương · Nem chua", bg: "#2e5e38", fg: "#fff4c6", border: "#a8cf7a", kind: "hopden" },
  { text: "CHÈ BỐN MÙA", sub: "Sen nhãn · Đậu xanh", bg: "#a8521e", fg: "#fff2d0", border: "#f0c16c", kind: "son" },
  { text: "GỐM SỨ BÁT TRÀNG", sub: "Ấm chén · Đồ thờ", bg: "#223f5e", fg: "#f5e4bc", border: "#c79e52", kind: "chunoi" },
  { text: "NGÕ 42 HÀNG HÀNH", sub: "Phường Hàng Trống · Hoàn Kiếm", bg: "#1d4e89", fg: "#ffffff", border: "#ffffff", kind: "son" },
  { text: "NGÕ PHỞ CỔ", sub: "Khu dân cư · Lối đi bộ", bg: "#1d4e89", fg: "#ffffff", border: "#ffffff", kind: "son" },
];

/** Atlas biển hiệu 12 mẫu: cột trái (512×128) cho biển ngang, cột phải (256×128) cho biển vẫy 2 dòng đúng tỉ lệ — cùng 1 draw call. */
export function createSignAtlas() {
  const LW = 512;
  const RW = 256;
  const W = LW + RW;
  const H = 128;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H * LAB_SIGNS.length;
  const g = c.getContext("2d")!;
  LAB_SIGNS.forEach((s, i) => {
    const y = i * H;
    const drawBase = (x0: number, w: number) => {
      g.fillStyle = s.bg;
      g.fillRect(x0, y, w, H);
      if (s.kind === "go") {
        g.fillStyle = "rgba(0,0,0,0.14)";
        for (let k = 8; k < H; k += 14) g.fillRect(x0, y + k, w, 3);
      } else if (s.kind === "hopden") {
        const gr = g.createLinearGradient(0, y, 0, y + H);
        gr.addColorStop(0, "rgba(255,255,255,0.18)");
        gr.addColorStop(1, "rgba(0,0,0,0.12)");
        g.fillStyle = gr;
        g.fillRect(x0, y, w, H);
      }
      g.strokeStyle = s.border;
      g.lineWidth = s.kind === "chunoi" ? 3 : 6;
      g.strokeRect(x0 + 8, y + 8, w - 16, H - 16);
    };

    // Cột trái: biển ngang (512×128)
    drawBase(0, LW);
    g.fillStyle = s.fg;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = "800 38px 'Be Vietnam Pro', Arial, sans-serif";
    g.fillText(s.text, LW / 2, y + 52, LW - 44);
    g.font = "500 20px 'Be Vietnam Pro', Arial, sans-serif";
    g.globalAlpha = 0.88;
    g.fillText(s.sub, LW / 2, y + 92, LW - 48);
    g.globalAlpha = 1;

    // Cột phải: biển vẫy (256×128) chia 2 dòng lớn để không bị bóp dẹt hay mờ khi nhìn dọc phố
    drawBase(LW, RW);
    const words = s.text.replace(/·/g, " ").trim().split(/\s+/);
    const mid = Math.ceil(words.length / 2);
    const l1 = words.slice(0, mid).join(" ");
    const l2 = words.slice(mid).join(" ");
    g.fillStyle = s.fg;
    g.font = "800 32px 'Be Vietnam Pro', Arial, sans-serif";
    if (l2) {
      g.fillText(l1, LW + RW / 2, y + 44, RW - 28);
      g.fillText(l2, LW + RW / 2, y + 86, RW - 28);
    } else {
      g.fillText(l1, LW + RW / 2, y + 64, RW - 28);
    }
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 16;
  return t;
}

/** Ảnh dán tường hậu lòng cửa hàng (2 biến thể xếp dọc: kệ hàng tạp hóa/lụa và tường quán ăn/cà phê có menu & tủ). */
export function createShopInteriorTexture() {
  const W = 512;
  const H = 512;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;

  // Nửa trên (y=0..256): Kệ hàng gỗ nhiều tầng xếp đồ/vải/sách + đèn tuýp hắt ấm
  const g1 = g.createLinearGradient(0, 0, 0, 256);
  g1.addColorStop(0, "#d8c39b");
  g1.addColorStop(1, "#9c8563");
  g.fillStyle = g1;
  g.fillRect(0, 0, W, 256);
  // Khung tủ gỗ đứng
  g.fillStyle = "#5c3e28";
  for (const x of [16, 170, 326, 480]) g.fillRect(x, 20, 12, 224);
  const itemCols = ["#c93b2b", "#e8a832", "#2f6b9e", "#4e8a45", "#e8dfd0", "#b85d38", "#7a3b4e", "#3d7a74"];
  for (let row = 0; row < 4; row++) {
    const sy = 56 + row * 48;
    g.fillStyle = "#4d321f";
    g.fillRect(16, sy, 476, 8);
    // Hàng hóa xếp san sát trên từng đợt kệ
    for (let x = 32; x < 470; ) {
      const w = 14 + Math.floor(h2(x, row * 13) * 20);
      const h = 18 + Math.floor(h2(x * 3, row * 7) * 18);
      if (x + w > 474) break;
      g.fillStyle = itemCols[Math.floor(h2(x + row, row * 19) * itemCols.length)]!;
      g.fillRect(x, sy - h, w, h);
      g.fillStyle = "rgba(255,255,255,0.22)";
      g.fillRect(x + 2, sy - h + 3, w - 4, 4);
      x += w + 4;
    }
  }

  // Nửa dưới (y=256..512): Tường quán phở / trà chanh (gạch ốp men trắng phần dưới + bảng menu + tranh lịch)
  const g2 = g.createLinearGradient(0, 256, 0, 512);
  g2.addColorStop(0, "#e3cfa6");
  g2.addColorStop(1, "#bda67d");
  g.fillStyle = g2;
  g.fillRect(0, 256, W, 256);
  // Ốp gạch men sáng nửa dưới tường quán
  g.fillStyle = "#ddd8cc";
  g.fillRect(0, 396, W, 116);
  g.strokeStyle = "rgba(120,115,105,0.35)";
  g.lineWidth = 1;
  for (let x = 0; x < W; x += 32) { g.beginPath(); g.moveTo(x, 396); g.lineTo(x, 512); g.stroke(); }
  for (let y = 396; y < 512; y += 24) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  // Bảng menu đỏ-vàng treo giữa tường
  g.fillStyle = "#8c241b";
  g.fillRect(145, 286, 222, 92);
  g.strokeStyle = "#e6bc5a";
  g.lineWidth = 3;
  g.strokeRect(150, 291, 212, 82);
  g.fillStyle = "#ffe596";
  g.textAlign = "center";
  g.font = "bold 20px Arial, sans-serif";
  g.fillText("THỰC ĐƠN · GIÁ BÌNH DÂN", 256, 314);
  g.fillStyle = "rgba(255,244,214,0.85)";
  g.font = "14px Arial, sans-serif";
  g.fillText("Tái · Chín · Nạm · Gầu ........ 45K", 256, 340);
  g.fillText("Trà đá · Quẩy · Trứng ........ 10K", 256, 360);
  // Tranh treo & đồng hồ 2 bên
  g.fillStyle = "#4d3522";
  g.fillRect(42, 296, 74, 72);
  g.fillStyle = "#5d8254";
  g.fillRect(48, 302, 62, 60);
  g.fillStyle = "#f2eee4";
  g.beginPath();
  g.arc(432, 326, 26, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = "#3a2e24";
  g.lineWidth = 4;
  g.stroke();

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
