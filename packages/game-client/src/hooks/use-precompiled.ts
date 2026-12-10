import { useThree } from "@react-three/fiber";
import { useLayoutEffect, useState, type RefObject } from "react";
import * as THREE from "three/webgpu";

type CompileProgress = (event: ProgressEvent) => void;
type Compiler = {
  info?: object;
  compileAsync?: (
    object: THREE.Object3D,
    camera: THREE.Camera,
    scene?: THREE.Scene,
    onProgress?: CompileProgress,
  ) => Promise<unknown>;
};

const scenePassCompilers = new WeakMap<
  Compiler,
  NonNullable<Compiler["compileAsync"]>
>();
const pendingCompiles = new WeakMap<Compiler, Set<Promise<unknown>>>();
export function hasPendingSceneCompiles(renderer: Compiler) {
  return (pendingCompiles.get(renderer)?.size ?? 0) > 0;
}

/** Warm the same GPU render context that Post uses to draw the city. */
type PassCompiler = Pick<
  THREE.RenderPipeline["renderer"],
  | "getRenderTarget"
  | "setRenderTarget"
  | "toneMapping"
  | "outputColorSpace"
  | "compileAsync"
>;
export function registerScenePass(
  renderer: PassCompiler,
  target: THREE.RenderTarget,
) {
  const compile = (
    object: THREE.Object3D,
    camera: THREE.Camera,
    scene?: THREE.Scene,
    onProgress?: CompileProgress,
  ) => {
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
  return () => {
    if (scenePassCompilers.get(renderer) === compile)
      scenePassCompilers.delete(renderer);
  };
}

/**
 * Biên dịch trước shader/pipeline cho cả cây vật thể, kể cả phần đang ẩn hay ngoài khung nhìn.
 * compileAsync bỏ qua vật bị cull hoặc visible=false (cây, nhà ống ở xa), nên lúc lại gần sẽ biên dịch đồng bộ và làm đơ khung hình.
 */
export async function precompile(
  gl: Compiler,
  object: THREE.Object3D,
  camera: THREE.Camera,
  scene?: THREE.Scene,
  onProgress?: CompileProgress,
) {
  if (typeof gl.compileAsync !== "function") return false;
  // r186 giữ khóa đèn theo info.calls nhưng compileAsync không tăng bộ đếm này.
  if (gl.info && "calls" in gl.info && typeof gl.info.calls === "number")
    gl.info.calls++;
  const saved: [THREE.Object3D, boolean, boolean][] = [];
  const lights: [THREE.Object3D, boolean][] = [];
  const families = new Set<string>();
  const materialKeys = new WeakMap<THREE.Material, string>();
  object.traverse((o) => {
    saved.push([o, o.visible, o.frustumCulled]);
    if ((o as THREE.Light).isLight) {
      let visible = true;
      for (
        let parent: THREE.Object3D | null = o;
        parent;
        parent = parent.parent
      )
        visible &&= parent.visible;
      lights.push([o, visible]);
    }
  });
  object.traverse((o) => {
    o.visible = true;
    o.frustumCulled = false;
    const mesh = o as THREE.SkinnedMesh & THREE.InstancedMesh;
    if (!mesh.isMesh || o.children.length || Array.isArray(mesh.material))
      return;
    const material = mesh.material;
    if (!material.visible) return;
    let program = materialKeys.get(material);
    if (!program) {
      program = material.customProgramCacheKey();
      // Theo RenderObject r186: màu/số khác giá trị dùng uniform; sampler và cờ vẫn tách chương trình.
      for (const key of Object.keys(material).sort()) {
        if (
          /^(is[A-Z]|_)|^(visible|version|uuid|name|opacity|userData)$/.test(
            key,
          )
        )
          continue;
        const value: unknown = Reflect.get(material, key);
        if (typeof value === "number")
          program += `${key}:${key === "side" ? value : Number(value !== 0)};`;
        else if (value && typeof value === "object") {
          const texture = value as THREE.Texture;
          program += texture.isTexture
            ? `${key}:${texture.mapping}:${texture.channel}:${texture.type}:${texture.format}:${texture.colorSpace}:${texture.magFilter}:${texture.minFilter}:${texture.wrapS}:${texture.wrapT};`
            : `${key}:object;`;
        } else program += `${key}:${String(value)};`;
      }
      materialKeys.set(material, program);
    }
    const geometry = mesh.geometry;
    const attributes = Object.entries(geometry.attributes)
      .map(
        ([name, attr]) =>
          `${name}:${attr.itemSize}:${attr.normalized}:${attr.array.constructor.name}`,
      )
      .sort()
      .join("|");
    const count: unknown = Reflect.get(o, "count");
    const perObject =
      mesh.isInstancedMesh ||
      (o as THREE.BatchedMesh).isBatchedMesh ||
      (typeof count === "number" && count > 1);
    const key = `${program}:${attributes}:${o.layers.mask}:${o.receiveShadow}:${perObject ? o.uuid : ""}:${mesh.skeleton?.bones.length}:${mesh.morphTargetInfluences?.length}`;
    if (families.has(key)) o.visible = false;
    else families.add(key);
  });
  // Đèn ẩn không được thêm vào lighting key khi mở các mesh ngoài khung nhìn.
  for (const [light, visible] of lights) light.visible = visible;
  let pending: Promise<unknown>;
  try {
    // compileAsync duyệt cảnh đồng bộ trước lần await đầu, nên trả lại trạng thái ngay để khung hình kế không vẽ vật ẩn
    const compilePass = scenePassCompilers.get(gl);
    pending = compilePass
      ? compilePass(object, camera, scene, onProgress)
      : gl.compileAsync(object, camera, scene, onProgress);
  } finally {
    for (const [o, visible, culled] of saved) {
      o.visible = visible;
      o.frustumCulled = culled;
    }
  }
  const compiling = pendingCompiles.get(gl) ?? new Set<Promise<unknown>>();
  pendingCompiles.set(gl, compiling);
  compiling.add(pending);
  try {
    await pending;
    return true;
  } catch {
    // WebGL2 dự phòng có thể không biên dịch trước được: để lần vẽ đầu tự biên dịch
    return false;
  } finally {
    compiling.delete(pending);
  }
}

/** Mô hình nạp muộn (NPC, người chơi khác, xe): giữ ẩn tới khi shader đã biên dịch xong rồi mới hiện. */
export function usePrecompiled(
  object: THREE.Object3D,
  group?: RefObject<THREE.Group | null>,
) {
  const get = useThree((s) => s.get);
  const [ready, setReady] = useState<THREE.Object3D | null>(null);
  useLayoutEffect(() => {
    let active = true;
    const { gl, camera, scene } = get();
    void precompile(
      gl as Compiler,
      group?.current ?? object,
      camera,
      scene,
    ).then(() => {
      if (active) setReady(object);
    });
    return () => {
      active = false;
    };
  }, [get, object, group]);
  return ready === object;
}
