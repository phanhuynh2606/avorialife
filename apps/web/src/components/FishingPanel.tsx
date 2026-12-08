"use client";

import { useEffect, useRef, useState } from "react";
import {
  ApiRoutes,
  FISHING_MAX_SWITCHES,
  FISHING_RESULT as RESULT,
  type FishingCastResponse,
  type FishingHookResponse,
  type FishingLogResponse,
  type FishingReelResponse,
} from "@avoria/contracts";
import { FISHING_CONFIG as F, FISHING_FIGHT, simulateFishingFight } from "@avoria/game-config";
import { playSound } from "@avoria/game-client/audio";
import { api, idempotentApi, ApiError } from "../lib/api";
import styles from "./FishingPanel.module.css";

const PHASE = { IDLE: "idle", WAITING: "waiting", BITE: "bite", FIGHT: "fight", BUSY: "busy" } as const;
type Phase = (typeof PHASE)[keyof typeof PHASE];
type Catch = Extract<FishingReelResponse, { result: typeof RESULT.CATCH }>;
const CITY = ApiRoutes.CITY;
const weight = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 });

export function FishingPanel({ onToast, onChanged }: { onToast: (s: string) => void; onChanged: () => Promise<void> }) {
  const [phase, setPhase] = useState<Phase>(PHASE.IDLE);
  const [bait, setBait] = useState<number | null>(null);
  const [lastCatch, setLastCatch] = useState<Catch | null>(null);
  const [logOpen, setLogOpen] = useState(false);
  const [log, setLog] = useState<FishingLogResponse | null>(null);
  const [logError, setLogError] = useState(false);
  const cast = useRef<FishingCastResponse | null>(null);
  const startedAt = useRef(0);
  const switches = useRef<number[]>([]);
  const input = useRef<string | number | null>(null);
  const tension = useRef<HTMLProgressElement>(null);
  const progress = useRef<HTMLProgressElement>(null);
  const tensionRow = useRef<HTMLDivElement>(null);
  const hookButton = useRef<HTMLButtonElement>(null);
  const pullButton = useRef<HTMLButtonElement>(null);
  const callbacks = useRef({ onChanged, onToast });

  useEffect(() => {
    callbacks.current = { onChanged, onToast };
  }, [onChanged, onToast]);

  useEffect(() => {
    if (!logOpen) return;
    let active = true;
    void api<FishingLogResponse>(`${CITY.BASE}/${CITY.FISHING_LOG}`).then(
      (rows) => { if (active) { setLog(rows); setLogError(false); } },
      () => { if (active) setLogError(true); },
    );
    return () => { active = false; };
  }, [logOpen, lastCatch]);

  useEffect(() => {
    if (phase !== PHASE.WAITING || !cast.current) return;
    const timer = window.setTimeout(() => {
      setPhase(PHASE.BITE);
      playSound("fish_bite");
    }, cast.current.biteInMs);
    return () => clearTimeout(timer);
  }, [phase]);

  useEffect(() => {
    if (phase !== PHASE.BITE || !cast.current) return;
    hookButton.current?.focus({ preventScroll: true });
    const timer = window.setTimeout(() => {
      cast.current = null;
      setPhase(PHASE.IDLE);
      callbacks.current.onToast("Cá sổng mất rồi…");
    }, cast.current.reelWindowMs);
    return () => clearTimeout(timer);
  }, [phase]);

  useEffect(() => {
    if (phase !== PHASE.FIGHT || !cast.current) return;
    const { castId } = cast.current;
    pullButton.current?.focus({ preventScroll: true });
    let frame: number;
    const draw = () => {
      const elapsedMs = Math.min(F.fight.durationMs, Math.round(performance.now() - startedAt.current));
      const state = simulateFishingFight(elapsedMs, switches.current);
      if (tension.current) tension.current.value = state.tension;
      if (progress.current) progress.current.value = state.progress;
      const danger = String(state.tension >= F.fight.redTension);
      if (tensionRow.current && tensionRow.current.dataset.danger !== danger) tensionRow.current.dataset.danger = danger;
      if (state.status === FISHING_FIGHT.ACTIVE) {
        frame = requestAnimationFrame(draw);
        return;
      }

      cast.current = null;
      input.current = null;
      setPhase(PHASE.BUSY);
      void api<FishingReelResponse>(`${CITY.BASE}/${CITY.FISHING_REEL}`, {
        method: "POST",
        body: JSON.stringify({ castId, elapsedMs, switchesMs: switches.current }),
      }).then(async (response) => {
        if (response.result === RESULT.CATCH) {
          setLastCatch(response);
          playSound("fish_catch");
          await callbacks.current.onChanged();
        } else {
          callbacks.current.onToast(response.result === RESULT.JUNK ? "Vớt được chiếc dép cũ…"
            : response.result === RESULT.SNAPPED ? "Dây đứt, cá sổng mất rồi!" : "Hết giờ, cá sổng mất rồi!");
        }
      }).catch((error: unknown) => {
        callbacks.current.onToast(error instanceof ApiError ? error.message : "Chưa nhận được kết quả câu");
      }).finally(() => setPhase(PHASE.IDLE));
    };
    // Phím đang giữ không được kẹt khi đổi cửa sổ.
    const release = () => changePull(null);
    window.addEventListener("blur", release);
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("blur", release);
    };
  }, [phase]);

  function changePull(next: string | number | null) {
    if ((input.current === null) === (next === null)) return;
    const elapsed = Math.round(performance.now() - startedAt.current);
    const points = switches.current;
    if (elapsed >= F.fight.durationMs || (next !== null && points.length >= FISHING_MAX_SWITCHES - 1)) return;
    if (points.at(-1) === elapsed) points.pop();
    else points.push(elapsed);
    input.current = next;
    if (pullButton.current) pullButton.current.dataset.held = String(next !== null);
  }

  async function buyBait() {
    setPhase(PHASE.BUSY);
    try {
      const response = await idempotentApi<{ bait: number }>(`${CITY.BASE}/${CITY.FISHING_BAIT}`, { method: "POST" });
      setBait(response.bait);
      await onChanged();
    } catch (error) {
      onToast(error instanceof ApiError ? error.message : "Chưa mua được mồi");
    } finally {
      setPhase(PHASE.IDLE);
    }
  }

  async function doCast() {
    setPhase(PHASE.BUSY);
    try {
      const response = await api<FishingCastResponse>(`${CITY.BASE}/${CITY.FISHING_CAST}`, { method: "POST" });
      cast.current = response;
      setBait(response.bait);
      playSound("fish_cast");
      setPhase(PHASE.WAITING);
    } catch (error) {
      onToast(error instanceof ApiError ? error.message : "Chưa quăng câu được");
      setPhase(PHASE.IDLE);
    }
  }

  async function hook() {
    if (!cast.current) return;
    setPhase(PHASE.BUSY);
    try {
      const response = await api<FishingHookResponse>(`${CITY.BASE}/${CITY.FISHING_HOOK}`, {
        method: "POST",
        body: JSON.stringify({ castId: cast.current.castId }),
      });
      if (response.result === RESULT.HOOKED) {
        startedAt.current = performance.now();
        switches.current = [];
        input.current = null;
        playSound("fish_reel");
        setPhase(PHASE.FIGHT);
        return;
      }
      onToast(response.result === RESULT.EARLY ? "Giật cần sớm quá!" : "Chậm tay rồi, cá sổng mất…");
    } catch (error) {
      onToast(error instanceof ApiError ? error.message : "Chưa giật cần được");
    }
    cast.current = null;
    setPhase(PHASE.IDLE);
  }

  return (
    <div className="gpn-qlist">
      <p>Mỗi lần quăng tốn {F.energyCost} Thể lực và 1 mồi. Cá thường mở từ cấp {F.unlockLevel}, cá hiếm xuất hiện theo giờ từ cấp {F.rareUnlockLevel}.{bait != null && ` Mồi còn ${bait}.`}</p>
      {phase === PHASE.WAITING ? (
        <p role="status" className="gpn-hint">Đang chờ cá cắn câu…</p>
      ) : phase === PHASE.BITE ? (
        <button type="button" ref={hookButton} className="gpn-btn" onClick={() => void hook()}>Phao giật! Giật cần</button>
      ) : phase === PHASE.FIGHT ? (
        <div className={`gpn-section ${styles.fight}`}>
          <div ref={tensionRow} className={styles.tension}>
            <span>Dây câu</span>
            <span className={styles.warning} aria-hidden="true">Nhả dây!</span>
            <progress ref={tension} max={1} value={F.fight.initialTension} aria-label="Độ căng dây câu" />
          </div>
          <div>
            <span>Tiến độ kéo cá</span>
            <progress ref={progress} max={1} value={0} aria-label="Tiến độ kéo cá" />
          </div>
          <p className="gpn-hint">Giữ để kéo cá. Khi dây đỏ, nhả tay để dây chùng rồi kéo tiếp.</p>
          <button
            type="button"
            ref={pullButton}
            className={`gpn-btn ${styles.pull}`}
            onPointerDown={(event) => {
              if (event.button !== 0 || input.current !== null) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              changePull(event.pointerId);
            }}
            onLostPointerCapture={(event) => { if (input.current === event.pointerId) changePull(null); }}
            onPointerUp={(event) => { if (input.current === event.pointerId) changePull(null); }}
            onPointerCancel={(event) => { if (input.current === event.pointerId) changePull(null); }}
            onKeyDown={(event) => {
              if (event.key !== " " && event.key !== "Enter") return;
              event.preventDefault();
              event.stopPropagation();
              if (!event.repeat && input.current === null) changePull(event.key);
            }}
            onKeyUp={(event) => {
              if (event.key !== " " && event.key !== "Enter") return;
              event.preventDefault();
              event.stopPropagation();
              if (input.current === event.key) changePull(null);
            }}
            onBlur={() => { if (typeof input.current === "string") changePull(null); }}
            onContextMenu={(event) => event.preventDefault()}
          >
            Giữ để kéo
          </button>
        </div>
      ) : (
        <div className="gpn-row-wrap">
          <button type="button" className={bait === 0 ? "gpn-btn alt" : "gpn-btn"} disabled={phase === PHASE.BUSY || bait === 0} onClick={() => void doCast()}>Quăng câu</button>
          <button type="button" className={bait === 0 ? "gpn-btn" : "gpn-btn alt"} disabled={phase === PHASE.BUSY} onClick={() => void buyBait()}>
            Mua mồi ({`${F.bait.packSize} ${F.bait.name}, ${F.bait.packPriceXu} Xu`})
          </button>
        </div>
      )}
      {lastCatch && (
        <div className="gpn-fcard" role="status">
          <img src="/icons/food/prod_fish.webp" alt="" width={56} height={56} />
          <div className="gpn-finfo">
            <strong>{lastCatch.fish.name}</strong>
            <p>{weight.format(lastCatch.fish.weightKg)} kg · {lastCatch.fish.trophy} · +{lastCatch.xpGained} XP</p>
            {lastCatch.fish.rare && <span>Cá hiếm</span>}
          </div>
        </div>
      )}
      <button type="button" className="gpn-btn alt" aria-expanded={logOpen} onClick={() => { setLogError(false); setLogOpen(!logOpen); }}>
        {logOpen ? "Đóng Sổ Cá" : "Mở Sổ Cá"}
      </button>
      {logOpen && (
        <section className="gpn-section" aria-label="Sổ Cá">
          <h3>Sổ Cá</h3>
          {logError ? <p className="gpn-err" role="alert">Chưa tải được Sổ Cá. Hãy đóng và mở lại.</p>
            : log === null ? <p className="gpn-empty">Đang tải…</p>
            : log.length === 0 ? <p className="gpn-empty">Bạn chưa câu được loài cá nào.</p>
            : <ul className="gpn-list-clean">
              {log.map(({ code, name, bestWeightKg }) => (
                <li className="gpn-notif-card" key={code}>
                  <strong>{name}</strong>
                  <p>{bestWeightKg === null ? "Chưa có cân nặng ghi nhận" : `Lớn nhất ${weight.format(bestWeightKg)} kg`}</p>
                </li>
              ))}
            </ul>}
        </section>
      )}
    </div>
  );
}
