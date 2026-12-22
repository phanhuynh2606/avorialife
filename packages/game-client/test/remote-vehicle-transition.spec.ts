import { describe, expect, it, vi } from "vitest";
import { createGameBridge } from "../src/bridge";
import { activeRemoteVehicleTransitionSide } from "../src/RemotePlayers";

describe("remote vehicle transition", () => {
  it("follows riding immediately if the start message was missed", () => {
    expect(activeRemoteVehicleTransitionSide(null, true, 1000)).toBeNull();
    expect(activeRemoteVehicleTransitionSide(null, false, 1000)).toBeNull();
  });

  it("finishes the clip before adopting riding, with a deadline for a missing clip or update", () => {
    const mount = {
      mount: true,
      startedAt: 0,
      finished: false,
      side: 1,
    } as const;
    expect(activeRemoteVehicleTransitionSide(mount, true, 2400)).toBe(1);
    expect(activeRemoteVehicleTransitionSide(mount, true, 3100)).toBeNull();
    const dismount = {
      ...mount,
      mount: false,
      finished: true,
      side: -1,
    } as const;
    expect(activeRemoteVehicleTransitionSide(dismount, true, 1800)).toBe(-1);
    expect(activeRemoteVehicleTransitionSide(dismount, false, 1800)).toBeNull();
    expect(activeRemoteVehicleTransitionSide(dismount, true, 3100)).toBeNull();
  });

  it("does not replay a start message when an avatar enters view", () => {
    const bridge = createGameBridge();
    bridge.send({
      type: "remoteVehicleTransition",
      transition: {
        mount: true,
        side: 1,
        playerId: "driver",
        vehicle: "bicycle",
        pose: { x: 0, y: 0, yaw: 0 },
      },
    });
    const listener = vi.fn();
    const unsubscribe = bridge.onCommand(listener);
    expect(listener).not.toHaveBeenCalled();
    unsubscribe();
  });
});
