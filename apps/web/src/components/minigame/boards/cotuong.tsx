"use client";

import { MINIGAMES, xiangqiLegalMoves } from "@avoria/domain";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { sfx } from "../../../lib/minigame-sfx";
import { fx, usePrev } from "../fx";
import { useConfirmMove } from "../../../hooks/use-confirm-move";
import { ConfirmMoveToggle } from "../ConfirmMoveToggle";
import { HAN_FONTS, ICON, PALETTE, THEMES, THEME_NAME, THEME_SOUND, captured, hanFont, faceText, isRed, label, material, trackIds, type Board, type Face, type HanFont, type Theme } from "./cotuong-pieces";
import type { BoardProps } from "./types";

interface CoTuongView {
  board: Board;
  turn: number;
  last: { from: number; to: number } | null;
  check: boolean;
  over: { winners: number[]; draw: boolean } | null;
  reason: string | null;
}

// Bàn 3D (three.js) chỉ tải khi bật 🧊
const Board3D = dynamic(() => import("./cotuong3d"), { ssr: false, loading: () => <div className="xq-3d xq-loading">Đang dựng bàn 3D…</div> });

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
      /* chế độ riêng tư: chỉ nhớ trong phiên */
    }
  },
};

/** Lưới SVG 9×10 giao điểm: đường ngang/dọc (dọc ngắt ở sông), chéo cung Tướng, 14 dấu Pháo/Tốt, chữ sông. */
function XqLines({ han, flip }: { han: boolean; flip: boolean }) {
  const X = (c: number) => 50 + c * 100, Y = (r: number) => 50 + r * 100;
  const mark = (r: number, c: number) => {
    const d = 10, l = 22;
    return [-1, 1].flatMap((sx) =>
      (c + sx < 0 || c + sx > 8 ? [] : [-1, 1]).map((sy) => {
        const x = X(c) + sx * d, y = Y(r) + sy * d;
        return <path key={`${r}${c}${sx}${sy}`} d={`M${x + sx * l} ${y} H${x} V${y + sy * l}`} />;
      }),
    );
  };
  const [top, bottom] = han ? ["楚 河", "漢 界"] : ["SỞ HÀ", "HÁN GIỚI"];
  return (
    <svg className="xq-lines" viewBox="0 0 900 1000" aria-hidden>
      <rect x="44" y="44" width="812" height="912" fill="none" strokeWidth="6" />
      <g strokeWidth="2.5" fill="none">
        {Array.from({ length: 10 }, (_, r) => <line key={`h${r}`} x1={X(0)} x2={X(8)} y1={Y(r)} y2={Y(r)} />)}
        {Array.from({ length: 9 }, (_, c) =>
          c === 0 || c === 8 ? (
            <line key={`v${c}`} x1={X(c)} x2={X(c)} y1={Y(0)} y2={Y(9)} />
          ) : (
            <g key={`v${c}`}>
              <line x1={X(c)} x2={X(c)} y1={Y(0)} y2={Y(4)} />
              <line x1={X(c)} x2={X(c)} y1={Y(5)} y2={Y(9)} />
            </g>
          ),
        )}
        <path d={`M${X(3)} ${Y(0)} L${X(5)} ${Y(2)} M${X(5)} ${Y(0)} L${X(3)} ${Y(2)} M${X(3)} ${Y(7)} L${X(5)} ${Y(9)} M${X(5)} ${Y(7)} L${X(3)} ${Y(9)}`} />
        {[[2, 1], [2, 7], [7, 1], [7, 7], ...[3, 6].flatMap((r) => [0, 2, 4, 6, 8].map((c) => [r, c]))].map(([r, c]) => mark(r!, c!))}
      </g>
      {/* Quân được đặt lại theo phía người ngồi (không xoay cả bàn) nên chữ luôn đứng thuận; lật bàn chỉ đổi bên Sở/Hán */}
      <g className="xq-river">
        <text x="225" y="500">{flip ? bottom : top}</text>
        <text x="675" y="500">{flip ? top : bottom}</text>
      </g>
    </svg>
  );
}

/** Biến CSS theo chất liệu cho bàn 2D (cùng bảng màu PALETTE với bàn 3D). */
const themeVars = (t: Theme, font: HanFont) => {
  const c = PALETTE[t];
  const hf = hanFont(font);
  return { "--xq-han-font": hf.family, "--xq-han-weight": hf.weight, "--xq-b1": c.b1, "--xq-b2": c.b2, "--xq-line": c.line, "--xq-edge": c.edge, "--pc-bg": c.pc, "--pc-hi": c.pcHi, "--pc-red": c.red, "--pc-black": c.black } as React.CSSProperties;
};

/** Mặt quân 2D theo kiểu đang chọn: chữ Việt/Hán hoặc hình vẽ SVG. */
function PieceFace({ p, face }: { p: string; face: Face }) {
  if (face !== "icon") return <>{faceText(p, face)}</>;
  return (
    <svg className="xq-ico" viewBox="0 0 100 100" role="img" aria-label={label(p, false)}>
      <path d={ICON[p.toUpperCase()]} fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}
const FACES: Face[] = ["han", "viet", "icon"];
const FACE_NAME: Record<Face, string> = { han: "Chữ Hán 帥", viet: "Chữ Việt", icon: "Hình vẽ" };

/** Bảng chọn giao diện: 7 chất liệu (có xem trước), kiểu mặt quân, kiểu chữ Hán. Lựa chọn áp ngay, lưu trên máy. */
function ThemePicker({ theme, face, font, onTheme, onFace, onFont, onClose }: {
  theme: Theme; face: Face; font: HanFont;
  onTheme: (t: Theme) => void; onFace: (f: Face) => void; onFont: (f: HanFont) => void; onClose: () => void;
}) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", esc);
    return () => removeEventListener("keydown", esc);
  }, [onClose]);
  return (
    <div className="xq-modal" role="dialog" aria-modal="true" aria-label="Giao diện bàn cờ" onClick={onClose}>
      <div className="xq-sheet" onClick={(e) => e.stopPropagation()}>
        <h3>Giao diện bàn cờ</h3>
        <div className="xq-themes">
          {THEMES.map((t) => {
            const c = PALETTE[t];
            return (
              <button key={t} type="button" className="xq-theme" aria-pressed={t === theme} onClick={() => onTheme(t)}>
                <span className="xq-swatch" style={{ ...themeVars(t, font), background: `linear-gradient(135deg, ${c.b1}, ${c.b2})`, borderColor: c.edge }}>
                  <i style={{ background: c.line }} />
                  <i className="v" style={{ background: c.line }} />
                  <span className="mg-piece xq-sw-pc han red">帥</span>
                  <span className="mg-piece xq-sw-pc han black">將</span>
                </span>
                <b>{THEME_NAME[t]}</b>
              </button>
            );
          })}
        </div>
        <h4>字 Mặt quân cờ</h4>
        <div className="xq-seg">
          {FACES.map((f) => (
            <button key={f} type="button" aria-pressed={f === face} onClick={() => onFace(f)}>{FACE_NAME[f]}</button>
          ))}
        </div>
        <p className="xq-legend">
          {Object.keys(ICON).map((piece) => (
            <span key={piece}><PieceFace p={piece} face="icon" /> {label(piece, false)}</span>
          ))}
        </p>
        <h4>Kiểu chữ Hán</h4>
        <div className="xq-fonts">
          {HAN_FONTS.map((hf) => (
            <button key={hf.id} type="button" aria-pressed={hf.id === font} onClick={() => onFont(hf.id)}>
              <span style={{ fontFamily: hf.family, fontWeight: hf.weight }}>帥</span>
              <small>{hf.name}</small>
            </button>
          ))}
        </div>
        <button type="button" className="xq-done" onClick={onClose}>Xong</button>
      </div>
    </div>
  );
}
const reducedMotion = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

export default function CoTuongBoard({ view: v, mySeat, seats, canAct, act, hints }: BoardProps<CoTuongView>) {
  const [sel, setSel] = useState<number | null>(null);
  const confirm = useConfirmMove();
  const [face, setFace] = useState<Face>("viet");
  const han = face === "han";
  const [theme, setTheme] = useState<Theme>("go");
  const [font, setFont] = useState<HanFont>("tong");
  const [picker, setPicker] = useState(false);
  // Dòng nhắc ngắn khi chạm quân không đi được (tự tắt)
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(null), 1800);
    return () => clearTimeout(t);
  }, [note]);
  const [mode, setMode] = useState<"2d" | "3d">("2d");
  const [turned, setTurned] = useState(false);
  const [showEval, setShowEval] = useState(false);
  useEffect(() => {
    const f = store.get("avoria.xq.face") as Face | null;
    // Khoá cũ avoria.xq.han (chỉ Việt/Hán) vẫn được tôn trọng khi chưa có lựa chọn mới
    setFace(f && FACES.includes(f) ? f : store.get("avoria.xq.han") === "1" ? "han" : "viet");
    const th = store.get("avoria.xq.theme") as Theme | null;
    if (th && THEMES.includes(th)) setTheme(th);
    const fo = store.get("avoria.xq.font") as HanFont | null;
    if (fo && HAN_FONTS.some((x) => x.id === fo)) setFont(fo);
    setMode(store.get("avoria.xq.mode") === "3d" ? "3d" : "2d");
  }, []);
  // Ghế Đen (1) mặc định nhìn từ phía mình; nút 🔄 đảo thêm một lần
  const flip = (mySeat === 1) !== turned;

  // Bên đang tới lượt là bên bị chiếu: lượt 0 là quân viết hoa
  const chk = v.check && !v.over ? v.board.indexOf(v.turn === 0 ? "K" : "k") : -1;
  const prev = usePrev(v);
  const [gone, setGone] = useState<{ p: string; i: number; k: number } | null>(null);
  useEffect(() => {
    if (!prev) return;
    const moved = !!v.last && (prev.last?.from !== v.last.from || prev.last?.to !== v.last.to);
    const victim = moved ? prev.board[v.last!.to] : null;
    if (moved) sfx.knock(!!victim, THEME_SOUND[theme]);
    // Quân bị ăn mờ dần + thu nhỏ 220ms tại ô bị ăn thay vì biến mất đột ngột
    let ghostTimer: ReturnType<typeof setTimeout> | undefined;
    if (victim && !reducedMotion()) {
      setGone({ p: victim, i: v.last!.to, k: Date.now() });
      ghostTimer = setTimeout(() => setGone(null), 220);
    }
    // Báo chiếu trễ 160ms cho khớp lúc quân trượt tới đích
    let checkTimer: ReturnType<typeof setTimeout> | undefined;
    if (v.check && !prev.check && !v.over)
      checkTimer = setTimeout(() => {
        sfx.check();
        fx.banner("Chiếu tướng!", "red");
      }, 160);
    return () => {
      clearTimeout(ghostTimer);
      clearTimeout(checkTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v]);

  // Id ổn định từng quân để quân trượt đúng con (left/top transition)
  const ids = useRef<Map<number, string> | null>(null);
  const idBoard = useRef<Board | null>(null);
  if (idBoard.current !== v.board) {
    ids.current = trackIds(ids.current, idBoard.current, v.board, v.last);
    idBoard.current = v.board;
  }

  // Gợi ý (chỉ khi đánh với bot): chạy chính bot domain mức Vừa trên máy cho ghế mình
  const [hint, setHint] = useState<{ from: number; to: number } | null>(null);
  const [thinking, setThinking] = useState(false);
  useEffect(() => setHint(null), [v.last?.from, v.last?.to, v.turn]);
  const myTurn = canAct && !v.over && v.turn === mySeat;
  // Chọn quân thì chấm các giao điểm đi được (cùng luật domain); có quân địch là vòng ăn
  const targets =
    myTurn && sel !== null
      ? new Set(xiangqiLegalMoves(v.board as never, v.turn as 0 | 1).filter((m) => m.from === sel).map((m) => m.to))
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
      const m = MINIGAMES.cotuong?.bot?.(v as never, mySeat, 2, Math.random) as { from: number; to: number } | null | undefined;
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
  const mine = (p: string | null) => !!p && (isRed(p) ? 0 : 1) === mySeat;

  const click = (i: number) => {
    if (!canAct) return;
    if (mine(v.board[i] ?? null)) {
      confirm.clear();
      sfx.pick(THEME_SOUND[theme]);
      // Quân không có nước hợp lệ: nói rõ lý do ngay thay vì để người chơi bấm thử
      if (myTurn && !xiangqiLegalMoves(v.board as never, v.turn as 0 | 1).some((m) => m.from === i))
        setNote(v.check ? "Đang bị chiếu – quân này không giải chiếu được" : "Quân này đang kẹt, không đi được");
      return setSel(i);
    }
    if (sel !== null)
      confirm.tap(i, () => {
        act({ from: sel, to: i });
        setSel(null);
      });
  };

  const name = (s: number) => seats[s]?.name ?? (s === 0 ? "Đỏ" : "Đen");
  // Khay mỗi kỳ thủ = quân đối phương mình đã ăn
  const player = (s: number) => (
    <div className={`xq-player${v.turn === s && !v.over ? " turn" : ""}`}>
      <span className={`xq-dot ${s === 0 ? "red" : "black"}`} />
      <b>
        {name(s)}
        {s === mySeat && " (bạn)"}
      </b>
      <span className="xq-tray" aria-label="Quân đã ăn">
        {captured(v.board, s === 1).map((p, k) => (
          <span key={k} className={`mg-piece xq-mini ${isRed(p) ? "red" : "black"}`}><PieceFace p={p} face={face} /></span>
        ))}
      </span>
    </div>
  );
  const ev = material(v.board);
  const pos = (i: number) => {
    const r = Math.floor(i / 9), c = i % 9;
    const [dr, dc] = flip ? [9 - r, 8 - c] : [r, c];
    return { left: `${((dc + 0.5) / 9) * 100}%`, top: `${((dr + 0.5) / 10) * 100}%` };
  };
  const toggle = (k: string, val: string, set: () => void) => {
    sfx.click();
    store.set(k, val);
    set();
  };

  return (
    <div className="mg-xq xq-v2" style={themeVars(theme, font)}>
      {player(flip ? 0 : 1)}
      {showEval && (
        <div className="xq-eval" title="Ước lượng vật chất (không phải máy tính toán)">
          <i style={{ width: `${50 + Math.max(-45, Math.min(45, ev * 2.5))}%` }} />
          <span>{ev === 0 ? "Cân bằng" : ev > 0 ? `Đỏ hơn ${ev}` : `Đen hơn ${-ev}`}</span>
        </div>
      )}
      <div className="xq-stage">
        {mode === "3d" ? (
          <Board3D board={v.board} last={v.last} sel={sel} chk={chk} hint={hint} targets={targets} flip={flip} face={face} theme={theme} font={font} onPick={click} />
        ) : (
          <div className="xq-board">
            <XqLines han={han} flip={flip} />
            {Array.from({ length: 90 }, (_, i) => (
              <button
                key={i}
                type="button"
                className={`xq-pt${v.last && (v.last.from === i || v.last.to === i) ? " last" : ""}${hint && (hint.from === i || hint.to === i) ? " mg-hintsq" : ""}${confirm.pending === i ? " pending" : ""}${targets?.has(i) ? (v.board[i] ? " cap" : " dot") : ""}`}
                style={pos(i)}
                aria-label={`Giao điểm hàng ${Math.floor(i / 9) + 1} cột ${(i % 9) + 1}${v.board[i] ? `, ${label(v.board[i]!, false)}` : ""}`}
                onClick={() => click(i)}
              />
            ))}
            {[...ids.current!].map(([i, id]) => {
              const p = v.board[i]!;
              return (
                <span key={id} className={`mg-piece xq-pc ${isRed(p) ? "red" : "black"}${sel === i ? " sel" : ""}${i === chk ? " chk" : ""}${han ? " han" : ""}`} style={pos(i)}>
                  <PieceFace p={p} face={face} />
                </span>
              );
            })}
            {gone && (
              <span key={gone.k} className={`mg-piece xq-pc gone ${isRed(gone.p) ? "red" : "black"}${han ? " han" : ""}`} style={pos(gone.i)} aria-hidden>
                <PieceFace p={gone.p} face={face} />
              </span>
            )}
          </div>
        )}
      </div>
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
          onClick={() => toggle("avoria.xq.mode", mode === "3d" ? "2d" : "3d", () => setMode(mode === "3d" ? "2d" : "3d"))}>
          {mode === "3d" ? "2D" : "3D"}
        </button>
        <button type="button" className="xq-tool" title="Xoay bàn" aria-pressed={turned} onClick={() => setTurned(!turned)}>Xoay</button>
        <button type="button" className="xq-tool" title={`Giao diện: ${THEME_NAME[theme]}`} aria-pressed={picker} onClick={() => setPicker(true)}>
          Giao diện
        </button>
      </div>
      {picker && (
        <ThemePicker
          theme={theme}
          face={face}
          font={font}
          onTheme={(t) => {
            store.set("avoria.xq.theme", t);
            setTheme(t);
            // Gõ thử một tiếng đúng chất liệu mới
            sfx.knock(false, THEME_SOUND[t]);
          }}
          onFace={(f) => toggle("avoria.xq.face", f, () => setFace(f))}
          onFont={(f) => toggle("avoria.xq.font", f, () => setFont(f))}
          onClose={() => setPicker(false)}
        />
      )}
      {note && <p className="xq-note" role="status">{note}</p>}
      {v.over && <p className="mg-alert">{v.reason}</p>}
      <small>{v.over ? "" : v.turn === mySeat ? (hint ? "Đi quân đang sáng xanh" : "Tới lượt bạn") : "Đối thủ đang nghĩ…"}</small>
      <ConfirmMoveToggle on={confirm.on} onToggle={confirm.toggle} />
    </div>
  );
}
