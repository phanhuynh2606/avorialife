// Quầy 3D dùng chung cho các nghề: camera sát quầy, đồ vật bấm được, khách đi tới và phản ứng.
import { Html, useGLTF } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import * as THREE from "three/webgpu";
import { NPC_ACTION, type NpcAction } from "../npc-animation";
import { NpcModel } from "../npcs";

type Vec3 = [number, number, number];

interface StageView {
  target: Vec3;
  /** Hướng từ điểm nhìn tới camera. */
  from: Vec3;
  /** Bề ngang (m) luôn phải lọt khung, kể cả màn dọc. */
  width: number;
  distance: number;
}

const FOV = 38;
/** Nửa bề ngang nhãn dài nhất (px): nhãn sát mép màn dọc được đẩy vào cho khỏi cụt chữ. */
const LABEL_HALF = 58;

const SHORT_WIDE = "(max-height: 480px) and (orientation: landscape)";
const watchShortWide = (changed: () => void) => {
  const query = window.matchMedia(SHORT_WIDE);
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
};

/** Hệ số giãn ngang hàng đồ vật: điện thoại xoay ngang thu quầy theo chiều cao nên nhãn cạnh nhau đè lên nhau. */
export function useSpread() {
  return useSyncExternalStore(watchShortWide, () => window.matchMedia(SHORT_WIDE).matches, () => false) ? 1.6 : 1;
}

function labelPosition(el: THREE.Object3D, camera: THREE.Camera, size: { width: number; height: number }) {
  const at = new THREE.Vector3().setFromMatrixPosition(el.matrixWorld).project(camera);
  return [
    THREE.MathUtils.clamp((at.x * 0.5 + 0.5) * size.width, LABEL_HALF, size.width - LABEL_HALF),
    (0.5 - at.y * 0.5) * size.height,
  ];
}

function FitCamera({ target, from, width, distance }: StageView) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const { width: w, height: h } = useThree((s) => s.size);
  useLayoutEffect(() => {
    const half = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const far = Math.max(distance, width / 2 / (half * (w / h)));
    camera.position.set(...from).normalize().multiplyScalar(far).add(new THREE.Vector3(...target));
    camera.lookAt(...target);
    // Màn dọc: hạ cả quầy xuống gần ngón tay, chừa phần trên cho thanh tiến độ và lời nhắc.
    if (h > w) camera.setViewOffset(w, h, 0, -0.08 * h, w, h);
    else camera.clearViewOffset();
  }, [camera, w, h, target, from, width, distance]);
  return null;
}

interface WorkStageProps {
  view: StageView;
  background: string;
  onFailed(): void;
  children: ReactNode;
}

export function ModelPart({ src, name }: { src: string; name: string }) {
  const { geometry, material } = useGLTF(src).nodes[name] as THREE.Mesh;
  return <mesh geometry={geometry} material={material} dispose={null} />;
}

export function WorkStage({ view, background, onFailed, children }: WorkStageProps) {
  return (
    <Canvas
      dpr={[1, 1.5]}
      camera={{ fov: FOV, near: 0.05, far: 30 }}
      gl={async (props) => {
        const renderer = new THREE.WebGPURenderer({ canvas: props.canvas as HTMLCanvasElement, antialias: true });
        renderer.onDeviceLost = onFailed;
        try {
          await renderer.init();
        } catch (error) {
          onFailed();
          throw error;
        }
        return renderer;
      }}
    >
      <color attach="background" args={[background]} />
      <hemisphereLight args={["#fff6e4", "#b99a78", 2.05]} />
      <directionalLight position={[2.4, 4.5, 3.2]} intensity={1.68} color="#fff1d8" />
      <FitCamera {...view} />
      <Suspense fallback={null}>{children}</Suspense>
    </Canvas>
  );
}

interface PropProps {
  position: Vec3;
  label: string;
  /** Nhãn đặt cách gốc đồ vật. */
  labelAt?: Vec3;
  hotkey?: string;
  disabled?: boolean;
  tone?: "good" | "bad" | "go";
  /** Đã chọn/đã thêm, để nhãn sáng lên. */
  active?: boolean;
  onPress(): void;
  /** Có thì đồ vật là loại giữ: nhấn để bắt đầu, nhả ở đâu cũng dừng. */
  onRelease?(): void;
  children: ReactNode;
}

/** Đồ vật trên quầy: bấm thẳng vào mẫu 3D hoặc nhãn (nút thật nên dùng được bàn phím và trình đọc màn hình). */
export function Prop({ position, label, labelAt = [0, 0, 0], hotkey, disabled, tone, active, onPress, onRelease, children }: PropProps) {
  const body = useRef<THREE.Group>(null);
  const [hover, setHover] = useState(false);
  const press = useRef(0);
  const act = () => {
    if (disabled) return;
    press.current = 1;
    onPress();
  };
  const latest = useRef(act);
  latest.current = act;
  const release = useRef(onRelease);
  release.current = onRelease;
  const holding = useRef<() => void>(undefined);
  useEffect(() => () => holding.current?.(), []);
  // Nghe ở window: nhả tay ngoài đồ vật, chuyển tab hay nút bị khoá giữa chừng vẫn dừng.
  const hold = (key?: string) => {
    if (holding.current || disabled) return;
    const end = (e?: Event) => {
      if (e?.type === "keyup" && (e as KeyboardEvent).key !== key) return;
      for (const type of ["pointerup", "pointercancel", "blur", "keyup"]) window.removeEventListener(type, end);
      holding.current = undefined;
      release.current?.();
    };
    holding.current = end;
    for (const type of ["pointerup", "pointercancel", "blur", "keyup"]) window.addEventListener(type, end);
    act();
  };
  const latestHold = useRef(hold);
  latestHold.current = hold;
  useEffect(() => {
    if (!hotkey) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== hotkey || e.repeat) return;
      // Phím cách không được bấm kèm nút đang focus.
      if (hotkey === " ") e.preventDefault();
      if (release.current) latestHold.current(e.key);
      else latest.current();
    };
    // Nghe ở document vì WorkFrame chặn phím tại đây, không cho xuống phố.
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [hotkey]);
  useFrame((_, dt) => {
    if (!body.current) return;
    press.current = Math.max(0, press.current - dt * 4);
    const lift = hover && !disabled ? 0.035 : 0;
    body.current.position.y = THREE.MathUtils.damp(body.current.position.y, lift, 14, dt);
    body.current.scale.setScalar(1 - 0.12 * Math.sin(press.current * Math.PI));
  });
  return (
    <group position={position}>
      <group
        ref={body}
        onClick={(e) => {
          e.stopPropagation();
          if (!onRelease) act();
        }}
        onPointerDown={(e) => {
          if (!onRelease) return;
          e.stopPropagation();
          hold();
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHover(true);
        }}
        onPointerOut={() => setHover(false)}
      >
        {children}
      </group>
      <Html center position={labelAt} zIndexRange={[20, 0]} calculatePosition={labelPosition}>
        <button type="button" className="work-prop" data-tone={tone} data-active={active} aria-pressed={active} disabled={disabled}
          onClick={onRelease ? undefined : act}
          onPointerDown={onRelease && (() => hold())}
          onKeyDown={onRelease && ((e) => {
            if (!e.repeat && (e.key === " " || e.key === "Enter")) hold(e.key);
          })}
          onContextMenu={onRelease && ((e) => e.preventDefault())}>
          {hotkey && <kbd>{hotkey === " " ? "Cách" : hotkey}</kbd>}
          {label}
        </button>
      </Html>
    </group>
  );
}

export type Mood = "happy" | "sad";
const WALK_SECONDS = 0.7;

interface CustomerProps {
  code: string;
  position: Vec3;
  /** Đứng phía nào bước vào quầy. */
  enterFrom?: number;
  mood?: Mood;
}

/** Khách bước tới quầy, chào, rồi phản ứng khi được phục vụ. Đổi khách thì đổi `key`, và khoá đó không được trùng với vật khác trong cảnh. */
export function Customer(props: CustomerProps) {
  // Ranh giới riêng: khách mới tải mẫu thì cả quầy không chớp.
  return (
    <Suspense fallback={null}>
      <Walker {...props} />
    </Suspense>
  );
}

function Walker({ code, position, enterFrom = 1.6, mood }: CustomerProps) {
  const group = useRef<THREE.Group>(null);
  const walked = useRef(0);
  const [action, setAction] = useState<NpcAction>(NPC_ACTION.WALK);
  useEffect(() => {
    if (mood) setAction(mood === "happy" ? NPC_ACTION.NOD : NPC_ACTION.LOOK_AROUND);
  }, [mood]);
  useFrame((_, dt) => {
    const g = group.current;
    if (!g || walked.current >= 1) return;
    walked.current = Math.min(1, walked.current + Math.min(dt, 0.05) / WALK_SECONDS);
    g.position.x = position[0] + enterFrom * (1 - walked.current);
    g.rotation.y = walked.current < 1 ? -Math.sign(enterFrom) * (Math.PI / 2) * (1 - walked.current ** 3) : 0;
    if (walked.current >= 1) setAction(NPC_ACTION.GREET);
  });
  return (
    <group ref={group} position={[position[0] + enterFrom, position[1], position[2]]}>
      <NpcModel code={code} action={action} />
      {mood && (
        <Html center position={[0.36, 1.3, 0]} zIndexRange={[10, 0]}>
          <span className="work-mood" aria-hidden>{mood === "happy" ? "😊" : "😟"}</span>
        </Html>
      )}
    </group>
  );
}
