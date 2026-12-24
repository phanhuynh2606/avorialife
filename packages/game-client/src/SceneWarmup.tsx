import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import { type FpsLimit, type GameBridge } from "./bridge";
import { renderQuality, type Quality } from "./world";
import { useGameFrameLoop } from "./hooks/use-game-frame-loop";
import { useResolutionGovernor } from "./hooks/use-resolution-governor";
import {
  cityWarmupQueue,
  hasPendingSceneCompiles,
  precompileSceneMeshes,
} from "./hooks/use-precompiled";
import { budgetWarmRenders, waitForWarmGpu } from "./warm-render-budget";
import { useProgress } from "@react-three/drei";
import {
  avatarLoadProgress,
  subscribeAvatarLoadProgress,
} from "./avatar/asset-progress";

// Các lượt vẽ bóng đồng bộ còn chiếm GPU sau khi renderObject trả về.
const WARM_BUDGET_MS = 4;
// Trần thời gian cho pha kiểm tra 4 khung hình ấm để không kẹt mãi ở 78–97% khi shader nền tiếp tục vào hàng đợi.
const MAX_WARM_FRAMES_MS = 6000;

/** Nền đang chạy + tên GPU; WebGPU trên Chrome giấu tên card nên có thể rỗng. */
export function rendererInfo(gl: THREE.WebGPURenderer) {
  const b = gl.backend as {
    isWebGPUBackend?: boolean;
    device?: {
      adapterInfo?: { vendor?: string; architecture?: string; description?: string };
    };
    gl?: WebGLRenderingContext;
  };
  let gpu = "";
  if (b.isWebGPUBackend) {
    const i = b.device?.adapterInfo;
    gpu =
      i?.description || [i?.vendor, i?.architecture].filter(Boolean).join(" ");
  } else if (b.gl) {
    const ext = b.gl.getExtension("WEBGL_debug_renderer_info");
    gpu = ext ? String(b.gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "";
  }
  return {
    backend: b.isWebGPUBackend ? ("WebGPU" as const) : ("WebGL2" as const),
    gpu,
  };
}

export function SceneWarmup({
  bridge,
  paused,
  limitFps,
  warmupKey,
  resumed,
  assetsReady,
  onWarmed,
  onWarmFrames,
  onProgress,
  onAssetProgress,
  warmed,
  quality,
  mobile,
  cameraFar,
  indoor,
  city,
  onDowngrade,
}: {
  bridge: GameBridge;
  paused: boolean;
  limitFps: FpsLimit;
  warmupKey: number;
  resumed: boolean;
  assetsReady: boolean;
  onWarmed: (key: number, painted: boolean) => void;
  onWarmFrames: (key: number, enabled?: boolean) => void;
  onProgress: (key: number, percent: number, description: string) => void;
  onAssetProgress: (key: number, ratio: number, description: string) => void;
  warmed: boolean;
  quality: Quality;
  mobile: boolean;
  cameraFar: number;
  indoor: boolean;
  city: boolean;
  onDowngrade: () => void;
}) {
  const gl = useThree((s) => s.gl) as unknown as THREE.WebGPURenderer;
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const [draining, setDraining] = useState(false);
  const idle = useGameFrameLoop(paused || draining, limitFps, mobile && warmed);
  const governor = useResolutionGovernor(
    renderQuality(quality, mobile),
    warmed && !paused,
    limitFps !== 30,
    onDowngrade,
    mobile,
    idle,
  );
  useLayoutEffect(() => {
    camera.far = cameraFar;
    camera.updateProjectionMatrix();
  }, [camera, cameraFar]);
  const frames = useRef(0);
  const readySent = useRef(false);
  const waitFrames = useRef(0);
  const warmStartedAt = useRef(0);
  const finishWarmup = useRef<(() => void) | null>(null);
  const budget = useRef<ReturnType<typeof budgetWarmRenders> | null>(null);
  const completeFrame = useRef(false);
  const beginWarmup = useRef<(() => void) | null>(null);

  useEffect(() => {
    let reportedAt = performance.now();
    const id = setInterval(() => {
      const now = performance.now();
      const { p95Ms, stutterCount } = governor.metrics();
      bridge.emit({
        type: "fps",
        fps: Math.round((frames.current * 1000) / (now - reportedAt)),
        drawCalls: gl.info.render.drawCalls,
        triangles: gl.info.render.triangles,
        frameP95Ms: p95Ms,
        stutterCount,
        effectiveDpr: gl.getPixelRatio(),
        dynamicScale: governor.scale,
        quality,
      });
      frames.current = 0;
      reportedAt = now;
    }, 1000);
    return () => clearInterval(id);
  }, [gl, bridge, governor, quality]);

  // Biên dịch shader WebGPU/TSL + chạy ấm 4 frame phía sau LoadingScreen.
  useEffect(() => {
    if (resumed || !assetsReady) return;
    let cancelled = false;
    let warming = false;
    let finished = false;
    const backend = gl.backend as { isWebGPUBackend?: boolean; isWebGLBackend?: boolean; parallel?: unknown };
    const webGPU = backend.isWebGPUBackend;
    const parallelCity = city && backend.isWebGLBackend && backend.parallel;
    const queue = city ? cityWarmupQueue(gl, scene, camera) : undefined;
    let prepared = false;
    let finishFrame = 0;
    const finish = (painted: boolean) => {
      if (cancelled || finished) return;
      finished = true;
      cancelAnimationFrame(finishFrame);
      warming = true;
      waitFrames.current = 0;
      finishWarmup.current = null;
      budget.current?.dispose();
      budget.current = null;
      if (!readySent.current) {
        readySent.current = true;
        bridge.emit({ type: "ready", ...rendererInfo(gl) });
      }
      onWarmed(warmupKey, painted);
      queue?.start();
    };
    const warmFrames = () => {
      if (cancelled || warming) return;
      if (!prepared) onProgress(warmupKey, 64, "Đang chuẩn bị đồ họa…");
      // Overlap city and model submissions, then join both before the first warm draw.
      if ((!parallelCity || prepared) && hasPendingSceneCompiles(gl)) {
        beginWarmup.current = warmFrames;
        return;
      }
      beginWarmup.current = null;
      // Vườn cũng cần liên kết shader trước khi màn chờ nhường chỗ cho cảnh thật.
      if (!prepared && (!webGPU || !indoor || city)) {
        prepared = true;
        void precompileSceneMeshes(
          gl,
          scene,
          camera,
          () => !cancelled,
          (ratio) => {
            onProgress(
              warmupKey,
              64 + ratio * 14,
              !webGPU ? "Đang chuẩn bị đồ họa WebGL…" :
                city ? "Đang chuẩn bị đường phố…" : "Đang chuẩn bị khu vườn…",
            );
          },
          { includeOffscreen: indoor, city, queue },
        ).then(warmFrames, warmFrames);
        return;
      }
      warming = true;
      onWarmFrames(warmupKey);
      onProgress(warmupKey, 78, "Đang chuẩn bị cảnh…");
      budget.current = budgetWarmRenders(
        gl,
        indoor && webGPU && !city ? undefined : WARM_BUDGET_MS,
        city && !webGPU ? scene : undefined,
      );
      completeFrame.current = false;
      waitFrames.current = 4;
      warmStartedAt.current = performance.now();
      finishWarmup.current = () => {
        finishWarmup.current = null;
        onProgress(warmupKey, 98, "Đang hoàn tất đồ họa…");
        // A queue fence covers only earlier submissions. Stop rendering until it drains.
        void waitForWarmGpu(gl, () => {
          onWarmFrames(warmupKey, false);
          // Keep the warmed camera/player pose fixed while the GPU drains.
          setDraining(true);
        })
          .then(() => {
            if (!cancelled)
              finishFrame = requestAnimationFrame(() => {
                setDraining(false);
                onWarmFrames(warmupKey);
                finish(true);
              });
          })
          .catch(() => {
            // Device loss recreates the renderer; this scene must not report ready.
          });
      };
    };
    warmFrames();
    return () => {
      cancelled = true;
      queue?.dispose();
      setDraining(false);
      cancelAnimationFrame(finishFrame);
      waitFrames.current = 0;
      finishWarmup.current = null;
      beginWarmup.current = null;
      budget.current?.dispose();
      budget.current = null;
    };
  }, [
    gl,
    scene,
    camera,
    bridge,
    warmupKey,
    resumed,
    assetsReady,
    indoor,
    city,
    mobile,
    quality,
    onWarmed,
    onWarmFrames,
    onProgress,
  ]);

  useFrame(() => {
    frames.current++;
    if (beginWarmup.current && !hasPendingSceneCompiles(gl))
      beginWarmup.current();
    if (waitFrames.current > 0) {
      const timedOut = performance.now() - warmStartedAt.current >= MAX_WARM_FRAMES_MS;
      if (timedOut) {
        waitFrames.current = 0;
        finishWarmup.current?.();
        return;
      }
      if (completeFrame.current && !hasPendingSceneCompiles(gl))
        waitFrames.current--;
      else waitFrames.current = 4;
      if (!completeFrame.current)
        onProgress(
          warmupKey,
          78 + 14 * (budget.current?.progress() ?? 0),
          "Đang chuẩn bị cảnh…",
        );
      else
        onProgress(
          warmupKey,
          97 - waitFrames.current,
          "Đang kiểm tra khung hình…",
        );
      if (waitFrames.current === 0) finishWarmup.current?.();
      budget.current?.begin();
      queueMicrotask(() => {
        if (budget.current) completeFrame.current = budget.current.end();
      });
      scene.traverseVisible((object) => {
        const light = object as THREE.Light & { shadow?: THREE.LightShadow };
        if (light.isLight && light.castShadow && light.shadow)
          light.shadow.needsUpdate = true;
      });
    }
  });
  return (
    <AssetProgress
      sceneKey={warmupKey}
      enabled={!resumed && !assetsReady}
      onProgress={onAssetProgress}
    />
  );
}

// Suspense loaders can start while a sibling renders. Notify React after that render.
function subscribeLoading(listener: () => void) {
  return useProgress.subscribe(() => queueMicrotask(listener));
}

function AssetProgress({
  sceneKey,
  enabled,
  onProgress,
}: {
  sceneKey: number;
  enabled: boolean;
  onProgress: (key: number, percent: number, description: string) => void;
}) {
  const { loaded, total, active } = useSyncExternalStore(
    subscribeLoading,
    useProgress.getState,
    useProgress.getState,
  );
  const bytes = useSyncExternalStore(
    subscribeAvatarLoadProgress,
    avatarLoadProgress,
    avatarLoadProgress,
  );
  const baseline = useRef({ sceneKey, loaded: 0 });
  if (baseline.current.sceneKey !== sceneKey)
    baseline.current = { sceneKey, loaded };
  useEffect(() => {
    const count = total - baseline.current.loaded;
    if (!enabled || count <= 0) return;
    if (bytes.known && bytes.total > 0 && bytes.loaded < bytes.total) {
      onProgress(
        sceneKey,
        bytes.loaded / bytes.total,
        `Đang tải nhân vật (${(bytes.loaded / 1048576).toFixed(1)}/${(bytes.total / 1048576).toFixed(1)} MB)…`,
      );
      return;
    }
    const done = Math.max(0, loaded - baseline.current.loaded);
    onProgress(
      sceneKey,
      done / count,
      active
        ? `Đang tải tài nguyên (${done}/${count} tệp)…`
        : "Đang chuẩn bị nhân vật…",
    );
  }, [loaded, total, active, enabled, sceneKey, onProgress, bytes]);
  return null;
}
