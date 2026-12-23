// @vitest-environment happy-dom
import { DEFAULT_GAMEPLAY_CONFIG } from "@avoria/game-config";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { InventoryPanel } from "../src/components/InventoryPanel";

it("hiển thị Thể lực theo công thức đã công bố và giữ khóa hàng giao", async () => {
  const { cooking, food } = DEFAULT_GAMEPLAY_CONFIG;
  const code = "dish_banh_mi_nuong";
  const recipes = {
    ...cooking.recipes,
    [code]: { ...cooking.recipes[code]!, energy: 17 },
  };
  const bread = {
    id: "1",
    code,
    name: "Bánh Mì Nướng",
    quantity: 1,
    slot: 1,
    type: "FOOD",
  };
  const bag = {
    capacity: 5,
    items: [bread],
    deliveryItems: [{ ...bread, id: "2", name: "Bánh giao" }],
  };
  const container = document.createElement("div");
  const root = createRoot(container);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  try {
    await act(async () =>
      root.render(
        <InventoryPanel
          embedded
          mockData={{ bag }}
          onClose={() => {}}
          foodConfig={{ food, cooking: { ...cooking, recipes } }}
        />,
      ),
    );
    for (const item of [bread, ...bag.deliveryItems]) {
      const button = Array.from(container.querySelectorAll("button")).find(
        (b) => b.textContent?.includes(item.name),
      );
      await act(async () => button!.click());
      expect(container.textContent?.includes("Dùng (+17 Thể lực)")).toBe(
        item === bread,
      );
    }
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});
