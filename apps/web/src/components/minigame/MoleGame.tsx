"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ApiRoutes,
  type MoleFinishRequest,
  type MoleInput,
} from "@avoria/contracts";
import { moleSchedule } from "@avoria/domain";
import type { MoleGameConfig } from "@avoria/game-config";
import { api } from "../../lib/api";

const { BASE, MOLE_START, MOLE_FINISH } = ApiRoutes.CITY;

interface MoleGameProps {
  onBack(): void;
  onBalanceChanged(): Promise<unknown>;
}

interface Round {
  roundId: string;
  seed: number;
  rules: MoleGameConfig;
}

interface Result {
  score: number;
  tickets: number;
}

function cancelRound(roundId: string) {
  void api(`${BASE}/${MOLE_FINISH}`, {
    method: "POST",
    body: JSON.stringify({ roundId, inputs: [], cancel: true } satisfies MoleFinishRequest),
  }).catch(() => undefined);
}

export function MoleGame({ onBack, onBalanceChanged }: MoleGameProps) {
  const mounted = useRef(false);
  const active = useRef<string | null>(null);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (active.current) cancelRound(active.current);
    };
  }, []);
  const [round, setRound] = useState<(Round & { startedAt: number }) | null>(
    null,
  );
  const [used, setUsed] = useState<ReadonlySet<number>>(new Set());
  const [elapsed, setElapsed] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const inputs = useRef<MoleInput[]>([]);
  const schedule = useMemo(
    () => (round ? moleSchedule(round.seed, round.rules) : []),
    [round],
  );

  async function start() {
    setBusy(true);
    setError("");
    try {
      const next = await api<Round>(`${BASE}/${MOLE_START}`, {
        method: "POST",
      });
      if (!mounted.current) return cancelRound(next.roundId);
      active.current = next.roundId;
      inputs.current = [];
      setUsed(new Set());
      setElapsed(0);
      setResult(null);
      setRound({ ...next, startedAt: performance.now() });
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Chưa mở được lượt chơi.",
      );
    } finally {
      setBusy(false);
    }
  }

  const finish = useCallback(async () => {
    if (!round) return;
    setBusy(true);
    setError("");
    active.current = null;
    const body: MoleFinishRequest = {
      roundId: round.roundId,
      inputs: inputs.current,
    };
    try {
      setResult(
        await api<Result>(`${BASE}/${MOLE_FINISH}`, {
          method: "POST",
          body: JSON.stringify(body),
        }),
      );
      void onBalanceChanged().catch(() => undefined);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Chưa nhận được kết quả.",
      );
    } finally {
      setBusy(false);
    }
  }, [round, onBalanceChanged]);

  useEffect(() => {
    if (!round) return;
    const timer = setInterval(() => {
      const ms = Math.floor(performance.now() - round.startedAt);
      setElapsed(ms);
      if (ms >= round.rules.durationMs) {
        clearInterval(timer);
        void finish();
      }
    }, 50);
    return () => clearInterval(timer);
  }, [round, finish]);

  const seconds = round
    ? Math.max(0, Math.ceil((round.rules.durationMs - elapsed) / 1000))
    : null;
  const playing = !!round && seconds !== 0;
  const targets = new Map(
    schedule
      .filter(
        (t) =>
          !used.has(t.atMs) &&
          t.atMs <= elapsed &&
          elapsed < t.atMs + round!.rules.visibleMs,
      )
      .map((target) => [target.cell, target]),
  );

  return (
    <section
      className="gpn-qlist"
      aria-label="Đuổi Chuột Đồng"
      style={{ maxWidth: "22rem", marginInline: "auto" }}
    >
      <button type="button" className="gpn-btn alt" onClick={onBack}>
        Về sảnh
      </button>
      <h3>Đuổi Chuột Đồng</h3>
      <p>Bấm vào chuột đồng khi chúng trồi lên. Bấm nhầm gà con sẽ mất điểm.</p>
      {playing && (
        <>
          <p role="timer">{seconds} giây</p>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: `repeat(${round.rules.gridSize}, minmax(0, 1fr))`,
              gap: 4,
            }}
          >
            {Array.from({ length: round.rules.gridSize ** 2 }, (_, cell) => {
              const target = targets.get(cell);
              const label =
                target?.kind === "mole"
                  ? "Chuột đồng"
                  : target
                    ? "Gà con"
                    : "Ô trống";
              return (
                <button
                  key={cell}
                  type="button"
                  className="gpn-btn"
                  style={{ minHeight: 44, padding: 0 }}
                  aria-label={`${label}, ô ${cell + 1}`}
                  aria-disabled={!target}
                  onClick={() => {
                    if (!target || used.has(target.atMs)) return;
                    const atMs = Math.floor(
                      performance.now() - round.startedAt,
                    );
                    if (atMs >= target.atMs + round.rules.visibleMs) return;
                    inputs.current.push({ cell, atMs });
                    setUsed((prior) => new Set([...prior, target.atMs]));
                  }}
                >
                  <span aria-hidden="true">
                    {target ? (
                      /* eslint-disable-next-line @next/next/no-img-element -- icon tĩnh của ô chơi */
                      <img
                        src={target.kind === "mole" ? "/icons/hud/minigame_field_mouse.webp" : "/minigames/baucua/ga.webp"}
                        className="hud-img"
                        alt=""
                        width={32}
                        height={32}
                      />
                    ) : "·"}
                  </span>
                </button>
              );
            })}
          </div>
        </>
      )}
      {result && (
        <p role="status">
          Điểm {result.score} · +{result.tickets} Phiếu Giải Trí
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {busy && (
        <p role="status">
          {round && !result ? "Đang tính kết quả…" : "Đang mở lượt…"}
        </p>
      )}
      {!busy && round && seconds === 0 && !result && (
        <button type="button" className="gpn-btn" onClick={() => void finish()}>
          Gửi lại kết quả
        </button>
      )}
      {!playing && (!round || result) && (
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy}
          onClick={() => void start()}
        >
          {result ? "Chơi lại" : "Bắt đầu"}
        </button>
      )}
    </section>
  );
}
