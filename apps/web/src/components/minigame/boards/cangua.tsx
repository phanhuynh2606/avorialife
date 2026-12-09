"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { onSfxMuted, setSfxMuted, sfx, sfxMuted } from "../../../lib/minigame-sfx";
import { Dice3D } from "../Dice3D";
import { fx, usePrev } from "../fx";
import CaNgua2D from "./cangua2d";
import type { BoardProps } from "./types";
import { GameSelect } from "../../GameSelect";

interface Move { horse: number; to: number; portal?: boolean; kick?: { seat: number; horse: number } }
interface CaNguaBoardView {
  colors: number[];
  horses: number[][];
  turn: number;
  phase: "roll" | "move";
  dice: number[];
  used: number[];
  finished: number[];
  last: string;
  rules: { fun: boolean; dice: number; homeRule: string };
  moves: Move[];
  result: { winners: number[] } | null;
}

const COLOR = [
  { name: "Đỏ", hex: "#d9453b" },
  { name: "Xanh dương", hex: "#3a6fd8" },
  { name: "Xanh lá", hex: "#3c9a46" },
  { name: "Vàng", hex: "#e0b020" },
];
const HOME_RULE: Record<string, string> = { vn: "dừng đúng cửa", thru: "đếm thẳng vào", count: "đếm cả trong chuồng" };

// Bàn 3D tải sau (three.js nặng), chỉ khi người chơi bật 3D
const CaNgua3D = dynamic(() => import("./cangua3d"), {
  ssr: false,
  loading: () => <div className="cn3d-canvas cn3d-loading">Đang dựng bàn 3D…</div>,
});
type Mode = "2d" | "3d";
type Quality = "low" | "med" | "high";
type CamMode = "tilt" | "top" | "follow";
const CAMS: { v: CamMode; label: string; title: string }[] = [
  { v: "tilt", label: "Nghiêng", title: "Nghiêng" },
  { v: "top", label: "Trên cao", title: "Từ trên" },
  { v: "follow", label: "Theo dõi", title: "Theo dõi" },
];
export const store = {
  get<T extends string>(k: string, d: T): T {
    try {
      return (localStorage.getItem(k) as T | null) ?? d;
    } catch {
      return d;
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
// Máy cảm ứng mặc định mức vừa cho đỡ nóng máy; máy bàn mức cao
const defaultQuality = (): Quality => (matchMedia("(pointer: coarse)").matches ? "med" : "high");

/** Nút tròn giữ lấy lực: giữ ≥180ms hiện vòng lực rồi thả để đổ; chạm nhanh vẫn đổ ngay. Lực chỉ để cảm giác, kết quả do server. */
export function RollFab({ onRoll }: { onRoll: () => void }) {
  const [power, setPower] = useState(0);
  const [fired, setFired] = useState(0);
  const t0 = useRef(0);
  const raf = useRef(0);
  const fire = () => {
    onRoll();
    setFired((n) => n + 1);
  };
  const stop = (go: boolean) => {
    cancelAnimationFrame(raf.current);
    if (go && t0.current) fire();
    t0.current = 0;
    setPower(0);
  };
  const down = () => {
    t0.current = performance.now();
    const tick = () => {
      const held = performance.now() - t0.current;
      if (held >= 180) setPower(Math.min(1, (held - 180) / 900));
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  };
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  const full = power >= 1;
  return (
    <button
      id="rollfab"
      type="button"
      className={`cn-rollfab${power > 0 ? " charging" : ""}${full ? " full" : ""}`}
      style={{ ["--p" as string]: power }}
      aria-label="Đổ xúc xắc (giữ để lấy lực)"
      onPointerDown={down}
      onPointerUp={() => stop(true)}
      onPointerLeave={() => stop(false)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          fire();
        }
      }}
    >
      <span className="rf-ring" aria-hidden />
      <span className="rf-coin" aria-hidden>
        <span className="rf-shine" />
        {/* Viên xúc xắc vẽ nghiêng 3 mặt; key đổi mỗi lần đổ để chạy lại hoạt ảnh bật lên */}
        <svg className="rf-die" key={fired} viewBox="0 0 64 64">
          <path d="M32 6 56 19 32 32 8 19Z" fill="#fffdf6" />
          <path d="M8 19 32 32 32 59 8 46Z" fill="#eadfc6" />
          <path d="M56 19 32 32 32 59 56 46Z" fill="#d9caa6" />
          <path d="M32 6 56 19 56 46 32 59 8 46 8 19Z" fill="none" stroke="#7a5418" strokeWidth="2.2" strokeLinejoin="round" />
          <ellipse cx="32" cy="19" rx="5" ry="2.9" fill="#d7322e" />
          <g fill="#2a2016">
            <ellipse cx="15" cy="28" rx="2.6" ry="3.2" />
            <ellipse cx="25" cy="45" rx="2.6" ry="3.2" />
            <ellipse cx="39" cy="29" rx="2.6" ry="3.2" />
            <ellipse cx="49" cy="25" rx="2.6" ry="3.2" />
            <ellipse cx="39" cy="49" rx="2.6" ry="3.2" />
            <ellipse cx="49" cy="44" rx="2.6" ry="3.2" />
          </g>
        </svg>
      </span>
      <small className="rf-label">{full ? "THẢ!" : power > 0 ? "THẢ ĐỂ ĐỔ" : "GIỮ ĐỂ ĐỔ"}</small>
    </button>
  );
}

export function hasWebGL() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") ?? c.getContext("webgl"));
  } catch {
    return false;
  }
}

const place = (p: number) => (p < 0 ? "chuồng" : p <= 55 ? `ô ${p}` : `bậc ${p - 55}`);

export default function CaNguaBoard({ view, mySeat, seats, canAct, act }: BoardProps<CaNguaBoardView>) {
  const name = (s: number) => seats[s]?.name ?? `Ghế ${s + 1}`;
  const myTurn = canAct && view.turn === mySeat && !view.result;
  const prev = usePrev(view);
  const rolls = useRef(0);
  if (prev && prev.dice.join() !== view.dice.join() && view.dice.length) rolls.current++;
  const [mode, setMode] = useState<Mode>("2d");
  const [canGL, setCanGL] = useState(true);
  const [quality, setQuality] = useState<Quality>("med");
  const [cam, setCam] = useState<CamMode>("tilt");
  const [muted, setMuted] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  const [selHorse, setSelHorse] = useState<number | null>(null);
  // Đọc lựa chọn đã lưu sau khi mount để HTML server/client không lệch nhau
  useEffect(() => {
    // Có WebGL thì mặc định 3D; không có thì khoá ở 2D (bản dự phòng cùng bố cục)
    const gl = hasWebGL();
    setCanGL(gl);
    setMode(gl ? store.get<Mode>("avoria.cn.mode", "3d") : "2d");
    setQuality(store.get<Quality>("avoria.cn.q", defaultQuality()));
    setCam(store.get<CamMode>("avoria.cn.cam", "tilt"));
    setMuted(sfxMuted());
    sfx.preload();
    return onSfxMuted(setMuted);
  }, []);
  const rollNo = rolls.current;
  useEffect(() => {
    if (rollNo) sfx.dice();
  }, [rollNo]);
  // Lượt hoặc danh sách nước đổi thì bỏ ngựa đang chọn
  useEffect(() => {
    setSelHorse(null);
    setHover(null);
  }, [view.phase, view.turn, view.moves.length]);
  const pickMove = (i: number) => {
    sfx.click();
    act({ type: "move", i });
  };

  // Ngựa đang chạy trên đường mà về chuồng (-1) là bị đá: banner + rung bàn
  useEffect(() => {
    if (!prev) return;
    view.horses.forEach((hs, seat) =>
      hs.forEach((p, h) => {
        if (p < 0 && (prev.horses[seat]?.[h] ?? -1) >= 0) {
          fx.banner(seat === mySeat ? "Bị đá về chuồng!" : "Đá bay về chuồng!", seat === mySeat ? "red" : "gold");
          fx.shake();
        }
        if (p > 55 && (prev.horses[seat]?.[h] ?? -1) <= 55 && seat === mySeat) fx.banner("Lên chuồng!");
      }),
    );
    if (view.result && !prev.result) fx.banner(`${name(view.result.winners[0]!)} về đích!`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);
  const status = view.result
    ? `${name(view.result.winners[0]!)} thắng`
    : myTurn
      ? view.phase === "roll" ? "Tới lượt bạn: đổ xúc xắc" : "Chọn ngựa để đi"
      : `Lượt của ${name(view.turn)}`;
  // Màu nút: đỏ đá địch, vàng xuất chuồng, xanh lên đích
  const kind = (m: Move) => {
    const from = view.horses[mySeat!]![m.horse]!;
    return m.kick ? "kick" : from < 0 ? "exit" : m.to > 55 ? "home" : "";
  };

  return (
    <section aria-label="Bàn Cờ Cá Ngựa" className="cn-wrap">
      <div className="cn-strip">
        {view.horses.map((hs, seat) => {
          const c = COLOR[view.colors[seat]!]!;
          return (
            <div key={seat} className={`cn-pcard${view.turn === seat && !view.result ? " turn" : ""}`} style={{ ["--c" as string]: c.hex }}>
              <b>
                {name(seat)}
                {seat === mySeat && " (bạn)"}
                {view.finished.includes(seat) && " · Về đích"}
              </b>
              {/* 4 chấm tiến độ: rỗng = chuồng, nửa = đang chạy, đầy = lên đích */}
              <span className="cn-dots" aria-label={`${hs.filter((p) => p < 0).length} trong chuồng, ${hs.filter((p) => p > 55).length} lên đích`}>
                {hs.map((p, h) => (
                  <i key={h} className={p < 0 ? "" : p > 55 ? "home" : "run"} />
                ))}
              </span>
            </div>
          );
        })}
      </div>
      <div className="cn-tools">
        <p role="status">{status}</p>
        <span>
          <button
            type="button"
            className="cn-tool"
            disabled={!canGL}
            title={canGL ? undefined : "Máy không hỗ trợ 3D (WebGL)"}
            onClick={() => {
              const m = mode === "3d" ? "2d" : "3d";
              setMode(m);
              store.set("avoria.cn.mode", m);
            }}
          >
            {mode === "3d" ? "2D" : "3D"}
          </button>
          {mode === "3d" &&
            CAMS.map((c) => (
              <button key={c.v} type="button" className="cn-tool" title={c.title} aria-label={`Camera ${c.title}`} aria-pressed={cam === c.v}
                onClick={() => { setCam(c.v); store.set("avoria.cn.cam", c.v); }}>
                {c.label}
              </button>
            ))}
          {mode === "3d" && (
            <GameSelect
              label="Chất lượng 3D"
              className="cn-tool"
              value={quality}
              onValueChange={(q) => {
                setQuality(q);
                store.set("avoria.cn.q", q);
              }}
              options={[
                { value: "low", label: "Nhẹ" },
                { value: "med", label: "Vừa" },
                { value: "high", label: "Đẹp" },
              ]}
            />
          )}
          <button type="button" className="cn-tool" aria-label={muted ? "Bật âm" : "Tắt âm"} onClick={() => setSfxMuted(!muted)}>
            {muted ? "Bật tiếng" : "Tắt tiếng"}
          </button>
        </span>
      </div>
      <p className="cn-rules">
        {view.rules.dice} xúc xắc · vào chuồng {HOME_RULE[view.rules.homeRule]}
        {view.rules.fun && " · ô an toàn (đứng chung, không bị đá) · cổng vụt +14"}
      </p>
      <div className="cn-stage">
      {mode === "3d" ? (
        <CaNgua3D
          view={view}
          mySeat={mySeat}
          myTurn={myTurn}
          hover={hover}
          selHorse={selHorse}
          quality={quality}
          cam={cam}
          onPickMove={pickMove}
          onPickHorse={setSelHorse}
        />
      ) : (
        <CaNgua2D view={view} mySeat={mySeat} myTurn={myTurn} hover={hover} selHorse={selHorse} onPickMove={pickMove} onPickHorse={setSelHorse} />
      )}
      </div>
      {view.dice.length > 0 && (
        <div className="cn-diceov" key={rollNo} aria-live="polite">
          <Dice3D values={view.dice} rollKey={String(rollNo)} />
        </div>
      )}
      {view.last && <p>{view.last}</p>}
      {!myTurn && <div className="cn-actslot" />}
      {myTurn &&
        (view.phase === "roll" ? (
          <div className="mg-actions">
            <RollFab onRoll={() => act({ type: "roll" })} />
          </div>
        ) : (
          <div className={`mg-actions cn-btns${view.moves.length >= 4 ? " many" : ""}`}>
            {view.moves.map((m, i) => {
              const from = view.horses[mySeat!]![m.horse]!;
              if (selHorse !== null && m.horse !== selHorse) return null;
              return (
                <button
                  key={i}
                  className={`gpn-btn sm ${kind(m)}`}
                  type="button"
                  onClick={() => pickMove(i)}
                  onPointerEnter={() => setHover(i)}
                  onPointerLeave={() => setHover(null)}
                  onFocus={() => setHover(i)}
                  onBlur={() => setHover(null)}
                >
                  Ngựa {m.horse + 1}: {from < 0 ? "xuất quân" : m.portal ? `${place(from)} → vụt cổng tới ${place(m.to)}` : `${place(from)} → ${place(m.to)}`}
                  {m.kick && ` · đá ${name(m.kick.seat)}`}
                </button>
              );
            })}
            {selHorse !== null && (
              <button type="button" className="gpn-btn sm" onClick={() => setSelHorse(null)}>
                ↩ Mọi ngựa
              </button>
            )}
          </div>
        ))}
    </section>
  );
}
