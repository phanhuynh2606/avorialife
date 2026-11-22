"use client";

import { useState } from "react";

import type { BoardProps } from "./types";

interface CothuMove {
  type: "move";
  from: number;
  to: number;
}

interface CothuView {
  board: readonly number[];
  terrain: readonly string[];
  turn: number;
  moves: readonly CothuMove[];
}

interface CothuBoardProps extends BoardProps<CothuView> {}

const ANIMALS = [
  null,
  { name: "Chuột", icon: "🐭" },
  { name: "Mèo", icon: "🐱" },
  { name: "Chó", icon: "🐶" },
  { name: "Sói", icon: "🐺" },
  { name: "Báo", icon: "🐆" },
  { name: "Hổ", icon: "🐯" },
  { name: "Sư tử", icon: "🦁" },
  { name: "Voi", icon: "🐘" },
];

const TILES: Record<string, { name: string; mark: string; color: string }> = {
  ".": { name: "Đất", mark: "", color: "#ecdfbb" },
  "~": { name: "Sông", mark: "≈", color: "#91ccdf" },
  a: { name: "Bẫy phe xanh", mark: "×", color: "#a6cdb9" },
  A: { name: "Hang phe xanh", mark: "◆", color: "#a6cdb9" },
  b: { name: "Bẫy phe đỏ", mark: "×", color: "#e3b5a9" },
  B: { name: "Hang phe đỏ", mark: "◆", color: "#e3b5a9" },
};

export default function CothuBoard({ view, mySeat, canAct, act }: CothuBoardProps) {
  const [selection, setSelection] = useState<{ board: CothuView["board"]; from: number } | null>(null);
  const moves = canAct && mySeat === view.turn ? view.moves : [];
  // Nước chọn chỉ gắn với snapshot hiện tại để lượt mới không dùng lại ô cũ.
  const from = selection?.board === view.board ? selection.from : null;
  const width = view.terrain[0]?.length ?? 0;

  function choose(index: number) {
    const move = moves.find((candidate) => candidate.from === from && candidate.to === index);
    if (move) {
      act(move);
      setSelection(null);
      return;
    }
    setSelection(index === from ? null : { board: view.board, from: index });
  }

  return (
    <div
      role="group"
      aria-label="Bàn Cờ Thú"
      style={{
        display: "grid",
        gridTemplateColumns: `repeat(${width}, minmax(0, 1fr))`,
        gap: 2,
        width: "100%",
        maxWidth: "24rem",
        marginInline: "auto",
      }}
    >
      {view.terrain.flatMap((row, rowIndex) => Array.from(row, (cell, column) => {
        const index = rowIndex * width + column;
        const piece = view.board[index] ?? 0;
        const animal = ANIMALS[Math.abs(piece)];
        const tile = TILES[cell];
        const selectable = moves.some((move) => move.from === index);
        const selected = selectable && from === index;
        const destination = moves.some((move) => move.from === from && move.to === index);
        const side = piece > 0 ? "phe xanh" : "phe đỏ";
        const square = `hàng ${rowIndex + 1}, cột ${column + 1}`;
        const label = animal ? `${animal.name} ${side}, ${tile?.name}, ${square}` : `${tile?.name}, ${square}`;
        return (
          <button
            key={index}
            type="button"
            aria-label={destination ? `Đi đến ${label}` : label}
            aria-pressed={selectable ? selected : undefined}
            title={label}
            disabled={!selectable && !destination}
            onClick={() => choose(index)}
            style={{
              aspectRatio: "1",
              padding: 0,
              display: "grid",
              placeItems: "center",
              background: tile?.color,
              border: selected ? "2px solid #111827" : "2px solid transparent",
              boxShadow: destination ? "inset 0 0 0 2px #374151" : undefined,
              borderRadius: 5,
              color: "#18303b",
              fontSize: "clamp(.85rem, 4vw, 1.55rem)",
              opacity: 1,
            }}
          >
            {animal ? (
              <span
                aria-hidden
                style={{
                  display: "grid",
                  placeItems: "center",
                  width: "82%",
                  aspectRatio: "1",
                  borderRadius: "50%",
                  background: piece > 0 ? "#e0ffe9" : "#ffe4db",
                  border: `2px solid ${piece > 0 ? "#226345" : "#9c3d2b"}`,
                }}
              >
                {animal.icon}
              </span>
            ) : <span aria-hidden>{destination ? "•" : tile?.mark}</span>}
          </button>
        );
      }))}
    </div>
  );
}
