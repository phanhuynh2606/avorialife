import { ApiRoutes } from "@avoria/contracts";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { VetPanel } from "../src/components/VetPanel";
import { usePanelAction } from "../src/hooks/use-panel-action";

vi.mock("../src/hooks/use-panel-action", () => ({
  usePanelAction: vi.fn(() => ({ busy: false, error: "", act: vi.fn() })),
}));

it("phát phản ứng cho ăn và vuốt ve theo mốc no mới từ server", () => {
  const onCare = vi.fn();
  renderToStaticMarkup(createElement(VetPanel, {
    level: 20, outside: false, onClose: vi.fn(), onChanged: vi.fn(), onCare,
  }));
  const call = vi.mocked(usePanelAction).mock.lastCall;
  const result = call?.[2];
  expect(result).toBeTypeOf("function");

  const pet = { id: "test-pet", affection: 42, fedUntil: "2026-12-08T13:00:00.000Z" };
  const path = `${ApiRoutes.PETS}/${pet.id}`;
  result?.(pet, `${path}/feed`);
  result?.({ ...pet, fedUntil: null }, `${path}/spouse/pet`);
  result?.(pet, `${path}/rename`);

  expect(onCare.mock.calls).toEqual([[pet.id, pet.fedUntil], [pet.id, null]]);
});
