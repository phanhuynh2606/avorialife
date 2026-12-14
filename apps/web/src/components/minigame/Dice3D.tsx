"use client";

// Xúc xắc khối 3D CSS: mỗi lần rollKey đổi thì ném lên, lộn vài vòng, nảy giảm dần rồi dừng đúng mặt server trả về.
// Khối bo tròn = 6 mặt bo góc + 3 tấm lõi xuyên tâm lấp chỗ hở ở góc khối.
import { useEffect, useRef, useState } from "react";
import { sfx } from "../../lib/minigame-sfx";

// Góc xoay để mặt n hướng ra người xem (mặt 1 trước, 6 sau, 2 trên, 5 dưới, 3 phải, 4 trái)
const FACE_ROT: Record<number, [number, number]> = { 1: [0, 0], 6: [0, 180], 2: [-90, 0], 5: [90, 0], 3: [0, -90], 4: [0, 90] };
const PIPS: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const FACES = [
  [1, "rotateY(0deg)"],
  [6, "rotateY(180deg)"],
  [2, "rotateX(90deg)"],
  [5, "rotateX(-90deg)"],
  [3, "rotateY(90deg)"],
  [4, "rotateY(-90deg)"],
] as const;
const CORES = ["rotateX(90deg)", "rotateY(90deg)", "none"];
const DUR = 1300;
// Nhịp chạm đất (tỉ lệ thời gian) khớp keyframes d3-toss trong app/styles/minigame/effects.css
const HITS = [0.46, 0.7, 0.86];

const reduced = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

function Die({ value, spin, delay }: { value: number; spin: number; delay: number }) {
  const [x, y] = FACE_ROT[value] ?? [0, 0];
  return (
    // Đổi tên keyframes xen kẽ (a/b) để chạy lại hoạt ảnh ném mà không remount khối (giữ transition xoay)
    <span className="d3-slot" style={{ ["--d3-delay" as string]: `${delay}ms` }}>
      <span className={`d3-shadow ${spin % 4 < 2 ? "ka" : "kb"}`} />
      <span className={`d3-scene ${spin % 4 < 2 ? "ka" : "kb"}`}>
        <span className="d3-cube" style={{ transform: `rotateX(${x + spin * 360}deg) rotateY(${y + spin * 540}deg) rotateZ(${spin * 180}deg)` }}>
          {CORES.map((t) => <span key={t} className="d3-core" style={{ transform: t }} />)}
          {FACES.map(([n, rot]) => (
            <span key={n} className="d3-face" style={{ transform: `${rot} translateZ(calc(var(--d3) / 2 - 0.5px))` }}>
              {Array.from({ length: 9 }, (_, k) => <i key={k} className={PIPS[n]!.includes(k) ? "on" : ""} />)}
            </span>
          ))}
        </span>
      </span>
    </span>
  );
}

export function Dice3D({ values, rollKey }: { values: number[]; rollKey: string }) {
  const [spin, setSpin] = useState(0);
  const first = useRef(true);
  useEffect(() => {
    // Lần đầu mở bàn không ném lại kết quả cũ
    if (first.current) { first.current = false; return; }
    setSpin((s) => s + 2);
    if (reduced()) return;
    // Tiếng cộc mỗi lần chạm đất, nhỏ dần theo nhịp nảy
    const timers = HITS.map((h) => setTimeout(() => sfx.knock(false, "da"), h * DUR));
    return () => timers.forEach(clearTimeout);
  }, [rollKey]);
  const dbl = values.length === 2 && values[0] === values[1];
  return (
    <span className={`d3-row${spin ? " tossed" : ""}${dbl ? " dbl" : ""}`} role="img" aria-label={`Xúc xắc: ${values.join(", ")}`}>
      {values.map((v, i) => <Die key={i} value={v} spin={spin + i} delay={i * 90} />)}
      {values.length > 1 && (
        <b className="d3-sum" key={spin}>{values.reduce((a, b) => a + b, 0)}{dbl ? " · Đôi!" : ""}</b>
      )}
    </span>
  );
}
