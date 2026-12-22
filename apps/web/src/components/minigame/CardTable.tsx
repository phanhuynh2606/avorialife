"use client";

import { useEffect, useState, type ReactNode, type RefObject } from "react";
import { sfx } from "../../lib/minigame-sfx";

import { StatusIcon } from "../icons";
// Bàn bài chung (Tiến Lên, Tá Lả, Sâm Lốc): mình luôn ngồi dưới, đối thủ chia quanh bàn theo chiều đánh.
export type Side = "bottom" | "right" | "top" | "left";
export interface Spot { x: number; y: number; side: Side }

const LAYOUT: Record<number, Spot[]> = {
  1: [{ x: 50, y: 88, side: "bottom" }],
  2: [{ x: 50, y: 88, side: "bottom" }, { x: 50, y: 11, side: "top" }],
  3: [{ x: 50, y: 88, side: "bottom" }, { x: 88, y: 42, side: "right" }, { x: 12, y: 42, side: "left" }],
  4: [{ x: 50, y: 88, side: "bottom" }, { x: 88, y: 46, side: "right" }, { x: 50, y: 11, side: "top" }, { x: 12, y: 46, side: "left" }],
  5: [
    { x: 50, y: 88, side: "bottom" }, { x: 88, y: 52, side: "right" }, { x: 72, y: 11, side: "top" },
    { x: 28, y: 11, side: "top" }, { x: 12, y: 52, side: "left" },
  ],
};
export const CENTER = { x: 50, y: 48 };

/** Vị trí ghế s trên bàn n ghế khi mình ngồi ghế me (khán giả xem như ghế 0). */
export function spotOf(n: number, me: number | null, s: number): Spot {
  const L = LAYOUT[n] ?? LAYOUT[4]!;
  return L[(s - (me ?? 0) + n) % n]!;
}

const reduced = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const px = (root: HTMLElement, p: { x: number; y: number }) => ({ x: (p.x / 100) * root.clientWidth, y: (p.y / 100) * root.clientHeight });

/** Bay 1 phần tử tạm (lá úp hoặc bản sao lá ngửa) từ điểm a tới điểm b trên bàn rồi gỡ. */
export function fly(root: HTMLElement | null, make: () => HTMLElement, a: { x: number; y: number }, b: { x: number; y: number }, delay = 0, dur = 340, tilt = -12) {
  if (!root || reduced()) return;
  const el = make();
  el.classList.add("ctb-fly");
  root.appendChild(el);
  const p = px(root, a), q = px(root, b);
  el.style.left = `${p.x}px`;
  el.style.top = `${p.y}px`;
  const dx = q.x - p.x, dy = q.y - p.y;
  const anim = el.animate(
    [
      { transform: `translate(-50%,-50%) rotate(${tilt}deg) scale(.72)`, opacity: 0 },
      { transform: `translate(calc(-50% + ${dx * 0.25}px), calc(-50% + ${dy * 0.25 - 14}px)) rotate(${tilt * 0.3}deg) scale(1.04)`, opacity: 1, offset: 0.22 },
      { transform: `translate(calc(-50% + ${dx * 0.9}px), calc(-50% + ${dy * 0.9}px)) rotate(${-tilt * 0.25}deg) scale(.96)`, opacity: 1, offset: 0.84 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) rotate(0deg) scale(.78)`, opacity: 0 },
    ],
    { duration: dur, delay, easing: "cubic-bezier(.22,.78,.28,1)", fill: "backwards" },
  );
  anim.onfinish = anim.oncancel = () => el.remove();
}

/** Cho phần tử đang nằm giữa bàn (bộ vừa đánh) trượt tới từ vị trí ghế người đánh. */
export function slideFrom(root: HTMLElement | null, el: HTMLElement | null, from: { x: number; y: number }) {
  if (!root || !el || reduced()) return;
  const r = root.getBoundingClientRect(), e = el.getBoundingClientRect();
  const p = px(root, from);
  const dx = r.left + p.x - (e.left + e.width / 2), dy = r.top + p.y - (e.top + e.height / 2);
  el.animate(
    [
      { translate: `${dx}px ${dy}px`, scale: "0.58", opacity: 0.5 },
      { translate: "0 -4px", scale: "1.04", opacity: 1, offset: 0.78 },
      { translate: "0 0", scale: "1", opacity: 1 },
    ],
    { duration: 320, easing: "cubic-bezier(.2,.85,.3,1)" },
  );
}

/** Lá úp mặt sau của ván. */
export const backCard = (src: string) => () => {
  const img = document.createElement("img");
  img.src = src;
  img.alt = "";
  img.className = "pc-card pc-back";
  return img;
};
export const cloneOf = (el: Element | null) => () => (el ? (el.cloneNode(true) as HTMLElement) : document.createElement("span"));

/** Chia bài: đặt xấp bài úp ở tâm bàn rồi phát nhanh vòng tròn tới từng ghế theo nhịp casino. */
// Nhịp chia đủ chậm để mắt theo kịp từng lá bay tới ghế
const DEAL_STEP = 110;
const DEAL_DUR = 460;
const dealRounds = (n: number, perSeat: number) => Math.min(perSeat, n <= 2 ? 5 : 4);

/** Biến CSS cho tay mình lật dần khớp nhịp bài bay tới ghế dưới, thay vì hiện ngay khi bài còn ở giữa bàn. */
export function dealVars(n: number, handLen: number) {
  const span = dealRounds(n, handLen) * n * DEAL_STEP;
  return { ["--deal-lag" as string]: `${DEAL_DUR}ms`, ["--deal-gap" as string]: `${Math.round(span / Math.max(1, handLen))}ms` };
}

export function dealFx(root: HTMLElement | null, src: string, n: number, me: number | null, perSeat: number) {
  if (!root || reduced()) return;
  sfx.sample("card_shuffle");
  const rounds = dealRounds(n, perSeat);
  const step = DEAL_STEP;
  const dur = DEAL_DUR;
  // Xấp bài chia tạm ở tâm bàn, tự mờ đi sau khi phát xong lá cuối
  const deck = document.createElement("div");
  deck.className = "ctb-dealer";
  for (let i = 0; i < 3; i++) {
    const img = backCard(src)();
    img.style.transform = `translate(${-i * 2}px, ${-i * 2}px)`;
    deck.appendChild(img);
  }
  root.appendChild(deck);
  let k = 0;
  for (let r = 0; r < rounds; r++)
    for (let s = 0; s < n; s++, k++) {
      const tilt = ((k % 2 ? 1 : -1) * (10 + (k % 3) * 4));
      fly(root, backCard(src), CENTER, spotOf(n, me, s), k * step, dur, tilt);
      sfx.card(k * (step / 1000));
    }
  const totalMs = k * step + dur;
  const fade = deck.animate(
    [
      { opacity: 0, transform: "translate(-50%,-50%) scale(.82)" },
      { opacity: 1, transform: "translate(-50%,-50%) scale(1)", offset: 0.08 },
      { opacity: 1, transform: "translate(-50%,-50%) scale(1)", offset: 0.86 },
      { opacity: 0, transform: "translate(-50%,-50%) scale(.75)" },
    ],
    { duration: Math.max(420, totalMs), easing: "ease-out" },
  );
  fade.onfinish = fade.oncancel = () => deck.remove();
}

/** Đếm ngược tới hạn lượt (giây), tự cập nhật mỗi giây. */
export function useCountdown(deadline: number | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!deadline) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [deadline]);
  return deadline ? Math.max(0, Math.ceil((deadline - now) / 1000)) : null;
}

const HUES = ["#2f7de1", "#e2483d", "#2f9e5a", "#9b4ddb", "#e08a1e"];

/** Thẻ người chơi: avatar chữ cái, tên, phụ đề, phần phụ (xấp bài, nhãn), sáng viền khi tới lượt. */
export function SeatTag({ s, name, sub, turn, dim, extra, secs }: {
  s: number; name: string; sub?: ReactNode; turn?: boolean; dim?: boolean; extra?: ReactNode; secs?: number | null;
}) {
  return (
    <div className={`ctb-tag${turn ? " turn" : ""}${dim ? " dim" : ""}`}>
      <span className="ctb-av" style={{ background: HUES[s % HUES.length] }}>{name.trim().charAt(0).toUpperCase() || "?"}</span>
      <span className="ctb-who">
        <b>{name}</b>
        {sub && <small>{sub}</small>}
      </span>
      {extra}
      {turn && secs !== null && secs !== undefined && <span className="ctb-secs"><StatusIcon.stopwatch /> {secs}s</span>}
    </div>
  );
}

/** Khung bàn: nỉ, các ghế quanh bàn, vùng giữa; tay bài + nút nằm dưới nỉ. */
export function CardTable({ n, me, felt, rootRef, seat, center, footer }: {
  n: number; me: number | null; felt: string; rootRef: RefObject<HTMLDivElement | null>;
  seat: (s: number, spot: Spot) => ReactNode; center: ReactNode; footer?: ReactNode;
}) {
  return (
    <div className="ctb">
      <div className="ctb-felt" ref={rootRef} style={{ ["--ctb-felt" as string]: felt }}>
        {Array.from({ length: n }, (_, s) => {
          const sp = spotOf(n, me, s);
          return (
            <div
              key={s}
              className={`ctb-seat ${sp.side}`}
              style={{ ["--sx" as string]: `${sp.x}%`, ["--sy" as string]: `${sp.y}%` }}
            >
              {seat(s, sp)}
            </div>
          );
        })}
        <div className="ctb-center">{center}</div>
      </div>
      {footer}
    </div>
  );
}
