import { expect, it } from "vitest";
import {
  JOBS_CONFIG,
  JOB_CENTER,
  POIS,
  findCityNavigationRoute,
  isNearPoi,
  SHOP_SITES,
  SHOP_CAPACITY,
  isOnRoad,
  nearestCityPoi,
  shopCapacity,
  shopDeposit,
  shopIncome,
} from "../src";
const r = JOBS_CONFIG.career;
it("keeps a distinct reachable interaction for every shop", () => {
  expect(SHOP_SITES).toHaveLength(SHOP_CAPACITY);
  const office = POIS.find((p) => p.code === JOB_CENTER)!;
  for (const site of SHOP_SITES) {
    const route = findCityNavigationRoute(office.at, site.at, false, site.code);
    expect(isNearPoi(route.at(-1)!, site.code)).toBe(true);
    expect(isOnRoad(site.at)).toBe(false);
    expect(nearestCityPoi(site.at)?.code).toBe(site.code);
  }
  expect([0, 99, 100, 9999].map((n) => shopCapacity(r.business, n))).toEqual([
    4, 4, 5, 36,
  ]);
});
it("funds payroll, carries fractional expenses and limits profit across hires", () => {
  expect(shopDeposit(r, 348)).toBe(2175);
  const first = shopIncome(r, 101, 101);
  const next = shopIncome(r, 99, 99, first.fractions);
  expect(first.profit + next.profit).toBe(20);
  expect(shopIncome(r, 1000, 100)).toMatchObject({
    salary: 1000,
    supplies: 250,
    profit: 10,
  });
  const changed = { ...r, business: { ...r.business, payrollPct: 90 } };
  expect(shopIncome(changed, 200, 200).salary).toBe(180);
});
