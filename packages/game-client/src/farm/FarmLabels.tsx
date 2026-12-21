import { Html } from "@react-three/drei";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { createContext, useContext, useEffect, useId, useRef, type CSSProperties, type ReactNode } from "react";
import type { Group, Vector3 } from "three";
import { usePlayerPos } from "../hooks/use-player-pos";

const LABEL_RADIUS_SQ = 14 ** 2;
const LABEL_Z_INDEX: [number, number] = [7, 0];
const LABEL_STYLE: CSSProperties = {
  pointerEvents: "none",
  font: "700 13px/1.3 system-ui, sans-serif",
  fontVariantNumeric: "tabular-nums",
  color: "#4a2e14",
  background: "linear-gradient(#fff6e0, #f5e3bd)",
  border: "2px solid #9a6434",
  borderRadius: 8,
  padding: "3px 8px",
  width: "max-content",
  maxWidth: 210,
  textAlign: "center",
};

interface HoverTarget {
  show: (id: string, label: string, point: Vector3) => void;
  clear: (id: string) => void;
}

const HoverContext = createContext<HoverTarget | null>(null);

interface FarmHoverLabelsProps {
  children: ReactNode;
}

export function FarmHoverLabels({ children }: FarmHoverLabelsProps) {
  const anchor = useRef<Group>(null);
  const text = useRef<HTMLDivElement>(null);
  const current = useRef<string | null>(null);
  const hover = useRef<HoverTarget>({
    show(id, label, point) {
      if (current.current === id || !anchor.current || !text.current) return;
      current.current = id;
      anchor.current.position.copy(point);
      text.current.textContent = label;
      text.current.style.display = "";
    },
    clear(id) {
      if (current.current !== id) return;
      current.current = null;
      if (text.current) text.current.style.display = "none";
    },
  });
  return (
    <HoverContext.Provider value={hover.current}>
      {children}
      <group ref={anchor}>
        <Html zIndexRange={LABEL_Z_INDEX} style={{ pointerEvents: "none" }}>
          <div ref={text} style={{ ...LABEL_STYLE, display: "none", transform: "translate(12px, 10px)" }} />
        </Html>
      </group>
    </HoverContext.Provider>
  );
}

export function useFarmHover(label: string, enabled = true) {
  const hover = useContext(HoverContext);
  const id = useId();
  const active = useRef(false);
  useEffect(() => () => {
    if (!active.current) return;
    active.current = false;
    hover?.clear(id);
    document.body.style.cursor = "";
  }, [enabled, hover, id]);

  return {
    show(event: ThreeEvent<PointerEvent>) {
      if (event.pointerType === "touch") return;
      if (hover) event.stopPropagation();
      if (active.current) return;
      active.current = true;
      document.body.style.cursor = "pointer";
      hover?.show(id, label, event.point);
    },
    clear() {
      if (!active.current) return;
      active.current = false;
      hover?.clear(id);
      document.body.style.cursor = "";
    },
  };
}

interface Countdown {
  label: string;
  finishAt: number;
  done?: string;
}

export function countdownText({ label, finishAt, done = "" }: Countdown, now: number) {
  const left = Math.ceil((finishAt - now) / 1000);
  if (!Number.isFinite(left)) return "";
  if (left <= 0) return done;
  const hours = Math.floor(left / 3600);
  const minutes = Math.floor((left % 3600) / 60);
  const seconds = String(left % 60).padStart(2, "0");
  const time = hours ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}` : `${minutes}:${seconds}`;
  return `${label} · ${time}`;
}

const countdowns = new Set<(now: number) => void>();
let tick: ReturnType<typeof setInterval> | undefined;

interface FarmCountdownProps {
  rescue?: boolean;
  position: [number, number, number];
  entries: readonly Countdown[];
}

export function FarmCountdown({ position, entries, rescue }: FarmCountdownProps) {
  const root = useRef<HTMLDivElement>(null);
  const hasContent = useRef(false);
  const player = usePlayerPos();
  const [x, , z] = position;
  useEffect(() => {
    const update = (now: number) => {
      const text = root.current;
      if (!text) return;
      const next = entries.map((entry) => countdownText(entry, now)).filter(Boolean).join("\n");
      hasContent.current = next.length > 0;
      if (text.textContent !== next) text.textContent = next;
    };
    // Một nhịp cho mọi nhãn, ghi thẳng vào DOM để cảnh 3D không render lại theo đồng hồ.
    update(Date.now());
    countdowns.add(update);
    tick ??= setInterval(() => {
      const now = Date.now();
      countdowns.forEach((refresh) => refresh(now));
    }, 1000);
    return () => {
      countdowns.delete(update);
      if (countdowns.size === 0) {
        clearInterval(tick);
        tick = undefined;
      }
    };
  }, [entries]);
  useFrame(() => {
    const node = root.current;
    if (!node) return;
    const show = hasContent.current && (player.x - x) ** 2 + (player.z - z) ** 2 <= LABEL_RADIUS_SQ;
    const display = show ? "" : "none";
    if (node.style.display !== display) node.style.display = display;
  });
  return (
    <Html center position={position} zIndexRange={LABEL_Z_INDEX} style={{ pointerEvents: "none" }}>
      <div ref={root} style={{ ...LABEL_STYLE, ...(rescue && {
        background: "#fff0cc url(/icons/care/withered.webp) no-repeat 5px center / 20px",
        paddingLeft: 29,
      }), whiteSpace: "pre-line", display: "none" }} />
    </Html>
  );
}
