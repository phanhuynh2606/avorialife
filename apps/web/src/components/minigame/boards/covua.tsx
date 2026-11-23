"use client";

import { useState } from "react";
import { useConfirmMove } from "../../../hooks/use-confirm-move";
import { ConfirmMoveToggle } from "../ConfirmMoveToggle";
import type { BoardProps } from "./types";

// Ký hiệu Unicode; Trắng viết hoa, Đen viết thường (khớp domain covua)
const GLYPH: Record<string, string> = { K: "♔", Q: "♕", R: "♖", B: "♗", N: "♘", P: "♙", k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" };
const PROMO = { Q: "Hậu", R: "Xe", B: "Tượng", N: "Mã" } as const;

interface CoVuaView {
  board: (string | null)[];
  turn: number;
  last: { from: number; to: number } | null;
  check: boolean;
  over: { winners: number[]; draw: boolean } | null;
  reason: string | null;
}

export default function CoVuaBoard({ view: v, mySeat, canAct, act }: BoardProps<CoVuaView>) {
  const [sel, setSel] = useState<number | null>(null);
  const confirm = useConfirmMove();
  const [promo, setPromo] = useState<keyof typeof PROMO>("Q");
  // Ghế Đen nhìn bàn xoay ngược để quân mình ở dưới
  const cells = Array.from({ length: 64 }, (_, k) => (mySeat === 1 ? 63 - k : k));
  const mine = (p: string | null) => !!p && (p === p.toUpperCase() ? 0 : 1) === mySeat;

  const click = (i: number) => {
    if (!canAct) return;
    if (mine(v.board[i] ?? null)) {
      confirm.clear();
      return setSel(i);
    }
    if (sel === null) return;
    const pawn = v.board[sel]?.toUpperCase() === "P";
    const lastRow = Math.floor(i / 8) === (mySeat === 0 ? 0 : 7);
    confirm.tap(i, () => {
      act(pawn && lastRow ? { from: sel, to: i, promo } : { from: sel, to: i });
      setSel(null);
    });
  };

  return (
    <div className="mg-chess">
      {v.check && !v.over && <p className="mg-alert">Chiếu!</p>}
      {v.over && <p className="mg-alert">{v.reason}</p>}
      <div className="mg-grid" style={{ gridTemplateColumns: "repeat(8, 1fr)" }}>
        {cells.map((i) => {
          const dark = (Math.floor(i / 8) + (i % 8)) % 2 === 1;
          const p = v.board[i];
          return (
            <button
              key={i}
              type="button"
              className={`mg-cell sq${dark ? " dark" : ""}${sel === i ? " sel" : ""}${confirm.pending === i ? " pending" : ""}${v.last && (v.last.from === i || v.last.to === i) ? " last" : ""}`}
              onClick={() => click(i)}
            >
              {p && <span className="mg-glyph">{GLYPH[p]}</span>}
            </button>
          );
        })}
      </div>
      <label className="mg-promo">
        Tốt phong thành{" "}
        <select value={promo} onChange={(e) => setPromo(e.target.value as keyof typeof PROMO)}>
          {Object.entries(PROMO).map(([k, n]) => (
            <option key={k} value={k}>{n}</option>
          ))}
        </select>
      </label>
      <small>{v.over ? "" : v.turn === mySeat ? "Tới lượt bạn" : "Đối thủ đang nghĩ…"}</small>
      <ConfirmMoveToggle on={confirm.on} onToggle={confirm.toggle} />
    </div>
  );
}
