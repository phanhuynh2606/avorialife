"use client";

import { useEffect, useRef, useState } from "react";
import { sfx } from "../../../lib/minigame-sfx";

import type { BoardProps } from "./types";

import { StatusIcon } from "../../icons";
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

const FACES: { f: Face; name: string }[] = [
  { f: "nai", name: "Nai" },
  { f: "bau", name: "Bầu" },
  { f: "ga", name: "Gà" },
  { f: "ca", name: "Cá" },
  { f: "cua", name: "Cua" },
  { f: "tom", name: "Tôm" },
];
// Ảnh tranh Đông Hồ thay emoji (emoji mỗi máy một kiểu); alt là tên chữ
const FaceImg = ({ f, size }: { f: Face; size: string }) => (
  <img src={`/minigames/baucua/${f}.webp`} alt={FACES.find((x) => x.f === f)!.name} style={{ width: size, height: size, objectFit: "contain" }} />
);

export default function BauCuaBoard({ view, mySeat, seats, canAct, act }: BoardProps<BauCuaBoardView>) {
  const [chip, setChip] = useState(view.rules.chips[0]!);
  const name = (s: number) => seats[s]?.name ?? `Ghế ${s + 1}`;
  const me = mySeat ?? -1;
  const myBets = view.bets[me];
  const previous = useRef(view);
  useEffect(() => {
    const before = previous.current;
    previous.current = view;
    if (me < 0) return;
    if (myBets && before.round === view.round &&
        FACES.some(({ f }) => myBets[f] > (before.bets[me]?.[f] ?? 0))) {
      sfx.sample("chip_bet");
    }
    if (view.result && !before.result && view.result.winners.length) {
      if (view.result.winners.includes(me)) sfx.win();
      else sfx.sample("game_lose");
    }
  }, [view, me, myBets]);
  const open = canAct && me >= 0 && !view.ready[me] && !view.result;
  const done = Math.min(view.round, view.rules.rounds);
  const rollKey = view.roll ? `${done}:${view.roll.join()}` : "";
  // Tiếng lắc bát rồi cộc từng viên khớp nhịp CSS (lắc 0–0.6s, mở bát, xúc xắc rơi từ 0.65s)
  useEffect(() => {
    if (!rollKey || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    sfx.dice();
    const t = [0, 1, 2].flatMap((i) => [780 + i * 140, 1000 + i * 140].map((ms) => setTimeout(() => sfx.knock(false, "da"), ms)));
    return () => t.forEach(clearTimeout);
  }, [rollKey]);

  return (
    <section aria-label="Bàn Bầu Cua">
      <p role="status">
        {view.result
          ? `Hết ${view.rules.rounds} ván · ${view.result.winners.map(name).join(", ")} thắng`
          : `Ván ${done}/${view.rules.rounds} · ${open ? "đặt cược rồi bấm Chốt" : "chờ mọi người chốt"}`}
      </p>
      {/* Đĩa + bát úp: có kết quả thì nhấc bát (key theo số ván để chạy lại hiệu ứng mỗi lần lắc) */}
      <div className={`bc-plate${view.roll ? " open" : open ? " wait" : ""}`} key={done}>
        <img className="bc-dia" src="/minigames/baucua/dia.webp" alt="" />
        {view.roll && (
          <span className="bc-dice">
            {view.roll.map((f, i) => (
              // Bật ra lệch nhịp từng viên cho có cảm giác mở bát
              <span key={i} className="bc-die" style={{ ["--i" as string]: i }}><FaceImg f={f} size="72%" /></span>
            ))}
          </span>
        )}
        <img className="bc-bat" src="/minigames/baucua/bat.webp" alt={view.roll ? "" : "Bát úp"} />
      </div>
      <div className="bc-board">
        {FACES.map(({ f, name: n }) => {
          const total = view.bets.reduce((t, b) => t + b[f], 0);
          const hit = view.roll?.filter((x) => x === f).length ?? 0;
          return (
            <button
              key={f}
              type="button"
              className={`bc-face${hit ? " hit" : view.roll ? " miss" : ""}`}
              disabled={!open || view.chips[me]! < chip}
              aria-label={`${n}: bạn ${myBets?.[f] ?? 0}, cả bàn ${total}`}
              onClick={() => act({ type: "bet", face: f, chip })}
            >
              {/* Hình linh vật đã in trên chiếu; ô chỉ hiện tên + chip cược */}
              {hit > 0 && <span className="bc-x">×{hit}</span>}
              {total > 0 && <span className="bc-chip">{myBets?.[f] ? `${myBets[f]} / ` : ""}{total}</span>}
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
          <button type="button" className="gpn-btn" onClick={() => act({ type: "ready" })}><StatusIcon.success /> Chốt</button>
        </div>
      )}
      <ul className="bc-players">
        {view.chips.map((c, s) => (
          <li key={s}>
            {name(s)}: <strong>{c}</strong> chip
            {view.roll && view.delta[s] !== 0 && ` (${view.delta[s]! > 0 ? "+" : ""}${view.delta[s]})`}
            {view.ready[s] && <> <StatusIcon.success /></>}
          </li>
        ))}
      </ul>
    </section>
  );
}
