import { z } from "zod";
export const ShopFractions = z.record(z.string(), z.number().int().min(0).max(99));
import type { CareerRules } from "./jobs";

export function shopCapacity(b: CareerRules["business"], active: number) {
  return Math.min(
    b.maxShops,
    Math.max(b.minShops, Math.floor(active / b.playersPerShop)),
  );
}

export function shopDeposit(r: CareerRules, pay: number) {
  const { payrollPct, supplyPct } = r.business;
  const max = pay * r.cups;
  return (
    Math.ceil((max * payrollPct) / 100) + Math.ceil((max * supplyPct) / 100)
  );
}

// Carry fractions across shifts. A different worker cannot reset the shop's daily margin.
export function shopIncome(
  r: CareerRules,
  wage: number,
  shopWage: number,
  carry: Record<string, number> = {},
) {
  const b = r.business;
  const fractions: Record<string, number> = {};
  function take(key: string, amount: number) {
    const n = amount + (carry[key] ?? 0);
    fractions[key] = n % 100;
    return Math.floor(n / 100);
  }
  const salary = take("salary", wage * b.payrollPct);
  const supplies = take("supplies", wage * b.supplyPct);
  const margin =
    b.salesPct * (100 - b.salesTaxPct) - (b.supplyPct + b.payrollPct) * 100;
  const reduction =
    (Math.max(0, wage - shopWage) * margin) / (100 - b.salesTaxPct);
  const gross = take("gross", Math.round(wage * b.salesPct - reduction));
  const tax = take("tax", gross * b.salesTaxPct);
  return {
    gross,
    supplies,
    tax,
    salary,
    profit: gross - supplies - tax - salary,
    fractions,
  };
}
