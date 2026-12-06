"use client";

import { useState } from "react";
import { useConfirmMove } from "../../../hooks/use-confirm-move";
import { ConfirmMoveToggle } from "../ConfirmMoveToggle";
import type { BoardProps } from "./types";

interface CaroBoardView {
  size: number;
  board: readonly (0 | 1 | null)[];
  lastMove: number | null;
}

interface CaroBoardProps extends BoardProps<CaroBoardView> {}

// Dải ≥5 quân liền qua nước cuối (view không gửi đường thắng nên tự dò để kẻ vạch); trả 2 ô đầu mút
function winLine(board: CaroBoardView["board"], size: number, at: number | null): [number, number] | null {
  if (at === null || board[at] === null) return null;
  const me = board[at];
  const r0 = Math.floor(at / size), c0 = at % size;
  for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]] as const) {
    const run = (s: number) => {
      let k = 0;
      while (true) {
        const r = r0 + dr * s * (k + 1), c = c0 + dc * s * (k + 1);
        if (r < 0 || c < 0 || r >= size || c >= size || board[r * size + c] !== me) return k;
        k++;
      }
    };
    const a = run(-1), b = run(1);
    if (a + b + 1 >= 5) return [(r0 - dr * a) * size + (c0 - dc * a), (r0 + dr * b) * size + (c0 + dc * b)];
  }
  return null;
}

export default function CaroBoard({
  view,
  mySeat,
  canAct,
  act,
}: CaroBoardProps) {
  const { size, board, lastMove } = view;
  const canPlace = canAct && mySeat !== null;
  const confirm = useConfirmMove();
  const win = winLine(board, size, lastMove);
  // Bàn 15×15/19×19 trên điện thoại ô chỉ ~20 px: chế độ ô lớn (≥ 36 px) rồi kéo cuộn để đặt quân chính xác
  const [big, setBig] = useState(false);

  return (
    <div className="minigame-caro-scroll">
      <div
        className="minigame-caro-board"
        role="group"
        aria-label="Bàn cờ Caro"
        data-big={big}
        style={{ gridTemplateColumns: `repeat(${size}, minmax(${big ? "36px" : "0"}, 1fr))` }}
      >
        {board.map((cell, index) => {
          const row = Math.floor(index / size);
          const col = index % size;
          const mark = cell === null ? "" : cell === 0 ? "X" : "O";
          return (
            <button
              key={index}
              type="button"
              aria-label={`Hàng ${row + 1}, cột ${col + 1}, ${mark || "trống"}${index === lastMove ? ", nước đi cuối" : ""}`}
              data-mark={mark}
              data-last={index === lastMove}
              data-pending={confirm.pending === index}
              disabled={!canPlace || cell !== null}
              onClick={() => confirm.tap(index, () => act({ type: "place", row, col }))}
            >
              {/* Xoay lệch nhẹ theo chỉ số ô để trông như nét viết tay, cố định giữa các lần render */}
              {mark && <img src={`/minigames/caro/${mark === "X" ? "x" : "o"}.webp`} alt="" style={{ rotate: `${((index * 53) % 19) - 9}deg` }} />}
            </button>
          );
        })}
        {win && (
          <svg className="caro-win" viewBox={`0 0 ${size} ${size}`} aria-hidden>
            <line
              x1={(win[0] % size) + 0.5} y1={Math.floor(win[0] / size) + 0.5}
              x2={(win[1] % size) + 0.5} y2={Math.floor(win[1] / size) + 0.5}
            />
          </svg>
        )}
      </div>
      <div className="gpn-row-wrap">
        <ConfirmMoveToggle on={confirm.on} onToggle={confirm.toggle} />
        {size > 10 && (
          <button type="button" className="gpn-btn sm alt" onClick={() => setBig((b) => !b)}>
            {big ? "Thu nhỏ bàn cờ" : "Phóng to ô (kéo để xem)"}
          </button>
        )}
      </div>
      <style>{`
        .minigame-caro-scroll {
          max-width: 100%;
          max-height: 70vh;
          overflow: auto;
        }
        .minigame-caro-board[data-big="true"] { width: max-content; max-width: none; }
        /* Giấy kẻ ô trên khung gỗ; quân là nét bút lông */
        .minigame-caro-board {
          position: relative;
          display: grid;
          width: 100%;
          max-width: 32rem;
          margin-inline: auto;
          padding: 8px;
          touch-action: manipulation;
          user-select: none;
          -webkit-tap-highlight-color: transparent;
          background: #f7ecd2;
          border: 8px solid #7a5424;
          border-radius: 10px;
          box-shadow: inset 0 0 0 2px #c79a55, inset 0 0 24px rgba(150, 110, 50, 0.25), 0 6px 0 #4f3414, 0 12px 18px rgba(0, 0, 0, 0.3);
        }
        @media (max-width: 480px) {
          .minigame-caro-board { padding: 4px; border-width: 4px; }
          .caro-win { inset: 4px; width: calc(100% - 8px); height: calc(100% - 8px); }
        }
        .caro-win { position: absolute; inset: 8px; width: calc(100% - 16px); height: calc(100% - 16px); pointer-events: none; overflow: visible; }
        .caro-win line { stroke: #c0281e; stroke-width: 0.16; stroke-linecap: round; opacity: 0.85; stroke-dasharray: 30; stroke-dashoffset: 0; }
        @media (prefers-reduced-motion: no-preference) { .caro-win line { animation: caro-strike 0.5s ease-out both; } }
        @keyframes caro-strike { from { stroke-dashoffset: 30; } }
        .minigame-caro-board > button img { width: 82%; height: 82%; object-fit: contain; pointer-events: none; }
        .minigame-caro-board > button {
          display: grid;
          place-items: center;
          aspect-ratio: 1;
          min-width: 0;
          padding: 0;
          border: 0;
          border-right: 1px solid rgba(80, 120, 170, 0.28);
          border-bottom: 1px solid rgba(80, 120, 170, 0.28);
          border-radius: 0;
          background: transparent;
          color: #203652;
          font: 700 clamp(0.875rem, 2.5vw, 1.25rem) / 1 system-ui, sans-serif;
          cursor: pointer;
        }
        .minigame-caro-board > button[data-mark="O"] {
          color: #9d3929;
        }
        .minigame-caro-board > button[data-last="true"] {
          background: radial-gradient(circle, rgba(255, 200, 60, 0.45), transparent 70%);
        }
        .minigame-caro-board > button:disabled {
          cursor: default;
          opacity: 1;
        }
        .minigame-caro-board > button:not(:disabled):hover {
          background: rgba(255, 215, 120, 0.35);
        }
        .minigame-caro-board > button:focus-visible {
          outline: 2px solid #235d87;
          outline-offset: -2px;
        }
      `}</style>
    </div>
  );
}
