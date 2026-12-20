import { describe, expect, it, vi } from "vitest";
import { DEFAULT_GAMEPLAY_CONFIG, testConfigReader } from "@avoria/game-config";
import { InventoryService } from "../src/modules/inventory/inventory.service";

describe("giá vật phẩm trong inventory", () => {
  it("trả giá và trạng thái giao dịch của định nghĩa hiện tại", async () => {
    const tx = {
      buildJob: { findMany: vi.fn().mockResolvedValue([]) },
      player: {
        findUniqueOrThrow: vi
          .fn()
          .mockResolvedValue({ inventoryCapacity: 10, home: null }),
      },
      inventoryItem: {
        aggregate: vi.fn().mockResolvedValue({ _sum: { quantity: null } }),
        findMany: vi.fn().mockResolvedValue([
          {
            id: "item",
            slotIndex: 0,
            storageType: "INVENTORY",
            quantity: 3,
            itemDefinition: {
              code: "crop_wheat",
              name: "Lúa mì",
              type: "CROP",
              sellPriceGold: 9007199254740993n,
              isTradeable: true,
            },
          },
        ]),
      },
    };
    const prisma = { $transaction: vi.fn((callback) => callback(tx)) };
    const service = new InventoryService(
      prisma as never,
      testConfigReader(DEFAULT_GAMEPLAY_CONFIG) as never,
    );
    const inventory = await service.list("player");
    expect(inventory.bag.items[0]).toMatchObject({
      id: "item",
      quantity: 3,
      sellPriceGold: "9007199254740993",
      isTradeable: true,
    });
  });
});
