"use client";

import { useState } from "react";

import type { BoardProps } from "./types";

type Face = "nai" | "bau" | "ga" | "ca" | "cua" | "tom";
interface BauCuaBoardView {
  round: number;
  chips: number[];
  bets: Record<Face, number>[];
  ready: boolean[];
  roll: Face[] | null;
  delta: number[];
  rules: { rounds: number; chips: number[] };
  result: { winners: number[] } | null;
}

const FACES: { f: Face; icon: string; name: string }[] = [
  { f: "nai", icon: "🦌", name: "Nai" },
  { f: "bau", icon: "🍐", name: "Bầu" },
  { f: "ga", icon: "🐓", name: "Gà" },
  { f: "ca", icon: "🐟", name: "Cá" },
  { f: "cua", icon: "🦀", name: "Cua" },
  { f: "tom", icon: "🦐", name: "Tôm" },
];
const icon = (f: Face) => FACES.find((x) => x.f === f)!.icon;

export default function BauCuaBoard({ view, mySeat, seats, canAct, act }: BoardProps<BauCuaBoardView>) {
  const [chip, setChip] = useState(view.rules.chips[0]!);
  const name = (s: number) => seats[s]?.name ?? `Ghế ${s + 1}`;
  const me = mySeat ?? -1;
  const myBets = view.bets[me];
  const open = canAct && me >= 0 && !view.ready[me] && !view.result;
  const done = Math.min(view.round, view.rules.rounds);

  return (
    <section aria-label="Bàn Bầu Cua">
      <p role="status">
        {view.result
          ? `Hết ${view.rules.rounds} ván · ${view.result.winners.map(name).join(", ")} thắng`
          : `Ván ${done}/${view.rules.rounds} · ${open ? "đặt cược rồi bấm Chốt" : "chờ mọi người chốt"}`}
      </p>
      {view.roll && <p className="tp-dice">🎲 {view.roll.map(icon).join(" ")}</p>}
      <div className="bc-board">
        {FACES.map(({ f, icon: ic, name: n }) => {
          const total = view.bets.reduce((t, b) => t + b[f], 0);
          const hit = view.roll?.filter((x) => x === f).length ?? 0;
          return (
            <button
              key={f}
              type="button"
              className={`bc-face${hit ? " hit" : ""}`}
              disabled={!open || view.chips[me]! < chip}
              onClick={() => act({ type: "bet", face: f, chip })}
            >
              <span className="bc-icon">{ic}</span>
              <strong>{n}</strong>
              <span>Bạn: {myBets?.[f] ?? 0} · Bàn: {total}</span>
            </button>
          );
        })}
      </div>
      {open && (
        <div className="mg-actions">
          {view.rules.chips.map((c) => (
            <button key={c} type="button" className={`gpn-btn sm${c === chip ? " active" : ""}`} aria-pressed={c === chip} onClick={() => setChip(c)}>
              {c}
            </button>
          ))}
          <button type="button" className="gpn-btn sm" onClick={() => act({ type: "clear" })}>Huỷ cược</button>
          <button type="button" className="gpn-btn" onClick={() => act({ type: "ready" })}>✅ Chốt</button>
        </div>
      )}
      <ul className="bc-players">
        {view.chips.map((c, s) => (
          <li key={s}>
            {name(s)}: <strong>{c}</strong> chip
            {view.roll && view.delta[s] !== 0 && ` (${view.delta[s]! > 0 ? "+" : ""}${view.delta[s]})`}
            {view.ready[s] && " ✅"}
          </li>
        ))}
      </ul>
    </section>
  );
}
