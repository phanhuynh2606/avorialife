"use client";

// Xúc xắc khối 3D CSS: mỗi lần rollKey đổi thì quay thêm vài vòng rồi dừng đúng mặt server trả về
import { useEffect, useRef, useState } from "react";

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

function Die({ value, spin }: { value: number; spin: number }) {
  const [x, y] = FACE_ROT[value] ?? [0, 0];
  return (
    <span className="d3-scene">
      <span className="d3-cube" style={{ transform: `rotateX(${x + spin * 360}deg) rotateY(${y + spin * 540}deg)` }}>
        {FACES.map(([n, rot]) => (
          <span key={n} className="d3-face" style={{ transform: `${rot} translateZ(calc(var(--d3) / 2))` }}>
            {Array.from({ length: 9 }, (_, k) => <i key={k} className={PIPS[n]!.includes(k) ? "on" : ""} />)}
          </span>
        ))}
      </span>
    </span>
  );
}

export function Dice3D({ values, rollKey }: { values: number[]; rollKey: string }) {
  const [spin, setSpin] = useState(0);
  const first = useRef(true);
  useEffect(() => {
    // Lần đầu mở bàn không quay lại kết quả cũ
    if (first.current) { first.current = false; return; }
    setSpin((s) => s + 2);
  }, [rollKey]);
  return (
    <span className="d3-row" role="img" aria-label={`Xúc xắc: ${values.join(", ")}`}>
      {values.map((v, i) => <Die key={i} value={v} spin={spin + i} />)}
      {values.length > 1 && <b className="d3-sum">{values.reduce((a, b) => a + b, 0)}{values.length === 2 && values[0] === values[1] ? " · Đôi!" : ""}</b>}
    </span>
  );
}
