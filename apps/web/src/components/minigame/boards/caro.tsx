"use client";

import { useConfirmMove } from "../../../hooks/use-confirm-move";
import { ConfirmMoveToggle } from "../ConfirmMoveToggle";
import type { BoardProps } from "./types";

interface CaroBoardView {
  size: number;
  board: readonly (0 | 1 | null)[];
  lastMove: number | null;
}

interface CaroBoardProps extends BoardProps<CaroBoardView> {}

export default function CaroBoard({
  view,
  mySeat,
  canAct,
  act,
}: CaroBoardProps) {
  const { size, board, lastMove } = view;
  const canPlace = canAct && mySeat !== null;
  const confirm = useConfirmMove();

  return (
    <div className="minigame-caro-scroll">
      <div
        className="minigame-caro-board"
        role="group"
        aria-label="Bàn cờ Caro"
        style={{ gridTemplateColumns: `repeat(${size}, minmax(24px, 1fr))` }}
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
              {mark}
            </button>
          );
        })}
      </div>
      <ConfirmMoveToggle on={confirm.on} onToggle={confirm.toggle} />
      <style>{`
        .minigame-caro-scroll {
          max-width: 100%;
          overflow-x: auto;
        }
        .minigame-caro-board {
          display: grid;
          max-width: 32rem;
          margin-inline: auto;
        }
        .minigame-caro-board > button {
          display: grid;
          place-items: center;
          aspect-ratio: 1;
          padding: 0;
          border: 1px solid #ccb993;
          border-radius: 0;
          background: #fbf2df;
          color: #203652;
          font: 700 clamp(0.875rem, 2.5vw, 1.25rem) / 1 system-ui, sans-serif;
          cursor: pointer;
        }
        .minigame-caro-board > button[data-mark="O"] {
          color: #9d3929;
        }
        .minigame-caro-board > button[data-last="true"] {
          background: #efd295;
        }
        .minigame-caro-board > button:disabled {
          cursor: default;
          opacity: 1;
        }
        .minigame-caro-board > button:not(:disabled):hover {
          background: #f3dfb7;
        }
        .minigame-caro-board > button:focus-visible {
          outline: 2px solid #235d87;
          outline-offset: -2px;
        }
      `}</style>
    </div>
  );
}
