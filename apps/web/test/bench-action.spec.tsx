// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { CONTEXT_ACTION, createGameBridge } from "@avoria/game-client/bridge";
import { MobileContextAction } from "../src/components/play/MobileContextAction";

it("shows the bench on desktop, sends sit once and ignores chat and riding", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const bridge = createGameBridge();
  const emote = vi.fn();
  bridge.registerInteraction(() => ({
    id: "bench",
    kind: CONTEXT_ACTION.SIT,
    distance: 1,
    activate: () => bridge.emit({ type: "requestEmote", code: "sit" }),
  }));
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const press = () =>
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyE" }));
  try {
    act(() =>
      root.render(
        <MobileContextAction bridge={bridge} touchMode="off" onEmote={emote} />,
      ),
    );
    expect(host.textContent).toContain("Ngồi ghế");
    press();
    expect(emote).toHaveBeenCalledExactlyOnceWith("sit");
    const chat = host.appendChild(document.createElement("input"));
    chat.focus();
    press();
    expect(emote).toHaveBeenCalledOnce();
    chat.remove();
    host.querySelector("button")!.click();
    expect(emote).toHaveBeenCalledTimes(2);
    act(() => bridge.emit({ type: "rideControls", riding: true }));
    expect(host.querySelector("button")).toBeNull();
    press();
    expect(emote).toHaveBeenCalledTimes(2);
  } finally {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});
