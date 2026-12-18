// @vitest-environment happy-dom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it } from "vitest";
import { upgradedVehicle, VEHICLES } from "@avoria/game-config";
import type { GameBridge } from "@avoria/game-client/bridge";
import { VehicleGauge } from "../src/components/VehiclePanel";

const container = document.createElement("div");
document.body.append(container);
let root: ReturnType<typeof createRoot>;
afterEach(async () => {
  await act(async () => root?.unmount());
});

it("shows the upgraded top speed so the live speed never exceeds the label", async () => {
  const kind = Object.keys(VEHICLES).find((code) => VEHICLES[code]!.kind === "car")!;
  const upgrades = { engine: 3 };
  const top = Math.round(upgradedVehicle(VEHICLES[kind]!, upgrades).speed * 3.6);
  expect(top).toBeGreaterThan(Math.round(VEHICLES[kind]!.speed * 3.6));
  const bridge = { onEvent: () => () => {} } as unknown as GameBridge;
  root = createRoot(container);
  await act(async () =>
    root.render(
      <VehicleGauge
        bridge={bridge}
        state={{ active: kind, vehicles: [{ kind, fuelM: 1000, upgrades }] } as never}
        selectionBlock={null}
        onChanged={() => {}}
        onCharged={() => {}}
        onToast={() => {}}
      />,
    ),
  );
  expect(container.querySelector(".vhud-speed small")?.textContent).toBe(`km/h · tối đa ${top}`);
});
