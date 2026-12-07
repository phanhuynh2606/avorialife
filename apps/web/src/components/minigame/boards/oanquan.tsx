"use client";

import { useEffect, useRef, useState } from "react";
import { fx } from "../fx";
import type { BoardProps } from "./types";

interface OanquanBoardView {
  pits: { owner: number | null; seeds: number; quan: boolean }[];
  scores: [number, number];
  turn: number;
  result: { draw: boolean; winners: number[] } | null;
  last: { seat: number; steps: SowStep[] } | null;
}

type SowStep = ["pick", number] | ["drop", number] | ["eat", number] | ["stop", number] | ["borrow", number];
// Khung hình đang phát: số dân từng ô, quan còn/mất, ô tay đang ở, số viên trên tay, ô vừa bị ăn, ô dừng không ăn
interface Frame { seeds: number[]; quan: boolean[]; at: number; hand: number; eat: number | null; stop: number | null }
const STEP_MS = { pick: 380, drop: 230, eat: 520, stop: 500, borrow: 600 } as const;
// Giá trị quan cho chữ bay +n (mặc định cấu hình); điểm thật vẫn lấy từ view.scores
const QUAN_VALUE = 10;

/** Phát lại nước rải từ last.steps trên bàn trước nước đi; nhiều nước tới liền thì xếp hàng phát lần lượt. */
function useSowReplay(view: OanquanBoardView): Frame | null {
  const [frame, setFrame] = useState<Frame | null>(null);
  const shown = useRef<OanquanBoardView | null>(null);
  const queue = useRef<{ before: OanquanBoardView; steps: SowStep[] }[]>([]);
  const running = useRef(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const lastKey = JSON.stringify(view.last);

  useEffect(() => {
    const before = shown.current;
    if (before && view.last && JSON.stringify(before.last) !== lastKey) queue.current.push({ before, steps: view.last.steps });
    // Timer giữ qua các lần đổi nước (không huỷ giữa chừng), chỉ dọn khi rời bàn
    const later = (fn: () => void, ms: number) => timers.current.push(setTimeout(fn, ms));
    const run = () => {
      const job = queue.current.shift();
      if (!job) { running.current = false; setFrame(null); return; }
      running.current = true;
      const seeds = job.before.pits.map((p) => p.seeds);
      const quan = job.before.pits.map((p) => p.quan);
      let hand = 0;
      job.steps.forEach(([kind, i], k) => {
        later(() => {
          let eat: number | null = null;
          let stop: number | null = null;
          if (kind === "pick") { hand = seeds[i]!; seeds[i] = 0; }
          else if (kind === "drop") { seeds[i]!++; hand--; }
          else if (kind === "stop") stop = i;
          else if (kind === "eat") {
            fx.float(`+${seeds[i]! + (quan[i] ? QUAN_VALUE : 0)}`, document.querySelector(`[data-pit="${i}"]`));
            seeds[i] = 0; quan[i] = false; eat = i;
          }
          else job.before.pits.forEach((p, j) => { if (p.owner === i) seeds[j] = 1; });
          setFrame({ seeds: [...seeds], quan: [...quan], at: kind === "borrow" || kind === "stop" ? -1 : i, hand, eat, stop });
        }, job.steps.slice(0, k).reduce((t, [x]) => t + STEP_MS[x], 0));
      });
      later(run, job.steps.reduce((t, [x]) => t + STEP_MS[x], 0) + 300);
    };
    if (!running.current) run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastKey]);

  useEffect(() => { shown.current = view; });
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  return frame;
}

type Pit = OanquanBoardView["pits"][number] & { index: number };

// Rải tối đa 14 viên theo xoắn ốc giãn theo số viên (ít viên vẫn tản đều ô); vị trí cố định theo chỉ số nên không nhảy khi re-render
const TINTS = ["", "tan", "grey"];
const pebbles = (n: number) => {
  const m = Math.min(n, 14);
  return Array.from({ length: m }, (_, k) => {
    const r = Math.sqrt((k + 0.5) / Math.max(m, 3));
    return (
      <img key={k} className={`oq-soi ${TINTS[k % 3]}`} src="/minigames/oanquan/soi1.webp" alt="" style={{ left: `${50 + 34 * r * Math.cos(k * 2.4)}%`, top: `${48 + 32 * r * Math.sin(k * 2.4)}%`, rotate: `${k * 47}deg` }} />
    );
  });
};

// Hàng mình luôn ở dưới và chỉ số ô giảm dần từ trái sang phải (cả khi xoay bàn),
// nên rải sang trái trên màn = chiều +1 của domain, sang phải = -1
const directions = [
  { value: 1, arrow: "◀", side: "l", label: "Rải sang trái" },
  { value: -1, arrow: "▶", side: "r", label: "Rải sang phải" },
] as const;

const AVATAR = ["#e5484d", "#8e4ec6"];

export default function OanquanBoard({ view, mySeat, seats, canAct, act }: BoardProps<OanquanBoardView>) {
  const frame = useSowReplay(view);
  const pits: Pit[] = view.pits.map((pit, index) =>
    frame ? { ...pit, seeds: frame.seeds[index]!, quan: frame.quan[index]!, index } : { ...pit, index },
  );
  const row0 = pits.filter((p) => p.owner === 0);
  const row1 = pits.filter((p) => p.owner === 1);
  const [quanA, quanB] = pits.filter((p) => p.owner === null);
  // Hàng của mình luôn ở dưới: ngồi ghế 0 thì xoay bàn 180° (đảo hàng, đảo thứ tự, đổi 2 đầu quan)
  const flip = mySeat === 0;
  const top = flip ? row1 : row0;
  const bottom = flip ? [...row0].reverse() : [...row1].reverse();
  const [left, right] = flip ? [quanA, quanB] : [quanB, quanA];
  const topSeat = flip ? 1 : 0;
  const bottomSeat = 1 - topSeat;

  const name = (seat: number) => seats[seat]?.name ?? `Ghế ${seat + 1}`;
  // Đang phát hiệu ứng rải thì khoá thao tác để không bấm theo số dân cũ
  const myTurn = canAct && !view.result && view.turn === mySeat && !frame;

  const player = (seat: number) => (
    <div className={`oq-player${view.turn === seat && !view.result ? " turn" : ""}${seat === mySeat ? " me" : ""}`}>
      <span className="oq-avatar" style={{ background: AVATAR[seat] }}>{name(seat).slice(0, 1).toUpperCase()}</span>
      <span className="oq-pname">
        <b>{name(seat)}{seat === mySeat && " (bạn)"}</b>
        <small>{view.result ? (view.result.winners.includes(seat) ? "Thắng" : view.result.draw ? "Hoà" : "Thua") : view.turn === seat ? "Đang đi…" : "Chờ lượt"}</small>
      </span>
      <strong className="oq-score">{view.scores[seat]}</strong>
    </div>
  );

  const pit = (p: Pit) => {
    const mine = myTurn && p.owner === mySeat && p.seeds > 0;
    return (
      <div key={p.index} data-pit={p.index} className={`oq-cell${mine ? " can" : ""}${frame?.at === p.index ? " hand" : ""}${frame?.eat === p.index ? " eat" : ""}${frame?.stop === p.index ? " stop" : ""}`} aria-label={`Ô dân ${p.index + 1}, ${p.seeds} dân`}>
        {pebbles(p.seeds)}
        <span className="oq-count">{p.seeds}</span>
        {frame?.at === p.index && frame.hand > 0 && <span className="oq-hand">{frame.hand} quân</span>}
        {mine && (
          <span className="oq-dirs">
            {directions.map((d) => (
              <button key={d.value} type="button" className={`oq-dir ${d.side}`} aria-label={`${d.label} từ ô ${p.index + 1}`} onClick={() => act({ pit: p.index, direction: d.value })}>
                {d.arrow}
              </button>
            ))}
          </span>
        )}
      </div>
    );
  };

  const quan = (p: Pit | undefined, side: "l" | "r") => (
    <div data-pit={p?.index} className={`oq-end ${side}${p && frame?.at === p.index ? " hand" : ""}${p && frame?.eat === p.index ? " eat" : ""}${p && frame?.stop === p.index ? " stop" : ""}`} aria-label={`Ô quan, ${p?.quan ? "còn quan" : "hết quan"}, ${p?.seeds ?? 0} dân`}>
      {p?.quan && <img className="oq-quanstone" src="/minigames/oanquan/quan.webp" alt="" />}
      {pebbles(p?.seeds ?? 0)}
      {(p?.seeds ?? 0) > 0 && <span className="oq-count">{p?.seeds}</span>}
      {p && frame?.at === p.index && frame.hand > 0 && <span className="oq-hand">{frame.hand} quân</span>}
    </div>
  );

  return (
    <section aria-label="Bàn Ô Ăn Quan" className="oq-wrap">
      {player(topSeat)}
      <div className="oq-stadium">
        {quan(left, "l")}
        <div className="oq-rows">
          {top.map(pit)}
          {bottom.map(pit)}
        </div>
        {quan(right, "r")}
      </div>
      {player(bottomSeat)}
      <p role="status" className="oq-status">
        {view.result ? (view.result.draw ? "Hoà" : `${name(view.result.winners[0]!)} thắng`) : frame ? `${name(view.last?.seat ?? view.turn)} đang rải…` : myTurn ? "Bấm ◀ hoặc ▶ trên ô dân của bạn để rải sang trái hoặc phải" : `Lượt của ${name(view.turn)}`}
      </p>
    </section>
  );
}
