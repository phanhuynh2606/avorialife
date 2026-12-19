// @vitest-environment happy-dom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it } from "vitest";
import { formatDistance, upgradedVehicle, VEHICLES } from "@avoria/game-config";
import { createGameBridge } from "@avoria/game-client/bridge";
import { GaragePanel } from "../src/components/GaragePanel";
import { VehicleGauge } from "../src/components/VehiclePanel";

const container = document.createElement("div");
document.body.append(container);
let root: ReturnType<typeof createRoot>;
afterEach(async () => {
  await act(async () => root?.unmount());
});

it("shows the upgraded top speed so the live speed never exceeds the label", async () => {
  const kind = Object.keys(VEHICLES).find(
    (code) => VEHICLES[code]!.kind === "car",
  )!;
  const upgrades = { engine: 3, fuel: 2 };
  const top = Math.round(
    upgradedVehicle(VEHICLES[kind]!, upgrades).speed * 3.6,
  );
  expect(top).toBeGreaterThan(Math.round(VEHICLES[kind]!.speed * 3.6));
  const bridge = createGameBridge();
  const state = {
    active: kind,
    vehicles: [{ kind, fuelM: 1000, upgrades, chargeUntil: null }],
  };
  root = createRoot(container);
  await act(async () =>
    root.render(
      <VehicleGauge
        bridge={bridge}
        state={state}
        selectionBlock={null}
        onChanged={() => {}}
        onCharged={() => {}}
        onToast={() => {}}
      />,
    ),
  );
  await act(async () =>
    bridge.emit({
      type: "cityMove",
      x: 0,
      y: 0,
      heading: 0,
      riding: true,
      speed: 5,
    }),
  );
  expect(container.querySelector(".vhud-dial")?.textContent).toContain(
    `Tối đa ${top} km/h`,
  );
  const range = upgradedVehicle(VEHICLES[kind]!, upgrades).rangeM;
  const percent = Math.round((1000 / range) * 100);
  expect(
    container
      .querySelector(".vhud-dial rect:last-child")
      ?.getAttribute("width"),
  ).toBe(String((54 * percent) / 100));
  await act(async () =>
    root.render(
      <GaragePanel
        embedded
        state={state}
        selectionBlock={null}
        onChanged={() => {}}
        onDriveToCity={() => {}}
        onClose={() => {}}
        onToast={() => {}}
      />,
    ),
  );
  const card = container.querySelector(".vh-stats")?.textContent;
  expect(card).toContain(`${top} km/h`);
  expect(card).toContain(`Còn ${formatDistance(1000)} / Đầy`);
  expect(card).toContain(formatDistance(range));
});
