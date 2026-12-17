// @vitest-environment happy-dom
import { expect, it, vi } from "vitest";
import { createGameBridge } from "../src/bridge";
import { useDriverLook } from "../src/hooks/use-driver-look";

let cleanup: (() => void) | undefined;
vi.mock("react", () => ({
  useRef: <T>(current: T) => ({ current }),
  useEffect: (effect: () => (() => void) | undefined) => {
    cleanup = effect();
  },
}));

it("reserves Q/E and distinguishes tapping B from holding B only inside the car", () => {
  vi.useFakeTimers();
  const bridge = createGameBridge();
  const request = { current: vi.fn() };
  const normal = vi.fn();
  window.addEventListener("keydown", normal);
  const { current: look } = useDriverLook(bridge, true, request);
  const key = (code: string, type = "keydown") =>
    window.dispatchEvent(new KeyboardEvent(type, { code }));
  try {
    key("KeyQ");
    expect(look.side).toBe(1);
    key("KeyQ", "keyup");
    key("KeyE");
    expect(look.side).toBe(-1);
    key("KeyB");
    vi.advanceTimersByTime(300);
    expect(look.rear).toBe(true);
    key("KeyB", "keyup");
    expect(look.rear).toBe(false);
    expect(request.current).not.toHaveBeenCalled();
    key("KeyB");
    window.dispatchEvent(new Event("blur"));
    vi.advanceTimersByTime(300);
    expect(look).toEqual({ side: 0, rear: false });
    key("KeyB");
    key("KeyB", "keyup");
    expect(request.current).toHaveBeenCalledExactlyOnceWith(false);
    expect(normal).not.toHaveBeenCalled();
    cleanup?.();
    useDriverLook(bridge, false, request);
    key("KeyB");
    expect(normal).toHaveBeenCalledOnce();
  } finally {
    cleanup?.();
    window.removeEventListener("keydown", normal);
    vi.useRealTimers();
  }
});
