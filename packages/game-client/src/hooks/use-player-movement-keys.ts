import { useEffect, type RefObject } from "react";
import type { Vector3 } from "three/webgpu";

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

export function usePlayerMovementKeys(
  held: RefObject<Set<string>>,
  run: RefObject<boolean>,
  target: RefObject<Vector3 | null>,
  walkRoute: RefObject<Vector3[]>,
  jumpRequested: RefObject<boolean>,
) {
  useEffect(() => {
    const typing = () => {
      const el = document.activeElement as HTMLElement | null;
      return (
        !!el &&
        (/INPUT|TEXTAREA|SELECT/.test(el.tagName) || el.isContentEditable)
      );
    };
    const down = (e: KeyboardEvent) => {
      run.current = e.shiftKey;
      if (e.code === "Space") {
        const focused = document.activeElement;
        if (!e.repeat && !e.defaultPrevented && !e.altKey && !e.ctrlKey && !e.metaKey &&
            !typing() && !focused?.closest("button, a[href], [role=button], [role=dialog]")) {
          e.preventDefault();
          jumpRequested.current = true;
        }
        return;
      }
      if (!MOVEMENT_KEYS[e.code] || typing()) return;
      held.current.add(e.code);
      target.current = null; // phím thắng lệnh bấm-để-đi
      walkRoute.current = [];
    };
    const up = (e: KeyboardEvent) => {
      run.current = e.shiftKey;
      held.current.delete(e.code);
    };
    const blur = () => {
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
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
      window.removeEventListener("focusin", focus);
    };
  }, [held, run, target, walkRoute, jumpRequested]);
}
