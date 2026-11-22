"use client";

import type { BoardProps } from "./types";

interface OanquanBoardView {
  pits: { owner: number | null; seeds: number; quan: boolean }[];
  scores: [number, number];
  turn: number;
  result: { draw: boolean; winners: number[] } | null;
}

const directions = [
  { value: -1, arrow: "↺", label: "Rải ngược chiều kim đồng hồ" },
  { value: 1, arrow: "↻", label: "Rải theo chiều kim đồng hồ" },
] as const;

export default function OanquanBoard({
  view,
  mySeat,
  seats,
  canAct,
  act,
}: BoardProps<OanquanBoardView>) {
  const pits = view.pits.map((pit, index) => ({ ...pit, index }));
  const top = pits.filter((pit) => pit.owner === 0);
  const bottom = pits.filter((pit) => pit.owner === 1).reverse();
  const [right, left] = pits.filter((pit) => pit.owner === null);
  const name = (seat: number) => seats[seat]?.name ?? `Ghế ${seat + 1}`;
  const winner = view.result?.winners[0];
  const status = view.result
    ? winner === undefined
      ? "Hòa"
      : `${name(winner)} thắng`
    : canAct
      ? "Chọn ô dân có quân và chiều rải"
      : `Lượt của ${name(view.turn)}`;

  function renderPit(pit: (typeof pits)[number]) {
    const label = `Ô dân ${pit.index + 1}, ${pit.seeds} dân`;
    return (
      <div
        key={pit.index}
        className="gpn-fcard"
        style={{ display: "grid", justifyItems: "center", padding: 4 }}
      >
        <strong aria-label={label}>{pit.seeds}</strong>
        {mySeat === pit.owner && (
          <div style={{ display: "flex", gap: 2 }}>
            {directions.map(({ value, arrow, label: directionLabel }) => (
              <button
                key={value}
                type="button"
                className="gpn-btn sm"
                style={{ minWidth: 32, minHeight: 32, padding: 2 }}
                aria-label={`${directionLabel} từ ${label.toLowerCase()}`}
                disabled={
                  !canAct ||
                  !!view.result ||
                  view.turn !== mySeat ||
                  pit.seeds === 0
                }
                onClick={() => act({ pit: pit.index, direction: value })}
              >
                {arrow}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <section aria-label="Bàn Ô Ăn Quan">
      <p role="status">{status}</p>
      <div style={{ overflowX: "auto" }}>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: `auto repeat(${top.length}, minmax(max-content, 1fr)) auto`,
            gap: 4,
          }}
        >
          <strong style={{ gridColumn: "1 / -1" }}>
            {name(0)} · {view.scores[0]} điểm
          </strong>
          {[left, right].map((pit, index) => (
            <div
              key={index}
              className="gpn-fcard"
              style={{
                gridColumn: index === 0 ? "1" : "-2 / -1",
                gridRow: "2 / 4",
                display: "grid",
                placeContent: "center",
                textAlign: "center",
              }}
            >
              <strong>{pit?.quan ? "Có Quan" : "Hết Quan"}</strong>
              <span>{pit?.seeds ?? 0} dân</span>
            </div>
          ))}
          {top.map(renderPit)}
          {bottom.map(renderPit)}
          <strong style={{ gridColumn: "1 / -1" }}>
            {name(1)} · {view.scores[1]} điểm
          </strong>
        </div>
      </div>
    </section>
  );
}
