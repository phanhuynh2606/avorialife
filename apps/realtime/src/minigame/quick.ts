import { randomInt, randomUUID } from "node:crypto";
import type { QuickIntent, QuickView } from "@avoria/contracts";
import { MOLE_GAME_POI, type MinigameConfig } from "@avoria/game-config";
import { ARCADE_QUIZ } from "@avoria/game-config/arcade-quiz";
import { HubError, requireRange, type HubDeps, type HubPlayer } from "./table";

function shuffle<T>(items: T[]) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [items[i], items[j]] = [items[j]!, items[i]!];
  }
  return items;
}

function makeRound(
  game: "quiz" | "rhythm",
  rules: MinigameConfig["quick"],
  start: number,
) {
  const quiz = game === "quiz";
  const duration = quiz ? rules.questionMs * rules.quizCount : rules.rhythmMs;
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
  if (!quiz)
    for (
      let at = 2 * rules.beatMs;
      at + rules.goodMs + rules.latencyMs < duration;
      at += rules.beatMs
    ) {
      seed = (seed * 16807) % 2147483647;
      notes.push({ at, lane: seed % 4 });
    }
  return {
    roundId: randomUUID(),
    rules,
    start,
    duration,
    questions,
    notes,
    max: quiz ? questions.length : notes.length * 2,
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
  clear(id: string) {
    this.rounds.delete(id);
  }
  async command(
    player: HubPlayer,
    intent: QuickIntent,
  ): Promise<QuickView | { ok: true }> {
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
    if (intent.action === "start") {
      requireRange(player, MOLE_GAME_POI);
      const { quick } = await this.deps.config.get();
      requireRange(player, MOLE_GAME_POI);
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
    requireRange(player, MOLE_GAME_POI);
    const elapsed = now - r.start;
    if (elapsed >= r.duration) {
      if (intent.action !== "read") throw new HubError("TIME", "Đã hết giờ");
      this.clear(id);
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
