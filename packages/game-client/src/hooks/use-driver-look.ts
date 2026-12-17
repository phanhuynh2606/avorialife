import { useEffect, useRef, type RefObject } from "react";
import type { GameBridge } from "../bridge";
import { driveKey } from "../hanoi/drive-controls";

export function useDriverLook(
  bridge: GameBridge | undefined,
  active: boolean,
  requestRide: RefObject<(on?: boolean) => void>,
) {
  const look = useRef({ side: 0, rear: false });
  useEffect(() => {
    if (!active) return;
    bridge?.emit({ type: "driverView", active: true });
    const off = bridge?.onCommand((command) => {
      if (command.type !== "driverLook") return;
      look.current.side =
        Number(command.direction === "left") -
        Number(command.direction === "right");
      look.current.rear = command.direction === "rear";
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const held = new Set<string>();
    function clear() {
      clearTimeout(timer);
      timer = undefined;
      held.clear();
      look.current.side = 0;
      look.current.rear = false;
    }
    function key(event: KeyboardEvent) {
      const code = driveKey(event.code);
      if (code !== "KeyB" && code !== "KeyQ" && code !== "KeyE") return;
      const down = event.type === "keydown";
      const focus = document.activeElement;
      if (
        down &&
        (event.metaKey ||
          event.ctrlKey ||
          event.altKey ||
          (focus instanceof HTMLElement &&
            (focus.isContentEditable ||
              focus.matches("input,textarea,select"))))
      )
        return;
      if (!down && !held.has(code)) return;
      // Capture before the normal B (dismount) and E (interact) shortcuts.
      event.stopImmediatePropagation();
      if (event.repeat) return;
      if (down) held.add(code);
      else held.delete(code);
      if (code === "KeyB") {
        if (down)
          timer = setTimeout(() => {
            look.current.rear = true;
            timer = undefined;
          }, 220);
        else {
          const tap = timer !== undefined;
          clearTimeout(timer);
          timer = undefined;
          look.current.rear = false;
          if (tap) requestRide.current(false);
        }
      }
      look.current.side = Number(held.has("KeyQ")) - Number(held.has("KeyE"));
    }
    window.addEventListener("keydown", key, true);
    window.addEventListener("keyup", key, true);
    window.addEventListener("blur", clear);
    return () => {
      clear();
      off?.();
      bridge?.emit({ type: "driverView", active: false });
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("keyup", key, true);
      window.removeEventListener("blur", clear);
    };
  }, [active, bridge, requestRide]);
  return look;
}
