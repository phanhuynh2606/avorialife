import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import {
  ComparisonTable,
  takeCode,
} from "../src/components/config/CodeComparison";

vi.mock("../src/components/ui", () => ({ Button: "button" }));

it("shows inherited values, keeps read-only access and stages selected paths only", () => {
  const live = {
    car: { speed: 12, cost: 30 },
    electric: { speed: 16 },
    list: [1, 2, 3],
  };
  const changes = [
    { keys: ["car", "speed"], from: 12, to: 15 },
    { keys: ["car", "cost"], from: 30, to: 45 },
    { keys: ["list", "1"], from: 2, to: 5 },
  ];
  const props = {
    live,
    selected: [],
    data: { version: 1, changes, code: live, missing: [["electric"]] },
  };
  const html = renderToStaticMarkup(<ComparisonTable {...props} />);
  // Ô chưa lưu nhưng trùng code (electric) không hiện; đường dẫn đọc được thay cho JSON
  expect(html).not.toContain("electric");
  expect(html).toContain("dòng");
  expect(html).not.toContain("car.speed");
  expect(html).not.toContain("checkbox");
  expect(
    renderToStaticMarkup(<ComparisonTable {...props} toggle={() => {}} />),
  ).toContain("checkbox");
  expect(
    takeCode(live, [
      changes[0]!,
      { keys: ["list", "1"] },
      { keys: ["list", "2"] },
    ]),
  ).toEqual({ ...live, car: { speed: 15, cost: 30 }, list: [1] });
  expect(
    takeCode(
      [1],
      [
        { keys: ["2"], to: 3 },
        { keys: ["3"], to: 4 },
      ],
    ),
  ).toEqual([1, 3, 4]);
  expect(live.car.speed).toBe(12);
});
