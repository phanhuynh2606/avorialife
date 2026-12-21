"use client";

import { MINIGAMES, chessLegalMoves } from "@avoria/domain";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { sfx } from "../../../lib/minigame-sfx";
import { fx, usePrev, useSlide } from "../fx";
import { useConfirmMove } from "../../../hooks/use-confirm-move";
import { ConfirmMoveToggle } from "../ConfirmMoveToggle";
import type { BoardProps } from "./types";
import { GameSelect } from "../../GameSelect";

// Ký hiệu Unicode; Trắng viết hoa, Đen viết thường (khớp domain covua)
const GLYPH: Record<string, string> = { K: "♔", Q: "♕", R: "♖", B: "♗", N: "♘", P: "♙", k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" };
const sqName = (i: number) => `${"abcdefgh"[i % 8]}${8 - Math.floor(i / 8)}`;
const PROMOTION_OPTIONS = [
  { value: "Q", label: "Hậu" },
  { value: "R", label: "Xe" },
  { value: "B", label: "Tượng" },
  { value: "N", label: "Mã" },
] as const;

interface CoVuaView {
  board: (string | null)[];
  turn: number;
  last: { from: number; to: number } | null;
  castle: string;
  ep: number;
  check: boolean;
  over: { winners: number[]; draw: boolean } | null;
  reason: string | null;
}

// Bàn 3D (three.js) chỉ tải khi bật 🧊
const Board3D = dynamic(() => import("./covua3d"), { ssr: false, loading: () => <div className="xq-3d cv-3d xq-loading">Đang dựng bàn 3D…</div> });

const FULL: Record<string, number> = { Q: 1, R: 2, B: 2, N: 2, P: 8 };
const VALUE: Record<string, number> = { P: 1, N: 3, B: 3, R: 5, Q: 9, K: 0 };
/** Quân đã bị ăn của một bên = bộ chuẩn − quân còn (phong cấp có thể làm âm → bỏ qua). */
function lost(board: (string | null)[], white: boolean) {
  const left: Record<string, number> = {};
  for (const p of board) if (p && (p === p.toUpperCase()) === white) left[p.toUpperCase()] = (left[p.toUpperCase()] ?? 0) + 1;
  return "QRBNP".split("").flatMap((k) => Array<string>(Math.max(0, FULL[k]! - (left[k] ?? 0))).fill(white ? k : k.toLowerCase()));
}
const material = (board: (string | null)[]) =>
  board.reduce((s, p) => (p ? s + (p === p.toUpperCase() ? 1 : -1) * VALUE[p.toUpperCase()]! : s), 0);
const pcImg = (p: string) => `/minigames/covua/${p === p.toUpperCase() ? "w" : "b"}-${p.toLowerCase()}.webp`;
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

export default function CoVuaBoard({ view: v, mySeat, seats, canAct, act, hints }: BoardProps<CoVuaView>) {
  const [sel, setSel] = useState<number | null>(null);
  const confirm = useConfirmMove();
  const grid = useRef<HTMLDivElement>(null);
  useSlide(grid, v.last, ".mg-chesspc");
  // Bên đang tới lượt là bên bị chiếu: lượt 0 là quân viết hoa
  const chk = v.check && !v.over ? v.board.indexOf(v.turn === 0 ? "K" : "k") : -1;
  const prev = usePrev(v);
  useEffect(() => {
    if (!prev) return;
    if (v.last && (prev.last?.from !== v.last.from || prev.last?.to !== v.last.to)) {
      if (prev.board[v.last.to]) sfx.knock(true);
      else sfx.sample("piece_place");
    }
    if (v.check && !prev.check && !v.over) {
      sfx.check();
      fx.banner("Chiếu!", "red");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v]);
  const [mode, setMode] = useState<"2d" | "3d">("2d");
  const [turned, setTurned] = useState(false);
  const [showEval, setShowEval] = useState(false);
  useEffect(() => setMode(store.get("avoria.cv.mode") === "3d" ? "3d" : "2d"), []);
  // Ghế Đen mặc định nhìn từ phía mình; 🔄 đảo thêm một lần
  const flip = (mySeat === 1) !== turned;
  // Gợi ý (chỉ khi đánh với bot): chạy chính bot domain mức Vừa trên máy cho ghế mình
  const [hint, setHint] = useState<{ from: number; to: number } | null>(null);
  const [thinking, setThinking] = useState(false);
  useEffect(() => setHint(null), [v.last?.from, v.last?.to, v.turn]);
  const myTurn = canAct && !v.over && v.turn === mySeat;
  // Chọn quân thì chấm các ô đi được (cùng luật domain); ô có quân địch là vòng ăn
  const targets =
    myTurn && sel !== null
      ? new Set(chessLegalMoves({ b: v.board as never, side: v.turn as 0 | 1, castle: v.castle, ep: v.ep }).filter((m) => m.from === sel).map((m) => m.to))
      : null;
  // Gợi ý dạng công tắc: bật một lần là mỗi lượt của mình tự tính lại bằng bot domain mức Vừa
  const [autoHint, setAutoHint] = useState(false);
  useEffect(() => {
    try {
      setAutoHint(localStorage.getItem("avoria.mg.autohint") === "1");
    } catch {
      /* chế độ riêng tư */
    }
  }, []);
  useEffect(() => {
    if (!autoHint || !hints || !myTurn || mySeat === null) return;
    setThinking(true);
    // Nhường 1 khung hình để nút kịp hiện 🤔 trước khi tính
    const t = setTimeout(() => {
      const m = MINIGAMES.covua?.bot?.(v as never, mySeat, 2, Math.random) as { from: number; to: number } | null | undefined;
      setHint(m ? { from: m.from, to: m.to } : null);
      setThinking(false);
    }, 30);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoHint, hints, myTurn, v.last?.from, v.last?.to, v.turn]);
  const toggleHint = () => {
    const on = !autoHint;
    setAutoHint(on);
    if (!on) setHint(null);
    try {
      localStorage.setItem("avoria.mg.autohint", on ? "1" : "0");
    } catch {
      /* chế độ riêng tư */
    }
  };
  const [promo, setPromo] = useState<(typeof PROMOTION_OPTIONS)[number]["value"]>("Q");
  // Ghế Đen nhìn bàn xoay ngược để quân mình ở dưới
  const cells = Array.from({ length: 64 }, (_, k) => (flip ? 63 - k : k));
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

  const name = (s: number) => seats[s]?.name ?? (s === 0 ? "Trắng" : "Đen");
  // Khay mỗi kỳ thủ = quân đối phương mình đã ăn
  const player = (s: number) => (
    <div className={`xq-player${v.turn === s && !v.over ? " turn" : ""}`}>
      <span className={`xq-dot ${s === 0 ? "white" : "black"}`} />
      <b>
        {name(s)}
        {s === mySeat && " (bạn)"}
      </b>
      <span className="xq-tray" aria-label="Quân đã ăn">
        {lost(v.board, s === 1).map((p, k) => (
          <img key={k} className="cv-mini" src={pcImg(p)} alt={GLYPH[p]} />
        ))}
      </span>
    </div>
  );
  const ev = material(v.board);

  return (
    <div className="mg-chess mg-25d xq-v2">
      {player(flip ? 0 : 1)}
      {showEval && (
        <div className="xq-eval cv-eval" title="Ước lượng vật chất (không phải máy tính toán)">
          <i style={{ width: `${50 + Math.max(-45, Math.min(45, ev * 3))}%` }} />
          <span>{ev === 0 ? "Cân bằng" : ev > 0 ? `Trắng hơn ${ev}` : `Đen hơn ${-ev}`}</span>
        </div>
      )}
      {mode === "3d" ? (
        <div className="xq-stage">
          <Board3D board={v.board} last={v.last} sel={sel} chk={chk} hint={hint} targets={targets} flip={flip} onPick={click} />
        </div>
      ) : (
      <div className="mg-grid" ref={grid} style={{ gridTemplateColumns: "repeat(8, 1fr)" }}>
        {cells.map((i, k) => {
          const dark = (Math.floor(i / 8) + (i % 8)) % 2 === 1;
          const p = v.board[i];
          return (
            <button
              key={i}
              data-i={i}
              type="button"
              className={`mg-cell${i === chk ? " chk" : ""} sq${dark ? " dark" : ""}${sel === i ? " sel" : ""}${confirm.pending === i ? " pending" : ""}${v.last && (v.last.from === i || v.last.to === i) ? " last" : ""}${hint && (hint.from === i || hint.to === i) ? " mg-hintsq" : ""}${targets?.has(i) ? (p ? " cap" : " dot") : ""}`}
              onClick={() => click(i)}
            >
              {/* Ảnh quân gỗ thay ký hiệu font (mỗi máy hiện một kiểu); tên file w-/b- vì Windows không phân biệt hoa thường */}
              {/* Toạ độ như bàn giấy: số hàng ở cột trái, chữ cột ở hàng dưới (theo hướng đang nhìn) */}
              {k % 8 === 0 && <span className="mg-coord r">{8 - Math.floor(i / 8)}</span>}
              {k >= 56 && <span className="mg-coord f">{"abcdefgh"[i % 8]}</span>}
              {p && <img className="mg-chesspc" src={`/minigames/covua/${p === p.toUpperCase() ? "w" : "b"}-${p.toLowerCase()}.webp`} alt={GLYPH[p]} />}
            </button>
          );
        })}
      </div>
      )}
      {player(flip ? 1 : 0)}
      <div className="xq-tools">
        {hints && (
          <button type="button" className="xq-tool" title={autoHint ? "Tắt gợi ý" : "Bật gợi ý mỗi lượt"} aria-pressed={autoHint} onClick={toggleHint}>
            {thinking ? "Đang tính…" : "Gợi ý"}
          </button>
        )}
        {hints && (
          <button type="button" className="xq-tool" title="Thanh thế cờ" aria-pressed={showEval} onClick={() => setShowEval(!showEval)}>Thế cờ</button>
        )}
        <button type="button" className="xq-tool" title={mode === "3d" ? "Bàn 2D" : "Bàn 3D"} aria-pressed={mode === "3d"}
          onClick={() => {
            const m = mode === "3d" ? "2d" : "3d";
            sfx.click();
            store.set("avoria.cv.mode", m);
            setMode(m);
          }}>
          {mode === "3d" ? "2D" : "3D"}
        </button>
        <button type="button" className="xq-tool" title="Xoay bàn" aria-pressed={turned} onClick={() => setTurned(!turned)}>Xoay</button>
      </div>
      {hint && <small className="cv-hinttext">{sqName(hint.from)} → {sqName(hint.to)}</small>}
      {v.over && <p className="mg-alert">{v.reason}</p>}
      <label className="mg-promo">
        Tốt phong thành{" "}
        <GameSelect
          label="Tốt phong thành"
          value={promo}
          onValueChange={setPromo}
          options={PROMOTION_OPTIONS}
        />
      </label>
      <small>{v.over ? "" : v.turn === mySeat ? "Tới lượt bạn" : "Đối thủ đang nghĩ…"}</small>
      <ConfirmMoveToggle on={confirm.on} onToggle={confirm.toggle} />
    </div>
  );
}
