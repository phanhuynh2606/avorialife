import { describe, expect, it, vi } from "vitest";
import { Vector3 } from "three/webgpu";
import { useFootAnimation } from "../src/hooks/use-foot-animation";

vi.mock("react", () => ({
  useRef: <T>(current: T) => ({ current }),
  useState: <T>(initial: T) => [initial, vi.fn()],
  useEffect: vi.fn(),
}));

describe("hướng nhảy của người đi bộ", () => {
  it.each([false, true])(
    "giữ hướng và tốc độ lúc bật nhảy (running=%s)",
    (running) => {
      const foot = useFootAnimation("farm");
      const pos = new Vector3(2, 0, 3);
      foot.updatePace(true, running, pos, 1.9, 3);
      const action = foot.start(pos, null, running);
      expect(action.direction?.toArray()).toEqual([1, 0, 0]);
      expect(action.running).toBe(running);
      // Thả phím khi đang trên không không làm mất hướng bật nhảy.
      foot.updatePace(false, false, null, 2, 3);
      expect(foot.start(pos, null, running).direction?.toArray()).toEqual([
        1, 0, 0,
      ]);
      // Dừng hoặc bị chặn ở mặt đất phải nhảy tại chỗ.
      foot.updatePace(true, running, pos, 2, 3);
      expect(foot.start(pos, null, running).direction).toBeNull();
      foot.updatePace(false, running, pos, 1.9, 3);
      expect(foot.start(pos, null, running).direction).toBeNull();
    },
  );
});
