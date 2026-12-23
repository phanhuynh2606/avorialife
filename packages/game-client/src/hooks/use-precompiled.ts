import { useThree } from "@react-three/fiber";
import { useLayoutEffect, useState, type RefObject } from "react";
import * as THREE from "three/webgpu";

const WEBGPU_PASSES = 16;
const CITY_WEBGL_PASSES = 8;
const CITY_PASSES_PER_TASK = 2;

// Three's scheduler.yield() inherits the priority between shader stages.
export function scheduleBackgroundCompile(compile: () => Promise<void>) {
  const { scheduler } = window as Window & {
    scheduler?: { postTask(task: typeof compile, options: { priority: "background" }): Promise<void> };
  };
  if (scheduler?.postTask) void scheduler.postTask(compile, { priority: "background" });
  else void compile();
}

type CompileProgress = (event: Pick<ProgressEvent, "loaded" | "total">) => void;
type Compiler = {
  info?: object;
  backend?: unknown;
  compileAsync?: (
    object: THREE.Object3D,
    camera: THREE.Camera,
    scene?: THREE.Scene,
    onProgress?: CompileProgress,
  ) => Promise<unknown>;
};

// R3F types the canvas as WebGLRenderer, while this app uses Three's common renderer.
function hasTargets(
  gl: Compiler,
): gl is Compiler & Pick<PassCompiler, "getRenderTarget" | "setRenderTarget"> {
  return "getRenderTarget" in gl && "setRenderTarget" in gl;
}

const scenePassCompilers = new WeakMap<
  Compiler,
  NonNullable<Compiler["compileAsync"]>
>();
const scenePassTargets = new WeakMap<object, THREE.RenderTarget>();
/** Lượt vẽ phụ (gương) dùng cùng định dạng target với lượt vẽ chính để tái dùng pipeline đã biên dịch. */
export function scenePassTarget(renderer: object) {
  return scenePassTargets.get(renderer);
}
const pendingCompiles = new WeakMap<Compiler, Set<Promise<unknown>>>();
export function hasPendingSceneCompiles(renderer: Compiler) {
  return (pendingCompiles.get(renderer)?.size ?? 0) > 0;
}

/** Retire targets only after shader work that already captured them has settled. */
export async function waitForSceneCompiles(renderer: Compiler) {
  await Promise.allSettled(pendingCompiles.get(renderer) ?? []);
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
  scenePassTargets.set(renderer, target);
  return () => {
    if (scenePassTargets.get(renderer) === target)
      scenePassTargets.delete(renderer);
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
  shadows = object !== scene,
) {
  if (typeof gl.compileAsync !== "function") return false;
  // r186 giữ khóa đèn theo info.calls nhưng compileAsync không tăng bộ đếm này.
  if (gl.info && "calls" in gl.info && typeof gl.info.calls === "number")
    gl.info.calls++;
  const saved: [THREE.Object3D, boolean, boolean][] = [];
  const lights: [THREE.Object3D, boolean][] = [];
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
    if (shadows && scene && hasTargets(gl)) {
      const jobs = [pending];
      const target = gl.getRenderTarget();
      const override = scene.overrideMaterial;
      const masked: [THREE.Mesh, THREE.Mesh["material"]][] = [];
      try {
        scene.traverseVisible((node) => {
          if (!(
            node instanceof THREE.DirectionalLight &&
            node.castShadow &&
            node.shadow.map
          ))
            return;
          // Three caches its shadow override per light. Compile against the real depth target.
          if (jobs.length === 1) {
            for (const [child] of saved) {
              if (
                !("material" in child) ||
                child.castShadow ||
                child.parent?.userData.hanoiShadowCaster
              )
                continue;
              const mesh = child as THREE.Mesh;
              masked.push([mesh, mesh.material]);
              mesh.material = [];
            }
          }
          scene.overrideMaterial = new THREE.ShadowNode(
            node,
            node.shadow,
          ).getShadowMaterial();
          gl.setRenderTarget(node.shadow.map);
          jobs.push(gl.compileAsync!(object, node.shadow.camera, scene));
        });
      } finally {
        for (const [mesh, material] of masked) mesh.material = material;
        scene.overrideMaterial = override;
        gl.setRenderTarget(target);
      }
      if (jobs.length > 1) pending = Promise.all(jobs);
    }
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

// Remember the latest culling decision while a distant cell waits for its pipeline.
const waiting = new WeakMap<THREE.Mesh, { visible: boolean }>();

export function setCellVisible(mesh: THREE.Mesh, visible: boolean) {
  const pending = waiting.get(mesh);
  if (pending) pending.visible = visible;
  else mesh.visible = visible;
}

export function cityWarmupQueue(
  gl: Compiler,
  scene: THREE.Scene,
  camera: THREE.Camera,
) {
  const cells = new Map<THREE.Mesh, { visible: boolean }>();
  let cancel: (() => void) | undefined;
  let stopped = false;
  function release(mesh: THREE.Mesh) {
    const entry = cells.get(mesh);
    if (!entry || waiting.get(mesh) !== entry) return;
    mesh.visible = entry.visible;
    waiting.delete(mesh);
    cells.delete(mesh);
  }
  function schedule() {
    if (stopped || !cells.size) return;
    if (typeof requestIdleCallback === "function") {
      const id = requestIdleCallback(run, { timeout: 200 });
      cancel = () => cancelIdleCallback(id);
    } else {
      const id = setTimeout(run, 16);
      cancel = () => clearTimeout(id);
    }
  }
  function run(deadline?: IdleDeadline) {
    const start = performance.now();
    const batch: Promise<void>[] = [];
    for (const mesh of cells.keys()) {
      if (
        batch.length &&
        (batch.length >= 8 ||
          performance.now() - start >= 8 ||
          (deadline && deadline.timeRemaining() < 1))
      )
        break;
      if (mesh.parent?.parent == null) {
        release(mesh);
        continue;
      }
      batch.push(
        precompile(gl, mesh, camera, scene, undefined, false).then(
          () => release(mesh),
          () => release(mesh),
        ),
      );
    }
    void Promise.all(batch).then(schedule);
  }
  return {
    defer(mesh: THREE.Mesh) {
      const entry = { visible: mesh.visible };
      cells.set(mesh, entry);
      waiting.set(mesh, entry);
      mesh.visible = false;
    },
    start: schedule,
    dispose() {
      stopped = true;
      cancel?.();
      for (const mesh of cells.keys()) release(mesh);
    },
  };
}

/** Prepare city shadow casters, instance pools and a representative of each material. */
export async function precompileSceneMeshes(
  gl: Compiler,
  scene: THREE.Scene,
  camera: THREE.Camera,
  active: () => boolean,
  onProgress: (ratio: number) => void,
  {
    includeOffscreen = false,
    city = false,
    queue,
  }: {
    includeOffscreen?: boolean;
    city?: boolean;
    queue?: ReturnType<typeof cityWarmupQueue>;
  } = {},
) {
  const objects: THREE.Object3D[] = [];
  const started = performance.now();
  scene.updateMatrixWorld(true);
  camera.updateMatrixWorld();
  const frustum = new THREE.Frustum().setFromProjectionMatrix(
    new THREE.Matrix4().multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    ),
    camera.coordinateSystem,
    camera.reversedDepth,
  );
  const visible = new Set<THREE.Object3D>();
  scene.traverseVisible((object) => visible.add(object));
  const candidates: THREE.Object3D[] = [];
  scene.traverse((object) => candidates.push(object));
  const materials = new Set<THREE.Material>();
  let sliceStart = started;
  for (const object of candidates) {
    if (city && performance.now() - sliceStart >= 8) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      if (!active()) return;
      sliceStart = performance.now();
    }
    if (
      queue &&
      object instanceof THREE.Mesh &&
      object.parent?.userData.hanoiShadowCaster === false &&
      !object.castShadow &&
      !Array.isArray(object.material)
    ) {
      if (
        materials.has(object.material) &&
        (!visible.has(object) || !frustum.intersectsObject(object))
      ) {
        queue.defer(object);
        continue;
      }
      materials.add(object.material);
    }
    // Three keys instance pipelines by object identity; a hidden pool needs its own warm-up before culling reveals it.
    const pooled =
      (object as THREE.InstancedMesh).isInstancedMesh ||
      (object as THREE.BatchedMesh).isBatchedMesh;
    if (pooled) {
      const mesh = object as THREE.Mesh;
      const materials = Array.isArray(mesh.material)
        ? mesh.material
        : [mesh.material];
      if (
        !mesh.geometry.getAttribute("position")?.count &&
        materials.every(
          (material) => !(material as THREE.NodeMaterial).vertexNode,
        )
      )
        continue;
    }
    if (
      ((object as THREE.Mesh).isMesh ||
        (object as THREE.Sprite).isSprite ||
        (object as THREE.Line).isLine ||
        (object as THREE.Points).isPoints) &&
      (city ||
        pooled ||
        (visible.has(object) &&
          (includeOffscreen ||
            !object.frustumCulled ||
            frustum.intersectsObject(object))))
    )
      objects.push(object);
  }
  const backend = gl.backend as
    | {
        isWebGPUBackend?: boolean;
        isWebGLBackend?: boolean;
        parallel?: unknown;
      }
    | undefined;
  const webGPU = backend?.isWebGPUBackend;
  let compileCalls = 0;
  try {
    if (!active() || objects.length === 0) return;
    // Three r186 awaits each pipeline in a pass, so overlap a bounded number of passes. WebGL gardens stay sequential.
    // WebGLBackend.parallel holds KHR_parallel_shader_compile after initialization.
    const limit = webGPU
      ? WEBGPU_PASSES
      : backend?.isWebGLBackend && backend.parallel
        ? CITY_WEBGL_PASSES
        : 1;
    const passes = city || webGPU ? Math.min(limit, objects.length) : 1;
    const selected = new Map(objects.map((object, i) => [object, i % passes]));
    type Drawable = THREE.Object3D & {
      material: THREE.Material | THREE.Material[];
    };
    const masked: [Drawable, Drawable["material"], number | undefined][] = [];
    const omitted: THREE.Material[] = [];
    scene.traverse((object) => {
      if ("material" in object && (passes > 1 || !selected.has(object))) {
        const drawable = object as Drawable;
        masked.push([drawable, drawable.material, selected.get(object)]);
      }
    });
    const pending: Promise<boolean>[] = [];
    const progress = Array<number>(passes).fill(0);
    for (let i = 0; i < passes; i++) {
      if (passes > CITY_PASSES_PER_TASK && i % CITY_PASSES_PER_TASK === 0) {
        // Separate scene traversal and each pair of pipeline submissions from the next paint.
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        if (!active()) break;
      }
      try {
        // Mask materials instead of hiding parents so selected children and lights survive.
        for (const entry of masked) {
          const [object, , pass] = entry;
          entry[1] = object.material;
          if (pass !== i) object.material = omitted;
        }
        compileCalls++;
        pending.push(
          precompile(
            gl,
            scene,
            camera,
            scene,
            (event) => {
              if (!active() || !event.total) return;
              progress[i] = event.loaded / event.total;
              onProgress(
                progress.reduce((sum, value) => sum + value, 0) / passes,
              );
            },
            city,
          ),
        );
      } finally {
        // compileAsync captures its render list synchronously; never keep a mask across frames.
        for (const [object, material] of masked) object.material = material;
      }
    }
    await Promise.all(pending);
    if (active()) onProgress(1);
  } finally {
    performance.measure(
      webGPU ? "avoria-city-prepare" : "avoria-webgl-prepare",
      {
        start: started,
        end: performance.now(),
        detail: {
          meshes: objects.filter((object) => (object as THREE.Mesh).isMesh)
            .length,
          renderables: objects.length,
          compileCalls,
          cancelled: !active(),
        },
      },
    );
  }
}

/** Mô hình nạp muộn (NPC, người chơi khác, xe): giữ ẩn tới khi shader đã biên dịch xong rồi mới hiện. */
export function usePrecompiled(
  object: THREE.Object3D | null,
  group?: RefObject<THREE.Group | null>,
) {
  const get = useThree((s) => s.get);
  const [ready, setReady] = useState<THREE.Object3D | null>(null);
  useLayoutEffect(() => {
    if (!object) return;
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
  return !object || ready === object;
}
