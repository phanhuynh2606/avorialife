import { expect, it } from "vitest";
import { DRIVING_GROUND, HANG_HANH, INTERIORS } from "@avoria/game-config";
import { canKeepStreet } from "../src/CityRoot";

it("retains ordinary interiors only on non-touch desktops reporting at least 8 GB", () => {
  const shop = Object.entries(INTERIORS).find(([, room]) => room.kind === "npc_shop")![0];
  expect(canKeepStreet(shop, false, 8)).toBe(true);
  expect(canKeepStreet(shop, false, 4)).toBe(false);
  expect(canKeepStreet(shop, true, 16)).toBe(false);
  expect(canKeepStreet(shop, false)).toBe(false);
  expect(canKeepStreet(undefined, false, 16)).toBe(false);
  expect(canKeepStreet(DRIVING_GROUND.code, false, 16)).toBe(false);
  expect(canKeepStreet(HANG_HANH, false, 16)).toBe(false);
});
