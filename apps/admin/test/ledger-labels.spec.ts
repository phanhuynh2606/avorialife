import { expect, it } from "vitest";
import { currencyLabel, ledgerLabel } from "../src/constants/ledger-labels";
import { toLedger } from "../src/lib/admin-api";

it("keeps transaction codes and distinguishes wallet currencies", () => {
  const entries = ["GOLD", "GEMS", "TICKET"].map((currency) => ({
    currency,
    direction: "CREDIT",
    amount: "1",
    balanceAfter: "1",
  }));
  const rows = toLedger("QA", {
    id: "tx",
    playerId: "p",
    reason: "ADMIN_ADJUST",
    createdAt: "2026-12-21",
    entries,
  });
  expect(rows.map((r) => r.currency)).toEqual(["Xu", "Lượng", "Phiếu"]);
  expect(
    rows.every((r) => r.type === "ADMIN_ADJUST" && r.reason === r.type),
  ).toBe(true);
  expect(ledgerLabel("ADMIN_ADJUST")).toBe("Điều chỉnh số dư");
  expect(ledgerLabel("constructor")).toBe("Giao dịch khác");
  expect(currencyLabel("Ruby")).toBe("Lượng");
  expect(currencyLabel("other")).toBe("Chưa xác định");
});
