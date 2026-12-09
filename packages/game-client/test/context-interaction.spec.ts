import { describe, expect, it, vi } from "vitest";
import { CONTEXT_ACTION, createGameBridge } from "../src/bridge";

describe("context action", () => {
  it("selects the closest available action and ignores a tap on an outdated target", () => {
    const bridge = createGameBridge();
    const talk = vi.fn();
    const tend = vi.fn();
    let npcDistance = 1;
    bridge.registerInteraction(() => ({
      id: "plot:1",
      kind: CONTEXT_ACTION.TEND,
      distance: 2,
      activate: tend,
    }));
    const removeNpc = bridge.registerInteraction(() =>
      npcDistance < 3
        ? {
            id: "npc:tu",
            kind: CONTEXT_ACTION.TALK,
            distance: npcDistance,
            activate: talk,
          }
        : null,
    );
    const npc = { id: "npc:tu", kind: CONTEXT_ACTION.TALK };
    const plot = { id: "plot:1", kind: CONTEXT_ACTION.TEND };

    expect(bridge.readContextAction()).toEqual(npc);
    bridge.activateContextAction(npc);
    expect(talk).toHaveBeenCalledOnce();

    npcDistance = 2.5;
    expect(bridge.readContextAction()).toEqual(plot);
    bridge.activateContextAction(npc);
    expect(talk).toHaveBeenCalledOnce();
    expect(tend).not.toHaveBeenCalled();

    removeNpc();
    bridge.activateContextAction(plot);
    expect(tend).toHaveBeenCalledOnce();
  });

  it("returns no action when out of range, loading or driving", () => {
    const bridge = createGameBridge();
    const activate = vi.fn();
    let nearby = false;
    const action = { id: "car", kind: CONTEXT_ACTION.MOUNT };
    bridge.registerInteraction(() =>
      nearby ? { ...action, distance: 1, activate } : null,
    );
    expect(bridge.readContextAction()).toBeNull();
    nearby = true;
    bridge.emit({ type: "sceneLoading", active: true });
    expect(bridge.readContextAction()).toBeNull();
    bridge.emit({ type: "sceneLoading", active: false });
    expect(bridge.readContextAction()).toEqual(action);
    bridge.emit({ type: "rideControls", riding: true });
    expect(bridge.readContextAction()).toBeNull();
    bridge.activateContextAction(action);
    expect(activate).not.toHaveBeenCalled();
  });
});
