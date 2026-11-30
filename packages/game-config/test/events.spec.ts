import { describe, expect, it } from "vitest";
import { EVENT_DEFINITIONS, EventsSchema } from "../src";

describe("Khai Trương", () => {
  it("validates the opening event and requires ordered milestones", () => {
    expect(EventsSchema.parse(EVENT_DEFINITIONS)).toEqual(EVENT_DEFINITIONS);
    const event = EVENT_DEFINITIONS.khai_truong;
    expect(event.quests).toHaveLength(7);
    expect(event.communityGoal.milestones.map((m) => m.target)).toEqual([
      50_000, 200_000, 500_000,
    ]);
    expect(
      EventsSchema.safeParse({
        khai_truong: {
          ...event,
          communityGoal: {
            ...event.communityGoal,
            milestones: [...event.communityGoal.milestones].reverse(),
          },
        },
      }).success,
    ).toBe(false);
  });
});
