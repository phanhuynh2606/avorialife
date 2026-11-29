import { useThree } from "@react-three/fiber";
import type CameraControls from "camera-controls";
import { useEffect } from "react";
import type { Mesh } from "three/webgpu";

export function useCameraColliders(
  controls: CameraControls | null,
  houseLevel: number,
  riding: boolean,
) {
  const scene = useThree((state) => state.scene);
  useEffect(() => {
    if (!controls || riding) return;

    const colliders: Mesh[] = [];
    const refresh = () => {
      colliders.length = 0;
      scene.traverse((object) => {
        if (object.userData.camBlock && (object as Mesh).isMesh)
          colliders.push(object as Mesh);
      });
    };
    // Tiếp tục cập nhật vì các GLB có thể gắn vật cản sau khi camera đã khởi tạo.
    controls.colliderMeshes = colliders;
    refresh();
    const id = setInterval(refresh, 500);
    return () => {
      clearInterval(id);
      controls.colliderMeshes = [];
    };
  }, [controls, houseLevel, riding, scene]);
}
