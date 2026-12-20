import { describe, expect, it } from "vitest";
import { TEMPLE_BLESSINGS } from "@avoria/game-config";
import { templeBlessingFor } from "../src/temple";

describe("templeBlessingFor", () => {
  it("gives the same player the same sentence for the whole game day", () => {
    expect(templeBlessingFor("p_1", "2026-12-21")).toBe(
      templeBlessingFor("p_1", "2026-12-21"),
    );
    for (const playerId of ["p_1", "p_2", "guest-ish-id"]) {
      expect(TEMPLE_BLESSINGS).toContain(
        templeBlessingFor(playerId, "2026-12-21"),
      );
    }
  });

  it("changes with the player and the day and spreads over all sentences", () => {
    const seen = new Set<string>();
    let changedDay = 0;
    for (let i = 0; i < 2_000; i++) {
      const playerId = `player-${i}`;
      seen.add(templeBlessingFor(playerId, "2026-12-21"));
      if (
        templeBlessingFor(playerId, "2026-12-21") !==
        templeBlessingFor(playerId, "2026-12-22")
      )
        changedDay++;
    }
    expect(seen.size).toBe(TEMPLE_BLESSINGS.length);
    expect(changedDay / 2_000).toBeGreaterThan(0.9);
  });
});
