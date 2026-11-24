// Xúc xắc 3D trong cảnh Three.js dùng chung (Tỷ Phú, Cá Ngựa): khối bo tròn, ném theo vòng cung, nảy giảm dần,
// trượt rồi lắc nhẹ trước khi dừng đúng mặt server trả về; có bóng tiếp xúc, bụi khi chạm bàn và nhãn tổng điểm.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

// Mặt theo thứ tự nhóm của BoxGeometry px,nx,py,ny,pz,nz và góc xoay đưa mặt `n` lên trên
const FACES = [1, 6, 2, 5, 3, 4];
const UP: Record<number, [number, number, number]> = {
  1: [0, 0, Math.PI / 2], 6: [0, 0, -Math.PI / 2], 2: [0, 0, 0], 5: [Math.PI, 0, 0], 3: [-Math.PI / 2, 0, 0], 4: [Math.PI / 2, 0, 0],
};
const PIPS: Record<number, [number, number][]> = {
  1: [[0.5, 0.5]], 2: [[0.27, 0.27], [0.73, 0.73]], 3: [[0.25, 0.25], [0.5, 0.5], [0.75, 0.75]],
  4: [[0.28, 0.28], [0.72, 0.28], [0.28, 0.72], [0.72, 0.72]], 5: [[0.25, 0.25], [0.75, 0.25], [0.5, 0.5], [0.25, 0.75], [0.75, 0.75]],
  6: [[0.28, 0.22], [0.72, 0.22], [0.28, 0.5], [0.72, 0.5], [0.28, 0.78], [0.72, 0.78]],
};
const DUR = 1400;
// Thời điểm chạm bàn (tỉ lệ trên DUR) và độ cao mỗi nhịp nảy sau đó
const HITS = [0.42, 0.66, 0.82, 0.92];

function faceTexture(n: number) {
  const S = 128;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d")!;
  const bg = g.createRadialGradient(S * 0.35, S * 0.3, 4, S / 2, S / 2, S * 0.75);
  bg.addColorStop(0, "#ffffff");
  bg.addColorStop(1, "#efe4cc");
  g.fillStyle = bg;
  g.fillRect(0, 0, S, S);
  for (const [x, y] of PIPS[n]!) {
    // Chấm lõm: viền tối phía trên, sáng phía dưới
    const r = n === 1 ? S * 0.13 : S * 0.085;
    const pg = g.createRadialGradient(x * S - r * 0.3, y * S - r * 0.3, r * 0.1, x * S, y * S, r);
    pg.addColorStop(0, n === 1 ? "#ff6b5b" : "#4a4a4a");
    pg.addColorStop(1, n === 1 ? "#a3120a" : "#0d0d0d");
    g.fillStyle = pg;
    g.beginPath();
    g.arc(x * S, y * S, r, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "rgba(255,255,255,0.7)";
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(x * S, y * S, r, 0.2, Math.PI - 0.2);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function labelTexture(text: string, gold: boolean) {
  const c = document.createElement("canvas");
  c.width = 320;
  c.height = 96;
  const g = c.getContext("2d")!;
  g.fillStyle = gold ? "#ffcf3a" : "#1f1a12";
  g.beginPath();
  g.roundRect(6, 6, 308, 84, 42);
  g.fill();
  g.fillStyle = gold ? "#5a3200" : "#ffd479";
  g.font = "900 52px system-ui, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, 160, 52);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export interface DiceRig {
  /** Ném `values` từ `from` vào quanh `to`; `onHit` gọi mỗi lần chạm bàn (để phát tiếng, rung camera). */
  roll(values: number[], from: THREE.Vector3, to: THREE.Vector3, onHit?: (k: number) => void): void;
  /** Gọi mỗi frame; trả true khi đang chạy hoạt ảnh. */
  tick(now: number): boolean;
  dispose(): void;
}

export function createDice(scene: THREE.Scene, opts: { size: number; max: number; reduce: boolean; castShadow: boolean }): DiceRig {
  const { size, reduce } = opts;
  const geo = new RoundedBoxGeometry(size, size, size, 4, size * 0.16);
  const mats = FACES.map((n) => new THREE.MeshStandardMaterial({ color: "#fff", map: faceTexture(n), roughness: 0.35 }));
  const shadowGeo = new THREE.CircleGeometry(size * 0.75, 24);
  const shadowMat = new THREE.MeshBasicMaterial({ color: "#000", transparent: true, opacity: 0.35, depthWrite: false });
  const dustGeo = new THREE.RingGeometry(size * 0.3, size * 0.55, 24);
  const dice = Array.from({ length: opts.max }, () => {
    const d = new THREE.Mesh(geo, mats);
    d.castShadow = opts.castShadow;
    const sh = new THREE.Mesh(shadowGeo, shadowMat.clone());
    sh.rotation.x = -Math.PI / 2;
    const dust = new THREE.Mesh(dustGeo, new THREE.MeshBasicMaterial({ color: "#f3ead6", transparent: true, opacity: 0, depthWrite: false }));
    dust.rotation.x = -Math.PI / 2;
    d.visible = sh.visible = false;
    scene.add(d, sh, dust);
    return { d, sh, dust };
  });
  const label = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false }));
  label.visible = false;
  label.renderOrder = 10;
  scene.add(label);

  interface Run {
    t0: number; from: THREE.Vector3[]; to: THREE.Vector3[]; q0: THREE.Quaternion[]; q1: THREE.Quaternion[];
    floor: number; peak: number; hit: number; onHit?: (k: number) => void; text: string; gold: boolean;
  }
  let run: Run | null = null;
  let shownAt = 0;

  const ease = (k: number) => 1 - (1 - k) ** 3;
  // Độ cao theo thời gian: rơi theo parabol tới lần chạm đầu, sau đó các nhịp nảy thấp dần
  const height = (k: number, peak: number) => {
    if (k < HITS[0]!) {
      const u = k / HITS[0]!;
      return peak * (1 - u * u) + Math.sin(u * Math.PI) * peak * 0.4;
    }
    for (let i = 1; i < HITS.length; i++) {
      if (k < HITS[i]!) {
        const u = (k - HITS[i - 1]!) / (HITS[i]! - HITS[i - 1]!);
        return Math.sin(u * Math.PI) * peak * 0.28 * 0.38 ** (i - 1);
      }
    }
    return 0;
  };

  return {
    roll(values, from, to, onHit) {
      const n = Math.min(values.length, dice.length);
      const gap = size * 1.35;
      const side = new THREE.Vector3().subVectors(to, from).setY(0).normalize();
      const across = new THREE.Vector3(-side.z, 0, side.x);
      run = {
        t0: performance.now(),
        from: [], to: [], q0: [], q1: [],
        floor: to.y + size / 2, peak: size * 6, hit: 0, onHit,
        text: `${values.reduce((a, b) => a + b, 0)}${n === 2 && values[0] === values[1] ? " · Đôi!" : ""}`,
        gold: n === 2 && values[0] === values[1],
      };
      dice.forEach(({ d, sh }, i) => {
        const on = i < n;
        d.visible = sh.visible = on;
        if (!on) return;
        const off = (i - (n - 1) / 2) * gap;
        run!.from.push(from.clone().addScaledVector(across, off * 0.6));
        run!.to.push(to.clone().addScaledVector(across, off).addScaledVector(side, (Math.random() - 0.5) * size * 0.6));
        // Mặt kết quả lên trên + xoay ngang ngẫu nhiên; bắt đầu từ góc ngẫu nhiên và quay thêm nhiều vòng
        const yaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * Math.PI * 2);
        run!.q1.push(yaw.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(...UP[values[i]!]!))));
        run!.q0.push(new THREE.Quaternion().random());
      });
      label.visible = false;
      if (reduce) run.t0 -= DUR;
    },
    tick(now) {
      // Nhãn tổng điểm tự ẩn sau 2.2s cho khỏi che bàn
      if (!run && label.visible && now - shownAt > 2200) label.visible = false;
      if (!run) return false;
      const r = run;
      const k = Math.min(1, (now - r.t0) / DUR);
      const slide = ease(Math.min(1, k / 0.9));
      dice.forEach(({ d, sh, dust }, i) => {
        if (!r.to[i]) return;
        const h = height(k, r.peak);
        d.position.lerpVectors(r.from[i]!, r.to[i]!, slide);
        d.position.y = r.floor + h;
        // Xoay nhanh khi bay, chậm dần khi nảy; lắc nhẹ trước khi đứng yên
        const spin = Math.min(1, ease(k / 0.86));
        d.quaternion.slerpQuaternions(r.q0[i]!, r.q1[i]!, spin);
        if (k > 0.86 && k < 1) d.rotateZ(Math.sin((k - 0.86) * 60) * 0.04 * (1 - k) * 7);
        // Squash khi chạm bàn
        const near = HITS.some((x) => Math.abs(k - x) < 0.02);
        d.scale.set(near ? 1.08 : 1, near ? 0.88 : 1, near ? 1.08 : 1);
        sh.position.set(d.position.x, r.floor - size / 2 + 0.005, d.position.z);
        const lift = Math.min(1, h / r.peak);
        sh.scale.setScalar(1 + lift * 0.8);
        (sh.material as THREE.MeshBasicMaterial).opacity = 0.38 * (1 - lift * 0.75);
        // Bụi toả ra sau lần chạm đầu
        const dk = (k - HITS[0]!) / 0.25;
        const dm = dust.material as THREE.MeshBasicMaterial;
        dust.position.set(r.to[i]!.x, r.floor - size / 2 + 0.01, r.to[i]!.z);
        dust.scale.setScalar(1 + Math.max(0, dk) * 2.2);
        dm.opacity = dk > 0 && dk < 1 ? 0.6 * (1 - dk) : 0;
      });
      while (r.hit < HITS.length && k >= HITS[r.hit]!) r.onHit?.(r.hit++);
      if (k >= 1) {
        dice.forEach(({ d }) => d.scale.setScalar(1));
        // Nhãn tổng điểm bật lên phía trên xúc xắc
        const sm = label.material as THREE.SpriteMaterial;
        sm.map?.dispose();
        sm.map = labelTexture(r.text, r.gold);
        sm.needsUpdate = true;
        const c = r.to.reduce((a, b) => a.add(b), new THREE.Vector3()).divideScalar(r.to.length);
        label.position.set(c.x, r.floor + size * 1.8, c.z);
        label.scale.set(size * 3.2, size * 0.96, 1);
        label.visible = true;
        shownAt = now;
        run = null;
      }
      return true;
    },
    dispose() {
      geo.dispose();
      mats.forEach((m) => { m.map?.dispose(); m.dispose(); });
      shadowGeo.dispose();
      shadowMat.dispose();
      dustGeo.dispose();
      dice.forEach(({ d, sh, dust }) => {
        (sh.material as THREE.Material).dispose();
        (dust.material as THREE.Material).dispose();
        scene.remove(d, sh, dust);
      });
      (label.material as THREE.SpriteMaterial).map?.dispose();
      label.material.dispose();
      scene.remove(label);
    },
  };
}
