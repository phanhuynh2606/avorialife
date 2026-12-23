// Vân bề mặt vẽ bằng canvas cho công trình trong vườn: ảnh xám sáng nhân với màu đỉnh, nên một ảnh dùng cho mọi màu.
import * as THREE from "three/webgpu";

export type Surface = "wood" | "plaster" | "mud" | "stone" | "brick";

/** Kích thước thật (mét) mà một ô ảnh phủ: ngang × dọc. */
const TILE: Record<Surface, readonly [number, number]> = {
  wood: [0.6, 2],
  plaster: [3, 3],
  mud: [1.8, 1.8],
  stone: [1.2, 0.8],
  brick: [0.5, 0.32],
};

/**
 * Ghi lại UV theo mét để vân không bị kéo giãn theo cỡ khối. Gỗ chạy dọc cạnh dài nhất của thanh (gọi trước khi
 * đặt vào chỗ); vữa, đá, gạch chiếu theo trục thế giới để liền mạch giữa các khối cạnh nhau.
 */
export function surfaceUV(geo: THREE.BufferGeometry, surface: Surface, shift = 0) {
  const p = geo.getAttribute("position");
  const uv = new Float32Array(p.count * 2);
  const [tu, tv] = TILE[surface];
  geo.computeBoundingBox();
  const size = geo.boundingBox!.getSize(new THREE.Vector3()).toArray();
  const long = surface === "wood" ? size.indexOf(Math.max(...size)) : 1;
  const tri = [0, 1, 2].map(() => new THREE.Vector3());
  const n = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    tri.forEach((t, k) => t.fromBufferAttribute(p, i + k));
    n.crossVectors(tri[1]!.clone().sub(tri[0]!), tri[2]!.clone().sub(tri[0]!));
    const a = n.toArray().map(Math.abs);
    const facing = a.indexOf(Math.max(...a));
    const axes = [0, 1, 2].filter((k) => k !== facing);
    const along = axes.includes(long) ? long : axes[1]!;
    const side = axes.find((k) => k !== along)!;
    tri.forEach((t, k) => {
      const c = t.toArray();
      uv[(i + k) * 2] = c[side]! / tu + shift;
      uv[(i + k) * 2 + 1] = c[along]! / tv + shift * 0.7;
    });
  }
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geo.boundingBox = null;
}

const S = 256;
const PAINT: Record<Surface, (g: CanvasRenderingContext2D, r: () => number) => void> = {
  wood(g, r) {
    for (let i = 0; i < 46; i++) {
      const x = r() * S, bend = 2 + r() * 5, phase = r() * 6, dark = r() > 0.35;
      g.strokeStyle = dark ? `rgba(60,30,10,${0.1 + r() * 0.26})` : `rgba(255,255,255,${0.12 + r() * 0.2})`;
      g.lineWidth = 0.8 + r() * 3;
      g.beginPath();
      // số chu kỳ nguyên theo chiều cao để ô lặp khớp mép
      for (let y = 0; y <= S; y += 8) g.lineTo(x + Math.sin((y / S) * Math.PI * 4 + phase) * bend, y);
      g.stroke();
    }
    for (let i = 0; i < 3; i++) {
      const x = 30 + r() * 196, y = 30 + r() * 196;
      for (const [k, a] of [[7, 0.18], [4, 0.3]] as const) {
        g.fillStyle = `rgba(50,25,8,${a})`;
        g.beginPath();
        g.ellipse(x, y, k, k * 1.9, 0, 0, Math.PI * 2);
        g.fill();
      }
    }
  },
  plaster(g, r) {
    for (let i = 0; i < 60; i++) {
      const x = r() * S, y = r() * S, k = 14 + r() * 46;
      const ink = r() > 0.4 ? `120,100,80` : `255,255,255`;
      const alpha = 0.03 + r() * 0.06;
      for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) {
        const grad = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, k);
        grad.addColorStop(0, `rgba(${ink},${alpha})`);
        grad.addColorStop(1, `rgba(${ink},0)`);
        g.fillStyle = grad;
        g.fillRect(x + dx - k, y + dy - k, k * 2, k * 2);
      }
    }
    speckle(g, r, 900, 0.09);
  },
  mud(g, r) {
    PAINT.plaster(g, r);
    // Vách đất trộn rơm: mảng trát đậm nhạt, cọng rơm lộ ra và vết nứt chân chim; vẽ lặp qua mép để ghép ô không lộ
    const wrap = (draw: () => void) => {
      for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) {
        g.save();
        g.translate(dx, dy);
        draw();
        g.restore();
      }
    };
    for (let i = 0; i < 34; i++) {
      const x = r() * S, y = r() * S, w = 18 + r() * 40, a = r() * 0.7 - 0.35, ink = r() > 0.5 ? "255,255,255" : "70,42,20", k = 0.06 + r() * 0.1;
      wrap(() => {
        g.fillStyle = `rgba(${ink},${k})`;
        g.beginPath();
        g.ellipse(x, y, w, w * 0.32, a, 0, 6.3);
        g.fill();
      });
    }
    for (let i = 0; i < 190; i++) {
      const x = r() * S, y = r() * S, a = r() * 6.3, l = 4 + r() * 11, light = r() > 0.4;
      wrap(() => {
        g.strokeStyle = light ? "rgba(255,246,210,0.75)" : "rgba(80,50,22,0.4)";
        g.lineWidth = 0.8 + (light ? 0.5 : 0);
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
        g.stroke();
      });
    }
    for (let i = 0; i < 9; i++) {
      let x = r() * S, y = r() * S, a = r() * 6.3;
      const pts = [[x, y]];
      for (let k = 0; k < 9; k++) {
        a += (r() - 0.5) * 1.5;
        pts.push([(x += Math.cos(a) * 9), (y += Math.sin(a) * 9)]);
      }
      wrap(() => {
        g.strokeStyle = "rgba(50,28,12,0.5)";
        g.lineWidth = 1;
        g.beginPath();
        for (const [px, py] of pts) g.lineTo(px!, py!);
        g.stroke();
      });
    }
  },
  stone(g, r) {
    masonry(g, r, 2, 2, 5, "#a5a29c", 218, 36);
    speckle(g, r, 1600, 0.16);
  },
  brick(g, r) {
    masonry(g, r, 2, 4, 5, "#a89a8c", 200, 52);
    speckle(g, r, 900, 0.14);
  },
};

function speckle(g: CanvasRenderingContext2D, r: () => number, n: number, alpha: number) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = r() > 0.5 ? `rgba(40,34,28,${alpha})` : `rgba(255,255,255,${alpha})`;
    g.fillRect(r() * S, r() * S, 1 + r() * 2, 1 + r() * 2);
  }
}

/** Viên xây so le, mỗi viên một độ sáng, cạnh trên hắt sáng và cạnh dưới tối. */
function masonry(g: CanvasRenderingContext2D, r: () => number, cols: number, rows: number, gap: number, joint: string, tone: number, spread: number) {
  g.fillStyle = joint;
  g.fillRect(0, 0, S, S);
  const w = S / cols, h = S / rows;
  for (let row = 0; row < rows; row++)
    for (let col = 0; col < cols; col++) {
      const k = Math.round(tone + r() * spread);
      const x0 = col * w + (row % 2) * (w / 2);
      for (const x of [x0, x0 - S]) {
        g.fillStyle = `rgb(${k},${k},${k})`;
        g.fillRect(x + gap / 2, row * h + gap / 2, w - gap, h - gap);
        g.fillStyle = "rgba(255,255,255,0.3)";
        g.fillRect(x + gap / 2, row * h + gap / 2, w - gap, 2);
        g.fillStyle = "rgba(30,24,18,0.28)";
        g.fillRect(x + gap / 2, (row + 1) * h - gap / 2 - 3, w - gap, 3);
      }
    }
}

const cache = new Map<Surface, THREE.CanvasTexture>();
/** Ảnh vân dùng chung cả phiên; mesh dùng ảnh này phải tự huỷ bằng `useDisposeMeshes`, đừng để R3F huỷ ảnh. */
export function surfaceTexture(surface: Surface) {
  const hit = cache.get(surface);
  if (hit) return hit;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = S;
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, S, S);
  let s = 4271;
  PAINT[surface](g, () => (s = (s * 16807) % 2147483647) / 2147483647);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  cache.set(surface, texture);
  return texture;
}
