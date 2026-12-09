// @vitest-environment happy-dom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import {
  getRadioState,
  setRadioAvailable,
  setRadioChannel,
} from "@avoria/game-client/audio";
import { VehicleRadio } from "../src/components/play/VehicleRadio";
import { loadSettings } from "../src/lib/settings";

const container = document.createElement("div");
document.body.append(container);
let root: ReturnType<typeof createRoot>;
afterEach(async () => {
  await act(async () => {
    root?.unmount();
    setRadioAvailable(false);
  });
  localStorage.clear();
});

it("cycles O, ignores typing/repeats and retains the last channel without replaying after remount", async () => {
  const toast = vi.fn();
  root = createRoot(container);
  await act(async () => {
    setRadioAvailable(true);
    root.render(<VehicleRadio riding onToast={toast} />);
  });
  const press = (repeat = false, target: EventTarget = window) =>
    act(async () => {
      target.dispatchEvent(
        new KeyboardEvent("keydown", { code: "KeyO", bubbles: true, repeat }),
      );
    });
  await press();
  expect(getRadioState().channel).toBe("sang-ha-noi");
  await press(true);
  expect(getRadioState().channel).toBe("sang-ha-noi");
  const input = document.createElement("input");
  container.append(input);
  await press(false, input);
  expect(getRadioState().channel).toBe("sang-ha-noi");
  await press();
  expect(toast).toHaveBeenLastCalledWith("Radio · Phố Đêm");
  expect(loadSettings().radioChannel).toBe("pho-dem");
  await act(async () =>
    root.render(<VehicleRadio riding={false} onToast={toast} />),
  );
  expect(getRadioState().channel).toBeNull();
  await act(async () => root.render(<VehicleRadio riding onToast={toast} />));
  expect(getRadioState().channel).toBeNull();
  expect(loadSettings().radioChannel).toBe("pho-dem");
  expect(container.querySelector("button")?.title).toContain(
    "Kênh gần nhất: Phố Đêm",
  );
  await act(async () => {
    setRadioChannel("pho-dem");
    setRadioAvailable(false);
  });
  expect(container.querySelector("button")).toBeNull();
  expect(getRadioState().channel).toBeNull();
});
