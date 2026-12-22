import { useThree } from "@react-three/fiber";
import { useEffect, useEffectEvent, type RefObject } from "react";
import type { Vector3 } from "three/webgpu";
import { driveKey } from "../hanoi/drive-controls";

export const MOVEMENT_KEYS: Record<string, [number, number]> = {
  KeyW: [0, -1],
  ArrowUp: [0, -1],
  KeyS: [0, 1],
  ArrowDown: [0, 1],
  KeyA: [-1, 0],
  ArrowLeft: [-1, 0],
  KeyD: [1, 0],
  ArrowRight: [1, 0],
};

export function isMovementIme(code: string, e: Pick<KeyboardEvent,
  "key" | "keyCode" | "isComposing" | "ctrlKey" | "altKey" | "metaKey" | "defaultPrevented"
>) {
  if (!/^Key[WASD]$/.test(code) || e.ctrlKey || e.altKey || e.metaKey || e.defaultPrevented) return false;
  return e.isComposing || e.key === "Process" || e.keyCode === 229 ||
    /^[aeiouy][\u0300-\u036f]+$|^đ$/i.test(e.key.normalize("NFD"));
}

export function useHeldMovementKeys() {
  const scene = useThree((state) => state.scene);
  return (scene.userData.heldMovementKeys ??= { current: new Set<string>() }) as RefObject<Set<string>>;
}

export function usePlayerMovementKeys(
  held: RefObject<Set<string>>,
  run: RefObject<boolean>,
  target: RefObject<Vector3 | null>,
  walkRoute: RefObject<Vector3[]>,
  jumpRequested: RefObject<boolean>,
  riding: boolean,
  car: boolean,
  onIme: () => void,
) {
  const reportIme = useEffectEvent(onIme);
  useEffect(() => {
    const activationControls = "button, a[href], [role=button]";
    let pointerControl: Element | null = null;
    const pointerDown = (e: PointerEvent) => {
      pointerControl = e.target instanceof Element ? e.target.closest(activationControls) : null;
    };
    const typing = () => {
      const el = document.activeElement as HTMLElement | null;
      return (
        !!el &&
        (/INPUT|TEXTAREA|SELECT/.test(el.tagName) || el.isContentEditable)
      );
    };
    const down = (e: KeyboardEvent) => {
      run.current = e.shiftKey;
      if (e.code === "Tab") pointerControl = null;
      const code = riding ? driveKey(e.code) : e.code;
      if (code === "Space") {
        const focused = document.activeElement;
        const control = focused?.closest(activationControls);
        if (!e.repeat && !e.defaultPrevented && !e.altKey && !e.ctrlKey && !e.metaKey &&
            !typing() && !focused?.closest("[role=dialog]") &&
            (!control || control === pointerControl)) {
          e.preventDefault();
          if (!riding) jumpRequested.current = true;
          else if (car) held.current.add(code);
        }
        return;
      }
      if (!MOVEMENT_KEYS[code] || typing()) return;
      if (isMovementIme(code, e) && !document.activeElement?.closest('[role="dialog"], dialog')) reportIme();
      held.current.add(code);
      target.current = null; // phím thắng lệnh bấm-để-đi
      walkRoute.current = [];
    };
    const up = (e: KeyboardEvent) => {
      run.current = e.shiftKey;
      held.current.delete(riding ? driveKey(e.code) : e.code);
    };
    const blur = () => {
      pointerControl = null;
      jumpRequested.current = false;
      run.current = false;
      held.current.clear();
      target.current = null; // quay lại tab không tự đi tiếp tới chỗ bấm cũ
    };
    // bấm vào ô chat lúc đang giữ phím: dừng hẳn, không đi tiếp
    const focus = () => {
      if (!typing()) return;
      held.current.clear();
      target.current = null;
    };
    window.addEventListener("focusin", focus);
    window.addEventListener("pointerdown", pointerDown, true);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      held.current.clear();
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
      window.removeEventListener("focusin", focus);
      window.removeEventListener("pointerdown", pointerDown, true);
    };
  }, [held, run, target, walkRoute, jumpRequested, riding, car]);
}
