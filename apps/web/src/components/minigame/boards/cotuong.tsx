"use client";

import { useState } from "react";
import { useConfirmMove } from "../../../hooks/use-confirm-move";
import { ConfirmMoveToggle } from "../ConfirmMoveToggle";
import type { BoardProps } from "./types";

// Chữ Việt trên quân; Đỏ viết hoa, Đen viết thường (khớp domain cotuong)
const NAME: Record<string, string> = { K: "Tướng", A: "Sĩ", E: "Tượng", H: "Mã", R: "Xe", C: "Pháo", P: "Tốt" };

interface CoTuongView {
  board: (string | null)[];
  turn: number;
  last: { from: number; to: number } | null;
  check: boolean;
  over: { winners: number[]; draw: boolean } | null;
  reason: string | null;
}

export default function CoTuongBoard({ view: v, mySeat, canAct, act }: BoardProps<CoTuongView>) {
  const [sel, setSel] = useState<number | null>(null);
  const confirm = useConfirmMove();
  // Ghế Đen (1) nhìn bàn xoay ngược để quân mình luôn ở dưới
  const flip = mySeat === 1;
  const cells = Array.from({ length: 90 }, (_, k) => (flip ? 89 - k : k));
  const mine = (p: string | null) => !!p && (p === p.toUpperCase() ? 0 : 1) === mySeat;

  const click = (i: number) => {
    if (!canAct) return;
    if (mine(v.board[i] ?? null)) {
      confirm.clear();
      return setSel(i);
    }
    if (sel !== null)
      confirm.tap(i, () => {
        act({ from: sel, to: i });
        setSel(null);
      });
  };

  return (
    <div className="mg-xq">
      {v.check && !v.over && <p className="mg-alert">Chiếu tướng!</p>}
      {v.over && <p className="mg-alert">{v.reason}</p>}
      <div className="mg-grid" style={{ gridTemplateColumns: "repeat(9, 1fr)" }}>
        {cells.map((i) => {
          const p = v.board[i];
          const river = Math.floor(i / 9) === (flip ? 5 : 4);
          return (
            <button
              key={i}
              type="button"
              className={`mg-cell${river ? " river" : ""}${sel === i ? " sel" : ""}${confirm.pending === i ? " pending" : ""}${v.last && (v.last.from === i || v.last.to === i) ? " last" : ""}`}
              onClick={() => click(i)}
            >
              {p && <span className={`mg-piece ${p === p.toUpperCase() ? "red" : "black"}`}>{NAME[p.toUpperCase()]}</span>}
            </button>
          );
        })}
      </div>
      <small>{v.over ? "" : v.turn === mySeat ? "Tới lượt bạn" : "Đối thủ đang nghĩ…"}</small>
      <ConfirmMoveToggle on={confirm.on} onToggle={confirm.toggle} />
    </div>
  );
}
