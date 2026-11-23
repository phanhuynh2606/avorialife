"use client";

import type { BoardProps } from "./types";

interface Move { horse: number; to: number; portal?: boolean; kick?: { seat: number; horse: number } }
interface CaNguaBoardView {
  colors: number[];
  horses: number[][];
  turn: number;
  phase: "roll" | "move";
  dice: number[];
  used: number[];
  finished: number[];
  last: string;
  rules: { fun: boolean; dice: number; homeRule: string };
  moves: Move[];
  result: { winners: number[] } | null;
}

const COLOR = [
  { name: "Đỏ", hex: "#d9453b" },
  { name: "Xanh dương", hex: "#3a6fd8" },
  { name: "Xanh lá", hex: "#3c9a46" },
  { name: "Vàng", hex: "#e0b020" },
];
const SAFE = [0, 7, 14, 21, 28, 35, 42, 49];
const PORTALS = [3, 17, 31, 45];
const HOME_RULE: Record<string, string> = { vn: "dừng đúng cửa", thru: "đếm thẳng vào", count: "đếm cả trong chuồng" };

/** Ô thứ i trên viền lưới 15×15 theo chiều kim đồng hồ từ góc trên trái (56 ô = 4 cạnh × 14). */
function cell(i: number) {
  const side = Math.floor(i / 14), k = i % 14;
  const [r, c] = [[0, k], [k, 14], [14, 14 - k], [14 - k, 0]][side]!;
  return { gridRow: r! + 1, gridColumn: c! + 1 };
}

const place = (p: number) => (p < 0 ? "chuồng" : p <= 55 ? `ô ${p}` : `bậc ${p - 55}`);

export default function CaNguaBoard({ view, mySeat, seats, canAct, act }: BoardProps<CaNguaBoardView>) {
  const name = (s: number) => seats[s]?.name ?? `Ghế ${s + 1}`;
  const myTurn = canAct && view.turn === mySeat && !view.result;
  const onTrack = new Map<number, { seat: number; horse: number }[]>();
  view.horses.forEach((hs, seat) =>
    hs.forEach((p, horse) => {
      if (p < 0 || p > 55) return;
      const sq = (view.colors[seat]! * 14 + p) % 56;
      onTrack.set(sq, [...(onTrack.get(sq) ?? []), { seat, horse }]);
    }),
  );
  const status = view.result
    ? `${name(view.result.winners[0]!)} thắng`
    : myTurn
      ? view.phase === "roll" ? "Tới lượt bạn: đổ xúc xắc" : "Chọn ngựa để đi"
      : `Lượt của ${name(view.turn)}`;

  return (
    <section aria-label="Bàn Cờ Cá Ngựa">
      <p role="status">{status}</p>
      <p className="cn-rules">
        {view.rules.dice} xúc xắc · vào chuồng {HOME_RULE[view.rules.homeRule]}
        {view.rules.fun && " · 🛡️ ô an toàn (đứng chung, không bị đá) · 🌀 cổng vụt +14"}
      </p>
      <div className="cn-board">
        {Array.from({ length: 56 }, (_, sq) => {
          const here = onTrack.get(sq) ?? [];
          const start = sq % 14 === 0 ? COLOR[sq / 14] : undefined;
          return (
            <div
              key={sq}
              className="cn-cell"
              style={{ ...cell(sq), borderColor: start?.hex }}
              title={`Ô ${sq}`}
            >
              {view.rules.fun && SAFE.includes(sq) && !here.length && "🛡️"}
              {view.rules.fun && PORTALS.includes(sq) && !here.length && "🌀"}
              {here.map((h) => (
                <span key={`${h.seat}-${h.horse}`} className="cn-horse" style={{ background: COLOR[view.colors[h.seat]!]!.hex }}>
                  {h.horse + 1}
                </span>
              ))}
            </div>
          );
        })}
        <div className="cn-center">
          {view.horses.map((hs, seat) => {
            const c = COLOR[view.colors[seat]!]!;
            return (
              <div key={seat} className="cn-player" style={{ borderColor: c.hex }}>
                <strong style={{ color: c.hex }}>
                  {name(seat)} · {c.name}
                  {view.finished.includes(seat) && " 🏁"}
                </strong>
                <span>Chuồng: {hs.filter((p) => p < 0).length} ngựa</span>
                <div className="cn-home">
                  {[1, 2, 3, 4, 5, 6].map((b) => {
                    const h = hs.indexOf(55 + b);
                    return (
                      <span key={b} className="cn-step" style={h >= 0 ? { background: c.hex, color: "#fff" } : undefined}>
                        {h >= 0 ? h + 1 : b}
                      </span>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      {view.dice.length > 0 && <p className="tp-dice">🎲 {view.dice.join(" · ")}</p>}
      {view.last && <p>{view.last}</p>}
      {myTurn && (
        <div className="mg-actions">
          {view.phase === "roll" ? (
            <button className="gpn-btn" type="button" onClick={() => act({ type: "roll" })}>🎲 Đổ xúc xắc</button>
          ) : (
            view.moves.map((m, i) => {
              const from = view.horses[mySeat!]![m.horse]!;
              return (
                <button key={i} className="gpn-btn sm" type="button" onClick={() => act({ type: "move", i })}>
                  Ngựa {m.horse + 1}: {from < 0 ? "xuất quân" : m.portal ? `${place(from)} → 🌀 vụt cổng tới ${place(m.to)}` : `${place(from)} → ${place(m.to)}`}
                  {m.kick && ` · đá ${name(m.kick.seat)}`}
                </button>
              );
            })
          )}
        </div>
      )}
    </section>
  );
}
