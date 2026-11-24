import { useEffect, useMemo, useRef, useState } from "react";
import { onSfxMuted, setSfxMuted, sfx, sfxMuted } from "../../../lib/minigame-sfx";
import { fx, usePrev } from "../fx";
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

const CELL_LABEL = {
  unknown: "Chưa bắn",
  ship: "Tàu",
  miss: "Trượt",
  hit: "Trúng",
  sunk: "Tàu chìm",
} satisfies Record<Cell, string>;

// Ô trúng/trượt/chìm dùng ảnh hiệu ứng; thân tàu vẽ đè theo từng dải ô liền nhau
const CELL_FX: Partial<Record<Cell, string>> = { miss: "miss", hit: "hit", sunk: "sunk" };
const SHIP_IMG: Record<number, string> = { 5: "ship5", 4: "ship4", 3: "ship3", 2: "ship2" };
const isShip = (c: Cell | undefined) => c === "ship" || c === "hit" || c === "sunk";
const coord = (i: number, size: number) => `${String.fromCharCode(65 + Math.floor(i / size))}${(i % size) + 1}`;

type Placed = { len: number; vertical: boolean; img: string };

/**
 * Tách ô tàu thành đúng các tàu thẳng theo danh sách fleet (view không gửi vị trí tàu).
 * Ô trên-trái nhất còn lại luôn là đầu một tàu → thử từng độ dài/hướng rồi quét tiếp; tàu chạm nhau vẫn tách đúng.
 */
function decodeFleet(cells: Cell[], size: number, fleet: number[]): Map<number, Placed> {
  const left = new Set<number>();
  cells.forEach((c, i) => isShip(c) && left.add(i));
  const out = new Map<number, Placed>();
  const solve = (pool: number[]): boolean => {
    // Hết ô tàu là xong, kể cả khi đang xếp dở và còn tàu chưa đặt
    if (!left.size) return true;
    const i = Math.min(...left);
    for (const len of [...new Set(pool)]) {
      for (const vertical of [false, true]) {
        const run = Array.from({ length: len }, (_, k) => (vertical ? i + k * size : i + k));
        if (!vertical && (i % size) + len > size) continue;
        if (!run.every((j) => left.has(j))) continue;
        run.forEach((j) => left.delete(j));
        out.set(i, { len, vertical, img: "" });
        const rest = [...pool];
        rest.splice(rest.indexOf(len), 1);
        if (solve(rest)) return true;
        out.delete(i);
        run.forEach((j) => left.add(j));
      }
    }
    return false;
  };
  if (!solve([...fleet])) return new Map();
  // Tàu 3 ô thứ hai dùng ảnh tàu ngầm để hai tàu cùng dài nhìn khác nhau
  let threes = 0;
  for (const k of [...out.keys()].sort((x, y) => x - y)) {
    const p = out.get(k)!;
    p.img = p.len === 3 && threes++ > 0 ? "sub3" : (SHIP_IMG[p.len] ?? "");
  }
  return out;
}

/** Ô tàu sẽ chiếm khi đặt ở ô i; ok=false nếu tràn biên hoặc đè tàu (luật cấm chạm do server kiểm). */
function previewCells(cells: Cell[], size: number, i: number, len: number, dir: Direction) {
  const r = Math.floor(i / size), c = i % size;
  const out: number[] = [];
  let ok = true;
  for (let k = 0; k < len; k++) {
    const rr = dir === "vertical" ? r + k : r, cc = dir === "vertical" ? c : c + k;
    if (rr >= size || cc >= size) { ok = false; continue; }
    const j = rr * size + cc;
    if (cells[j] === "ship") ok = false;
    out.push(j);
  }
  return { set: new Set(out), ok };
}

/** Dãy ô vuông theo độ dài từng tàu; tàu chìm (khớp theo độ dài, đếm cả 2 tàu cùng dài) tô đỏ gạch ngang. */
function FleetBar({ fleet, sunk, placed }: { fleet: number[]; sunk: number[]; placed?: number }) {
  const left = [...sunk];
  return (
    <div className="bt-fleet">
      {fleet.map((len, k) => {
        const s = left.indexOf(len);
        const dead = s >= 0;
        if (dead) left.splice(s, 1);
        const state = placed === undefined ? (dead ? " dead" : "") : k < placed ? " done" : k === placed ? " next" : "";
        return (
          <span key={k} className={`bt-ship-pip${state}`} title={`Tàu ${len} ô`}>
            {Array.from({ length: len }, (_, j) => <i key={j} />)}
            {placed !== undefined && k < placed && <b>✓</b>}
          </span>
        );
      })}
    </div>
  );
}

interface FleetGridProps {
  board: FleetView;
  size: number;
  title: string;
  className?: string;
  fleet: number[];
  onCell?: (row: number, col: number) => void;
  /** Đang xếp tàu: độ dài + hướng để vẽ preview khi rê/chạm giữ. */
  place?: { len: number; dir: Direction };
}

function FleetGrid({ board, size, title, className = "", fleet, onCell, place }: FleetGridProps) {
  const prev = usePrev(board);
  const root = useRef<HTMLElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  // Ô vừa đổi trạng thái là phát bắn mới nhất (view không gửi phát cuối): viền vàng + chữ bay + tiếng; chìm thêm tàu thì banner + rung
  const shot = prev ? board.cells.findIndex((c, i) => c !== prev.cells[i] && !!CELL_FX[c]) : -1;
  const lastShot = useRef(-1);
  const sankNow = !!prev && board.sunk.length > prev.sunk.length;
  if (shot >= 0) lastShot.current = shot;
  const lastCell = board.cells[lastShot.current];
  useEffect(() => {
    if (!prev || shot < 0) return;
    const el = root.current?.querySelector(`[data-idx="${shot}"]`);
    if (sankNow) {
      sfx.sink();
      fx.banner("Chìm tàu! ☠️", "red");
      fx.shake();
    } else if (board.cells[shot] === "hit") {
      sfx.boom();
      fx.float("Trúng! 💥", el, true);
    } else if (board.cells[shot] === "miss") {
      sfx.splash();
      fx.float("Tõm 💦", el, false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board]);
  // Chỉ bàn của mình mới thấy ô "ship" (đủ thân tàu để tách); bàn đối thủ chỉ có trúng/chìm
  const ships = useMemo(
    () => (board.cells.includes("ship") ? decodeFleet(board.cells, size, fleet) : new Map<number, Placed>()),
    [board.cells, size, fleet],
  );
  const pv = place && hover !== null ? previewCells(board.cells, size, hover, place.len, place.dir) : null;

  return (
    <section ref={root} className={`bt-sea ${className}`}>
      <h3>
        {title} <small>· còn {fleet.length - board.sunk.length}/{fleet.length} tàu</small>
      </h3>
      <div
        className={`bantau-grid${onCell && !place ? " aim" : ""}`}
        style={{ gridTemplateColumns: `auto repeat(${size}, minmax(0, 1fr))` }}
        onPointerLeave={() => setHover(null)}
      >
        <span aria-hidden="true" />
        {Array.from({ length: size }, (_, col) => (
          <span aria-hidden="true" key={col}>{col + 1}</span>
        ))}
        {Array.from({ length: size }, (_, row) => {
          const letter = String.fromCharCode(65 + row);
          return (
            <div className="bantau-row" key={row}>
              <span aria-hidden="true">{letter}</span>
              {Array.from({ length: size }, (_, col) => {
                const idx = row * size + col;
                const cell = board.cells[idx] ?? "unknown";
                const label = `${letter}${col + 1} · ${CELL_LABEL[cell]}`;
                const pvClass = pv?.set.has(idx) ? (pv.ok ? " pv-ok" : " pv-bad") : "";
                return onCell && cell === "unknown" ? (
                  <button
                    type="button"
                    key={col}
                    className={pvClass}
                    data-cell={cell}
                    data-idx={idx}
                    data-last={idx === lastShot.current || undefined}
                    aria-label={label}
                    onPointerEnter={() => setHover(idx)}
                    onFocus={() => setHover(idx)}
                    onClick={() => onCell(row, col)}
                  />
                ) : (
                  <span
                    key={col}
                    className={pvClass}
                    data-cell={cell}
                    data-idx={idx}
                    data-last={idx === lastShot.current || undefined}
                    role="img"
                    aria-label={label}
                    onPointerEnter={() => place && setHover(idx)}
                  >
                    {(() => {
                      const ship = ships.get(idx);
                      return ship?.img ? (
                        <img
                          className={`bt-ship${ship.vertical ? " v" : ""}`}
                          src={`/minigames/bantau/${ship.img}.webp`}
                          alt=""
                          style={{ ["--len" as string]: ship.len }}
                        />
                      ) : null;
                    })()}
                    {CELL_FX[cell] && <img className="bt-fx" src={`/minigames/bantau/${CELL_FX[cell]}.webp`} alt="" />}
                  </span>
                );
              })}
            </div>
          );
        })}
      </div>
      {!place && <FleetBar fleet={fleet} sunk={board.sunk} />}
      {lastShot.current >= 0 && !place && (
        <p className="bt-lastmsg" aria-live="polite">
          {coord(lastShot.current, size)} · {lastCell === "sunk" ? "☠️ Chìm tàu!" : lastCell === "hit" ? "💥 Trúng!" : "💦 Trượt"}
        </p>
      )}
    </section>
  );
}

export default function BantauBoard({ view, mySeat, seats, canAct, act }: BoardProps<BantauView>) {
  const [direction, setDirection] = useState<Direction>("horizontal");
  const [muted, setMuted] = useState(false);
  useEffect(() => {
    setMuted(sfxMuted());
    return onSfxMuted(setMuted);
  }, []);
  const placing = view?.phase === "place";
  const mayPlace = !!view && placing && canAct && view.own !== null && !view.own.locked;
  const mayShoot = !!view && view.phase === "battle" && canAct && mySeat !== null && view.turn === mySeat;
  // Chuông nhỏ khi vừa tới lượt mình bắn
  useEffect(() => {
    if (mayShoot) sfx.bell();
  }, [mayShoot]);
  // Phím R xoay tàu khi đang xếp (bỏ qua khi đang gõ trong ô nhập)
  useEffect(() => {
    if (!mayPlace) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === "r" || e.key === "R") && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement))
        setDirection((d) => (d === "horizontal" ? "vertical" : "horizontal"));
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [mayPlace]);
  if (!view) return null;

  const { size, fleet, phase, turn, playersReady, boards, own, opponent } = view;
  const nextLength = own ? fleet[own.placed] : undefined;
  const name = (s: number) => seats[s]?.name ?? `Ghế ${s + 1}`;
  // Thua = toàn bộ tàu của ghế đó đã chìm
  const loser = phase === "ended" ? boards.findIndex((b) => b.sunk.length >= fleet.length) : -1;
  const winner = loser >= 0 ? 1 - loser : -1;

  return (
    <div className="bantau-board">
      <div className="bt-players">
        {boards.map((b, s) => (
          <div key={s} className={`bt-player${phase === "battle" && turn === s ? " turn" : ""}${winner === s ? " win" : ""}`}>
            <b>{name(s)}{s === mySeat && " (bạn)"}</b>
            <small>🚢 {fleet.length - b.sunk.length}/{fleet.length}</small>
          </div>
        ))}
        <button type="button" className="bt-mute" aria-label={muted ? "Bật âm" : "Tắt âm"} onClick={() => setSfxMuted(!muted)}>
          {muted ? "🔇" : "🔊"}
        </button>
      </div>

      {phase === "ended" ? (
        <p className={`bt-result${winner === mySeat ? " me" : ""}`} role="status">
          {winner < 0 ? "Ván đã kết thúc" : winner === mySeat ? "🏆 Bạn thắng! Đã đánh chìm cả hạm đội" : `${name(winner)} thắng`}
        </p>
      ) : (
        <p className="hint" role="status">
          {placing && (own?.locked ? "Đã chốt. Đang chờ đối thủ." : `Đang xếp tàu · ${playersReady}/${boards.length} ghế đã chốt`)}
          {phase === "battle" && turn !== null && (turn === mySeat ? "🎯 Đến lượt bạn bắn!" : `Đến lượt ${name(turn)}.`)}
        </p>
      )}

      {mayPlace && own && (
        <>
          <FleetBar fleet={fleet} sunk={[]} placed={own.placed} />
          <p className="hint">
            {nextLength === undefined ? "Đã xếp đủ đội tàu. Hãy chốt để sẵn sàng." : `Chọn ô đầu của tàu dài ${nextLength} ô (rê/chạm để xem trước).`}
          </p>
          <div className="bantau-controls">
            <button className="btn btn-sm" type="button" disabled={nextLength === undefined}
              onClick={() => setDirection(direction === "horizontal" ? "vertical" : "horizontal")}>
              ↻ Xoay · {direction === "horizontal" ? "Ngang" : "Dọc"} <kbd>R</kbd>
            </button>
            <button className="btn btn-sm" type="button" onClick={() => act({ type: "randomize" })}>🎲 Xếp ngẫu nhiên</button>
            <button className="btn btn-sm" type="button" disabled={own.placed === 0} onClick={() => act({ type: "reset" })}>Xếp lại</button>
            <button className={`btn btn-primary btn-sm${nextLength === undefined ? " bt-ready" : ""}`} type="button"
              disabled={nextLength !== undefined} onClick={() => act({ type: "lock" })}>
              ✅ Chốt đội tàu
            </button>
          </div>
        </>
      )}

      {own && opponent ? (
        placing ? (
          <div className="bt-placing">
            <FleetGrid board={own.board} size={size} fleet={fleet} title="🛟 Biển của bạn"
              place={mayPlace && nextLength !== undefined ? { len: nextLength, dir: direction } : undefined}
              onCell={mayPlace && nextLength !== undefined ? (row, col) => act({ type: "place", row, col, direction }) : undefined} />
          </div>
        ) : (
          // Biển đối thủ lên trước và to: không phải cuộn qua bàn mình mới bắn được
          <div className="bt-battle">
            <FleetGrid board={opponent} size={size} fleet={fleet} title="🎯 Biển đối thủ" className="bt-target"
              onCell={mayShoot ? (row, col) => act({ type: "shoot", row, col }) : undefined} />
            <FleetGrid board={own.board} size={size} fleet={fleet} title="🛟 Biển của bạn" className="bt-mine" />
          </div>
        )
      ) : (
        <div className="bt-battle">
          {boards.map((board, seat) => (
            <FleetGrid key={seat} board={board} size={size} fleet={fleet} title={name(seat)} />
          ))}
        </div>
      )}

      <style>{`
        .bantau-board { touch-action: manipulation; user-select: none; -webkit-tap-highlight-color: transparent; }
        .bt-players { display: flex; gap: 6px; align-items: stretch; margin-bottom: 6px; }
        .bt-player { flex: 1; min-width: 0; display: flex; justify-content: space-between; align-items: center; gap: 6px; padding: 6px 10px; border-radius: 10px; border: 2px solid #b07a3a; background: #fff8e6; }
        .bt-player b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .bt-player small { white-space: nowrap; flex-shrink: 0; }
        .bt-player.turn { border-color: #ffc83d; box-shadow: 0 0 0 3px rgba(255, 200, 61, .5), 0 0 14px rgba(255, 200, 61, .7); }
        .bt-player.win { border-color: #2f9a3a; background: #e6f6e3; }
        .bt-mute { min-width: 44px; min-height: 44px; border-radius: 10px; border: 2px solid #b07a3a; background: #fff3d6; cursor: pointer; }
        .bt-result { margin: 6px 0; padding: 10px; border-radius: 12px; text-align: center; font-weight: 900; background: #fff3d6; box-shadow: inset 0 0 0 2px #b07a3a; }
        .bt-result.me { background: #e6f6e3; box-shadow: inset 0 0 0 2px #2f9a3a; }
        .bantau-controls { display: flex; flex-wrap: wrap; gap: .5rem; margin-block: .75rem; }
        .bantau-controls .btn { min-height: 44px; }
        .bantau-controls kbd { margin-left: 4px; padding: 0 5px; border-radius: 4px; border: 1px solid currentColor; font-size: .7em; opacity: .7; }
        @media (pointer: coarse) { .bantau-controls kbd { display: none; } }
        .bt-ready { box-shadow: 0 0 0 3px #ffd34d, 0 0 14px #ffd34d; }
        @media (prefers-reduced-motion: no-preference) { .bt-ready { animation: bt-pulse 1.2s ease-in-out infinite; } }
        @keyframes bt-pulse { 50% { box-shadow: 0 0 0 6px rgba(255, 211, 77, .4), 0 0 20px #ffd34d; } }
        .bt-placing { max-width: 440px; margin: 0 auto; }
        .bt-battle { display: grid; gap: 1rem; grid-template-columns: repeat(auto-fit, minmax(min(100%, 17rem), 1fr)); }
        @media (min-width: 900px) { .bt-battle:has(.bt-target) { grid-template-columns: 3fr 2fr; align-items: start; } }
        @media (max-width: 899px) { .bt-mine { max-width: 64%; margin: 0 auto; width: 100%; } }
        .bt-sea h3 { font-size: .9rem; margin: 0 0 .4rem; }
        .bt-sea h3 small { font-weight: normal; }
        .bt-fleet { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 6px; }
        .bt-ship-pip { position: relative; display: inline-flex; gap: 2px; padding: 2px; border-radius: 4px; }
        .bt-ship-pip i { width: 10px; height: 10px; border-radius: 2px; background: #5a6b74; }
        .bt-ship-pip.dead i { background: #d6332a; }
        .bt-ship-pip.dead::after { content: ""; position: absolute; left: -2px; right: -2px; top: 50%; height: 2px; background: #7a0f0a; }
        .bt-ship-pip.done i { background: #2f9a3a; }
        .bt-ship-pip.done b { margin-left: 3px; font-size: 11px; line-height: 10px; color: #2f9a3a; }
        .bt-ship-pip.next { box-shadow: 0 0 0 2px #ffc83d; background: #fff3c4; }
        .bt-ship-pip.next i { background: #e0a010; }
        .bt-lastmsg { margin: 4px 0 0; font-weight: 800; font-size: .85rem; }
        .bantau-grid { display: grid; gap: 2px; align-items: center; text-align: center; font-size: .75rem; }
        .bantau-row { display: contents; }
        .bantau-grid [data-cell] {
          appearance: none; display: grid; place-items: center;
          min-width: 0; aspect-ratio: 1; padding: 0; border: 0; border-radius: 3px;
          background: #2d7f98 linear-gradient(135deg, rgba(255,255,255,.12), transparent 60%); color: #12363e; font: inherit; font-weight: 700;
          position: relative; overflow: visible;
        }
        .bantau-grid .bt-ship { position: absolute; left: 0; top: 0; height: 100%; width: calc(var(--len) * 100% + (var(--len) - 1) * 2px); object-fit: fill; z-index: 1; pointer-events: none; }
        /* Xoay quanh tâm ô đầu để thân tàu chạy xuống dưới */
        .bantau-grid .bt-ship.v { transform-origin: calc(50% / var(--len)) 50%; transform: rotate(90deg); }
        .bantau-grid [data-last] { box-shadow: 0 0 0 3px #ffd34d, 0 0 10px #ffd34d; z-index: 3; }
        .bantau-grid .bt-fx { position: absolute; inset: -8%; width: 116%; height: 116%; z-index: 2; pointer-events: none; }
        .bantau-grid button[data-cell] { cursor: pointer; }
        .bantau-grid.aim button[data-cell] { cursor: crosshair; }
        .bantau-grid.aim button[data-cell]:hover { background: #7fd0e4; box-shadow: inset 0 0 0 2px #fff; }
        .bantau-grid button[data-cell]:focus-visible { outline: 2px solid #ffd34d; outline-offset: -2px; }
        .bantau-grid .pv-ok { background: #ffd34d !important; box-shadow: inset 0 0 0 2px #b07a10; z-index: 2; }
        .bantau-grid .pv-bad { background: #ff7a6a !important; box-shadow: inset 0 0 0 2px #a4231a; z-index: 2; }
      `}</style>
    </div>
  );
}
