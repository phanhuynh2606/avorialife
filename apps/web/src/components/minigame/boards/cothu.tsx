"use client";

import dynamic from "next/dynamic";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { sfx } from "../../../lib/minigame-sfx";
import { fx, usePrev } from "../fx";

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

// Bàn rừng 3D (three.js) chỉ tải khi bật 🧊
const Board3D = dynamic(() => import("./cothu3d"), { ssr: false, loading: () => <div className="ct-3d ct-loading">Đang dựng rừng 3D…</div> });

export const ANIMAL_NAME = ["", "Chuột", "Mèo", "Chó", "Sói", "Báo", "Hổ", "Sư tử", "Voi"];

const TILES: Record<string, { name: string; mark: string; color: string }> = {
  ".": { name: "Đất", mark: "", color: "#ecdfbb" },
  "~": { name: "Sông", mark: "≈", color: "#91ccdf" },
  a: { name: "Bẫy phe xanh", mark: "×", color: "#a6cdb9" },
  A: { name: "Hang phe xanh", mark: "", color: "#a6cdb9" },
  b: { name: "Bẫy phe đỏ", mark: "×", color: "#e3b5a9" },
  B: { name: "Hang phe đỏ", mark: "", color: "#e3b5a9" },
};

const store = {
  get(k: string) {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set(k: string, v: string) {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* chế độ riêng tư */
    }
  },
};
function hasWebGL() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") ?? c.getContext("webgl"));
  } catch {
    return false;
  }
}
const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Quân đứng trên bẫy của đối phương thì mất hết sức (bậc 0). Phe xanh > 0 sợ "b", phe đỏ sợ "a". */
export const isWeak = (piece: number, cell: string | undefined) => (piece > 0 && cell === "b") || (piece < 0 && cell === "a");

/** View không gửi nước vừa đi: so bàn cũ/mới tìm ô rời & ô tới. */
export function diffMove(prev: readonly number[], next: readonly number[]) {
  const from = next.findIndex((p, i) => p === 0 && prev[i] !== 0);
  const to = next.findIndex((p, i) => p !== 0 && p !== prev[i]);
  return from < 0 || to < 0 ? null : { from, to, captured: prev[to] ?? 0, piece: next[to]! };
}

export default function CothuBoard({ view, mySeat, seats, canAct, act }: CothuBoardProps) {
  const [selection, setSelection] = useState<{ board: CothuView["board"]; from: number } | null>(null);
  const moves = canAct && mySeat === view.turn ? view.moves : [];
  // Nước chọn chỉ gắn với snapshot hiện tại để lượt mới không dùng lại ô cũ.
  const from = selection?.board === view.board ? selection.from : null;
  const width = view.terrain[0]?.length ?? 0;
  const cells = view.terrain.join("");
  const grid = useRef<HTMLDivElement>(null);
  const prevBoard = usePrev(view.board);
  const [last, setLast] = useState<{ from: number; to: number } | null>(null);

  const [mode, setMode] = useState<"2d" | "3d">("2d");
  const [gl, setGl] = useState(true);
  const [turned, setTurned] = useState(false);
  useEffect(() => {
    const ok = hasWebGL();
    setGl(ok);
    setMode(ok && store.get("avoria.ct.mode") === "3d" ? "3d" : "2d");
  }, []);
  // Hang của ghế mình luôn ở phía dưới; 🔄 đảo thêm một lần
  const me = mySeat === 1 ? 1 : 0;
  const denRow = Math.floor(cells.indexOf(me === 0 ? "A" : "B") / Math.max(1, width));
  const flip = (denRow < view.terrain.length / 2) !== turned;

  // FLIP 2D: quân bay từ ô cũ; nhảy sông (đi xa > 1 ô) bay vòng cung cao
  useLayoutEffect(() => {
    if (!prevBoard || prevBoard === view.board) return;
    const m = diffMove(prevBoard, view.board);
    if (!m) return;
    setLast({ from: m.from, to: m.to });
    const dist = Math.abs(Math.floor(m.from / width) - Math.floor(m.to / width)) + Math.abs((m.from % width) - (m.to % width));
    // Âm thanh & banner theo loại nước
    if (m.captured) sfx.kick();
    else if (dist > 1) sfx.teleport();
    else if ((cells[m.from] === "~") !== (cells[m.to] === "~")) sfx.splash();
    else sfx.step();
    const den = cells[m.to] === "A" || cells[m.to] === "B";
    if (den) fx.banner(`${ANIMAL_NAME[Math.abs(m.piece)]} vào hang!`, "gold");
    else if (Math.abs(m.captured) >= 6) fx.banner(`${ANIMAL_NAME[Math.abs(m.piece)]} ăn ${ANIMAL_NAME[Math.abs(m.captured)]}!`, "red");
    if (mode !== "2d" || reducedMotion()) return;
    const img = grid.current?.querySelector<HTMLElement>(`[data-i="${m.to}"] .ct-fig img`);
    const a = grid.current?.querySelector<HTMLElement>(`[data-i="${m.from}"]`);
    const b = grid.current?.querySelector<HTMLElement>(`[data-i="${m.to}"]`);
    if (!img || !a || !b) return;
    const dx = a.offsetLeft - b.offsetLeft, dy = a.offsetTop - b.offsetTop;
    const lift = dist > 1 ? -70 : -15;
    img.animate(
      [{ translate: `${dx}px ${dy}px` }, { translate: `${dx / 2}px calc(${dy / 2}px + ${lift}%)`, scale: dist > 1 ? 1.12 : 1 }, { translate: "0 0" }],
      { duration: dist > 1 ? 520 : 260, easing: "ease-out" },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.board]);

  function choose(index: number) {
    const move = moves.find((candidate) => candidate.from === from && candidate.to === index);
    if (move) {
      act(move);
      setSelection(null);
      return;
    }
    if (moves.some((m) => m.from === index)) sfx.click();
    setSelection(index === from ? null : moves.some((m) => m.from === index) ? { board: view.board, from: index } : null);
  }

  const movable = new Set(moves.map((m) => m.from));
  const targets = new Set(moves.filter((m) => m.from === from).map((m) => m.to));

  // Thanh kỳ thủ: tên, phe, lượt + dải 8 thú (con đã mất bị gạch)
  const player = (s: 0 | 1) => {
    const alive = new Set(view.board.filter((p) => (s === 0 ? p > 0 : p < 0)).map(Math.abs));
    return (
      <div className={`ct-player ${s === 0 ? "blue" : "red"}${view.turn === s ? " turn" : ""}`}>
        <div className="ct-who">
          <b>
            {seats[s]?.name ?? (s === 0 ? "Phe Xanh" : "Phe Đỏ")}
            {s === mySeat && " (bạn)"}
          </b>
          <small>
            {s === 0 ? "Xanh" : "Đỏ"} · {view.turn === s ? "đang đi" : "chờ"}
          </small>
        </div>
        <div className="ct-zoo" aria-label="Thú còn trên bàn">
          {[8, 7, 6, 5, 4, 3, 2, 1].map((r) => (
            <span key={r} className={alive.has(r) ? undefined : "dead"} title={`${ANIMAL_NAME[r]}${alive.has(r) ? "" : " (đã mất)"}`}>
              <img src={`/minigames/cothu/${r}.webp`} alt="" />
              <i>{r}</i>
            </span>
          ))}
        </div>
      </div>
    );
  };

  const order = Array.from({ length: cells.length }, (_, d) => (flip ? cells.length - 1 - d : d));

  return (
    <div className="ct-v2">
      {player(flip ? 0 : 1)}
      <div className="ct-stage">
        {mode === "3d" ? (
          <Board3D board={view.board} terrain={view.terrain} flip={flip} sel={from} targets={targets} movable={movable} last={last} onPick={choose} />
        ) : (
          <div
            role="group"
            aria-label="Bàn Cờ Thú"
            className="ct-25d"
            ref={grid}
            style={{ display: "grid", gridTemplateColumns: `repeat(${width}, minmax(0, 1fr))`, gap: 2 }}
          >
            {order.map((index) => {
              const cell = cells[index]!;
              const rowIndex = Math.floor(index / width), column = index % width;
              const piece = view.board[index] ?? 0;
              const rank = Math.abs(piece);
              const tile = TILES[cell];
              const selectable = movable.has(index);
              const selected = selectable && from === index;
              const destination = targets.has(index);
              const weak = piece !== 0 && isWeak(piece, cell);
              const side = piece > 0 ? "phe xanh" : "phe đỏ";
              const square = `hàng ${rowIndex + 1}, cột ${column + 1}`;
              const label = rank ? `${ANIMAL_NAME[rank]} ${side}${weak ? " – đang mắc bẫy" : ""}, ${tile?.name}, ${square}` : `${tile?.name}, ${square}`;
              const cls = [
                destination ? (piece !== 0 ? "ct-hit" : "ct-go") : "",
                last && (last.from === index || last.to === index) ? "last" : "",
                selectable ? "can" : "",
                cell === "A" || cell === "B" ? `den ${cell === "A" ? "blue" : "red"}` : "",
              ].filter(Boolean).join(" ");
              return (
                <button
                  key={index}
                  data-i={index}
                  className={cls || undefined}
                  type="button"
                  aria-label={destination ? `Đi đến ${label}` : label}
                  aria-pressed={selectable ? selected : undefined}
                  title={label}
                  disabled={!selectable && !destination}
                  onClick={() => choose(index)}
                  style={{ background: tile?.color }}
                >
                  {rank ? (
                    // Tượng dùng chung 2 phe: vòng chân đế + huy hiệu bậc màu phe
                    <span aria-hidden className={`ct-fig ${piece > 0 ? "blue" : "red"}${selected ? " sel" : ""}${weak ? " weak" : ""}${cell === "~" ? " swim" : ""}`}>
                      <img src={`/minigames/cothu/${rank}.webp`} alt="" />
                      <i className="ct-rk">{weak ? 0 : rank}</i>
                    </span>
                  ) : (
                    <span aria-hidden>{tile?.mark}</span>
                  )}
                  {(cell === "A" || cell === "B") && <span aria-hidden className="ct-flag" />}
                </button>
              );
            })}
          </div>
        )}
      </div>
      {player(flip ? 1 : 0)}
      <div className="xq-tools ct-tools">
        <button
          type="button"
          className="xq-tool"
          disabled={!gl}
          title={!gl ? "Máy không hỗ trợ 3D" : mode === "3d" ? "Bàn 2D" : "Bàn rừng 3D"}
          aria-pressed={mode === "3d"}
          onClick={() => {
            const next = mode === "3d" ? "2d" : "3d";
            sfx.click();
            store.set("avoria.ct.mode", next);
            setMode(next);
          }}
        >
          {mode === "3d" ? "2D" : "3D"}
        </button>
        <button type="button" className="xq-tool" title="Xoay bàn" aria-pressed={turned} onClick={() => setTurned(!turned)}>Xoay</button>
      </div>
    </div>
  );
}
