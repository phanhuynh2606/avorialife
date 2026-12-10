// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { DRIVING_GROUND, INTERIORS } from "@avoria/game-config";
import type { GameBridge } from "@avoria/game-client/bridge";
import CityLab from "../src/app/lab/city/page";

const harness = vi.hoisted(() => ({
  bridge: undefined as GameBridge | undefined,
  place: "",
  interior: "",
}));
vi.mock("next/dynamic", () => ({
  default:
    () => (props: { bridge: GameBridge; place: string; interior: string }) => {
      Object.assign(harness, props);
      return null;
    },
}));
vi.mock("../src/components/CityPoiNav", () => ({ CityMap2D: () => null }));

let root: ReturnType<typeof createRoot> | undefined;
let container: HTMLDivElement;
afterEach(() => {
  if (root) act(() => root?.unmount());
  container?.remove();
  vi.unstubAllGlobals();
});
function mount(code: string) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  history.replaceState(null, "", `/lab/city?room=${code}`);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root!.render(<CityLab />));
  expect(harness.place).toBe("interior");
}

it.each(Object.entries(INTERIORS).filter(([, def]) => def.kind === "npc_shop"))(
  "handles the real door event and can re-enter %s without benchmark hooks",
  (code, def) => {
    mount(code);
    act(() => harness.bridge!.emit({ type: "leaveInterior" }));
    expect(harness.place).toBe("city");
    act(() => harness.bridge!.emit({ type: "openCityPoi", code: def.poi }));
    expect(harness.place).toBe("interior");
    expect(harness.interior).toBe(code);
    act(() => harness.bridge!.emit({ type: "leaveInterior" }));
    expect(harness.place).toBe("city");
  },
);

it("returns from a driving yard to the lobby before returning to the city", () => {
  const entry = Object.entries(INTERIORS).find(
    ([, def]) => def.kind === DRIVING_GROUND.kind && def.yard,
  )!;
  mount(entry[0]);
  act(() => harness.bridge!.emit({ type: "leaveInterior" }));
  expect(harness.place).toBe("interior");
  expect(harness.interior).toBe(DRIVING_GROUND.code);
  act(() => harness.bridge!.emit({ type: "leaveInterior" }));
  expect(harness.place).toBe("city");
});
