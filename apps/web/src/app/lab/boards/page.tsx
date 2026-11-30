"use client";

// Chơi thử bàn minigame offline bằng luật thật trong domain: không cần API/realtime/đăng nhập.
// Ghế 0 là mình, các ghế khác bot tự đi. Chỉ để soát giao diện bàn (F4), không có Xu.
import { useEffect, useMemo, useState } from "react";
import { MINIGAMES, seededRng } from "@avoria/domain";
import { MINIGAME_CONFIG, MINIGAME_CODES, resolveTableRules, type MinigameCode } from "@avoria/game-config";
import { BOARDS } from "../../../components/minigame/boards";
import { WinBurst } from "../../../components/minigame/WinBurst";
import { MinigameFxLayer } from "../../../components/minigame/fx";

export default function BoardsLab() {
  const [code, setCode] = useState<MinigameCode>("baucua");
  const [seats, setSeats] = useState(2);
  const [preset, setPreset] = useState<string>("");
  const [seed, setSeed] = useState(1);
  const cfg = MINIGAME_CONFIG.games[code];
  const def = MINIGAMES[code];
  const rng = useMemo(() => seededRng(seed), [seed]);
  // State gắn kèm mã game: lần render ngay sau khi đổi game không đưa state cũ vào luật mới
  const [box, setBox] = useState<{ code: MinigameCode; s: unknown } | null>(null);
  const state = box?.code === code ? box.s : null;
  const setState = (s: unknown) => setBox({ code, s });
  const [err, setErr] = useState("");
  const [deadline, setDeadline] = useState<number | null>(null);

  // ?g=<mã game> để mở thẳng một bàn (chụp màn hình, gửi link)
  useEffect(() => {
    const g = new URLSearchParams(location.search).get("g");
    if (g && (MINIGAME_CODES as readonly string[]).includes(g)) setCode(g as MinigameCode);
  }, []);

  // Đổi game/ghế/preset/seed thì mở ván mới
  useEffect(() => {
    if (!def) return setBox(null);
    const n = Math.min(Math.max(seats, cfg.players[0]), cfg.players[1]);
    const { opts } = resolveTableRules(cfg, "free_chips", preset || undefined);
    setBox({ code, s: def.create(n, def.parseOpts(opts), rng) });
    setErr("");
  }, [code, seats, preset, seed, def, cfg, rng]);

  // Giả lập đồng hồ đếm ngược như server thật (hết giờ thì chạy timeoutAction của game)
  const myTurn = !!def && state !== null && !def.result(state) && def.actors(state).includes(0);
  useEffect(() => {
    if (!myTurn || !def || state === null) return setDeadline(null);
    const ms = cfg.turnSec * 1000;
    setDeadline(Date.now() + ms);
    const t = setTimeout(() => {
      const a = def.timeoutAction?.(def.view(state, 0), 0);
      if (!a) return;
      const r = def.apply(state, 0, a, rng);
      if (r.ok) setBox({ code, s: r.state });
    }, ms);
    return () => clearTimeout(t);
  }, [myTurn, state, def, cfg.turnSec, rng, code]);

  // Bot đi khi tới lượt ghế khác 0 (game bài chờ chia bài xong rồi mới đánh, và đi chậm rãi hơn)
  const [freshGame, setFreshGame] = useState(true);
  useEffect(() => {
    setFreshGame(true);
  }, [code, seats, preset, seed]);
  useEffect(() => {
    if (!def || state === null || def.result(state)) return;
    const bots = def.actors(state).filter((s) => s !== 0);
    if (!bots.length) return;
    const isCard = code === "tienlen" || code === "sam" || code === "tala";
    const delay = code === "typhu" ? 1800 : isCard ? (freshGame ? 2400 : 1100) : 650;
    const t = setTimeout(() => {
      let s = state;
      for (const b of bots) {
        const r = def.apply(s, b, def.bot(def.view(s, b), b, 2, rng), rng);
        if (r.ok) s = r.state;
      }
      setFreshGame(false);
      setBox({ code, s });
    }, delay);
    return () => clearTimeout(t);
  }, [state, def, rng, code, freshGame]);

  const Board = BOARDS[code];
  const seatList = Array.from({ length: seats }, (_, i) => ({ kind: i ? ("bot" as const) : ("human" as const), name: i ? `Bot ${i}` : "Tôi" }));

  const wide = code === "typhu";
  return (
    <main style={{ padding: wide ? "8px 12px" : 16, maxWidth: wide ? "100%" : 900, margin: "0 auto", background: wide ? "#c9ecff" : "#f6ecd6", height: wide ? "100dvh" : undefined, minHeight: "100dvh", display: wide ? "flex" : undefined, flexDirection: wide ? "column" : undefined, color: "#1f1a12" }}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14, flexShrink: 0 }}>
        <select value={code} onChange={(e) => { setCode(e.target.value as MinigameCode); setPreset(""); }}>
          {MINIGAME_CODES.map((c) => <option key={c} value={c}>{MINIGAME_CONFIG.games[c].name}</option>)}
        </select>
        <select value={seats} onChange={(e) => setSeats(Number(e.target.value))}>
          {Array.from({ length: cfg.players[1] - cfg.players[0] + 1 }, (_, i) => cfg.players[0] + i).map((k) => <option key={k} value={k}>{k} ghế</option>)}
        </select>
        <select value={preset} onChange={(e) => setPreset(e.target.value)}>
          <option value="">Preset mặc định</option>
          {Object.entries(cfg.presets).map(([k, p]) => <option key={k} value={k}>{p.name}</option>)}
        </select>
        <button type="button" onClick={() => setSeed((s) => s + 1)}>Ván mới</button>
        {err && <span style={{ color: "#b3261e" }}>{err}</span>}
      </div>
      {def && state !== null && def.result(state)?.winners.includes(0) && <WinBurst />}
      {Board && def && state !== null ? (
        <div
          data-mg-board
          className={def.actors(state).includes(0) ? "my-turn" : undefined}
          style={wide ? { flex: 1, minHeight: 0, display: "flex", flexDirection: "column" } : undefined}
        >
        <Board
          view={def.view(state, 0)}
          tableId={`lab-${seed}`}
          hints
          mySeat={0}
          seats={seatList}
          canAct={def.actors(state).includes(0)}
          deadline={deadline}
          act={(a) => {
            const r = def.apply(state, 0, a, rng);
            if (r.ok) { setState(r.state); setErr(""); } else setErr(r.reason);
          }}
        />
        <MinigameFxLayer />
        </div>
      ) : <p>Game chưa có luật/bàn.</p>}
    </main>
  );
}
