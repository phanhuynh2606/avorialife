import { describe, expect, it, vi } from "vitest";
import { createGameBridge } from "../src/bridge";
import { isRemoteVehicleTransitionActive } from "../src/RemotePlayers";

describe("remote vehicle transition", () => {
  it("follows riding immediately if the start message was missed", () => {
    expect(isRemoteVehicleTransitionActive(null, true, 1000)).toBe(false);
    expect(isRemoteVehicleTransitionActive(null, false, 1000)).toBe(false);
  });

  it("finishes the clip before adopting riding, with a deadline for a missing clip or update", () => {
    const mount = { mount: true, startedAt: 0, finished: false };
    expect(isRemoteVehicleTransitionActive(mount, true, 1000)).toBe(true);
    expect(isRemoteVehicleTransitionActive(mount, true, 2500)).toBe(false);
    const dismount = { ...mount, mount: false, finished: true };
    expect(isRemoteVehicleTransitionActive(dismount, true, 1800)).toBe(true);
    expect(isRemoteVehicleTransitionActive(dismount, false, 1800)).toBe(false);
    expect(isRemoteVehicleTransitionActive(dismount, true, 2500)).toBe(false);
  });

  it("does not replay a start message when an avatar enters view", () => {
    const bridge = createGameBridge();
    bridge.send({
      type: "remoteVehicleTransition",
      transition: {
        mount: true,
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
