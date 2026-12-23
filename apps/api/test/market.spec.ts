import { describe, expect, it, vi } from "vitest";
import { DEFAULT_GAMEPLAY_CONFIG, testConfigReader } from "@avoria/game-config";
import { MarketService } from "../src/modules/market/market.service";

describe("Quầy Bác Ba", () => {
  it.each([0.5, DEFAULT_GAMEPLAY_CONFIG.market.npc.priceRatio])(
    "món hời không sinh lời khi bán lại NPC (hệ số %s)",
    async (ratio) => {
      const config = structuredClone(DEFAULT_GAMEPLAY_CONFIG);
      config.market.npc.priceRatio = ratio;
      const market = new MarketService(
        { marketTrade: { groupBy: vi.fn().mockResolvedValue([]) } } as never,
        testConfigReader(config) as never,
        {} as never,
      );
      for (let day = 1; day <= 31; day++) {
        const items = await market.npcStall("buyer", new Date(Date.UTC(2026, 11, day)));
        expect(items[0]?.price).toBe(Math.min(...items.map((i) => i.price)));
        for (const item of items) expect(item.price).toBeGreaterThanOrEqual(item.npcPrice);
      }
    },
  );
});
