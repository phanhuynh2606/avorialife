import { expect, it } from "vitest";
import {
  INTERIORS,
  POI_SERVICE,
  interiorWalkable,
  nearInteriorDoor,
} from "@avoria/game-config";
import { buildTailorDecor } from "../src/interior/TailorDecor";

it("keeps the tailor display finite, bounded and within a modest geometry budget", () => {
  const [code, def] = Object.entries(INTERIORS).find(
    ([, room]) =>
      room.kind === "npc_shop" && room.service === POI_SERVICE.TAILOR,
  )!;
  if (def.kind !== "npc_shop") throw new Error("Missing tailor fixture");
  const entries = buildTailorDecor(def);
  let triangles = 0;
  expect(entries.length).toBeLessThanOrEqual(7);
  for (const [, geometry] of entries) {
    const positions = geometry.getAttribute("position");
    expect(Array.from(positions.array).every(Number.isFinite)).toBe(true);
    triangles += (geometry.index?.count ?? positions.count) / 3;
    geometry.computeBoundingBox();
    expect(geometry.boundingBox!.min.x).toBeGreaterThanOrEqual(-0.02);
    expect(geometry.boundingBox!.max.x).toBeLessThanOrEqual(def.w + 0.02);
    expect(geometry.boundingBox!.min.y).toBeGreaterThanOrEqual(-0.02);
    expect(geometry.boundingBox!.max.y).toBeLessThan(4.3);
    geometry.dispose();
  }
  expect(triangles).toBeLessThan(20000);
  for (let step = 0; step <= 20; step++) {
    const point = {
      x: def.door.x,
      y: def.spawn.y + ((def.door.y - def.spawn.y) * step) / 20,
    };
    expect(interiorWalkable(code, point)).toBe(true);
  }
  expect(nearInteriorDoor(code, def.door)).toBe(true);
});
