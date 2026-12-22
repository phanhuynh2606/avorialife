"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ApiRoutes,
  FISHING_MAX_SWITCHES,
  FISHING_RESULT as RESULT,
  type FishingCastResponse,
  type FishingHookResponse,
  type FishingLogResponse,
  type FishingReelResponse,
} from "@avoria/contracts";
import {
  FISHING_CONFIG as F,
  FISHING_FIGHT,
  simulateFishingFight,
} from "@avoria/game-config";
import { playSound, playSfx } from "@avoria/game-client/audio";
import { api, idempotentApi, ApiError } from "../lib/api";
import { loadPlayBag } from "../lib/play-inventory";
import {
  FISHING_MODELS,
  FISHING_PHASE as PHASE,
  type FishingView,
  type GameBridge,
} from "@avoria/game-client/bridge";
import { useEscape } from "../hooks/use-escape";
import { NpcShopPanel } from "./NpcShopPanel";
import { FishingCastButton } from "./FishingCastButton";
import { AlertDialog, Sheet } from "./ui";
import styles from "./FishingPanel.module.css";

type Phase = (typeof PHASE)[keyof typeof PHASE];
type Catch = Extract<FishingReelResponse, { result: typeof RESULT.CATCH }>;
const JUNK_MESSAGE = "Vớt được chiếc dép cũ…";
const CITY = ApiRoutes.CITY;
const weight = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 });

interface FishingPanelProps {
  bridge: GameBridge;
  poi: string;
  onClose: () => void;
  onServices?: () => void;
  onToast: (s: string) => void;
  onChanged: () => Promise<void>;
  /** Cấp và số dư cho thẻ ví của bảng bán cá Ông Năm; đổi ngay sau khi bán. */
  level: number | undefined;
  gold: string | null;
  gems: number;
  onBalancePatch?: (deltaGold: number, deltaGems?: number) => void;
}

export function FishingPanel({
  bridge,
  poi,
  onClose,
  onServices,
  onToast,
  onChanged,
  level,
  gold,
  gems,
  onBalancePatch,
}: FishingPanelProps) {
  const [phase, setPhase] = useState<Phase>(PHASE.IDLE);
  const [bait, setBait] = useState<number | null>(null);
  const [lastCatch, setLastCatch] = useState<Catch | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [selling, setSelling] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [log, setLog] = useState<FishingLogResponse | null>(null);
  const [logError, setLogError] = useState(false);
  const cast = useRef<FishingCastResponse | null>(null);
  const startedAt = useRef(0);
  const switches = useRef<number[]>([]);
  const input = useRef<string | number | null>(null);
  const tension = useRef<HTMLProgressElement>(null);
  const progress = useRef<HTMLProgressElement>(null);
  const [danger, setDanger] = useState(false);
  const [held, setHeld] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [message, setMessage] = useState("");
  const [windowMs, setWindowMs] = useState(0);
  const pullButton = useRef<HTMLButtonElement>(null);
  const view = useMemo<FishingView>(
    () => ({
      poi,
      phase: PHASE.IDLE,
      power: 0,
      progress: 0,
      tension: 0,
      caught: null,
    }),
    [poi],
  );
  useEffect(() => {
    view.caught = lastCatch?.fish ?? null;
  }, [view, lastCatch]);
  useEffect(() => {
    bridge.send({ type: "fishing", view });
    // Khi nút quăng được thay bằng trạng thái chờ, focus có thể rơi về body.
    const blockCityKeys = (event: KeyboardEvent) => {
      if (event.target === document.body && event.key !== "Escape")
        event.stopPropagation();
    };
    document.addEventListener("keydown", blockCityKeys);
    return () => {
      document.removeEventListener("keydown", blockCityKeys);
      bridge.send({ type: "fishing", view: null });
    };
  }, [bridge, view]);
  useEffect(() => {
    view.phase = phase;
    if (phase === PHASE.IDLE) view.power = 0;
  }, [phase, view]);
  const callbacks = useRef({ onChanged, onToast });

  useEffect(() => {
    callbacks.current = { onChanged, onToast };
  }, [onChanged, onToast]);

  useEffect(() => {
    let active = true;
    void loadPlayBag()
      .then((items) => {
        const count = items.reduce(
          (sum, item) =>
            item.code === F.bait.code ? sum + item.quantity : sum,
          0,
        );
        if (active) setBait((current) => current ?? count);
      })
      .catch(() => {
        /* Vẫn cho phép máy chủ kiểm tra mồi khi quăng. */
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!logOpen) return;
    let active = true;
    void api<FishingLogResponse>(`${CITY.BASE}/${CITY.FISHING_LOG}`).then(
      (rows) => {
        if (active) {
          setLog(rows);
          setLogError(false);
        }
      },
      () => {
        if (active) setLogError(true);
      },
    );
    return () => {
      active = false;
    };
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
    pullButton.current?.focus();
    const timer = window.setTimeout(() => {
      cast.current = null;
      setPhase(PHASE.IDLE);
      setMessage("Cá đã nhả mồi. Lần tới, giật ngay khi phao chìm nhé!");
    }, cast.current.reelWindowMs);
    return () => clearTimeout(timer);
  }, [phase]);

  useEffect(() => {
    if (phase !== PHASE.HOOKING && phase !== PHASE.FIGHT) return;
    const release = () => changePull(null);
    window.addEventListener("blur", release);
    return () => window.removeEventListener("blur", release);
  }, [phase]);

  useEffect(() => {
    if (phase !== PHASE.FIGHT || !cast.current) return;
    const { castId } = cast.current;
    pullButton.current?.focus({ preventScroll: true });
    let frame: number;
    let previousDanger = false;
    let previousSeconds = 0;
    const draw = () => {
      const elapsedMs = Math.min(
        F.fight.durationMs,
        Math.round(performance.now() - startedAt.current),
      );
      const state = simulateFishingFight(elapsedMs, switches.current);
      view.tension = state.tension;
      view.progress = state.progress;
      if (tension.current) tension.current.value = state.tension;
      if (progress.current) progress.current.value = state.progress;
      const remaining = Math.ceil((F.fight.durationMs - elapsedMs) / 1000);
      const red = state.tension >= F.fight.redTension;
      if (red !== previousDanger) setDanger(red);
      if (remaining !== previousSeconds) setSeconds(remaining);
      previousDanger = red;
      previousSeconds = remaining;
      if (state.status === FISHING_FIGHT.ACTIVE) {
        frame = requestAnimationFrame(draw);
        return;
      }

      cast.current = null;
      input.current = null;
      setPhase(PHASE.REELING);
      void api<FishingReelResponse>(`${CITY.BASE}/${CITY.FISHING_REEL}`, {
        method: "POST",
        body: JSON.stringify({
          castId,
          elapsedMs,
          switchesMs: switches.current,
        }),
      })
        .then((response) => {
          if (response.result === RESULT.CATCH) {
            setLog(null);
            setLastCatch(response);
            playSound("fish_catch");
            if (response.fish.rare) playSfx("rare_catch");
            void callbacks.current
              .onChanged()
              .catch(() =>
                callbacks.current.onToast(
                  "Đã nhận cá. Chưa làm mới được túi đồ.",
                ),
              );
          } else {
            setMessage(
              response.result === RESULT.JUNK
                ? JUNK_MESSAGE
                : response.result === RESULT.SNAPPED
                  ? "Dây đứt, cá sổng mất rồi!"
                  : "Hết giờ, cá sổng mất rồi!",
            );
          }
        })
        .catch((error: unknown) => {
          callbacks.current.onToast(
            error instanceof ApiError
              ? error.message
              : "Chưa nhận được kết quả câu",
          );
        })
        .finally(() => setPhase(PHASE.IDLE));
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [phase, view]);

  function changePull(next: string | number | null) {
    if ((input.current === null) === (next === null)) return;
    if (phase === PHASE.BITE && next !== null) {
      input.current = next;
      void hook();
      return;
    }
    if (phase === PHASE.HOOKING) input.current = next;
    if (phase !== PHASE.FIGHT) return;
    const elapsed = Math.round(performance.now() - startedAt.current);
    const points = switches.current;
    if (
      elapsed >= F.fight.durationMs ||
      (next !== null && points.length >= FISHING_MAX_SWITCHES - 1)
    )
      return;
    if (points.at(-1) === elapsed) points.pop();
    else points.push(elapsed);
    input.current = next;
    setHeld(next !== null);
  }

  async function buyBait() {
    setPhase(PHASE.BUSY);
    try {
      const response = await idempotentApi<{ bait: number }>(
        `${CITY.BASE}/${CITY.FISHING_BAIT}`,
        { method: "POST" },
      );
      setBait(response.bait);
      await onChanged();
    } catch (error) {
      onToast(error instanceof ApiError ? error.message : "Chưa mua được mồi");
    } finally {
      setPhase(PHASE.IDLE);
    }
  }

  async function doCast() {
    view.progress = 0;
    view.tension = 0;
    setLogOpen(false);
    setMessage("");
    setLastCatch(null);
    setPhase(PHASE.BUSY);
    try {
      const response = await idempotentApi<FishingCastResponse>(
        `${CITY.BASE}/${CITY.FISHING_CAST}`,
        { method: "POST" },
      );
      cast.current = response;
      setWindowMs(response.reelWindowMs);
      void onChanged().catch(() =>
        onToast("Chưa cập nhật được túi đồ và thể lực."),
      );
      setBait(response.bait);
      playSound("fish_cast");
      setPhase(PHASE.WAITING);
    } catch (error) {
      onToast(
        error instanceof ApiError ? error.message : "Chưa quăng câu được",
      );
      setPhase(PHASE.IDLE);
    }
  }

  async function hook() {
    if (!cast.current) return;
    setPhase(PHASE.HOOKING);
    try {
      const response = await api<FishingHookResponse>(
        `${CITY.BASE}/${CITY.FISHING_HOOK}`,
        {
          method: "POST",
          body: JSON.stringify({ castId: cast.current.castId }),
        },
      );
      if (response.result === RESULT.HOOKED) {
        startedAt.current = performance.now();
        // Nhả trước khi máy chủ xác nhận thì bắt đầu lượt kéo với dây chùng.
        switches.current = input.current === null ? [] : [0];
        setHeld(input.current !== null);
        setDanger(false);
        setSeconds(Math.ceil(F.fight.durationMs / 1000));
        playSound("fish_reel");
        setPhase(PHASE.FIGHT);
        return;
      }
      setMessage(
        response.result === RESULT.EARLY
          ? "Giật cần sớm quá!"
          : "Chậm tay rồi, cá sổng mất…",
      );
    } catch (error) {
      onToast(error instanceof ApiError ? error.message : "Chưa giật cần được");
    }
    input.current = null;
    cast.current = null;
    setPhase(PHASE.IDLE);
  }

  const idle = phase === PHASE.IDLE;
  const fight = phase === PHASE.FIGHT;
  const bite = phase === PHASE.BITE;
  const waiting = phase === PHASE.WAITING;
  const hooking = phase === PHASE.HOOKING;
  const active = waiting || bite || hooking || fight;
  const requestClose = () => (active ? setLeaving(true) : onClose());
  useEscape(requestClose, !logOpen && !selling && !leaving);
  useEffect(() => {
    if (!active) setLeaving(false);
  }, [active]);
  const hint = waiting
    ? "Đợi phao chìm rồi giật cần"
    : bite
      ? "Cá cắn! Giật ngay!"
      : hooking
        ? "Đang giật cần…"
        : fight
          ? danger
            ? "Dây quá căng! Nhả tay!"
            : held
              ? "Đang kéo • Nhả khi dây đỏ"
              : "Giữ để kéo cá"
          : bait === 0
            ? "Hết mồi • Mua thêm để câu"
            : "Giữ để quăng xa • Thả để thả phao";

  if (selling) {
    return (
      <NpcShopPanel
        npc="nam"
        level={level}
        gold={gold}
        gems={gems}
        onBalancePatch={onBalancePatch}
        onClose={() => setSelling(false)}
        onToast={onToast}
        onChanged={onChanged}
      />
    );
  }

  return (
    <div
      className={styles.mode}
      role="dialog"
      aria-modal="true"
      aria-label="Câu cá"
      onKeyDown={(e) => {
        if (e.key !== "Escape") e.stopPropagation();
      }}
    >
      <header className={styles.header}>
        <button className="gpn-btn sm alt" type="button" onClick={requestClose}>
          Rời chòi
        </button>
        {idle && poi === F.poi && (
          <button
            className="gpn-btn sm alt"
            type="button"
            onClick={() => setSelling(true)}
          >
            Bán cá
          </button>
        )}
        {idle && onServices && (
          <button className="gpn-btn sm alt" type="button" onClick={onServices}>
            Dịch vụ
          </button>
        )}
      </header>
      <div className={styles.panel}>
        {lastCatch ? (
          <>
            <div role="status" className={styles.catchRow}>
              <img
                src={`${FISHING_MODELS}/${encodeURIComponent(lastCatch.fish.code)}.webp`}
                alt=""
                width={105}
                height={60}
              />
              <div>
                <strong>
                  {lastCatch.fish.name} ·{" "}
                  {weight.format(lastCatch.fish.weightKg)} kg
                </strong>
                <p>
                  {lastCatch.fish.rare ? "Cá hiếm" : "Cá thường"} ·{" "}
                  <span className={styles.trophy} aria-hidden="true" />
                  {lastCatch.fish.trophy} · +{lastCatch.xpGained} XP
                </p>
                {lastCatch.personalBest && (
                  <b>
                    <span className={styles.record} aria-hidden="true" />
                    Kỷ lục cá nhân mới!
                  </b>
                )}
              </div>
            </div>
            <div className={styles.tools}>
              <button
                type="button"
                className="gpn-btn"
                disabled={!idle}
                onClick={() => setLastCatch(null)}
              >
                Câu tiếp
              </button>
              <button
                type="button"
                className="gpn-btn alt"
                onClick={() => {
                  setLogError(false);
                  setLogOpen(true);
                }}
              >
                <span className={styles.journal} aria-hidden="true" />
                Sổ Cá
              </button>
            </div>
          </>
        ) : (
          <>
            <div className={styles.lake} data-phase={phase}>
              <div className={styles.meta}>
                <span>
                  <span className={styles.bait} aria-hidden="true" />
                  {F.bait.name} · {bait ?? "—"}
                </span>
                <span>
                  {fight
                    ? `Còn ${seconds} giây`
                    : `1 mồi · ${F.energyCost} thể lực / lượt`}
                </span>
              </div>

              <strong
                role="status"
                className={styles.hint}
                data-alert={bite || (fight && danger)}
              >
                {hint}
              </strong>
              {bite && (
                <div
                  className={styles.deadline}
                  style={{ animationDuration: `${windowMs}ms` }}
                />
              )}
            </div>
            <div className={styles.feedback}>
              {fight ? (
                <div className={styles.fight} data-danger={danger}>
                  <label>
                    Độ căng
                    <progress
                      ref={tension}
                      max={1}
                      aria-label="Độ căng dây câu"
                    />
                  </label>
                  <label>
                    Kéo cá
                    <progress
                      ref={progress}
                      max={1}
                      aria-label="Tiến độ kéo cá"
                    />
                  </label>
                </div>
              ) : (
                <span>
                  {active
                    ? "Nhấn giữ khi cá cắn. Nhả tay khi dây đỏ, rồi kéo tiếp."
                    : `Câu từ cấp ${F.unlockLevel} · Cá hiếm xuất hiện theo giờ từ cấp ${F.rareUnlockLevel}.`}
                </span>
              )}
            </div>
            {active ? (
              <button
                type="button"
                ref={pullButton}
                className={`gpn-btn ${styles.pull} ${fight && danger ? "danger" : waiting ? "alt" : ""}`}
                aria-disabled={waiting}
                aria-keyshortcuts="Space Enter"
                onClick={(event) => {
                  if (bite && event.detail === 0) void hook();
                }}
                onPointerDown={(event) => {
                  if (
                    (!bite && !hooking && !fight) ||
                    event.button !== 0 ||
                    input.current !== null
                  )
                    return;
                  event.currentTarget.setPointerCapture(event.pointerId);
                  changePull(event.pointerId);
                }}
                onLostPointerCapture={(event) => {
                  if (input.current === event.pointerId) changePull(null);
                }}
                onPointerUp={(event) => {
                  if (input.current === event.pointerId) changePull(null);
                }}
                onPointerCancel={(event) => {
                  if (input.current === event.pointerId) changePull(null);
                }}
                onKeyDown={(event) => {
                  if (event.key !== " " && event.key !== "Enter") return;
                  event.preventDefault();
                  event.stopPropagation();
                  if (!event.repeat && input.current === null)
                    changePull(event.key);
                }}
                onKeyUp={(event) => {
                  if (event.key !== " " && event.key !== "Enter") return;
                  event.preventDefault();
                  event.stopPropagation();
                  if (input.current === event.key) changePull(null);
                }}
                onBlur={() => {
                  changePull(null);
                }}
                onContextMenu={(event) => event.preventDefault()}
              >
                <span
                  className={fight ? styles.reel : styles.bobber}
                  aria-hidden="true"
                />
                {waiting
                  ? "Chờ cá cắn…"
                  : bite
                    ? "Giật cần"
                    : hooking
                      ? "Đang giật…"
                      : danger
                        ? "Nhả dây!"
                        : held
                          ? "Đang kéo…"
                          : "Giữ để kéo"}
              </button>
            ) : bait === 0 || !idle ? (
              <button
                type="button"
                className="gpn-btn"
                disabled={!idle}
                onClick={() => void buyBait()}
              >
                {!idle
                  ? "Đang xử lý…"
                  : `Mua ${F.bait.packSize} mồi · ${F.bait.packPriceXu} Xu`}
              </button>
            ) : (
              <FishingCastButton view={view} cast={doCast} />
            )}
            {idle && message && (
              <p role="status">
                {message === JUNK_MESSAGE && (
                  <span className={styles.sandal} aria-hidden="true" />
                )}
                {message}
              </p>
            )}
            {active ? (
              <div className={styles.controls}>
                Chạm giữ hoặc dùng phím cách / Enter
              </div>
            ) : (
              <div className={styles.tools} inert={!idle}>
                {bait !== 0 && (
                  <button
                    type="button"
                    className="gpn-btn sm alt"
                    onClick={() => void buyBait()}
                  >
                    Mua {F.bait.packSize} mồi · {F.bait.packPriceXu} Xu
                  </button>
                )}
                <button
                  type="button"
                  className="gpn-btn sm alt"
                  aria-expanded={logOpen}
                  onClick={() => {
                    setLogError(false);
                    setLogOpen(!logOpen);
                  }}
                >
                  <span className={styles.journal} aria-hidden="true" />
                  {logOpen ? "Đóng Sổ Cá" : "Sổ Cá"}
                </button>
              </div>
            )}
          </>
        )}
      </div>
      {leaving && active && (
        <AlertDialog
          title="Rời chòi câu?"
          message="Bạn sẽ mất lượt câu này. Thời gian câu vẫn tiếp tục khi bạn cân nhắc."
          cancel="Ở lại"
          action="Rời chòi"
          destructive
          onCancel={() => setLeaving(false)}
          onAction={onClose}
        />
      )}
      {logOpen && (
        <Sheet title="Sổ Cá" onClose={() => setLogOpen(false)}>
          {logError ? (
            <p className="gpn-err" role="alert">
              Chưa tải được Sổ Cá. Hãy đóng và mở lại.
            </p>
          ) : log === null ? (
            <p className="gpn-empty">Đang tải…</p>
          ) : log.length === 0 ? (
            <p className="gpn-empty">Bạn chưa câu được loài cá nào.</p>
          ) : (
            <ul className="gpn-list-clean">
              {log.map(({ code, name, bestWeightKg }) => (
                <li className="gpn-notif-card" key={code}>
                  <div className={styles.catchRow}>
                    <img
                      src={`${FISHING_MODELS}/${encodeURIComponent(code)}.webp`}
                      width={82}
                      height={46}
                      alt=""
                    />
                    <div>
                      <strong>{name}</strong>
                      <p>
                        {bestWeightKg === null
                          ? "Chưa có cân nặng ghi nhận"
                          : `Lớn nhất ${weight.format(bestWeightKg)} kg`}
                      </p>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Sheet>
      )}
    </div>
  );
}
