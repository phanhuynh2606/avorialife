import { useThree } from "@react-three/fiber";
import { useLayoutEffect, useState } from "react";
import type * as THREE from "three/webgpu";

type Compiler = { compileAsync?: (object: THREE.Object3D, camera: THREE.Camera, scene?: THREE.Scene) => Promise<unknown> };

/**
 * Biên dịch trước shader/pipeline cho cả cây vật thể, kể cả phần đang ẩn hay ngoài khung nhìn.
 * compileAsync bỏ qua vật bị cull hoặc visible=false (cây, nhà ống ở xa), nên lúc lại gần sẽ biên dịch đồng bộ và làm đơ khung hình.
 */
export async function precompile(gl: Compiler, object: THREE.Object3D, camera: THREE.Camera, scene?: THREE.Scene) {
  if (typeof gl.compileAsync !== "function") return false;
  const saved: [THREE.Object3D, boolean, boolean][] = [];
  object.traverse((o) => {
    saved.push([o, o.visible, o.frustumCulled]);
    o.visible = true;
    o.frustumCulled = false;
  });
  let pending: Promise<unknown>;
  try {
    // compileAsync duyệt cảnh đồng bộ trước lần await đầu, nên trả lại trạng thái ngay để khung hình kế không vẽ vật ẩn
    pending = gl.compileAsync(object, camera, scene);
  } finally {
    for (const [o, visible, culled] of saved) {
      o.visible = visible;
      o.frustumCulled = culled;
    }
  }
  try {
    await pending;
    return true;
  } catch {
    // WebGL2 dự phòng có thể không biên dịch trước được: để lần vẽ đầu tự biên dịch
    return false;
  }
}

/** Mô hình nạp muộn (NPC, người chơi khác, xe): giữ ẩn tới khi shader đã biên dịch xong rồi mới hiện. */
export function usePrecompiled(object: THREE.Object3D) {
  const get = useThree((s) => s.get);
  const [ready, setReady] = useState<THREE.Object3D | null>(null);
  useLayoutEffect(() => {
    let active = true;
    const { gl, camera, scene } = get();
    void precompile(gl as Compiler, object, camera, scene).then(() => {
      if (active) setReady(object);
    });
    return () => {
      active = false;
    };
  }, [get, object]);
  return ready === object;
}
