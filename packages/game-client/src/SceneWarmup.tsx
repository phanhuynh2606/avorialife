import {
  useEffect,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
} from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import { type FpsLimit, type GameBridge } from "./bridge";
import { renderQuality, type Quality } from "./world";
import { useGameFrameLoop } from "./hooks/use-game-frame-loop";
import { useResolutionGovernor } from "./hooks/use-resolution-governor";
import { hasPendingSceneCompiles, precompile } from "./hooks/use-precompiled";
import { waitForCompileProgress } from "./scene-progress";
import { budgetWarmRenders } from "./warm-render-budget";
import { useProgress } from "@react-three/drei";
import {
  avatarLoadProgress,
  subscribeAvatarLoadProgress,
} from "./avatar/asset-progress";

const SCENE_COMPILE_IDLE_MS = 2500;
const SCENE_COMPILE_MAX_MS = 8000;

/** Nền đang chạy + tên GPU; WebGPU trên Chrome giấu tên card nên có thể rỗng. */
export function rendererInfo(gl: THREE.WebGPURenderer) {
  const b = gl.backend as {
    isWebGPUBackend?: boolean;
    adapter?: {
      info?: { vendor?: string; architecture?: string; description?: string };
    };
    gl?: WebGLRenderingContext;
  };
  let gpu = "";
  if (b.isWebGPUBackend) {
    const i = b.adapter?.info;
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
  assetsReady,
  onWarmed,
  onWarmFrames,
  onProgress,
  onAssetProgress,
  warmed,
  quality,
  mobile,
  cameraFar,
  onDowngrade,
}: {
  bridge: GameBridge;
  paused: boolean;
  limitFps: FpsLimit;
  warmupKey: number;
  assetsReady: boolean;
  onWarmed: (key: number, painted: boolean) => void;
  onWarmFrames: (key: number) => void;
  onProgress: (key: number, percent: number, description: string) => void;
  onAssetProgress: (key: number, ratio: number, description: string) => void;
  warmed: boolean;
  quality: Quality;
  mobile: boolean;
  cameraFar: number;
  onDowngrade: () => void;
}) {
  const gl = useThree((s) => s.gl) as unknown as THREE.WebGPURenderer;
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const idle = useGameFrameLoop(paused, limitFps, mobile && warmed);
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
  const finishWarmup = useRef<(() => void) | null>(null);
  const budget = useRef<ReturnType<typeof budgetWarmRenders> | null>(null);
  const completeFrame = useRef(false);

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
    if (!assetsReady) return;
    let cancelled = false;
    let warming = false;
    let finished = false;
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
      safety.stop();
      if (!readySent.current) {
        readySent.current = true;
        bridge.emit({ type: "ready", ...rendererInfo(gl) });
      }
      onWarmed(warmupKey, painted);
    };
    const warmFrames = () => {
      if (cancelled || warming) return;
      warming = true;
      onWarmFrames(warmupKey);
      onProgress(warmupKey, 93, "Đang kiểm tra khung hình…");
      budget.current = budgetWarmRenders(gl);
      completeFrame.current = false;
      waitFrames.current = 4;
      finishWarmup.current = () => {
        finishFrame = requestAnimationFrame(() => finish(true));
      };
    };
    const safety = waitForCompileProgress(
      () => {
        if (!warming) performance.mark("avoria-scene-compile-timeout");
        warmFrames();
      },
      SCENE_COMPILE_IDLE_MS,
      SCENE_COMPILE_MAX_MS,
    );
    const run = async () => {
      onProgress(warmupKey, 78, "Đang chuẩn bị ánh sáng…");
      try {
        // Biên dịch cả vật ngoài khung nhìn: đi tới chỗ mới không phải dựng shader giữa khung hình
        await precompile(gl, scene, camera, scene, ({ loaded, total }) => {
          if (!cancelled && !warming && total > 0) {
            safety.progress(loaded);
            onProgress(
              warmupKey,
              78 + (14 * loaded) / total,
              "Đang chuẩn bị ánh sáng…",
            );
          }
        });
      } catch {
        // WebGL2 fallback hoặc shader chưa sẵn sàng: vẫn cho qua sau vài frame warm-up
      }
      warmFrames();
    };
    void run();
    return () => {
      cancelled = true;
      safety.stop();
      cancelAnimationFrame(finishFrame);
      waitFrames.current = 0;
      finishWarmup.current = null;
      budget.current?.dispose();
      budget.current = null;
    };
  }, [
    gl,
    scene,
    camera,
    bridge,
    warmupKey,
    assetsReady,
    onWarmed,
    onWarmFrames,
    onProgress,
  ]);

  useFrame(() => {
    frames.current++;
    if (waitFrames.current > 0) {
      if (completeFrame.current && !hasPendingSceneCompiles(gl))
        waitFrames.current--;
      else waitFrames.current = 4;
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
      enabled={!assetsReady}
      onProgress={onAssetProgress}
    />
  );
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
  const loaded = useProgress((state) => state.loaded);
  const total = useProgress((state) => state.total);
  const active = useProgress((state) => state.active);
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
