// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { DecorView, GameBridge } from "@avoria/game-client/bridge";
import { DECOR_CONFIG, decorPlaceError, decorRect } from "@avoria/game-config";

const scene = vi.hoisted(() => ({ bridge: undefined as GameBridge | undefined }));
vi.mock("next/dynamic", () => ({
  default: () => (props: { bridge: GameBridge }) => {
    scene.bridge = props.bridge;
    return null;
  },
}));

import { YardTry } from "../src/components/public-site/tryout/YardTry";

let root: Root;
let host: HTMLDivElement;
let placed: DecorView[] = [];
const press = (label: string) => act(async () => {
  [...host.querySelectorAll("button")].find((button) => button.textContent!.trim() === label)!.click();
});

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => root.render(<YardTry />));
  await press("Bày giúp tôi");
  scene.bridge!.onCommand((command) => {
    if (command.type === "setDecor") placed = command.items;
  });
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

it("sân bày sẵn đúng luật đặt đồ của game", () => {
  const rects = placed.map((item) => decorRect(DECOR_CONFIG.items[item.itemCode]!, item.x, item.z, item.rot));
  expect(rects.length).toBeGreaterThan(10);
  rects.forEach((rect, index) => expect(decorPlaceError(rect, rects.filter((_, other) => other !== index)), placed[index]!.itemCode).toBeNull());
});

it("bấm hụt mép lưới vẫn đặt được, bấm lại món thì cầm lên", async () => {
  await press("Dọn sân");
  expect(placed).toEqual([]);
  await press(DECOR_CONFIG.items.decor_trau_da!.name);
  await act(async () => scene.bridge!.emit({ type: "decorPick", x: 5, z: -4 }));
  expect(placed).toMatchObject([{ itemCode: "decor_trau_da", x: 4, z: -4 }]);
  await act(async () => scene.bridge!.emit({ type: "decorSelect", id: placed[0]!.id }));
  expect(placed).toEqual([]);
  await press("Cất đi");
  expect(host.textContent).toContain("Bày giúp tôi");
});
