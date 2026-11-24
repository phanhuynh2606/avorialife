// Hình học bàn 40 ô và các CanvasTexture (mặt ô, quảng trường, xúc xắc) cho Tỷ Phú 3D.
import * as THREE from "three";
import { GROUP, TOKEN, type Tile, type TyPhuView } from "./typhu";

// Kích thước bàn: ô thường rộng TW sâu TD, ô góc CW×CW
export const TW = 1, TD = 1.6, CW = 1.6, L = 2 * CW + 9 * TW, TILE_H = 0.12;
export const H = L / 2;
/** Tâm, kích thước và hướng của ô i; ô 0 góc phải dưới, đi ngược chiều kim đồng hồ. */
export function cellInfo(i: number) {
  const side = Math.floor(i / 10), k = i % 10;
  const corner = k === 0;
  // Toạ độ trong khung cạnh dưới rồi xoay theo cạnh
  const x = corner ? H - CW / 2 : H - CW - (k - 0.5) * TW;
  const z = H - (corner ? CW : TD) / 2;
  const yaw = -side * (Math.PI / 2);
  return { corner, w: corner ? CW : TW, d: corner ? CW : TD, yaw, x, z };
}
/** Điểm trong ô: u dọc mép bàn, v dương hướng ra mép ngoài. */
export function local(i: number, u = 0, v = 0) {
  const c = cellInfo(i);
  return new THREE.Vector3(c.x + u, 0, c.z + v).applyAxisAngle(new THREE.Vector3(0, 1, 0), c.yaw);
}

type G = CanvasRenderingContext2D;
const rr = (g: G, x: number, y: number, w: number, h: number, r: number) => {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
};
const canvasTex = (cv: HTMLCanvasElement, aniso = 8) => {
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  return t;
};
/** Chữ có viền (viền vẽ trước rồi tô), dùng cho logo và nhãn nổi. */
function outlined(g: G, text: string, x: number, y: number, stroke: string, lw: number, fill: string) {
  g.lineJoin = "round";
  g.strokeStyle = stroke;
  g.lineWidth = lw;
  g.strokeText(text, x, y);
  g.fillStyle = fill;
  g.fillText(text, x, y);
}
/** Chia tên thành tối đa `max` dòng vừa bề ngang; dài quá thì thu nhỏ cỡ chữ. */
function fitLines(g: G, text: string, maxW: number, size: number, max: number, weight = 800) {
  for (let s = size; s > size * 0.5; s *= 0.92) {
    g.font = `${weight} ${s}px system-ui, sans-serif`;
    const lines: string[] = [];
    let line = "";
    for (const w of text.split(" ")) {
      const t = line ? `${line} ${w}` : w;
      if (g.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t;
    }
    lines.push(line);
    if (lines.length <= max && lines.every((l) => g.measureText(l).width <= maxW)) return { lines, size: s };
  }
  return { lines: [text], size: size * 0.5 };
}
function drawLines(g: G, text: string, cx: number, y: number, maxW: number, size: number, max: number, color = "#24314d") {
  const f = fitLines(g, text, maxW, size, max);
  g.fillStyle = color;
  f.lines.forEach((l, k) => g.fillText(l, cx, y + k * f.size * 1.1));
  return y + f.lines.length * f.size * 1.1;
}

// ── Hình vẽ vector thay emoji ──
function moneyBag(g: G, x: number, y: number, s: number) {
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  g.fillStyle = "#8a5a30";
  g.beginPath(); g.ellipse(0, 30, 80, 70, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#a8713e";
  g.beginPath(); g.ellipse(-25, 10, 30, 40, -0.4, 0, Math.PI * 2); g.fill();
  // Cổ túi + dây buộc
  g.fillStyle = "#8a5a30";
  g.beginPath(); g.moveTo(-30, -40); g.lineTo(30, -40); g.lineTo(45, -75); g.lineTo(-45, -75); g.closePath(); g.fill();
  g.fillStyle = "#ffd54a";
  rr(g, -38, -46, 76, 14, 7); g.fill();
  g.font = "900 120px system-ui, sans-serif";
  g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText("₫", 0, 40);
  g.restore();
}
function bus(g: G, cx: number, cy: number, w: number) {
  const h = w * 0.55, x = cx - w / 2, y = cy - h / 2;
  g.fillStyle = "#2f9e44"; rr(g, x, y, w, h, w * 0.1); g.fill();
  g.fillStyle = "#ffd54a"; g.fillRect(x, y + h * 0.62, w, h * 0.1);
  g.fillStyle = "#d7f5ff";
  for (let k = 0; k < 3; k++) { rr(g, x + w * (0.08 + k * 0.29), y + h * 0.14, w * 0.24, h * 0.36, w * 0.03); g.fill(); }
  g.fillStyle = "#222";
  for (const fx of [0.24, 0.76]) { g.beginPath(); g.arc(x + w * fx, y + h, w * 0.1, 0, Math.PI * 2); g.fill(); }
  g.fillStyle = "#bbb";
  for (const fx of [0.24, 0.76]) { g.beginPath(); g.arc(x + w * fx, y + h, w * 0.04, 0, Math.PI * 2); g.fill(); }
}
function bolt(g: G, cx: number, cy: number, s: number) {
  const p = [[0.1, -1], [-0.55, 0.12], [-0.05, 0.12], [-0.2, 1], [0.55, -0.2], [0.05, -0.2], [0.3, -1]];
  g.beginPath();
  p.forEach(([x, y], k) => (k ? g.lineTo : g.moveTo).call(g, cx + x! * s, cy + y! * s));
  g.closePath();
  g.fillStyle = "#ffd54a"; g.fill();
  g.lineWidth = s * 0.09; g.strokeStyle = "#8a5a10"; g.lineJoin = "round"; g.stroke();
}
function drop(g: G, cx: number, cy: number, s: number) {
  g.beginPath();
  g.moveTo(cx, cy - s);
  g.bezierCurveTo(cx + s * 0.9, cy - s * 0.1, cx + s * 0.75, cy + s * 0.85, cx, cy + s * 0.85);
  g.bezierCurveTo(cx - s * 0.75, cy + s * 0.85, cx - s * 0.9, cy - s * 0.1, cx, cy - s);
  g.fillStyle = "#3aa0e8"; g.fill();
  g.lineWidth = s * 0.09; g.strokeStyle = "#1a4f9a"; g.stroke();
  g.fillStyle = "rgba(255,255,255,0.75)";
  g.beginPath(); g.ellipse(cx - s * 0.3, cy + s * 0.2, s * 0.12, s * 0.25, 0.3, 0, Math.PI * 2); g.fill();
}
function bill(g: G, cx: number, cy: number, w: number) {
  const h = w * 1.2, x = cx - w / 2, y = cy - h / 2;
  g.fillStyle = "#fff"; g.strokeStyle = "#9aa0ad"; g.lineWidth = w * 0.04;
  rr(g, x, y, w, h, w * 0.06); g.fill(); g.stroke();
  g.strokeStyle = "#c3c7d0"; g.lineWidth = w * 0.05;
  for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(x + w * 0.15, y + h * (0.3 + k * 0.17)); g.lineTo(x + w * (k === 3 ? 0.55 : 0.85), y + h * (0.3 + k * 0.17)); g.stroke(); }
  g.fillStyle = "#e53935";
  g.beginPath(); g.arc(x + w * 0.88, y + h * 0.1, w * 0.22, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#fff"; g.font = `900 ${w * 0.28}px system-ui`; g.fillText("%", x + w * 0.88, y + h * 0.11);
}

const TILE_BG: Record<string, string> = { go: "#fff1c9", jail: "#ffe7cc", parking: "#e5f3ff", goToJail: "#ffe2e2", tin: "#fff0ee", quy: "#fff7d6", tax: "#f3f4f8" };

function drawCorner(g: G, t: Tile, W: number, u: number) {
  g.save();
  if (t.kind === "jail") {
    // Góc trong 66% là song sắt "Ở TÙ", hai dải ngoài "GHÉ THĂM"
    const j = W * 0.66;
    g.fillStyle = "#ff9a3d"; g.fillRect(0, 0, j, j);
    g.strokeStyle = "#1d1d1d"; g.lineWidth = 4 * u;
    for (let k = 1; k <= 5; k++) { g.beginPath(); g.moveTo((j / 6) * k, 0); g.lineTo((j / 6) * k, j); g.stroke(); }
    g.save(); g.translate(j / 2, j / 2); g.rotate(-Math.PI / 4);
    g.font = `900 ${22 * u}px system-ui`; outlined(g, "Ở TÙ", 0, 0, "#1d1d1d", 6 * u, "#fff");
    g.restore();
    g.font = `900 ${12 * u}px system-ui`; g.fillStyle = "#24314d";
    g.fillText("GHÉ THĂM", W / 2, W * 0.84);
    g.save(); g.translate(W * 0.84, W * 0.36); g.rotate(-Math.PI / 2); g.fillText("GHÉ THĂM", 0, 0); g.restore();
  } else if (t.kind === "go") {
    g.translate(W / 2, W * 0.42); g.rotate(-Math.PI / 4);
    g.font = `900 ${22 * u}px system-ui`; outlined(g, "XUẤT PHÁT", 0, -6 * u, "#fff", 6 * u, "#d81b2a");
    g.font = `800 ${13 * u}px system-ui`; g.fillStyle = "#24314d"; g.fillText("Nhận 200", 0, 16 * u);
    g.setTransform(1, 0, 0, 1, 0, 0);
    // Mũi tên đỏ to nằm ngang ở đáy, chỉ sang trái (chiều đi)
    const y = W * 0.84;
    g.fillStyle = "#d81b2a";
    g.beginPath();
    g.moveTo(W * 0.08, y); g.lineTo(W * 0.32, y - 14 * u); g.lineTo(W * 0.32, y - 6 * u); g.lineTo(W * 0.92, y - 6 * u);
    g.lineTo(W * 0.92, y + 6 * u); g.lineTo(W * 0.32, y + 6 * u); g.lineTo(W * 0.32, y + 14 * u); g.closePath(); g.fill();
  } else if (t.kind === "parking") {
    g.translate(W / 2, W / 2); g.rotate(-Math.PI / 4);
    g.fillStyle = "#1e6fd9"; rr(g, -18 * u, -40 * u, 36 * u, 36 * u, 6 * u); g.fill();
    g.fillStyle = "#fff"; g.font = `900 ${28 * u}px system-ui`; g.fillText("P", 0, -21 * u);
    g.fillStyle = "#24314d"; g.font = `900 ${14 * u}px system-ui`; g.fillText("BÃI ĐẬU XE", 0, 12 * u);
    g.fillStyle = "#2f9e44"; g.font = `900 ${13 * u}px system-ui`; g.fillText("DU LỊCH", 0, 30 * u);
  } else {
    g.translate(W / 2, W / 2); g.rotate(-Math.PI / 4);
    // Thanh đèn còi cảnh sát đỏ-xanh
    g.fillStyle = "#1d1d1d"; rr(g, -30 * u, -44 * u, 60 * u, 18 * u, 6 * u); g.fill();
    g.fillStyle = "#e53935"; rr(g, -26 * u, -41 * u, 24 * u, 12 * u, 4 * u); g.fill();
    g.fillStyle = "#1e6fd9"; rr(g, 2 * u, -41 * u, 24 * u, 12 * u, 4 * u); g.fill();
    g.font = `900 ${26 * u}px system-ui`; outlined(g, "VÀO TÙ", 0, 2 * u, "#fff", 6 * u, "#d81b2a");
    g.fillStyle = "#24314d"; g.font = `700 ${11 * u}px system-ui`; g.fillText("Đi thẳng vào tù", 0, 26 * u);
  }
  g.restore();
}

/** Mặt ô: ô thường đứng dọc (mép trong ở trên), ô góc vuông nhân theo CW để mật độ điểm ảnh đồng đều. */
export function drawTile(t: Tile, st: TyPhuView["tiles"][number], i: number, size: number, aniso: number) {
  const c = cellInfo(i);
  const W = Math.round(size * c.w), Hc = Math.round(size * c.d);
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = Hc;
  const g = cv.getContext("2d")!;
  const u = W / 100;
  const key = t.kind === "card" ? t.deck : t.kind;
  g.fillStyle = TILE_BG[key] ?? "#fffaf0";
  g.fillRect(0, 0, W, Hc);
  g.textAlign = "center";
  g.textBaseline = "middle";
  if (c.corner) drawCorner(g, t, W, u);
  else {
    const cx = W / 2, maxW = W * 0.9;
    if (t.kind === "street") {
      g.fillStyle = GROUP[t.group]!;
      g.fillRect(0, 0, W, Hc * 0.2);
      g.fillStyle = "#ffffff55";
      g.fillRect(0, Hc * 0.2 - 2 * u, W, 1.5 * u);
      drawLines(g, t.name, cx, Hc * 0.34, maxW, 19 * u, 3);
      if (t.area) {
        g.fillStyle = "#7a8399";
        const fa = fitLines(g, t.area, maxW, 11.5 * u, 1, 600);
        g.font = `600 ${fa.size}px system-ui, sans-serif`;
        g.fillText(fa.lines[0]!, cx, Hc * 0.67);
      }
    } else if (t.kind === "station") {
      g.fillStyle = "#24314d"; g.fillRect(0, 0, W, Hc * 0.15);
      g.fillStyle = "#fff"; g.font = `900 ${14 * u}px system-ui`; g.fillText("BẾN XE", cx, Hc * 0.075);
      bus(g, cx, Hc * 0.35, W * 0.66);
      drawLines(g, t.name.replace(/^Bến Xe\s+/i, ""), cx, Hc * 0.59, maxW, 17 * u, 2);
    } else if (t.kind === "utility") {
      g.fillStyle = "#6b7280"; g.font = `800 ${12 * u}px system-ui`; g.fillText("CÔNG TY", cx, Hc * 0.08);
      if (/Điện/.test(t.name)) bolt(g, cx, Hc * 0.33, 28 * u); else drop(g, cx, Hc * 0.33, 28 * u);
      drawLines(g, t.name.replace(/^Công ty /i, ""), cx, Hc * 0.6, maxW, 17 * u, 2);
    } else if (t.kind === "card") {
      if (t.deck === "tin") {
        g.font = `900 ${96 * u}px system-ui`;
        outlined(g, "?", cx, Hc * 0.4, "#fff", 8 * u, "#e53935");
      } else moneyBag(g, cx, Hc * 0.36, 0.42 * u);
      g.font = `900 ${17 * u}px system-ui`;
      g.fillStyle = t.deck === "tin" ? "#d81b2a" : "#8a5a00";
      g.fillText(t.deck === "tin" ? "CƠ HỘI" : "KHÍ VẬN", cx, Hc * 0.8);
    } else if (t.kind === "tax") {
      drawLines(g, t.name, cx, Hc * 0.1, maxW, 15 * u, 2);
      bill(g, cx, Hc * 0.48, W * 0.42);
      g.fillStyle = "#24314d"; g.font = `800 ${17 * u}px system-ui`; g.fillText(`Trả ${t.amount}`, cx, Hc * 0.84);
    }
    if ("price" in t) {
      if (st.owner === null) {
        g.fillStyle = "#24314d"; g.font = `800 ${17 * u}px system-ui`; g.fillText(`${t.price}`, cx, Hc * 0.84);
      } else {
        // Pill chủ sở hữu + tiền thuê hiện tại
        g.fillStyle = TOKEN[st.owner]!;
        rr(g, 6 * u, Hc * 0.84 - 13 * u, 88 * u, 26 * u, 13 * u); g.fill();
        g.fillStyle = "#fff"; g.font = `900 ${15 * u}px system-ui`;
        g.fillText(t.kind === "street" ? `thuê ${t.rent[st.houses]}` : "đã mua", cx, Hc * 0.84);
      }
    }
  }
  if (st.mortgaged) {
    g.fillStyle = "rgba(0,0,0,0.45)"; g.fillRect(0, 0, W, Hc);
    g.strokeStyle = "#e0302a"; g.lineWidth = 6 * u;
    g.beginPath(); g.moveTo(0, 0); g.lineTo(W, Hc); g.moveTo(W, 0); g.lineTo(0, Hc); g.stroke();
    g.font = `900 ${15 * u}px system-ui`; outlined(g, "THẾ CHẤP", W / 2, Hc / 2, "#000", 4 * u, "#fff");
  }
  g.strokeStyle = "#00000022";
  g.lineWidth = Math.max(2, 2.5 * u);
  g.strokeRect(1.5, 1.5, W - 3, Hc - 3);
  return canvasTex(cv, aniso);
}

/** Quảng trường giữa bàn 2048×2048 (vẽ trên hệ toạ độ 1024×1024 rồi scale 2× cho sắc nét). */
export const PLAZA_DECKS = { tin: [215, 795], quy: [790, 235] } as const;
export function plazaTexture(aniso: number) {
  const cv = document.createElement("canvas");
  cv.width = cv.height = 2048;
  const g = cv.getContext("2d")!;
  g.scale(2, 2);
  const grd = g.createRadialGradient(512, 512, 80, 512, 512, 768);
  grd.addColorStop(0, "#fffdf4");
  grd.addColorStop(1, "#f3e7c9");
  g.fillStyle = grd;
  g.fillRect(0, 0, 1024, 1024);
  g.strokeStyle = "#d8c79e"; g.lineWidth = 10; g.strokeRect(16, 16, 992, 992);
  g.strokeStyle = "#e53935"; g.lineWidth = 4; g.strokeRect(32, 32, 960, 960);
  g.textAlign = "center";
  g.textBaseline = "middle";
  const notes: [number, number, number, number, string][] = [
    [210, 300, -0.5, 1, "#5cb8e6"], [330, 210, 0.35, 0.8, "#f08aa8"], [760, 820, 0.6, 0.9, "#7ccf8a"],
    [850, 690, -0.3, 0.75, "#f6b24a"], [620, 180, 0.2, 0.7, "#7ccf8a"], [160, 620, 0.9, 0.7, "#f6b24a"],
  ];
  for (const [x, y, r, s, c] of notes) {
    g.save(); g.translate(x, y); g.rotate(r); g.scale(s, s);
    g.fillStyle = c; rr(g, -78, -36, 156, 72, 8); g.fill();
    g.strokeStyle = "#ffffffaa"; g.lineWidth = 5; rr(g, -70, -28, 140, 56, 6); g.stroke();
    g.fillStyle = "#fff"; g.font = "900 34px system-ui"; g.fillText("500", 0, 2);
    g.restore();
  }
  moneyBag(g, 700, 690, 0.8);
  g.save(); g.translate(530, 600); g.rotate(-Math.PI / 4);
  g.font = "900 128px system-ui, sans-serif"; outlined(g, "CỜ TỶ PHÚ!", 0, 0, "#ffffff", 22, "#d81b2a");
  g.font = "900 60px system-ui, sans-serif"; outlined(g, "HÀ NỘI", 0, 92, "#ffffff", 12, "#24314d");
  g.restore();
  const frame = (x: number, y: number, color: string, text: string, ty: number) => {
    g.save(); g.translate(x, y); g.rotate(-Math.PI / 4);
    g.setLineDash([22, 14]); g.lineWidth = 8; g.strokeStyle = color;
    rr(g, -120, -84, 240, 168, 16); g.stroke();
    g.setLineDash([]);
    g.font = "900 40px system-ui"; outlined(g, text, 0, ty, "#fff", 8, color);
    g.restore();
  };
  frame(PLAZA_DECKS.tin[0], PLAZA_DECKS.tin[1], "#d81b2a", "CƠ HỘI", -118);
  frame(PLAZA_DECKS.quy[0], PLAZA_DECKS.quy[1], "#c58f00", "KHÍ VẬN", 124);
  return canvasTex(cv, aniso);
}

/** Mặt thẻ trên cùng của chồng Cơ Hội / Khí Vận (320×220). */
export function cardTexture(deck: "tin" | "quy", aniso: number) {
  const cv = document.createElement("canvas");
  cv.width = 320;
  cv.height = 220;
  const g = cv.getContext("2d")!;
  const tin = deck === "tin";
  g.fillStyle = tin ? "#e53935" : "#ffcf3a";
  rr(g, 0, 0, 320, 220, 18); g.fill();
  g.strokeStyle = "#fff"; g.lineWidth = 10; rr(g, 12, 12, 296, 196, 14); g.stroke();
  g.textAlign = "center"; g.textBaseline = "middle";
  g.fillStyle = tin ? "#fff" : "#5a3d00";
  g.font = "900 50px system-ui";
  g.fillText(tin ? "CƠ HỘI" : "KHÍ VẬN", 160, 112);
  return canvasTex(cv, aniso);
}
