import { useThree } from "@react-three/fiber";
import { useLayoutEffect, useState, type RefObject } from "react";
import * as THREE from "three/webgpu";

type CompileProgress = (event: ProgressEvent) => void;
type Compiler = { info?: object; compileAsync?: (object: THREE.Object3D, camera: THREE.Camera, scene?: THREE.Scene, onProgress?: CompileProgress) => Promise<unknown> };

const scenePassCompilers = new WeakMap<Compiler, NonNullable<Compiler["compileAsync"]>>();

/** Warm the same GPU render context that Post uses to draw the city. */
type PassCompiler = Pick<THREE.RenderPipeline["renderer"],
  "getRenderTarget" | "setRenderTarget" | "toneMapping" | "outputColorSpace" | "compileAsync"
>;
export function registerScenePass(renderer: PassCompiler, target: THREE.RenderTarget) {
  const compile = (object: THREE.Object3D, camera: THREE.Camera, scene?: THREE.Scene, onProgress?: CompileProgress) => {
    const previous = renderer.getRenderTarget();
    const toneMapping = renderer.toneMapping;
    const colorSpace = renderer.outputColorSpace;
    try {
      renderer.setRenderTarget(target);
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.outputColorSpace = THREE.ColorManagement.workingColorSpace;
      return renderer.compileAsync(object, camera, scene, onProgress);
    } finally {
      // Three captures the render context before its first yield. Never hold the target across frames.
      renderer.setRenderTarget(previous);
      renderer.toneMapping = toneMapping;
      renderer.outputColorSpace = colorSpace;
    }
  };
  scenePassCompilers.set(renderer, compile);
  return () => { if (scenePassCompilers.get(renderer) === compile) scenePassCompilers.delete(renderer); };
}

/**
 * Biên dịch trước shader/pipeline cho cả cây vật thể, kể cả phần đang ẩn hay ngoài khung nhìn.
 * compileAsync bỏ qua vật bị cull hoặc visible=false (cây, nhà ống ở xa), nên lúc lại gần sẽ biên dịch đồng bộ và làm đơ khung hình.
 */
export async function precompile(gl: Compiler, object: THREE.Object3D, camera: THREE.Camera, scene?: THREE.Scene, onProgress?: CompileProgress) {
  if (typeof gl.compileAsync !== "function") return false;
  // r186 giữ khóa đèn theo info.calls nhưng compileAsync không tăng bộ đếm này.
  if (gl.info && "calls" in gl.info && typeof gl.info.calls === "number") gl.info.calls++;
  const saved: [THREE.Object3D, boolean, boolean][] = [];
  const lights: [THREE.Object3D, boolean][] = [];
  object.traverse((o) => {
    saved.push([o, o.visible, o.frustumCulled]);
    if ((o as THREE.Light).isLight) {
      let visible = true;
      for (let parent: THREE.Object3D | null = o; parent; parent = parent.parent) visible &&= parent.visible;
      lights.push([o, visible]);
    }
  });
  object.traverse((o) => {
    o.visible = true;
    o.frustumCulled = false;
  });
  // Đèn ẩn không được thêm vào lighting key khi mở các mesh ngoài khung nhìn.
  for (const [light, visible] of lights) light.visible = visible;
  let pending: Promise<unknown>;
  try {
    // compileAsync duyệt cảnh đồng bộ trước lần await đầu, nên trả lại trạng thái ngay để khung hình kế không vẽ vật ẩn
    const compilePass = scenePassCompilers.get(gl);
    pending = compilePass ? compilePass(object, camera, scene, onProgress) : gl.compileAsync(object, camera, scene, onProgress);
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
export function usePrecompiled(object: THREE.Object3D, group?: RefObject<THREE.Group | null>) {
  const get = useThree((s) => s.get);
  const [ready, setReady] = useState<THREE.Object3D | null>(null);
  useLayoutEffect(() => {
    let active = true;
    const { gl, camera, scene } = get();
    void precompile(gl as Compiler, group?.current ?? object, camera, scene).then(() => {
      if (active) setReady(object);
    });
    return () => {
      active = false;
    };
  }, [get, object, group]);
  return ready === object;
}
