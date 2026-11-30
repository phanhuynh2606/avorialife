import type { QuestEvent, StoryQuest } from "@avoria/game-config";

import { CONFIG } from "./scenario";

export class Story {
  completed = 0;
  private active?: StoryQuest;
  private counts: number[] = [];
  private distinct = new Map<number, Set<string>>();

  accept(level: number) {
    const next = CONFIG.quest.story[this.completed];
    if (next && next.level <= level) this.active = next;
  }

  record(event: QuestEvent, amount = 1, detail?: string) {
    this.active?.objectives.forEach((objective, index) => {
      if (
        objective.event !== event ||
        (objective.filter && objective.filter !== detail)
      )
        return;
      if (objective.distinct) {
        if (!detail) return;
        const seen = this.distinct.get(index) ?? new Set<string>();
        if (seen.has(detail)) return;
        seen.add(detail);
        this.distinct.set(index, seen);
      }
      this.counts[index] =
        (this.counts[index] ?? 0) + (objective.distinct ? 1 : amount);
    });
  }

  remaining(event: QuestEvent) {
    return (
      this.active?.objectives.flatMap((objective, index) => {
        const remaining = objective.target - (this.counts[index] ?? 0);
        return objective.event === event && remaining > 0
          ? [{ ...objective, remaining }]
          : [];
      }) ?? []
    );
  }

  canDoOnce(event: QuestEvent, detail?: string) {
    return (
      !CONFIG.quest.story
        .slice(this.completed)
        .some((quest) =>
          quest.objectives.some(
            (objective) =>
              objective.event === event &&
              (!objective.filter || objective.filter === detail),
          ),
        ) ||
      this.remaining(event).some(
        (objective) => !objective.filter || objective.filter === detail,
      )
    );
  }

  get deliveries() {
    return this.active?.deliver ?? [];
  }

  claim(house: number, count: (code: string) => number) {
    const quest = this.active;
    if (
      !quest ||
      !quest.objectives.every(
        (objective, index) =>
          (objective.event === "house_upgrade"
            ? house
            : (this.counts[index] ?? 0)) >= objective.target,
      ) ||
      !quest.deliver.every((item) => count(item.itemCode) >= item.quantity)
    )
      return;
    this.completed++;
    this.active = undefined;
    this.counts = [];
    this.distinct.clear();
    return quest;
  }
}
