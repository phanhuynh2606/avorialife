import { expect, it } from "vitest";
import { findRewardItem } from "../src/hooks/use-reward-items";

it("requires a unique name or a specific option for rewards", () => {
  const wheat = { code: "seed_wheat", name: "Hạt lúa mì" };
  const items = [wheat, { ...wheat, code: "other" }];
  expect(findRewardItem([wheat], " hạt LÚA mì ")).toBe(wheat);
  expect(findRewardItem(items, wheat.name)).toBeUndefined();
  expect(findRewardItem(items, "Hạt lúa mì · seed_wheat")).toBe(wheat);
  expect(findRewardItem(items, wheat.code)).toBe(wheat);
  expect(findRewardItem(items, "Hạt")).toBeUndefined();
});
