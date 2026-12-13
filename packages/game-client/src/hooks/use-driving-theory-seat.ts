import { useEffect, useState } from "react";
import { DRIVING_GROUND } from "@avoria/game-config";
import type { GameBridge } from "../bridge";
import type { SeatPose } from "../interior/hall-seats";

// Chỉ bảng đề thi điều khiển ghế, tránh lệnh đi còn dư làm nhân vật đứng dậy.
export function useDrivingTheorySeat(
  bridge?: GameBridge,
  interior?: string | null,
) {
  const [seat, setSeat] = useState<SeatPose>();
  const lobby = interior === DRIVING_GROUND.code;
  useEffect(() => {
    setSeat(undefined);
    if (!lobby) return;
    return bridge?.onCommand((command) => {
      if (command.type === "drivingTheorySeat") setSeat(command.seat);
    });
  }, [bridge, lobby]);
  return lobby ? seat : undefined;
}
