"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ringPower } from "@avoria/game-config";
import type { QuickIntent, QuickView } from "@avoria/contracts";
import type { createRealtimeClient } from "../../lib/realtime";
import { sfx } from "../../lib/minigame-sfx";
import styles from "./QuickGame.module.css";

const keys = ["D", "F", "J", "K"];
export function QuickGame({
  game,
  rt,
  onBack,
  onBalanceChanged,
}: {
  game: "quiz" | "rhythm" | "ring";
  rt: ReturnType<typeof createRealtimeClient>;
  onBack(): void;
  onBalanceChanged(): Promise<unknown>;
}) {
  const [view, setView] = useState<QuickView>();
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const active = useRef<string | undefined>(undefined);
  const mounted = useRef(false);
  const origin = useRef(0);
  const sound = useRef(-1);
  const notes = useRef<NonNullable<QuickView["notes"]>>([]);
  const refresh = useRef(onBalanceChanged);
  useEffect(() => {
    refresh.current = onBalanceChanged;
  }, [onBalanceChanged]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (active.current)
        void rt.minigame("MINIGAME_QUICK", {
          action: "cancel",
          roundId: active.current,
        });
      active.current = undefined;
    };
  }, [rt]);
  const send = useCallback(
    async function send(intent: QuickIntent): Promise<void> {
      const sent = performance.now();
      if (intent.action !== "tap") setBusy(true);
      const reply = await rt.minigame<
        QuickView | { ok: false; error: string; code: string }
      >("MINIGAME_QUICK", intent);
      if (!mounted.current) {
        if (reply.ok && intent.action === "start")
          void rt.minigame("MINIGAME_QUICK", {
            action: "cancel",
            roundId: reply.roundId,
          });
        return;
      }
      if (intent.action !== "tap") setBusy(false);
      if (!reply.ok) {
        if (
          intent.action === "tap" ||
          reply.code === "STALE" ||
          reply.code === "TIME"
        )
          return;
        if (intent.action === "read" && reply.code === "RATE_LIMITED") {
          window.setTimeout(() => {
            if (active.current === intent.roundId) void send(intent);
          }, 1000);
          return;
        }
        setError(reply.error);
        return;
      }
      setError("");
      if (intent.action === "start") {
        active.current = reply.roundId;
        notes.current = reply.notes ?? [];
        sound.current = -1;
        setElapsed(0);
      }
      if (active.current !== reply.roundId) return;
      if (intent.action === "start" || intent.action === "read")
        origin.current = (sent + performance.now()) / 2 - reply.elapsed;
      if (intent.action === "throw" && reply.ring?.attempt === reply.max) {
        void send({ action: "read", roundId: reply.roundId });
        return;
      }
      if (reply.tickets !== undefined) {
        active.current = undefined;
        void refresh.current();
      }
      setView((prev) =>
        prev?.roundId === reply.roundId && prev.elapsed > reply.elapsed
          ? prev
          : reply,
      );
    },
    [rt],
  );
  const id = view?.roundId;
  const until = view?.question?.until ?? view?.duration;
  const done = view?.tickets !== undefined;
  useEffect(() => {
    if (!id || !until || done || error) return;
    let frame = 0;
    function tick() {
      const ms = performance.now() - origin.current;
      setElapsed(ms);
      const next = notes.current[sound.current + 1];
      if (next && ms >= next.at) {
        sound.current++;
        if (ms - next.at < 100) sfx.step();
      }
      if (ms >= until! + 60) {
        void send({ action: "read", roundId: id! });
        return;
      }
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [id, until, done, error, send, view?.elapsed]);
  const tap = useCallback(
    (lane: number) => {
      if (active.current)
        void send({ action: "tap", lane, roundId: active.current });
    },
    [send],
  );
  useEffect(() => {
    if (game !== "rhythm" || !id || done) return;
    function key(e: KeyboardEvent) {
      const lane = keys.indexOf(e.key.toUpperCase());
      if (lane < 0 || e.ctrlKey || e.altKey || e.metaKey) return;
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) tap(lane);
    }
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [game, id, done, tap]);
  const ring = view?.ring;
  const q = view?.question;
  return (
    <section className={styles.box}>
      <h3>
        {game === "quiz"
          ? "Đố vui văn hoá Việt Nam"
          : game === "ring"
            ? "Ném vòng"
            : "Nhịp điệu"}
      </h3>
      {error && <p role="alert">{error}</p>}
      {view && (
        <strong aria-live="polite">
          {view.score} / {view.max} điểm{" "}
          {view.hit &&
            !done &&
            " · " +
              (ring ? (view.hit === "Good" ? "Trúng" : "Trượt") : view.hit)}
        </strong>
      )}
      {view?.breakdown && (
        <div>
          Perfect {view.breakdown.perfect} · Good {view.breakdown.good} · Miss{" "}
          {view.breakdown.miss}
        </div>
      )}
      {!view || done ? (
        <>
          <p>
            {done
              ? `+${view.tickets} Phiếu Giải Trí`
              : game === "quiz"
                ? "Chọn một đáp án trước khi hết giờ. Câu mới tự hiện khi đồng hồ về 0."
                : game === "ring"
                  ? "Bấm Ném khi kim trắng vào vùng vàng. Mỗi lần trúng được một điểm."
                  : "Chạm làn hoặc nhấn D F J K khi nốt chạm vạch vàng."}
          </p>
          <button
            className="gpn-btn"
            disabled={busy}
            onClick={() => void send({ action: "start", game })}
          >
            {done ? "Chơi lại" : "Bắt đầu"}
          </button>
        </>
      ) : (
        <>
          <div>
            {q && `Câu ${q.index + 1} · `}
            {Math.max(0, Math.ceil((until! - elapsed) / 1000))} giây
          </div>
          {ring ? (
            <>
              <div className={styles.meter}>
                <span
                  style={{ left: ring.target + "%", width: ring.width + "%" }}
                />
                <i style={{ left: ringPower(elapsed, ring.sweepMs) + "%" }} />
              </div>
              <button
                className="gpn-btn"
                disabled={busy || elapsed >= view.duration}
                onClick={() =>
                  void send({
                    action: "throw",
                    roundId: view.roundId,
                    attempt: ring.attempt,
                  })
                }
              >
                Ném · Còn {view.max - ring.attempt} vòng
              </button>
            </>
          ) : q ? (
            <>
              <h4>{q.text}</h4>
              {q.choices.map((choice, i) => (
                <button
                  key={choice}
                  className="gpn-btn alt"
                  disabled={busy || q.correct !== undefined}
                  onClick={() =>
                    void send({
                      action: "answer",
                      roundId: view.roundId,
                      token: q.token,
                      choice: i,
                    })
                  }
                >
                  {q.correct === i ? "Đáp án đúng · " : ""}
                  {choice}
                </button>
              ))}
            </>
          ) : (
            <div className={styles.track}>
              {keys.map((key, lane) => (
                <button
                  key={key}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    tap(lane);
                  }}
                  onClick={(e) => {
                    if (!e.detail) tap(lane);
                  }}
                  aria-label={`Làn ${key}`}
                >
                  {notes.current.map((n) =>
                    n.lane === lane &&
                    n.at - elapsed < 1500 &&
                    n.at - elapsed > -300 ? (
                      <i
                        key={n.at}
                        style={{ top: `${80 - (n.at - elapsed) / 18}%` }}
                      />
                    ) : null,
                  )}
                  {key}
                </button>
              ))}
            </div>
          )}
        </>
      )}
      <button className="gpn-btn sm alt" onClick={onBack}>
        {view && !done ? "Bỏ ván" : "Về sảnh"}
      </button>
    </section>
  );
}
