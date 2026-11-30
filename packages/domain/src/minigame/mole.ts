import type { MoleInput } from "@avoria/contracts";
import type { MoleGameConfig } from "@avoria/game-config";
import { seededRng } from "./testing";

interface MoleTarget extends MoleInput {
  kind: "mole" | "chick";
}

export function moleSchedule(
  seed: number,
  rules: MoleGameConfig,
): MoleTarget[] {
  const rng = seededRng(seed);
  const cells = Array.from({ length: rules.gridSize ** 2 }, (_, cell) => cell);
  const freeAt = cells.map(() => 0);
  const schedule: MoleTarget[] = [];
  for (
    let atMs = rules.spawnEveryMs;
    atMs <= rules.lastSpawnMs;
    atMs += rules.spawnEveryMs
  ) {
    const available = cells.filter((cell) => freeAt[cell]! <= atMs);
    const cell = available[Math.floor(rng() * available.length)]!;
    schedule.push({
      cell,
      atMs,
      kind: rng() < rules.moleChance ? "mole" : "chick",
    });
    freeAt[cell] = atMs + rules.visibleMs;
  }
  return schedule;
}

/** Replay theo thứ tự người chơi bấm. Một mục chỉ tính điểm đúng một lần. */
export function replayMoleRound(
  seed: number,
  rules: MoleGameConfig,
  inputs: readonly MoleInput[],
) {
  const schedule = moleSchedule(seed, rules);
  const used = new Set<MoleTarget>();
  let lastMs = -1;
  let score = 0;
  let hit = false;
  for (const { cell, atMs } of inputs) {
    if (
      cell < 0 ||
      cell >= rules.gridSize ** 2 ||
      atMs < 0 ||
      atMs < lastMs ||
      atMs >= rules.durationMs
    )
      return null;
    lastMs = atMs;
    const target = schedule.find(
      (t) =>
        t.cell === cell && t.atMs <= atMs && atMs < t.atMs + rules.visibleMs,
    );
    if (!target || used.has(target)) continue;
    used.add(target);
    if (target.kind === "mole") {
      hit = true;
      score += rules.molePoints;
    } else {
      score = Math.max(0, score - rules.chickPenalty);
    }
  }
  let tickets = 0;
  if (hit) {
    for (const reward of rules.rewards) {
      if (score < reward.minScore) break;
      tickets = reward.tickets;
    }
  }
  return { score, tickets };
}
