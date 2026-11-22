import { useState } from "react";
import type { BoardProps } from "./types";

type Cell = "unknown" | "ship" | "miss" | "hit" | "sunk";
type Direction = "horizontal" | "vertical";

interface FleetView {
  cells: Cell[];
  sunk: number[];
}

interface BantauView {
  size: number;
  fleet: number[];
  phase: "place" | "battle" | "ended";
  turn: number | null;
  playersReady: number;
  boards: [FleetView, FleetView];
  own: { board: FleetView; placed: number; locked: boolean } | null;
  opponent: FleetView | null;
}

interface FleetGridProps {
  board: FleetView;
  size: number;
  title: string;
  onCell?: (row: number, col: number) => void;
}

const CELL_LABEL = {
  unknown: "Chưa bắn",
  ship: "Tàu",
  miss: "Trượt",
  hit: "Trúng",
  sunk: "Tàu chìm",
} satisfies Record<Cell, string>;

const CELL_MARK = { unknown: "", ship: "▪", miss: "·", hit: "×", sunk: "◆" };

function FleetGrid({ board, size, title, onCell }: FleetGridProps) {
  return (
    <section>
      <h3>
        {title} <small>· Chìm {board.sunk.length}</small>
      </h3>
      <div
        className="bantau-grid"
        style={{ gridTemplateColumns: `auto repeat(${size}, minmax(0, 1fr))` }}
      >
        <span aria-hidden="true" />
        {Array.from({ length: size }, (_, col) => (
          <span aria-hidden="true" key={col}>
            {col + 1}
          </span>
        ))}
        {Array.from({ length: size }, (_, row) => {
          const letter = String.fromCharCode(65 + row);
          return (
            <div className="bantau-row" key={row}>
              <span aria-hidden="true">{letter}</span>
              {Array.from({ length: size }, (_, col) => {
                const cell = board.cells[row * size + col] ?? "unknown";
                const label = `${letter}${col + 1} · ${CELL_LABEL[cell]}`;
                return onCell && cell === "unknown" ? (
                  <button
                    type="button"
                    key={col}
                    data-cell={cell}
                    aria-label={label}
                    onClick={() => onCell(row, col)}
                  />
                ) : (
                  <span
                    key={col}
                    data-cell={cell}
                    role="img"
                    aria-label={label}
                  >
                    {CELL_MARK[cell]}
                  </span>
                );
              })}
            </div>
          );
        })}
      </div>
    </section>
  );
}

export default function BantauBoard({
  view,
  mySeat,
  seats,
  canAct,
  act,
}: BoardProps<BantauView>) {
  const [direction, setDirection] = useState<Direction>("horizontal");
  if (!view) return null;

  const { size, fleet, phase, turn, playersReady, boards, own, opponent } =
    view;
  const placing = phase === "place";
  const mayPlace = placing && canAct && own !== null && !own.locked;
  const mayShoot =
    phase === "battle" && canAct && mySeat !== null && turn === mySeat;
  const nextLength = own ? fleet[own.placed] : undefined;

  return (
    <div className="bantau-board">
      <p className="hint" role="status">
        {placing &&
          (own?.locked
            ? "Đã chốt. Đang chờ đối thủ."
            : `Đang xếp tàu · ${playersReady}/${boards.length} ghế đã chốt`)}
        {phase === "battle" &&
          turn !== null &&
          (turn === mySeat
            ? "Đến lượt bạn bắn."
            : `Đến lượt ${seats[turn]?.name ?? `ghế ${turn + 1}`}.`)}
      </p>

      {mayPlace && (
        <>
          <p className="hint">
            {nextLength === undefined
              ? "Đã xếp đủ đội tàu. Hãy chốt để sẵn sàng."
              : `Chọn ô đầu của tàu dài ${nextLength} ô.`}
          </p>
          <div className="bantau-controls">
            <button
              className="btn btn-sm"
              type="button"
              disabled={nextLength === undefined}
              onClick={() =>
                setDirection(
                  direction === "horizontal" ? "vertical" : "horizontal",
                )
              }
            >
              Xoay · {direction === "horizontal" ? "Ngang" : "Dọc"}
            </button>
            <button
              className="btn btn-sm"
              type="button"
              onClick={() => act({ type: "randomize" })}
            >
              Xếp ngẫu nhiên
            </button>
            <button
              className="btn btn-sm"
              type="button"
              disabled={own.placed === 0}
              onClick={() => act({ type: "reset" })}
            >
              Xếp lại
            </button>
            <button
              className="btn btn-primary btn-sm"
              type="button"
              disabled={nextLength !== undefined}
              onClick={() => act({ type: "lock" })}
            >
              Chốt đội tàu
            </button>
          </div>
        </>
      )}

      <div className="bantau-fleets">
        {own && opponent ? (
          <>
            <FleetGrid
              board={own.board}
              size={size}
              title="Đội tàu của bạn"
              onCell={
                mayPlace && nextLength !== undefined
                  ? (row, col) => act({ type: "place", row, col, direction })
                  : undefined
              }
            />
            {!placing && (
              <FleetGrid
                board={opponent}
                size={size}
                title="Đội tàu đối thủ"
                onCell={
                  mayShoot
                    ? (row, col) => act({ type: "shoot", row, col })
                    : undefined
                }
              />
            )}
          </>
        ) : (
          boards.map((board, seat) => (
            <FleetGrid
              key={seat}
              board={board}
              size={size}
              title={seats[seat]?.name ?? `Ghế ${seat + 1}`}
            />
          ))
        )}
      </div>

      <style>{`
        .bantau-controls { display: flex; flex-wrap: wrap; gap: .5rem; margin-block: .75rem; }
        .bantau-fleets {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(min(100%, 17rem), 1fr));
          gap: 1rem;
        }
        .bantau-fleets h3 { font-size: .9rem; margin: 0 0 .5rem; }
        .bantau-fleets h3 small { font-weight: normal; }
        .bantau-grid { display: grid; gap: 2px; align-items: center; text-align: center; font-size: .75rem; }
        .bantau-row { display: contents; }
        .bantau-grid [data-cell] {
          appearance: none; display: grid; place-items: center;
          min-width: 0; aspect-ratio: 1; padding: 0; border: 0; border-radius: 3px;
          background: #d8eef2; color: #12363e; font: inherit; font-weight: 700;
        }
        .bantau-grid button[data-cell] { cursor: pointer; }
        .bantau-grid button[data-cell]:hover { background: #a7d6e0; }
        .bantau-grid button[data-cell]:focus-visible { outline: 2px solid #12566a; outline-offset: -2px; }
        .bantau-grid [data-cell="ship"] { background: #23715f; color: #fff; }
        .bantau-grid [data-cell="miss"] { background: #e9eff4; }
        .bantau-grid [data-cell="hit"] { background: #ffcf90; color: #641d11; }
        .bantau-grid [data-cell="sunk"] { background: #993d3e; color: #fff; }
      `}</style>
    </div>
  );
}
