import { describe, expect, it } from "vitest";
import { nearestCityLights } from "../src/city-lighting";

describe("bounded city street lighting", () => {
  it("keeps only nearby lights, ordered by horizontal distance and within the light budget", () => {
    const positions: [number, number, number][] = [[100, 6, 0], [4, 6, 0], [0, 6, 3], [0, 6, 12]];
    expect(nearestCityLights(positions, 0, 0, 2, 20)).toEqual([positions[2], positions[1]]);
    expect(nearestCityLights(positions, 0, 0, 6, 10)).toEqual([positions[2], positions[1]]);
    expect(nearestCityLights(positions, 200, 200, 6, 20)).toEqual([]);
  });
});
