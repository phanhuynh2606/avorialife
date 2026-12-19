import { expect, it } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { buildDistrictSurfacePixels } from "../src/hanoi/district-surfaces";
import { buildNhaOngWeatherPixels } from "../src/hanoi/nha-ong-weather";

it("matches the reference paving and weather pixel fixtures without Canvas 2D", () => {
  const reference = JSON.parse(
    readFileSync("docs/handoff/client/scene-stall/surface-pixel-hashes.json", "utf8"),
  ) as { hashes: Record<string, string> };
  const pixels = {
    ...buildDistrictSurfacePixels(),
    weather: buildNhaOngWeatherPixels(),
  };
  const hashes = Object.fromEntries(
    Object.entries(pixels).map(([name, data]) => [
      name,
      createHash("sha256").update(data).digest("hex"),
    ]),
  );
  // The historical fixture also includes two retired decals.
  delete reference.hashes.wornPaint;
  delete reference.hashes.manhole;
  expect(hashes).toEqual(reference.hashes);
});
