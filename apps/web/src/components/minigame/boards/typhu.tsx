"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { onSfxMuted, setSfxMuted, sfx, sfxMuted } from "../../../lib/minigame-sfx";
import { fx, usePrev } from "../fx";
import type { BoardProps } from "./types";
import { TyPhuTradeForm } from "./TyPhuTradeForm";
import { hasWebGL, store } from "./cangua";
import type { CamMode, Quality, Theme } from "./typhu3d";

import { StatusIcon } from "../../icons";
// Khớp TyPhuView của domain (chỉ phần bàn 2D cần)
export type Tile =
  | { kind: "go" | "jail" | "parking" | "goToJail" }
  | { kind: "tax"; name: string; amount: number }
  | { kind: "card"; deck: "tin" | "quy" }
  | { kind: "street"; name: string; area?: string; group: string; price: number; house: number; rent: number[] }
  | { kind: "station" | "utility"; name: string; price: number };
type Phase =
  | { t: "roll" | "manage" | "travel" | "over" }
  | { t: "buy"; tile: number }
  | { t: "auction"; tile: number; bid: number; leader: number | null; bidders: number[]; at: number }
  | { t: "debt"; amount: number; to: number | null }
  | { t: "trade"; offer: { from: number; to: number; give: Side; get: Side } };
interface Side { cash: number; tiles: number[]; jailCards: number }
interface SideImpact { groups: string[]; stations: boolean; winsNow: boolean }
export interface TyPhuView {
  board: Tile[];
  players: { cash: number; pos: number; jailed: boolean; jailCards: string[]; bankrupt: boolean }[];
  tiles: { owner: number | null; houses: number; mortgaged: boolean }[];
  bank: { houses: number; hotels: number };
  turn: number;
  phase: Phase;
  rolled: boolean;
  lastRoll: [number, number] | null;
  round: number;
  log: string[];
  winner: number | null;
  landed: number | null;
  tradeImpact?: { from: SideImpact; to: SideImpact };
  debtPlan?: { steps: { kind: "sell" | "mortgage"; tile: number; gain: number }[]; enough: boolean };
  rules: { auction: boolean; jailFine: number; buyback: boolean; buybackMult: number; travelFee: number; maxRounds: number; buildOnLanding: boolean; landmark: boolean };
  built: boolean;
}

export const GROUP: Record<string, string> = {
  nau: "#8b5a2b", xanhNhat: "#8fd3f4", hong: "#d9539b", cam: "#f08a24",
  do: "#d7322e", vang: "#f2c81b", xanhLa: "#2f9e48", xanhDam: "#1f4fa3",
};
export const TOKEN = ["#d7322e", "#1f4fa3", "#2f9e48", "#f2c81b", "#8e44ad", "#f08a24"];
const CORNER: Record<string, string> = { go: "Xuất Phát", jail: "Tù / Thăm", parking: "Bãi Đỗ Xe", goToJail: "Vào Tù" };
// Ô góc và ô rút thẻ có ảnh minh hoạ; Vào Tù dùng chung ảnh song sắt
const TILE_BG_2D: Record<string, string> = {
  go: "#fff1c9", jail: "#ffe7cc", parking: "#e5f3ff", goToJail: "#ffe2e2", tin: "#fff0ee", quy: "#fff7d6", tax: "#f3f4f8",
};
const TILE_IMG_2D: Record<string, string> = { go: "go", jail: "jail", parking: "parking", goToJail: "jail" };
const tileImg = (t: Tile) => (t.kind === "card" ? t.deck : TILE_IMG_2D[t.kind]);

const GROUP_NAME: Record<string, string> = {
  nau: "Nâu", xanhNhat: "Xanh nhạt", hong: "Hồng", cam: "Cam", do: "Đỏ", vang: "Vàng", xanhLa: "Xanh lá", xanhDam: "Xanh đậm",
};

// Cảnh báo kèo giúp 1 bên gom bộ hoặc thắng ngay
function impactText(who: string, x: SideImpact): string | null {
  if (x.winsNow) return `${who} thắng ngay nếu nhận kèo này`;
  const parts = [...x.groups.map((g) => `đủ bộ ${GROUP_NAME[g] ?? g}`), ...(x.stations ? ["đủ 4 bến xe"] : [])];
  return parts.length ? `${who} gom ${parts.join(", ")}` : null;
}

export const label = (t: Tile) =>
  "name" in t ? t.name : t.kind === "card" ? (t.deck === "tin" ? "Cơ Hội" : "Khí Vận") : CORNER[t.kind] ?? "";

// Ô 0 ở góc dưới phải, đi ngược chiều kim đồng hồ như bàn giấy (lưới 11×11)
function cellOf(i: number): { row: number; col: number } {
  if (i <= 10) return { row: 10, col: 10 - i };
  if (i <= 20) return { row: 20 - i, col: 0 };
  if (i <= 30) return { row: 0, col: i - 20 };
  return { row: i - 30, col: 10 };
}

// Bàn 3D tải sau (three.js nặng)
const TyPhu3D = dynamic(() => import("./typhu3d"), {
  ssr: false,
  loading: () => <div className="cn3d-canvas cn3d-loading">Đang dựng bàn 3D…</div>,
});
const CAMS: { v: CamMode; label: string; title: string }[] = [
  { v: "board", label: "📐", title: "Toàn bàn" },
  { v: "follow", label: "🎯", title: "Theo dõi" },
  { v: "top", label: "⬇️", title: "Từ trên" },
];
const THEMES: { v: Theme; label: string; title: string }[] = [
  { v: "day", label: "☀️", title: "Ngày nắng" },
  { v: "dusk", label: "🌇", title: "Hoàng hôn" },
  { v: "night", label: "🌙", title: "Đêm Phố Cổ" },
];
const RENT_LV = ["Đất trống", "1 nhà", "2 nhà", "3 nhà", "4 nhà"];
const SEAT_HAT = ["👒", "🧢", "🎀", "👑", "🧶", "🎩"];
const PIPS: Record<number, number[]> = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
// Góc xoay khối 3D CSS để mặt tương ứng hướng thẳng ra người xem
const FACE_ROT: Record<number, [number, number]> = { 1: [0, 0], 2: [0, -90], 3: [-90, 0], 4: [90, 0], 5: [0, 90], 6: [0, 180] };
const CUBE_FACES = [1, 6, 2, 5, 3, 4] as const;

/** Nút đổ xúc xắc nổi giữa đáy bàn kiểu BGVN/ZingPlay: giữ lấy lực dao động 1.3s rồi thả, chạm nhanh vẫn đổ. */
function TpRollFab({ jailed, onRoll }: { jailed: boolean; onRoll: (power: number) => void }) {
  const [holding, setHolding] = useState(false);
  const [power, setPower] = useState(0);
  const holdRef = useRef<{ t0: number; p: number; raf: number } | null>(null);

  const stop = (fire: boolean) => {
    const h = holdRef.current;
    if (!h) return;
    holdRef.current = null;
    cancelAnimationFrame(h.raf);
    setHolding(false);
    setPower(0);
    if (!fire) return;
    const quick = performance.now() - h.t0 < 180;
    onRoll(quick ? 0.35 + Math.random() * 0.4 : h.p);
  };

  const start = (e: React.PointerEvent<HTMLButtonElement> | React.KeyboardEvent<HTMLButtonElement>) => {
    if (holdRef.current) return;
    e.preventDefault();
    if ("pointerId" in e) {
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* trình duyệt cũ */ }
    }
    sfx.click();
    const h = { t0: performance.now(), p: 0, raf: 0 };
    holdRef.current = h;
    setHolding(true);
    const tick = () => {
      if (holdRef.current !== h) return;
      const sec = (performance.now() - h.t0) / 1000;
      // Sóng cos dao động mượt 0 → 1 → 0 chu kỳ 1.3s
      h.p = (1 - Math.cos((sec * Math.PI * 2) / 1.3)) / 2;
      setPower(h.p);
      h.raf = requestAnimationFrame(tick);
    };
    h.raf = requestAnimationFrame(tick);
  };

  useEffect(() => () => { if (holdRef.current) cancelAnimationFrame(holdRef.current.raf); }, []);

  return (
    <button
      type="button"
      className={`tp-fab${holding ? " hold" : ""}${jailed ? " jail" : ""}`}
      style={{ ["--p" as string]: power.toFixed(3) }}
      aria-label="Giữ để đổ xúc xắc"
      onPointerDown={start}
      onPointerUp={() => stop(true)}
      onPointerCancel={() => stop(false)}
      onLostPointerCapture={() => stop(true)}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) start(e); }}
      onKeyUp={(e) => { if (e.key === " " || e.key === "Enter") stop(true); }}
    >
      <span className="tp-fab-bar" aria-hidden />
      <span className="tp-fab-ic" aria-hidden>
        <svg viewBox="0 0 36 36" width="24" height="24">
          <rect x="3" y="3" width="30" height="30" rx="7" fill="#fffdf6" stroke="#8a5a18" strokeWidth="2.5" />
          <circle cx="11" cy="11" r="2.7" fill="#d7322e" />
          <circle cx="25" cy="11" r="2.7" fill="#24314d" />
          <circle cx="18" cy="18" r="2.7" fill="#d7322e" />
          <circle cx="11" cy="25" r="2.7" fill="#24314d" />
          <circle cx="25" cy="25" r="2.7" fill="#24314d" />
        </svg>
      </span>
      <span className="tp-fab-col">
        <b className="tp-fab-tx">{jailed ? "ĐỔ ĐÔI RA TÙ" : "ĐỔ XÚC XẮC"}</b>
        <i className="tp-fab-pw">{holding ? `Lực ${Math.round(power * 100)}%` : "Chạm hoặc giữ lấy đà"}</i>
      </span>
    </button>
  );
}

/** Xúc xắc 3D CSS rơi nảy giữa màn hình theo lực ném + pill tổng điểm & ô đích. */
function TpDiceOverlay({ values, power, ms, destName, rollKey }: { values: [number, number]; power: number; ms: number; destName: string | null; rollKey: string }) {
  const [phase, setPhase] = useState<"hide" | "init" | "roll" | "done">("hide");
  const [rot, setRot] = useState<[string, string]>(["rotateX(0deg) rotateY(0deg)", "rotateX(0deg) rotateY(0deg)"]);
  const dropH = Math.round(40 + power * 70);

  useEffect(() => {
    if (!rollKey) return;
    const spins = 2 + Math.round(power * 3);
    const r0 = FACE_ROT[values[0]] ?? [0, 0];
    const r1 = FACE_ROT[values[1]] ?? [0, 0];
    setPhase("init");
    setRot([
      `rotateX(${(Math.random() * 360) | 0}deg) rotateY(${(Math.random() * 360) | 0}deg)`,
      `rotateX(${(Math.random() * 360) | 0}deg) rotateY(${(Math.random() * 360) | 0}deg)`,
    ]);
    let raf1 = 0, raf2 = 0;
    raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        setPhase("roll");
        setRot([
          `rotateX(${r0[0] + 360 * spins}deg) rotateY(${r0[1] + 360 * (spins + 1)}deg)`,
          `rotateX(${r1[0] + 360 * (spins + 1)}deg) rotateY(${r1[1] - 360 * spins}deg)`,
        ]);
      });
    });
    const tDone = setTimeout(() => setPhase("done"), ms + 60);
    const tHide = setTimeout(() => setPhase("hide"), ms + 1250);
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      clearTimeout(tDone);
      clearTimeout(tHide);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rollKey]);

  if (phase === "hide") return null;
  const sum = values[0] + values[1];
  const rolling = phase === "roll" || phase === "done";
  return (
    <div className={`tp-dice-ov show${phase === "done" ? " done" : ""}`} aria-live="polite">
      <div className="tp-dbox">
        {[0, 1].map((idx) => (
          <div
            key={idx}
            className={`tp-dc${rolling ? " go" : ""}`}
            style={{ ["--ms" as string]: `${ms}ms`, ["--h" as string]: `${dropH}px` }}
          >
            <div className="tp-dcube" style={{ transition: rolling ? `transform ${ms}ms cubic-bezier(.15,.7,.25,1)` : "none", transform: rot[idx] }}>
              {CUBE_FACES.map((n, k) => (
                <div key={k} className={`tp-fc f${k}`}>
                  <div className="tp-df">
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((c) => (
                      <i key={c} className={PIPS[n]!.includes(c) ? "on" : undefined} />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="tp-dsum">
        {values[0]} + {values[1]} = <b>{sum}</b>
        {values[0] === values[1] && <em> ĐÔI!</em>}
        {destName && <span className="tp-dto">→ 📍 {destName}</span>}
      </div>
    </div>
  );
}

export default function TyPhuBoard({ view: v, mySeat, seats, canAct, act }: BoardProps<TyPhuView>) {
  const [sel, setSel] = useState<number | null>(null);
  const [bid, setBid] = useState(0);
  const [trading, setTrading] = useState(false);
  const [assetsOpen, setAssetsOpen] = useState(false);
  const [buildModal, setBuildModal] = useState<number | null>(null);
  const [mode, setMode] = useState<"2d" | "3d">("2d");
  const [zoom2d, setZoom2d] = useState(false);
  const board2dRef = useRef<HTMLDivElement>(null);
  const [canGL, setCanGL] = useState(true);
  const [quality, setQuality] = useState<Quality>("med");
  const [cam, setCam] = useState<CamMode>("board");
  const [theme, setTheme] = useState<Theme>("day");
  const [muted, setMuted] = useState(false);
  const [recapOpen, setRecapOpen] = useState(false);
  const [recapHidden, setRecapHidden] = useState(false);
  const [rollPower, setRollPower] = useState(0.5);
  const [rollSeq, setRollSeq] = useState("");
  const [diceDest, setDiceDest] = useState<string | null>(null);
  // Hoạt ảnh bước từng ô + vệt sáng trên bàn 2D để nhìn rõ quân đi từ đâu tới đâu
  const [walk2d, setWalk2d] = useState<{ seat: number; pos: number; trail: number[] } | null>(null);
  const walk2dTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const rollMs = Math.round(850 + rollPower * 450);
  const ph = v.phase;
  const me = mySeat === null ? null : v.players[mySeat];
  const myTurn = mySeat === v.turn && canAct;
  const travelPick = ph.t === "travel" && myTurn;
  const name = (k: number) => seats[k]?.name ?? `Ghế ${k + 1}`;
  const prev = usePrev(v);
  const cashEls = useRef<(HTMLLIElement | null)[]>([]);

  // Đọc lựa chọn đã lưu sau khi mount để HTML server/client khớp nhau; không có WebGL thì khoá 2D
  useEffect(() => {
    const gl = hasWebGL();
    setCanGL(gl);
    setMode(gl ? store.get<"2d" | "3d">("avoria.tp.mode", "3d") : "2d");
    setQuality(store.get<Quality>("avoria.tp.q", matchMedia("(pointer: coarse)").matches ? "med" : "high"));
    setCam(store.get<CamMode>("avoria.tp.cam", "board"));
    setTheme(store.get<Theme>("avoria.tp.theme", "day"));
    setMuted(sfxMuted());
    sfx.preload();
    return onSfxMuted(setMuted);
  }, []);

  // So view cũ/mới: tiền đổi thì chữ bay, xúc xắc đổi thì bật overlay 3D, rút thẻ thì lật thẻ, phá sản thì rung bàn
  useEffect(() => {
    if (!prev) return;
    v.players.forEach((p, k) => {
      const d = p.cash - (prev.players[k]?.cash ?? p.cash);
      if (d) fx.float(`${d > 0 ? "+" : ""}${d}`, cashEls.current[k], d > 0);
      if (p.bankrupt && !prev.players[k]?.bankrupt) { fx.banner(`${name(k)} phá sản! 💸`, "red"); fx.shake(); }
    });
    const rolledNow = !!(v.lastRoll && (v.lastRoll.join() !== prev.lastRoll?.join() || (v.rolled && !prev.rolled)));
    if (rolledNow && v.lastRoll) {
      sfx.dice();
      // Hiện đúng ô mà xúc xắc đổ tới (tránh lộ trước ô đích do thẻ Cơ Hội / Khí Vận đẩy đi)
      const oldPos = prev.players[prev.turn]?.pos;
      const midIdx = oldPos !== undefined ? (oldPos + v.lastRoll[0] + v.lastRoll[1]) % 40 : v.landed;
      setDiceDest(midIdx !== null && v.board[midIdx] ? label(v.board[midIdx]!) : null);
      setRollSeq(`${Date.now()}-${v.lastRoll.join()}`);
      // Bản 2D: nháy sáng từng ô từ vị trí cũ → ô xúc xắc (→ ô thẻ đẩy nếu có) sau khi xúc xắc dừng
      if (mode === "2d" && oldPos !== undefined) {
        walk2dTimers.current.forEach(clearTimeout);
        walk2dTimers.current = [];
        const seat = prev.turn;
        const steps = v.lastRoll[0] + v.lastRoll[1];
        const finalPos = v.players[seat]?.pos ?? oldPos;
        const startAt = rollMs + 450;
        const stepMs = 240;
        setWalk2d({ seat, pos: oldPos, trail: [oldPos] });
        for (let k = 1; k <= steps; k++) {
          const at = (oldPos + k) % 40;
          walk2dTimers.current.push(setTimeout(() => {
            sfx.step();
            setWalk2d((cur) => (cur ? { seat, pos: at, trail: [...cur.trail, at] } : null));
          }, startAt + k * stepMs));
        }
        const afterWalk = startAt + steps * stepMs;
        if (midIdx !== null && midIdx !== finalPos) {
          walk2dTimers.current.push(setTimeout(() => {
            sfx.teleport();
            setWalk2d((cur) => (cur ? { seat, pos: finalPos, trail: [...cur.trail, finalPos] } : null));
          }, afterWalk + 650));
          walk2dTimers.current.push(setTimeout(() => setWalk2d(null), afterWalk + 1650));
        } else {
          walk2dTimers.current.push(setTimeout(() => setWalk2d(null), afterWalk + 900));
        }
      }
    }
    const line = v.log[v.log.length - 1];
    if (line && line !== prev.log[prev.log.length - 1]) {
      setRecapHidden(false);
      const m = /rút (Cơ Hội|Khí Vận|Tin Phố|Quỹ Xóm): (.*)$/.exec(line);
      if (m) {
        const deck = m[1] === "Cơ Hội" || m[1] === "Tin Phố" ? "tin" : "quy";
        const stepUnit = mode === "3d" ? 310 : 240;
        const waitMs = rolledNow && v.lastRoll ? rollMs + (mode === "3d" ? 550 : 450) + (v.lastRoll[0] + v.lastRoll[1]) * stepUnit : 0;
        if (waitMs) setTimeout(() => fx.card(deck, m[2]!), waitMs);
        else fx.card(deck, m[2]!);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v]);

  useEffect(() => () => walk2dTimers.current.forEach(clearTimeout), []);

  const pickTile = (i: number) => {
    sfx.click();
    if (travelPick) act({ type: "travel", to: i });
    else setSel((s) => (s === i ? null : i));
  };
  const pref = <T extends string>(k: string, set: (x: T) => void) => (x: T) => {
    set(x);
    store.set(k, x);
  };
  const handleRoll = (p: number) => {
    setRollPower(p);
    act({ type: "roll" });
  };

  const tileBox = (i: number) => {
    const t = v.board[i]!;
    const st = v.tiles[i]!;
    const { row, col } = cellOf(i);
    const side = Math.floor(i / 10);
    const here = v.players
      .map((p, k) => {
        if (p.bankrupt) return -1;
        const pos = walk2d && walk2d.seat === k ? walk2d.pos : p.pos;
        return pos === i ? k : -1;
      })
      .filter((k) => k >= 0);
    const stepNow = walk2d?.pos === i;
    const inTrail = !stepNow && !!walk2d?.trail.includes(i);
    const hasTurn = ph.t !== "over" && here.includes(v.turn);
    const bgKey = t.kind === "card" ? t.deck : t.kind;
    const isCorner = i % 10 === 0;
    return (
      <button
        key={i}
        type="button"
        data-tile={i}
        className={`tp-tile side-${side}${isCorner ? " corner" : ""}${sel === i ? " sel" : ""}${v.landed === i && !walk2d ? " landed" : ""}${stepNow ? " step-now" : inTrail ? " step-trail" : ""}${hasTurn ? " has-turn" : ""}${st.mortgaged ? " mortgaged" : ""}${travelPick ? " travel" : ""}`}
        style={{ gridRow: row + 1, gridColumn: col + 1, background: TILE_BG_2D[bgKey] ?? "#fffaf0" }}
        onClick={() => pickTile(i)}
        title={label(t)}
      >
        {t.kind === "street" && (
          <span className="tp-band" style={{ background: GROUP[t.group] }}>
            {st.houses > 0 && (
              <span className="tp-houses" aria-label={st.houses === 5 ? "Landmark" : `${st.houses} nhà`}>
                {st.houses === 5
                  ? <img src={`/minigames/typhu/${v.rules.landmark ? "landmark" : "hotel"}.webp`} alt="" />
                  : Array.from({ length: st.houses }, (_, k) => <img key={k} src="/minigames/typhu/house.webp" alt="" />)}
              </span>
            )}
          </span>
        )}
        {t.kind === "station" && <span className="tp-st-hd">BẾN XE</span>}
        <span className="tp-tile-in">
          {tileImg(t) && <img className="tp-ico" src={`/minigames/typhu/${tileImg(t)}.webp`} alt="" />}
          {t.kind === "station" && <span className="tp-c-ic">🚌</span>}
          {t.kind === "utility" && <span className="tp-c-ic">{/Điện/.test(t.name) ? "⚡" : "💧"}</span>}
          {t.kind === "tax" && <span className="tp-c-ic">🧾</span>}
          <span className="tp-name">
            {t.kind === "station" ? t.name.replace(/^Bến Xe\s+/i, "")
              : t.kind === "utility" ? t.name.replace(/^Công ty\s+/i, "")
              : label(t)}
          </span>
          {t.kind === "street" && t.area && <span className="tp-area">{t.area}</span>}
          {t.kind === "tax" && <span className="tp-price">Trả {t.amount}</span>}
          {"price" in t && (
            st.owner === null ? (
              <span className="tp-price">{t.price}</span>
            ) : (
              <span className="tp-own-pill" style={{ background: st.mortgaged ? "#9aa3b5" : TOKEN[st.owner] }}>
                {st.mortgaged ? "Thế chấp" : t.kind === "street" ? `thuê ${t.rent[st.houses]}` : "đã mua"}
              </span>
            )
          )}
        </span>
        {st.mortgaged && <span className="tp-mort-stamp">THẾ CHẤP</span>}
        {here.length > 0 && (
          <span className="tp-tokens">
            {here.map((k) => (
              <i key={k} className={k === v.turn && ph.t !== "over" ? "active" : undefined} style={{ background: TOKEN[k], ["--tc" as string]: TOKEN[k] }} title={name(k)}>
                {SEAT_HAT[k % SEAT_HAT.length]}
              </i>
            ))}
          </span>
        )}
      </button>
    );
  };

  const activeTile2d = walk2d ? walk2d.pos : v.players[v.turn]?.pos ?? null;
  // Khi bật phóng to 2D trên điện thoại, tự cuộn mượt tới ô nhân vật đang đứng / bước qua
  useEffect(() => {
    if (mode !== "2d" || !zoom2d || activeTile2d === null) return;
    const el = board2dRef.current?.querySelector<HTMLElement>(`[data-tile="${activeTile2d}"]`);
    el?.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
  }, [mode, zoom2d, activeTile2d]);

  const selTile = sel === null ? null : v.board[sel]!;
  const selState = sel === null ? null : v.tiles[sel]!;
  const iOwnSel = selState?.owner === mySeat && mySeat !== null;
  const canManage = canAct && (ph.t === "roll" || ph.t === "manage" || ph.t === "debt");
  const nextBid = Math.max(bid, ph.t === "auction" ? ph.bid + 10 : 0);
  const ownedCount = (k: number) => v.tiles.filter((t) => t.owner === k).length;
  // Kiểm tra nhanh điều kiện xây nhà để UI giải thích rõ lý do trước khi gửi lên server
  const buildBlockReason = (idx: number): string | null => {
    const t = v.board[idx];
    const st = v.tiles[idx];
    if (!t || !st || t.kind !== "street" || st.owner !== mySeat || !me) return "Không thể xây";
    if (st.mortgaged) return "Đất đang thế chấp";
    if (st.houses >= 5) return "Đã nâng tối đa";
    if (v.rules.buildOnLanding) {
      if (ph.t !== "manage" || v.landed !== idx) return "Chỉ xây ở ô vừa dừng trong lượt";
      if (v.built) return "Lượt này đã xây rồi";
    } else {
      const grp = v.board.map((x, k) => (x.kind === "street" && x.group === t.group ? k : -1)).filter((k) => k >= 0);
      const mine = grp.filter((k) => v.tiles[k]?.owner === mySeat).length;
      if (mine < grp.length) return `Cần đủ bộ ${GROUP_NAME[t.group] ?? t.group} (${mine}/${grp.length})`;
      if (grp.some((k) => v.tiles[k]?.mortgaged)) return "Có ô trong bộ đang thế chấp";
    }
    if (me.cash < t.house) return `Cần ít nhất ${t.house} tiền mặt`;
    return null;
  };
  const actionTileIdx = ph.t === "buy" || ph.t === "auction" ? ph.tile : null;
  const actionTile = actionTileIdx !== null ? v.board[actionTileIdx] ?? null : null;
  const lastLog = v.log[v.log.length - 1] ?? "";
  const destName = v.landed !== null && v.board[v.landed] ? label(v.board[v.landed]!) : null;

  return (
    <section className="tp-wrap" aria-label="Bàn Cờ Tỷ Phú">
      {/* Thanh trên kiểu BGVN: pill Vòng, pill Trạng thái lượt, cụm nút công cụ tròn */}
      <header className="tp-topbar">
        <span className="tp-round-tag">
          Vòng {v.round}{v.rules.maxRounds > 0 ? `/${v.rules.maxRounds}` : ""}
        </span>
        <span className={`tp-turn-pill${myTurn ? " mine" : ""}`} role="status">
          {ph.t === "over" ? (v.winner === null ? "🤝 Hoà" : `🏆 ${name(v.winner)} thắng!`) : myTurn ? "🎲 Tới lượt bạn!" : <><StatusIcon.stopwatch /> Lượt {name(v.turn)}</>}
        </span>
        <div className="tp-tools">
          <button
            type="button"
            className="tp-chip"
            disabled={!canGL}
            title={canGL ? "Chuyển 2D / 3D" : "Máy không hỗ trợ 3D (WebGL)"}
            onClick={() => pref<"2d" | "3d">("avoria.tp.mode", setMode)(mode === "3d" ? "2d" : "3d")}
          >
            {mode === "3d" ? "🗺️ 2D" : "🏙️ 3D"}
          </button>
          {mode === "2d" && (
            <button
              type="button"
              className={`tp-chip${zoom2d ? " on" : ""}`}
              title={zoom2d ? "Thu gọn toàn bàn 2D" : "Phóng to bàn 2D để xem rõ & kéo ngón tay"}
              aria-pressed={zoom2d}
              onClick={() => setZoom2d((z) => !z)}
            >
              {zoom2d ? "🔎 Toàn bàn" : "🔍 Phóng to"}
            </button>
          )}
          {mode === "3d" && (
            <>
              <select className="tp-chip" value={quality} aria-label="Chất lượng 3D" onChange={(e) => pref<Quality>("avoria.tp.q", setQuality)(e.target.value as Quality)}>
                <option value="low">Thấp</option>
                <option value="med">Vừa</option>
                <option value="high">Cao</option>
              </select>
              {CAMS.map((c) => (
                <button key={c.v} type="button" className={`tp-chip ic${cam === c.v ? " on" : ""}`} title={c.title} aria-label={`Camera ${c.title}`} aria-pressed={cam === c.v} onClick={() => pref<CamMode>("avoria.tp.cam", setCam)(c.v)}>
                  {c.label}
                </button>
              ))}
              {THEMES.map((c) => (
                <button key={c.v} type="button" className={`tp-chip ic${theme === c.v ? " on" : ""}`} title={c.title} aria-label={c.title} aria-pressed={theme === c.v} onClick={() => pref<Theme>("avoria.tp.theme", setTheme)(c.v)}>
                  {c.label}
                </button>
              ))}
            </>
          )}
          <button type="button" className="tp-chip ic" aria-label={muted ? "Bật âm" : "Tắt âm"} onClick={() => setSfxMuted(!muted)}>
            {muted ? "🔇" : "🔊"}
          </button>
        </div>
      </header>

      {/* Bố cục BGVN: Desktop 2 cột (2D đưa bảng hành động sang trái để bàn vuông ăn trọn 100% chiều cao) */}
      <div className={`tp-body${mode === "2d" ? " mode-2d" : ""}`}>
        <ul className="tp-players" style={{ ["--cols" as string]: Math.min(v.players.length, 4) }}>
          {v.players.map((p, k) => (
            <li
              key={k}
              ref={(el) => { cashEls.current[k] = el; }}
              className={`tp-pc${k === v.turn && ph.t !== "over" ? " turn" : ""}${p.bankrupt ? " out" : ""}`}
              style={{ ["--pc" as string]: TOKEN[k] }}
            >
              <span className="tp-pc-av" aria-hidden>{SEAT_HAT[k % SEAT_HAT.length]}</span>
              <div className="tp-pc-tx">
                <div className="tp-pc-nm">{name(k)}{k === mySeat && " (bạn)"}</div>
                <div className="tp-pc-cs">{p.cash.toLocaleString("vi-VN")}</div>
                <div className="tp-pc-wo">
                  🏠 {ownedCount(k)} đất
                  {p.jailed && " · 🔒 Tù"}
                  {p.jailCards.length > 0 && ` · 🎫×${p.jailCards.length}`}
                  {p.bankrupt && " · Phá sản"}
                </div>
              </div>
              {p.jailed && <span className="tp-pc-st">🔒</span>}
            </li>
          ))}
        </ul>

        <div className={`tp-view3d${mode === "2d" ? " is-2d" : ""}`}>
          {mode === "3d" ? (
            <TyPhu3D view={v} quality={quality} cam={cam} theme={theme} travelPick={travelPick} rollMs={rollMs} onPickTile={pickTile} />
          ) : (
            <div ref={board2dRef} className={`tp-2d-scroll${zoom2d ? " zoom" : ""}`}>
              <div className="tp-board">
              {Array.from({ length: 40 }, (_, i) => tileBox(i))}
              <div className="tp-center">
                <span className="tp-bank-tag">Kho: {v.bank.houses} nhà · {v.bank.hotels} KS</span>
                <span className="tp-bill b1" aria-hidden>500</span>
                <span className="tp-bill b2" aria-hidden>500</span>
                <span className="tp-bill b3" aria-hidden>500</span>
                <span className="tp-bill b4" aria-hidden>500</span>
                <span className="tp-bag-2d" aria-hidden>₫</span>
                <div className="tp-deck-2d quy">
                  <img src="/minigames/typhu/quy.webp" alt="" />
                  <span>KHÍ VẬN</span>
                </div>
                <div className="tp-logo-2d">
                  <strong>CỜ TỶ PHÚ!</strong>
                  <span>HÀ NỘI</span>
                </div>
                <div className="tp-deck-2d tin">
                  <img src="/minigames/typhu/tin.webp" alt="" />
                  <span>CƠ HỘI</span>
                </div>
              </div>
              </div>
            </div>
          )}

          {/* Hộp tóm tắt lượt vừa rồi nổi góc trên-trái cho cả 2D và 3D */}
          {lastLog && !recapHidden && (
            <div className={`tp-recap${recapOpen ? " open" : ""}`}>
              <div className="tp-rc-top">
                <button type="button" className="tp-rc-main" onClick={() => setRecapOpen((o) => !o)}>
                  <span>📋 {lastLog}</span>
                  {v.log.length > 1 && <em className="tp-rc-more">{v.log.length}</em>}
                  <i className="tp-rc-car">{recapOpen ? "▴" : "▾"}</i>
                </button>
                <button type="button" className="tp-rc-x" aria-label="Ẩn tóm tắt" onClick={() => setRecapHidden(true)}>✕</button>
              </div>
              {recapOpen && (
                <ol className="tp-rc-body">
                  {v.log.slice(-8).reverse().map((l, idx) => <li key={idx}>{l}</li>)}
                </ol>
              )}
            </div>
          )}

          {/* Nút đổ xúc xắc nổi giữa đáy bàn giống BGVN #rollfab */}
          {canAct && ph.t === "roll" && <TpRollFab jailed={!!me?.jailed && !v.rolled} onRoll={handleRoll} />}

          {/* Xúc xắc 3D CSS rơi giữa màn hình giống BGVN #dice-ov */}
          {v.lastRoll && <TpDiceOverlay values={v.lastRoll} power={rollPower} ms={rollMs} destName={diceDest ?? destName} rollKey={rollSeq} />}
        </div>

        {/* Hộp hành động kiểu BGVN .act */}
        <div className={`tp-act${myTurn ? " my-turn" : ""}`}>
          <div className="tp-act-line">
            <span className="tp-act-dot" style={{ background: TOKEN[v.turn] }} />
            <span className="tp-act-msg">
              {ph.t === "over"
                ? (v.winner === null ? "Ván đấu hoà!" : `${name(v.winner)} chiến thắng!`)
                : myTurn
                  ? ph.t === "roll" ? "Bấm hoặc giữ nút Đổ xúc xắc"
                    : ph.t === "buy" ? `Mua ${label(v.board[ph.tile]!)}?`
                    : ph.t === "auction" ? `Đấu giá ${label(v.board[ph.tile]!)} — giá ${ph.bid}${ph.leader !== null ? ` (${name(ph.leader)})` : ""}`
                    : ph.t === "travel" ? `✈️ Chọn ô trên bàn để bay tới (vé ${v.rules.travelFee})`
                    : ph.t === "debt" ? `Phải trả ${ph.amount} — bấm ô để bán nhà / thế chấp`
                    : ph.t === "trade" ? `${name(ph.offer.from)} gửi đề nghị giao dịch`
                    : "Quản lý đất hoặc kết thúc lượt"
                  : `Đang chờ ${name(v.turn)}…`}
            </span>
            {v.lastRoll && <span className="tp-dice-r">🎲 {v.lastRoll[0]} + {v.lastRoll[1]}</span>}
          </div>

          {/* Thẻ mini ô đất đang mua / đấu giá giống BGVN: thanh màu + tên phố · Quận + giá & mức thuê + nút Chi tiết */}
          {canAct && actionTile && actionTileIdx !== null && "price" in actionTile && (
            <div className="tp-mini">
              <i style={{ background: actionTile.kind === "street" ? GROUP[actionTile.group] : "#24314d" }} />
              <div className="tp-mini-tx">
                <b>{label(actionTile)}{actionTile.kind === "street" && actionTile.area ? ` · ${actionTile.area}` : ""}</b>
                <small>
                  Giá {actionTile.price}
                  {actionTile.kind === "street" && ` · thuê ${actionTile.rent[0]}→${actionTile.rent[5]}`}
                </small>
              </div>
              <button type="button" className="tp-btn ghost sm" onClick={() => setSel(actionTileIdx)}>ℹ️ Chi tiết</button>
            </div>
          )}

          {canAct && (
            <div className="tp-btns">
              {ph.t === "roll" && me?.jailed && !v.rolled && (
                <>
                  <button className="tp-btn gold" type="button" onClick={() => act({ type: "payJail" })}>Nộp phạt {v.rules.jailFine}</button>
                  {me.jailCards.length > 0 && (
                    <button className="tp-btn blue" type="button" onClick={() => act({ type: "useJailCard" })}>Dùng thẻ ra tù</button>
                  )}
                </>
              )}
              {ph.t === "buy" && (
                <>
                  <button className="tp-btn green main" type="button" onClick={() => act({ type: "buy" })}>
                    Mua ({"price" in v.board[ph.tile]! ? (v.board[ph.tile] as { price: number }).price : 0})
                  </button>
                  <button className="tp-btn ghost" type="button" onClick={() => act({ type: "decline" })}>
                    {v.rules.auction ? "Đấu giá" : "Bỏ qua"}
                  </button>
                </>
              )}
              {ph.t === "auction" && (
                <>
                  {[10, 50, 100].map((x) => (
                    <button key={x} className="tp-btn gold sm" type="button" onClick={() => act({ type: "bid", amount: ph.bid + x })}>+{x}</button>
                  ))}
                  <input className="tp-inp" type="number" min={ph.bid + 1} value={nextBid} onChange={(e) => setBid(Number(e.target.value))} />
                  <button className="tp-btn pri main" type="button" onClick={() => act({ type: "bid", amount: nextBid })}>Trả giá</button>
                  <button className="tp-btn ghost sm" type="button" onClick={() => act({ type: "passBid" })}>Bỏ</button>
                </>
              )}
              {ph.t === "travel" && (
                <button className="tp-btn ghost" type="button" onClick={() => act({ type: "skipTravel" })}>Ở lại</button>
              )}
              {ph.t === "debt" && (
                <>
                  {v.debtPlan && (
                    <div className="tp-raise-pv">
                      Tự bán sẽ:{" "}
                      {v.debtPlan.steps.map((x) => `${x.kind === "sell" ? "bán nhà" : "thế chấp"} ${label(v.board[x.tile]!)} (+${x.gain})`).join(", ") || "không có gì để bán"}
                      {!v.debtPlan.enough && " — vẫn không đủ, sẽ phá sản"}
                    </div>
                  )}
                  <button className="tp-btn green main" type="button" onClick={() => act({ type: "payDebt" })}>Trả nợ</button>
                  <button className="tp-btn gold" type="button" onClick={() => act({ type: "autoPayDebt" })}>Tự bán để trả</button>
                  <button className="tp-btn red sm" type="button" onClick={() => act({ type: "bankrupt" })}>Phá sản</button>
                </>
              )}
              {ph.t === "trade" && (
                <>
                  <div className="tp-trade-sum">
                    <b>{name(ph.offer.from)}</b> đưa {ph.offer.give.cash} + {ph.offer.give.tiles.map((i) => label(v.board[i]!)).join(", ") || "—"}
                    {" ⇄ "}đổi {ph.offer.get.cash} + {ph.offer.get.tiles.map((i) => label(v.board[i]!)).join(", ") || "—"}
                  </div>
                  {v.tradeImpact &&
                    [impactText(name(ph.offer.from), v.tradeImpact.from), impactText("Bạn", v.tradeImpact.to)]
                      .filter(Boolean)
                      .map((w) => <div key={w} className="tp-tr-warn">⚠️ {w}</div>)}
                  <button className="tp-btn green main" type="button" onClick={() => act({ type: "tradeAccept" })}>Đồng ý</button>
                  <button className="tp-btn red" type="button" onClick={() => act({ type: "tradeReject" })}>Từ chối</button>
                </>
              )}
              {ph.t === "manage" && (
                <>
                  {v.rules.buyback && me && v.landed === me.pos && v.tiles[me.pos]!.owner !== null && v.tiles[me.pos]!.owner !== mySeat && (
                    <button className="tp-btn gold main" type="button" onClick={() => act({ type: "buyback" })}>Mua lại (×{v.rules.buybackMult})</button>
                  )}
                  {me && v.tiles[me.pos]!.owner === mySeat && v.board[me.pos]!.kind === "street" && !buildBlockReason(me.pos) && (
                    <button className="tp-btn blue" type="button" onClick={() => (v.rules.buildOnLanding ? setBuildModal(me.pos) : setSel(me.pos))}>
                      🏗️ Xây nhà
                    </button>
                  )}
                  <button className="tp-btn pri main" type="button" onClick={() => act({ type: "endTurn" })}>Kết thúc lượt</button>
                </>
              )}
            </div>
          )}

          {mySeat !== null && (
            trading ? (
              <TyPhuTradeForm
                mySeat={mySeat}
                players={v.players}
                tiles={v.tiles}
                label={(i) => label(v.board[i]!)}
                onSend={(to, give, get) => {
                  act({ type: "trade", to, give, get });
                  setTrading(false);
                }}
                onClose={() => setTrading(false)}
              />
            ) : (
              <div className="tp-btns">
                <button className="tp-btn ghost sm" type="button" onClick={() => setAssetsOpen(true)}>
                  🏗️ Tài sản ({ownedCount(mySeat)})
                </button>
                {myTurn && (ph.t === "roll" || ph.t === "manage") && (
                  <button className="tp-btn ghost sm" type="button" onClick={() => setTrading(true)}>
                    🤝 Giao dịch
                  </button>
                )}
              </div>
            )
          )}
        </div>
      </div>

      {/* Modal Tài sản của Bạn giống ảnh 1 BGVN: gom theo nhóm màu / bến xe / công ty + nút bán/thế chấp/chuộc */}
      {assetsOpen && mySeat !== null && me && (() => {
        const myIndices = v.tiles.map((st, idx) => (st.owner === mySeat ? idx : -1)).filter((idx) => idx >= 0);
        const groups = new Map<string, { title: string; color: string; total: number; items: number[] }>();
        for (const idx of myIndices) {
          const t = v.board[idx]!;
          if (t.kind === "street") {
            const key = `g:${t.group}`;
            if (!groups.has(key)) {
              const total = v.board.filter((x) => x.kind === "street" && x.group === t.group).length;
              groups.set(key, { title: `Nhóm ${GROUP_NAME[t.group] ?? t.group}`, color: GROUP[t.group] ?? "#24314d", total, items: [] });
            }
            groups.get(key)!.items.push(idx);
          } else if (t.kind === "station") {
            if (!groups.has("station")) groups.set("station", { title: "Bến xe", color: "#24314d", total: 4, items: [] });
            groups.get("station")!.items.push(idx);
          } else if (t.kind === "utility") {
            if (!groups.has("utility")) groups.set("utility", { title: "Công ty", color: "#3b82f6", total: 2, items: [] });
            groups.get("utility")!.items.push(idx);
          }
        }
        return (
          <div className="tp-sheet-bg" role="presentation" onClick={() => setAssetsOpen(false)}>
            <div className="tp-modal" role="dialog" aria-label="Tài sản của bạn" onClick={(e) => e.stopPropagation()}>
              <button type="button" className="tp-close-x" aria-label="Đóng" onClick={() => setAssetsOpen(false)}>✕</button>
              <h2>🏗️ Tài sản của Bạn</h2>
              <p className="tp-sub">Xây nhà · bán nhà · thế chấp · chuộc đất</p>
              <p className="tp-cash-line">💵 <b>{me.cash.toLocaleString("vi-VN")}</b> tiền mặt</p>
              {groups.size === 0 ? (
                <p className="tp-empty">Bạn chưa sở hữu ô đất nào.</p>
              ) : (
                <div className="tp-asset-list">
                  {[...groups.values()].map((grp) => (
                    <div key={grp.title} className="tp-asset-grp">
                      <h5><i style={{ background: grp.color }} /> {grp.title} ({grp.items.length}/{grp.total})</h5>
                      {grp.items.map((idx) => {
                        const t = v.board[idx]!;
                        const st = v.tiles[idx]!;
                        const price = "price" in t ? t.price : 0;
                        const mortGain = Math.floor(price * 0.5);
                        const unmortCost = Math.ceil(mortGain * 1.1);
                        const canBuildHere = canManage && ph.t !== "debt" && t.kind === "street" && !buildBlockReason(idx);
                        return (
                          <div key={idx} className="tp-asset-row">
                            <button type="button" className="tp-asset-nm" onClick={() => { setAssetsOpen(false); setSel(idx); }}>
                              <b>{label(t)}</b>
                              <small>
                                {st.mortgaged ? " · Đang thế chấp"
                                  : st.houses === 5 ? (v.rules.landmark ? " · 🏛️ Landmark" : " · 🏨 Khách sạn")
                                  : st.houses > 0 ? ` · 🏠×${st.houses}`
                                  : ` · ${price}`}
                              </small>
                            </button>
                            <div className="tp-asset-btns">
                              {canBuildHere && t.kind === "street" && (
                                <button type="button" className="tp-btn green sm" onClick={() => (v.rules.buildOnLanding ? (setAssetsOpen(false), setBuildModal(idx)) : act({ type: "build", tile: idx }))}>
                                  🏗️ Xây −{t.house}
                                </button>
                              )}
                              {canManage && st.houses > 0 && t.kind === "street" && (
                                <button type="button" className="tp-btn gold sm" onClick={() => act({ type: "sell", tile: idx })}>
                                  🔨 Bán nhà +{Math.floor(t.house / 2)}
                                </button>
                              )}
                              {canManage && st.houses === 0 && !st.mortgaged && (
                                <button type="button" className="tp-btn ghost sm" onClick={() => act({ type: "mortgage", tile: idx })}>
                                  🏛️ Thế chấp +{mortGain}
                                </button>
                              )}
                              {canManage && st.mortgaged && ph.t !== "debt" && (
                                <button type="button" className="tp-btn blue sm" disabled={me.cash < unmortCost} onClick={() => act({ type: "unmortgage", tile: idx })}>
                                  🔓 Chuộc −{unmortCost}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              )}
              <p className="tp-law-note">
                {v.rules.buildOnLanding
                  ? "Luật Nhanh kiểu Việt: chỉ xây được ở ô vừa dừng trong lượt (không cần đủ bộ). Đủ 4 nhà lần dừng sau lên Landmark. Bán nhà hoàn nửa giá; thế chấp nhận nửa giá, chuộc +10%."
                  : "Luật Cổ điển: gom đủ bộ màu mới được xây nhà và phải xây đều từng cấp. Bán nhà hoàn nửa giá; thế chấp nhận nửa giá, chuộc +10%. Chỉ thao tác trong lượt của mình."}
              </p>
            </div>
          </div>
        );
      })()}

      {/* Modal Xây mấy nhà? giống ảnh 2 BGVN (dùng cho chế độ Nhanh kiểu Việt) */}
      {buildModal !== null && me && (() => {
        const t = v.board[buildModal];
        const st = v.tiles[buildModal];
        if (!t || !st || t.kind !== "street") return null;
        const curLabel = st.houses === 0 ? "đất trống" : `${st.houses} nhà`;
        return (
          <div className="tp-sheet-bg" role="presentation" onClick={() => setBuildModal(null)}>
            <div className="tp-modal" role="dialog" aria-label={`Xây nhà ở ${t.name}`} onClick={(e) => e.stopPropagation()}>
              <button type="button" className="tp-close-x" aria-label="Đóng" onClick={() => setBuildModal(null)}>✕</button>
              <h2>🏗️ Xây mấy nhà?</h2>
              <div className="tp-ask-card">
                <div className="tp-ask-hd" style={{ background: GROUP[t.group] ?? "#24314d" }}>
                  <small>Bạn vừa dừng ở đất của mình</small>
                  <b>{t.name}</b>
                </div>
                <div className="tp-ask-info">
                  Đang có: <b>{curLabel}</b> · mỗi nhà <b>{t.house}</b> · bạn có <b>{me.cash.toLocaleString("vi-VN")}</b>
                </div>
              </div>
              {st.houses < 4 ? (
                <div className="tp-ask-grid">
                  {Array.from({ length: 4 - st.houses }, (_, k) => {
                    const cnt = k + 1;
                    const cost = t.house * cnt;
                    const nextRent = t.rent[st.houses + cnt];
                    return (
                      <button
                        key={cnt}
                        type="button"
                        className="tp-btn green"
                        disabled={me.cash < cost}
                        onClick={() => { act({ type: "build", tile: buildModal, count: cnt }); setBuildModal(null); }}
                      >
                        <span>🏠 {cnt} nhà</span>
                        <small>−{cost} · thuê {nextRent}</small>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <button
                  type="button"
                  className="tp-btn gold"
                  style={{ width: "100%", marginTop: 12 }}
                  disabled={me.cash < t.house}
                  onClick={() => { act({ type: "build", tile: buildModal }); setBuildModal(null); }}
                >
                  🏛️ Lên {v.rules.landmark ? "Landmark" : "Khách sạn"} (−{t.house} · thuê {t.rent[5]})
                </button>
              )}
              <p className="tp-law-note">
                Luật Nhanh kiểu Việt: chỉ xây được ở ô vừa dừng. Có sẵn 4 nhà thì lần dừng sau mới lên được 🏛️ Landmark.
              </p>
              <button type="button" className="tp-btn ghost" style={{ width: "100%", marginTop: 8 }} onClick={() => setBuildModal(null)}>
                Thôi, để sau
              </button>
            </div>
          </div>
        );
      })()}

      {sel !== null && selTile && selState && (
        // Sổ Đỏ kiểu BGVN .deed: bo tròn 18px, header màu nhóm đất, bảng thuê tô vàng mức hiện tại
        <div className="tp-sheet-bg" role="presentation" onClick={() => setSel(null)}>
          <div className="tp-sheet" role="dialog" aria-label={`Sổ đỏ ${label(selTile)}`} onClick={(e) => e.stopPropagation()}>
            <div className="tp-deed">
              <header style={{ background: selTile.kind === "street" ? GROUP[selTile.group] : "#24314d" }}>
                <small>{selTile.kind === "street" && selTile.area ? `SỔ ĐỎ · ${selTile.area.toUpperCase()}` : "SỔ ĐỎ"}</small>
                <b>{label(selTile)}</b>
                <button type="button" aria-label="Đóng" onClick={() => setSel(null)}>✕</button>
              </header>
              {selTile.kind === "street" && (
                <table>
                  <tbody>
                    {selTile.rent.map((r, k) => (
                      <tr key={k} className={selState.owner !== null && selState.houses === k ? "on" : ""}>
                        <td>{k === 5 ? (v.rules.landmark ? "Landmark" : "Khách sạn") : RENT_LV[k]}</td>
                        <td>{r}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <div className="tp-deed-own">
                {"price" in selTile && <span>Giá <b>{selTile.price}</b>{selTile.kind === "street" && ` · mỗi nhà ${selTile.house}`}</span>}
                <span>
                  {selState.owner !== null
                    ? <>Chủ: <b style={{ color: TOKEN[selState.owner] }}>{name(selState.owner)}</b>{selState.mortgaged && " (đang thế chấp)"}</>
                    : "price" in selTile ? "Chưa có chủ" : null}
                </span>
              </div>
            </div>
            {travelPick && (
              <button className="tp-btn blue" style={{ width: "100%", marginTop: 10 }} type="button" onClick={() => { act({ type: "travel", to: sel }); setSel(null); }}>✈️ Bay tới đây</button>
            )}
            {iOwnSel && canManage && (
              <div className="tp-sheet-acts">
                {selTile.kind === "street" && ph.t !== "debt" && selState.houses < 5 && (() => {
                  const why = buildBlockReason(sel);
                  if (why) return <p className="tp-law-note">ℹ️ Chưa thể xây: <b>{why}</b></p>;
                  return v.rules.buildOnLanding && selState.houses < 4 ? (
                    <button className="tp-btn green" type="button" onClick={() => { setSel(null); setBuildModal(sel); }}>
                      🏗️ Chọn số nhà muốn xây
                    </button>
                  ) : (
                    <button className="tp-btn green" type="button" onClick={() => act({ type: "build", tile: sel })}>
                      {selState.houses === 4 ? (v.rules.landmark ? "🏛️ Lên Landmark" : "🏨 Lên khách sạn") : "🏗️ Xây nhà"} (−{selTile.house} · thuê {selTile.rent[selState.houses + 1]})
                    </button>
                  );
                })()}
                <div className="tp-btns">
                  {selState.houses > 0 && <button className="tp-btn gold sm" type="button" onClick={() => act({ type: "sell", tile: sel })}>Bán nhà</button>}
                  {!selState.mortgaged && <button className="tp-btn ghost sm" type="button" onClick={() => act({ type: "mortgage", tile: sel })}>Thế chấp</button>}
                  {selState.mortgaged && ph.t !== "debt" && (
                    <button className="tp-btn blue sm" type="button" onClick={() => act({ type: "unmortgage", tile: sel })}>Chuộc</button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
