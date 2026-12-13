import { useEffect, useEffectEvent, useRef, useState } from "react";
import { RIDE_PHASE, type RideState } from "@avoria/contracts";
import type { FishingView, GameBridge } from "../bridge";

export function useCityActivity(
  bridge: GameBridge | undefined,
  outdoor: boolean,
  stopWalking: () => void,
  onRide: (ride: RideState) => void,
) {
  const npcRideRef = useRef<RideState | null>(null);
  const [npcPassenger, setNpcPassenger] = useState(false);
  const [fishing, setFishing] = useState<FishingView | null>(null);
  const stop = useEffectEvent(stopWalking);
  const board = useEffectEvent(onRide);

  useEffect(() => {
    if (!outdoor) return;
    return bridge?.onCommand((command) => {
      if (command.type === "fishing") {
        setFishing(command.view);
        if (command.view) stop();
        return;
      }
      if (command.type !== "npcRide") return;
      const ride = command.ride;
      const passenger = ride?.phase === RIDE_PHASE.RIDING;
      const active = passenger || ride?.phase === RIDE_PHASE.PICKUP;
      const previous = npcRideRef.current;
      npcRideRef.current = active ? ride : null;
      if (previous?.phase === ride?.phase && active) return;
      setNpcPassenger(passenger);
      stop();
      if (ride) board(ride);
    });
  }, [bridge, outdoor]);

  return { npcRideRef, npcPassenger, fishing };
}
