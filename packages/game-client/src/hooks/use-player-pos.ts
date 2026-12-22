import { useThree } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import type { VehicleCode } from "@avoria/game-config";
import { FARM } from "../farm";
import { QUIET, REST } from "../hanoi/ambient-effects";
import { NO_SHOT } from "../hanoi/impact-camera";

type PlayerVehicle = typeof NO_SHOT &
  typeof REST &
  typeof QUIET & {
    code: VehicleCode | null;
    yaw: number;
    speed: number;
  };

export function usePlayerVehicle(): PlayerVehicle {
  const scene = useThree((s) => s.scene);
  return (scene.userData.playerVehicle ??= {
    ...REST,
    ...NO_SHOT,
    ...QUIET,
    code: null,
    yaw: 0,
    speed: 0,
  });
}

/**
 * Vị trí người chơi của cảnh đang chạy (gắn vào scene.userData, mỗi Canvas 1 bản riêng) để NPC quay mặt nhìn theo
 * và tính khoảng cách nói chuyện.
 */
export function usePlayerPos() {
  const scene = useThree((s) => s.scene);
  return (scene.userData.playerPos ??= new THREE.Vector3(
    ...FARM.spawn,
  )) as THREE.Vector3 & { moved?: boolean };
}
