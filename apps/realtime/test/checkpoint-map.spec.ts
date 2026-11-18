import { describe, expect, it } from "vitest";
import { checkpointZone, currentMapCheckpoint } from "../src/checkpoint-map";
describe("map-qualified checkpoints", () => {
  it("ignores legacy coordinates even when they overlap walkable Hanoi ground", () => {
    expect(
      currentMapCheckpoint({ zoneId: "z1_xom_cho", x: 98, y: 106 }),
    ).toBeNull();
    expect(currentMapCheckpoint(null)).toBeNull();
  });
  it("roundtrips both zones within the existing varchar(32) storage limit", () => {
    for (const zoneId of ["z1_xom_cho", "z2_ben_sen"]) {
      const persisted = checkpointZone(zoneId);
      expect(persisted.length).toBeLessThanOrEqual(32);
      expect(
        currentMapCheckpoint({ zoneId: persisted, x: 115.2, y: 495 }),
      ).toEqual({ zoneId, x: 115.2, y: 495 });
    }
  });
});
