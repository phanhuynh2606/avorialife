"use client";

import { useEffect, useState } from "react";
import type { BoardProps } from "./types";

// Khớp mã lá bài của domain: rank*4 + suit
const RANKS = ["3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A", "2"];
const SUITS = ["♠", "♣", "♦", "♥"];
const label = (c: number) => `${RANKS[Math.floor(c / 4)]}${SUITS[c % 4]}`;
const red = (c: number) => c % 4 >= 2;

interface TienLenView {
  hand: number[] | null;
  counts: number[];
  turn: number;
  table: { seat: number; combo: { cards: number[] } } | null;
  passed: number[];
  finished: number[];
  mustInclude: number;
  toiTrang: { seat: number; kind: string } | null;
  over: boolean;
  penalties: number[] | null;
}

function Card({ c, picked, onClick }: { c: number; picked?: boolean; onClick?: () => void }) {
  return (
    <button
      type="button"
      className={`mg-card${red(c) ? " red" : ""}${picked ? " picked" : ""}`}
      onClick={onClick}
      disabled={!onClick}
    >
      {label(c)}
    </button>
  );
}

export default function TienLenBoard({ view: v, mySeat, seats, canAct, act }: BoardProps<TienLenView>) {
  const [picked, setPicked] = useState<number[]>([]);
  // Bàn đổi (người khác vừa đánh) thì bỏ chọn để tránh gửi lá đã không còn hợp lệ
  useEffect(() => setPicked([]), [v.table?.combo.cards.join(), v.hand?.length]);
  const name = (s: number) => seats[s]?.name ?? `Ghế ${s + 1}`;
  const toggle = (c: number) => setPicked((p) => (p.includes(c) ? p.filter((x) => x !== c) : [...p, c]));

  return (
    <div className="mg-tienlen">
      <ul className="mg-seats-line">
        {v.counts.map((n, s) =>
          s === mySeat ? null : (
            <li key={s} className={v.turn === s && !v.over ? "turn" : ""}>
              {name(s)} · {n} lá{v.passed.includes(s) ? " · bỏ lượt" : ""}
              {v.finished.includes(s) ? ` · về ${v.finished.indexOf(s) + 1}` : ""}
            </li>
          ),
        )}
      </ul>
      <div className="mg-table">
        {v.toiTrang && <p>🎉 {name(v.toiTrang.seat)} tới trắng: {v.toiTrang.kind}!</p>}
        {v.penalties?.some((p) => p > 0) && (
          <p>
            Phạt thối/cóng:{" "}
            {v.penalties.map((p, s) => (p > 0 ? `${name(s)} ${p} phần` : null)).filter(Boolean).join(" · ")}
          </p>
        )}
        {v.table ? (
          <>
            <small>{name(v.table.seat)} đánh:</small>
            <div className="mg-hand">{v.table.combo.cards.map((c) => <Card key={c} c={c} />)}</div>
          </>
        ) : (
          !v.over && <small>{v.turn === mySeat ? "Bạn được đánh tự do" : `${name(v.turn)} mở vòng mới`}</small>
        )}
      </div>
      {v.hand && (
        <>
          <div className="mg-hand mine">
            {v.hand.map((c) => (
              <Card key={c} c={c} picked={picked.includes(c)} onClick={canAct ? () => toggle(c) : undefined} />
            ))}
          </div>
          {v.mustInclude >= 0 && v.hand.includes(v.mustInclude) && (
            <small>Nước đầu phải có lá {label(v.mustInclude)}</small>
          )}
          <div className="mg-actions">
            <button
              type="button"
              className="gpn-btn"
              disabled={!canAct || picked.length === 0}
              onClick={() => act({ type: "play", cards: picked })}
            >
              Đánh
            </button>
            <button type="button" className="gpn-btn alt" disabled={!canAct || !v.table} onClick={() => act({ type: "pass" })}>
              Bỏ lượt
            </button>
          </div>
        </>
      )}
    </div>
  );
}
