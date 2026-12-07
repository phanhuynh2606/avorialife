"use client";

// Bàn Cá Ngựa 2D cùng bố cục với bản 3D (chữ thập 15×15 từ cangua-layout) bằng CSS grid:
// dự phòng cho máy không có WebGL hoặc yếu, không tốn GPU.
import { homeRC, stableCenter, trackRC, type RC } from "./cangua-layout";
import type { Move3D, View3D } from "./cangua3d";

interface Props {
  view: View3D;
  mySeat: number | null;
  myTurn: boolean;
  hover: number | null;
  selHorse: number | null;
  onPickMove: (i: number) => void;
  onPickHorse: (h: number) => void;
}

const HEX = ["#d9453b", "#3a6fd8", "#3c9a46", "#e0b020"];
const SAFE = [7, 21, 35, 49];
const PORTALS = [3, 17, 31, 45];
const at = ([r, c]: RC) => ({ gridRow: r + 1, gridColumn: c + 1 });

/** Vị trí ô của ngựa (null = đang trong chuồng, vẽ trong sân). */
function horseCell(color: number, p: number): RC | null {
  if (p < 0) return null;
  return p <= 55 ? trackRC((color * 14 + p) % 56) : homeRC(color, p - 55);
}

export default function CaNgua2D({ view, mySeat, myTurn, hover, selHorse, onPickMove, onPickHorse }: Props) {
  const turnColor = view.result ? -1 : (view.colors[view.turn] ?? -1);
  const picking = myTurn && view.phase === "move" && mySeat !== null;
  const moves = picking ? view.moves.map((m, i) => [m, i] as const).filter(([m]) => selHorse === null || m.horse === selHorse) : [];
  const key = ([r, c]: RC) => `${r},${c}`;
  const myColor = mySeat !== null ? view.colors[mySeat]! : 0;
  // Ô đích của từng nước đi hợp lệ, để vẽ vòng sáng và cho chạm thẳng lên ô
  const targets = new Map<string, [Move3D, number]>();
  for (const [m, i] of moves) targets.set(key(horseCell(myColor, m.to)!), [m, i]);

  const tapHorse = (seat: number, h: number) => {
    if (!picking || seat !== mySeat) return;
    const own = view.moves.map((m, i) => [m, i] as const).filter(([m]) => m.horse === h);
    if (own.length === 1) onPickMove(own[0]![1]);
    else if (own.length > 1) onPickHorse(h);
  };
  const horse = (seat: number, h: number) => {
    const color = view.colors[seat]!;
    const movable = picking && seat === mySeat && view.moves.some((m) => m.horse === h);
    return (
      <button key={`${seat}-${h}`} type="button" className={`c2-horse${movable ? " can" : ""}`} style={{ ["--c" as string]: HEX[color] }}
        disabled={!movable} onClick={() => tapHorse(seat, h)} aria-label={`Ngựa ${h + 1}`}>
        <img src={`/minigames/cangua/${color}.webp`} alt="" />
        <b>{h + 1}</b>
      </button>
    );
  };

  // Gom ngựa theo ô để nhiều con chung ô xếp cạnh nhau
  const onCell = new Map<string, [number, number][]>();
  view.horses.forEach((hs, seat) =>
    hs.forEach((p, h) => {
      const rc = horseCell(view.colors[seat]!, p);
      if (rc) onCell.set(key(rc), [...(onCell.get(key(rc)) ?? []), [seat, h]]);
    }),
  );
  const cellBody = (rc: RC) => {
    const t = targets.get(key(rc));
    return (
      <>
        {onCell.get(key(rc))?.map(([s, h]) => horse(s, h))}
        {t && (
          <button type="button" className={`c2-target${t[0].kick ? " kick" : ""}${hover === t[1] ? " hot" : ""}`} onClick={() => onPickMove(t[1])} aria-label="Đi tới ô này" />
        )}
      </>
    );
  };

  return (
    <div className="c2-board">
      {[0, 1, 2, 3].map((c) => {
        const [r0, c0] = stableCenter(c);
        const seat = view.colors.indexOf(c);
        return (
          <div key={`s${c}`} className={`c2-yard${c === turnColor ? " turn" : ""}`}
            style={{ gridRow: `${r0 - 1.5} / span 6`, gridColumn: `${c0 - 1.5} / span 6`, ["--c" as string]: HEX[c] }}>
            <div className="c2-pen">{seat >= 0 && view.horses[seat]!.map((p, h) => (p < 0 ? horse(seat, h) : <span key={h} />))}</div>
          </div>
        );
      })}
      {Array.from({ length: 56 }, (_, sq) => {
        const rc = trackRC(sq);
        const start = sq % 14 === 0 ? sq / 14 : -1;
        const [r1, c1] = trackRC(sq + 1);
        return (
          <div key={sq} className={`c2-cell${start >= 0 ? " start" : ""}`} style={{ ...at(rc), ["--c" as string]: HEX[Math.max(0, start)] }}>
            {start >= 0 && <i className="c2-arrow" style={{ rotate: `${Math.atan2(r1 - rc[0], c1 - rc[1])}rad` }}>➜</i>}
            {view.rules.fun && SAFE.includes(sq) && <i className="c2-mark" aria-label="Ô an toàn">AT</i>}
            {view.rules.fun && PORTALS.includes(sq) && <i className="c2-mark portal" aria-label="Cổng">↻</i>}
            {cellBody(rc)}
          </div>
        );
      })}
      {[0, 1, 2, 3].flatMap((c) =>
        [1, 2, 3, 4, 5, 6].map((n) => {
          const rc = homeRC(c, n);
          return (
            <div key={`h${c}${n}`} className="c2-cell step" style={{ ...at(rc), ["--c" as string]: HEX[c] }}>
              <i className="c2-num">{n}</i>
              {cellBody(rc)}
            </div>
          );
        }),
      )}
      {/* Tâm chỉ 1 ô (7,7): 4 ô quanh nó là bậc đích số 6 */}
      <div className="c2-center" style={at([7, 7])}>
        {/* eslint-disable-next-line @next/next/no-img-element -- icon tĩnh của bàn cờ */}
        <img src="/minigames/cangua/center.webp" alt="" />
      </div>
    </div>
  );
}
