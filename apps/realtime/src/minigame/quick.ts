import { randomInt, randomUUID } from "node:crypto";
import type { LakeView, QuickIntent, QuickView } from "@avoria/contracts";
import {
  walkingStopAt,
  RING_STALL,
  ringPower,
  MOLE_GAME_POI,
  type MinigameConfig,
} from "@avoria/game-config";
import { ARCADE_QUIZ } from "@avoria/game-config/arcade-quiz";
import { HubError, requireRange, type HubDeps, type HubPlayer } from "./table";

function shuffle<T>(items: T[]) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [items[i], items[j]] = [items[j]!, items[i]!];
  }
  return items;
}

function requireStop(player: HubPlayer) {
  const stop = !player.interior && player.pos && walkingStopAt(player.pos);
  if (!stop)
    throw new HubError("NOT_IN_RANGE", "Hãy đến gần điểm check-in Hồ Gươm");
  return stop;
}
function requireVenue(player: HubPlayer, ring: boolean) {
  if (!ring) return requireRange(player, MOLE_GAME_POI);
  const stop = requireStop(player);
  if (stop.code !== RING_STALL.code)
    throw new HubError("NOT_IN_RANGE", "Hãy đến quầy Ném vòng ở bờ Tây");
}

function makeRound(
  game: "quiz" | "rhythm" | "ring",
  rules: MinigameConfig["quick"],
  start: number,
) {
  const quiz = game === "quiz";
  const duration = quiz
    ? rules.questionMs * rules.quizCount
    : game === "ring"
      ? rules.ringMs
      : rules.rhythmMs;
  const questions = quiz
    ? shuffle([...ARCADE_QUIZ])
        .slice(0, rules.quizCount)
        .map(([text, ...options]) => {
          const choices = shuffle([...options]);
          return {
            text,
            choices,
            token: randomUUID(),
            correct: choices.indexOf(options[0]),
            answered: false,
          };
        })
    : [];
  const notes: NonNullable<QuickView["notes"]> = [];
  let seed = randomInt(1, 2147483647);
  if (game === "rhythm")
    for (
      let at = 2 * rules.beatMs;
      at + rules.goodMs + rules.latencyMs < duration;
      at += rules.beatMs
    ) {
      seed = (seed * 16807) % 2147483647;
      notes.push({ at, lane: seed % 4 });
    }
  return {
    game,
    roundId: randomUUID(),
    rules,
    start,
    duration,
    questions,
    notes,
    ring:
      game === "ring"
        ? {
            attempt: 0,
            width: rules.ringWidth,
            sweepMs: rules.ringSweepMs,
            target: randomInt(0, 101 - rules.ringWidth),
          }
        : undefined,
    max:
      game === "ring"
        ? rules.ringThrows
        : quiz
          ? questions.length
          : notes.length * 2,
    score: 0,
    last: -1,
    perfect: 0,
    good: 0,
  };
}
type Round = ReturnType<typeof makeRound>;

export class QuickGames {
  private rounds = new Map<string, Round>();
  private times = new Map<string, number[]>();
  constructor(
    private deps: HubDeps,
    private seated: (id: string) => boolean,
  ) {}
  has(id: string) {
    return this.rounds.has(id);
  }
  clear(id: string, forfeited = true) {
    const round = this.rounds.get(id);
    if (round && this.rounds.delete(id)) {
      this.deps.freeMatchFinished?.({
        tableId: round.roundId, game: round.game,
        venue: round.ring ? RING_STALL.code : MOLE_GAME_POI,
        startedAt: round.start, forfeited,
      }, new Date(this.deps.now()));
    }
  }
  async command(
    player: HubPlayer,
    intent: QuickIntent,
  ): Promise<LakeView | QuickView | { ok: true }> {
    const id = player.playerId;
    const now = this.deps.now();
    const times = (this.times.get(id) ?? []).filter((t) => now - t < 1000);
    if (times.length >= 10)
      throw new HubError("RATE_LIMITED", "Bạn thao tác quá nhanh");
    times.push(now);
    this.times.set(id, times);
    this.deps.setTimer(() => {
      if (this.times.get(id) === times) this.times.delete(id);
    }, 1000);
    if (intent.action === "checkin") {
      const config = await this.deps.config.get();
      const stop = requireStop(player);
      if (!this.deps.wallet?.checkin)
        throw new HubError("UNAVAILABLE", "Chưa thể check-in");
      const result = await this.deps.wallet.checkin(
        id,
        stop.code,
        config,
        new Date(this.deps.now()),
      );
      if (result.tickets) this.deps.balanceChanged?.(id);
      return result;
    }
    if (intent.action === "start") {
      requireVenue(player, intent.game === "ring");
      const { quick } = await this.deps.config.get();
      requireVenue(player, intent.game === "ring");
      if (this.has(id) || this.seated(id))
        throw new HubError("BUSY", "Bạn đang chơi một ván khác");
      const round = makeRound(intent.game, quick, this.deps.now());
      this.rounds.set(id, round);
      this.deps.setTimer(() => {
        if (this.rounds.get(id) === round) this.clear(id);
      }, round.duration + 15000);
      return this.view(round, 0);
    }
    const r = this.rounds.get(id);
    if (!r || r.roundId !== intent.roundId)
      throw new HubError("NO_ROUND", "Ván chơi đã đóng");
    if (intent.action === "cancel") {
      this.clear(id);
      return { ok: true };
    }
    requireVenue(player, !!r.ring);
    const elapsed = now - r.start;
    if (elapsed >= r.duration || r.ring?.attempt === r.max) {
      if (intent.action !== "read") throw new HubError("TIME", "Đã hết giờ");
      this.clear(id, false);
      const config = await this.deps.config.get();
      const tickets =
        (await this.deps.wallet?.awardQuick?.(
          id,
          r.roundId,
          r.score,
          r.max,
          config,
          new Date(now),
        )) ?? 0;
      if (tickets) this.deps.balanceChanged?.(id);
      return {
        ...this.view(r, elapsed),
        tickets,
        ...(r.notes.length
          ? {
              breakdown: {
                perfect: r.perfect,
                good: r.good,
                miss: r.notes.length - r.perfect - r.good,
              },
            }
          : {}),
      };
    }
    const { questionMs, perfectMs, goodMs, latencyMs } = r.rules;
    let hit: QuickView["hit"];
    if (intent.action === "throw") {
      const ring = r.ring;
      if (!ring || ring.attempt !== intent.attempt)
        throw new HubError("STALE", "Lượt ném đã đóng");
      const hits = (ms: number) => {
        const power = ringPower(ms, ring.sweepMs);
        return power >= ring.target && power <= ring.target + ring.width;
      };
      hit = hits(elapsed) || hits(elapsed - latencyMs) ? "Good" : "Miss";
      if (hit === "Good") r.score++;
      ring.attempt++;
      ring.target = randomInt(0, 101 - ring.width);
    }
    if (intent.action === "answer") {
      const q = r.questions[Math.floor(elapsed / questionMs)];
      if (!q || q.token !== intent.token || q.answered)
        throw new HubError("STALE", "Câu hỏi đã đóng");
      q.answered = true;
      if (intent.choice === q.correct) r.score++;
    }
    if (intent.action === "tap") {
      if (!r.notes.length) throw new HubError("BAD_INTENT", "Sai trò chơi");
      const index = r.notes.findIndex(
        (n) => elapsed >= n.at - goodMs && elapsed <= n.at + goodMs + latencyMs,
      );
      hit = "Miss";
      if (index > r.last) {
        r.last = index;
        const note = r.notes[index]!;
        if (note.lane === intent.lane) {
          hit =
            elapsed >= note.at - perfectMs &&
            elapsed <= note.at + perfectMs + latencyMs
              ? "Perfect"
              : "Good";
          if (hit === "Perfect") r.perfect++;
          else r.good++;
          r.score += hit === "Perfect" ? 2 : 1;
        }
      }
    }
    return { ...this.view(r, elapsed), hit };
  }
  private view(r: Round, elapsed: number): QuickView {
    const { roundId, duration, score, max } = r;
    const index = Math.floor(elapsed / r.rules.questionMs);
    const q = r.questions[index];
    return {
      ok: true,
      roundId,
      duration,
      score,
      max,
      elapsed,
      ...(r.ring ? { ring: { ...r.ring } } : {}),
      ...(elapsed === 0 && r.notes.length ? { notes: r.notes } : {}),
      ...(q
        ? {
            question: {
              text: q.text,
              choices: q.choices,
              index,
              token: q.token,
              until: (index + 1) * r.rules.questionMs,
              ...(q.answered ? { correct: q.correct } : {}),
            },
          }
        : {}),
    };
  }
}
