import { useThree } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import { FARM } from "../farm";

/**
 * Vị trí người chơi của cảnh đang chạy (gắn vào scene.userData, mỗi Canvas 1 bản riêng) để NPC quay mặt nhìn theo
 * và tính khoảng cách nói chuyện.
 */
export function usePlayerPos() {
  const scene = useThree((s) => s.scene);
  return (scene.userData.playerPos ??= new THREE.Vector3(
    ...FARM.spawn,
  )) as THREE.Vector3;
}
