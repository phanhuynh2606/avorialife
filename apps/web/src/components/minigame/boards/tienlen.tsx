"use client";

import { useEffect, useState } from "react";
import { CardBackStack, PlayingCard, cardLabel, pickCardBack } from "../PlayingCard";
import type { BoardProps } from "./types";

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
  ledger: { items: { from: number; to: number; pts: number; label: string }[]; net: number[] } | null;
}

export default function TienLenBoard({ view: v, tableId, mySeat, seats, canAct, act }: BoardProps<TienLenView>) {
  const [picked, setPicked] = useState<number[]>([]);
  // Bàn đổi (người khác vừa đánh) thì bỏ chọn để tránh gửi lá đã không còn hợp lệ
  useEffect(() => setPicked([]), [v.table?.combo.cards.join(), v.hand?.length]);
  const name = (s: number) => seats[s]?.name ?? `Ghế ${s + 1}`;
  const toggle = (c: number) => setPicked((p) => (p.includes(c) ? p.filter((x) => x !== c) : [...p, c]));
  const backSrc = pickCardBack(tableId);
  const [fourColor, setFourColor] = useFourColor();

  return (
    <div className="mg-tienlen">
      <ul className="mg-seats-line">
        {v.counts.map((n, s) =>
          s === mySeat ? null : (
            <li key={s} className={v.turn === s && !v.over ? "turn" : ""}>
              <CardBackStack count={n} backSrc={backSrc} />
              {name(s)}
              {v.passed.includes(s) ? " · bỏ lượt" : ""}
              {v.finished.includes(s) ? ` · về ${v.finished.indexOf(s) + 1}` : ""}
            </li>
          ),
        )}
      </ul>
      <div className="mg-table">
        {v.toiTrang && <p>🎉 {name(v.toiTrang.seat)} tới trắng: {v.toiTrang.kind}!</p>}
        {v.ledger && v.ledger.items.length > 0 && (
          <div className="mg-penalties">
            <p>
              {v.ledger.net.map((n, s) => `${name(s)} ${n > 0 ? "+" : ""}${n}`).join(" · ")} phần
            </p>
            <ul>
              {v.ledger.items.map((x, k) => (
                <li key={k}>
                  {name(x.from)} → {name(x.to)}: {x.label} {x.pts}
                </li>
              ))}
            </ul>
          </div>
        )}
        {v.table ? (
          <>
            <small>{name(v.table.seat)} đánh:</small>
            <div className="mg-hand">
              {v.table.combo.cards.map((c) => (
                <PlayingCard key={c} code={c} fourColor={fourColor} />
              ))}
            </div>
          </>
        ) : (
          !v.over && <small>{v.turn === mySeat ? "Bạn được đánh tự do" : `${name(v.turn)} mở vòng mới`}</small>
        )}
      </div>
      {v.hand && (
        <>
          <div className="mg-hand mine">
            {v.hand.map((c) => (
              <PlayingCard
                key={c}
                code={c}
                fourColor={fourColor}
                picked={picked.includes(c)}
                onClick={canAct ? () => toggle(c) : undefined}
              />
            ))}
          </div>
          {v.mustInclude >= 0 && v.hand.includes(v.mustInclude) && (
            <small>Nước đầu phải có lá {cardLabel(v.mustInclude)}</small>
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
            <button
              type="button"
              className="gpn-btn sm alt"
              aria-pressed={fourColor}
              title="Bật 4 màu: ♠ đen, ♣ xanh lá, ♦ xanh dương, ♥ đỏ"
              onClick={() => setFourColor(!fourColor)}
            >
              {fourColor ? "4 màu" : "2 màu"}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

const FOUR_COLOR_KEY = "avoria.cards.fourColor";

/** Lựa chọn 2/4 màu chất lưu theo máy người chơi; storage hỏng (ẩn danh) thì dùng 2 màu. */
function useFourColor() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    try {
      setOn(localStorage.getItem(FOUR_COLOR_KEY) === "1");
    } catch {}
  }, []);
  const set = (next: boolean) => {
    setOn(next);
    try {
      localStorage.setItem(FOUR_COLOR_KEY, next ? "1" : "0");
    } catch {}
  };
  return [on, set] as const;
}
