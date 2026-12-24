import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { CROPS_CONFIG } from "@avoria/game-config";
import { selectMarketStalls } from "../src/bridge";
import { displayCount, modelFor } from "../src/interior/market-stock";

const row = (username: string, itemCode: string, quantity = 1) => ({
  seller: { username },
  itemCode,
  itemName: itemCode,
  quantity,
});

describe("market display", () => {
  it("keeps the first listing and aggregates four different products per seller", () => {
    const first = row("a", "a");
    const stalls = selectMarketStalls([
      first,
      row("b", "x"),
      row("a", "b"),
      row("a", "c"),
      row("a", "d"),
      row("a", "e"),
      row("a", "a", 19),
    ]);
    expect(stalls[0]?.listing).toBe(first);
    expect(
      stalls[0]?.goods.map(({ code, quantity }) => [code, quantity]),
    ).toEqual([
      ["a", 20],
      ["b", 1],
      ["c", 1],
      ["d", 1],
    ]);
    expect(stalls[1]?.goods[0]?.code).toBe("x");
  });
  it("removes sold goods and leaves empty stalls free", () => {
    expect(selectMarketStalls([row("a", "a", 0)])).toEqual([]);
    expect(selectMarketStalls([])).toEqual([]);
    expect(
      selectMarketStalls(
        Array.from({ length: 10 }, (_, i) => row(String(i), "x")),
      ),
    ).toHaveLength(8);
  });
  it("uses the real icon card for unmodelled goods", () => {
    expect(modelFor("dish_sour_fish_soup")).toBeUndefined();
    expect(modelFor("../other")).toBeUndefined();
  });
  it("ships a model for every configured crop", () => {
    for (const { productCode } of Object.values(CROPS_CONFIG)) {
      expect(modelFor(productCode)).toBe(productCode);
      expect(
        existsSync(
          new URL(
            `../../../apps/web/public/models/props/cho/${productCode}.glb`,
            import.meta.url,
          ),
        ),
      ).toBe(true);
    }
  });
  it("distinguishes the three quantities even at low quality", () => {
    const sizes = [0, 1, 4, 5, 19, 20];
    expect(sizes.map((n) => displayCount(n, false))).toEqual([
      0, 1, 1, 3, 3, 5,
    ]);
    expect(sizes.map((n) => displayCount(n, true))).toEqual([0, 1, 1, 2, 2, 3]);
  });
});
