import { expect, it } from "vitest";

import {
  describePlate,
  formatPlate,
  isExclusivePlate,
  plateSeries,
  VEHICLES,
} from "../src";

it("cấp đúng series theo xe và giữ số 0 đầu", () => {
  const all = new Set(Object.values(VEHICLES).flatMap(plateSeries));
  expect(all.size).toBe(53);
  expect(plateSeries(VEHICLES.bicycle!)).toHaveLength(0);
  expect(plateSeries(VEHICLES.scooter_ev!)[0]).toBe("29-E1");
  expect(plateSeries(VEHICLES.car!).at(-1)).toBe("30Z");
  expect(formatPlate("29-MĐ1", "00001")).toBe("29-MĐ1 000.01");
  expect(formatPlate(null, null)).toBeUndefined();
});

it("phân loại đủ 100.000 số, giữ nhiều ý nghĩa và 104 số độc quyền", () => {
  let exclusive = 0;
  const tiers = new Set<string | undefined>();
  const labels = new Set<string>();
  for (let i = 0; i < 100000; i++) {
    const n = String(i).padStart(5, "0");
    if (isExclusivePlate(n)) exclusive++;
    const result = describePlate(formatPlate("30A", n)!);
    tiers.add(result.rarity);
    for (const tag of result.tags) labels.add(tag);
  }
  expect(exclusive).toBe(104);
  expect(tiers.size).toBe(7);
  expect(labels.size).toBeGreaterThan(50);
  expect(describePlate("30A 888.88")).toMatchObject({
    rarity: "Thần thoại",
    points: 0,
  });
  expect(describePlate("30A 122.22").tags).toEqual(["Tứ quý 2"]);
  expect(describePlate("30A 686.86").tags).toEqual(
    expect.arrayContaining(["Gánh lộc phát", "Gánh 5", "Phát lộc"]),
  );
});

it.each([
  ["112.34", "Kép đầu"],
  ["123.44", "Kép đuôi"],
  ["123.34", "Kép giữa"],
  ["122.34", "Kép giữa"],
  ["126.86", "Gánh 3 cuối"],
  ["688.86", "Kẹp tài lộc"],
  ["168.68", "Hai đôi xen kẽ"],
  ["800.08", "Kẹp ngọc"],
])("%s có thuộc tính %s", (number, tag) => {
  expect(describePlate("30A " + number).tags).toContain(tag);
});

it("không tính kép cho một phần của tam hoa, không tính gánh khi hai số giống nhau", () => {
  expect(describePlate("30A 127.77").tags).toEqual(["Tam hoa 7"]);
  expect(describePlate("30A 888.88").tags).not.toContain("Kẹp tài lộc");
});
