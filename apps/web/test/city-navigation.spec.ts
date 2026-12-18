import { expect, it } from "vitest";
import { upcomingTurn } from "../src/lib/city-navigation";

it("chỉ nhắc rẽ trong 18 m, theo chiều trục y của bản đồ", () => {
  const pos = { x: 0, y: 0 };
  const route = [pos, { x: 18, y: 0 }, { x: 18, y: 12 }];
  expect(upcomingTurn(pos, route, 1)).toBe("right");
  expect(upcomingTurn({ x: -1, y: 0 }, route, 1)).toBeUndefined();
  expect(upcomingTurn(pos, route, 2)).toBeUndefined();
  route[2] = { x: 18, y: -12 };
  expect(upcomingTurn(pos, route, 1)).toBe("left");
  route[2] = { x: 30, y: 0 };
  expect(upcomingTurn(pos, route, 1)).toBeUndefined();
});
