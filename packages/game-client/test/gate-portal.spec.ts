import { expect, it, vi } from "vitest";
import { INTERIORS, poiDoorAreas } from "@avoria/game-config";
import { createGameBridge } from "../src/bridge";
import { GatePortal } from "../src/gatePortal";

const player = vi.hoisted(() => ({ x: 0, z: 0, moved: false }));
const capture = vi.hoisted(() => vi.fn());
vi.mock("@react-three/fiber", () => ({ useFrame: capture }));
vi.mock("../src/hooks/use-player-pos", () => ({ usePlayerPos: () => player }));
vi.mock("../src/hooks/use-dispose", () => ({ useDispose: vi.fn() }));
vi.mock("react", () => ({ useMemo: vi.fn(), useRef: (current: unknown) => ({ current }) }));

it.each(["cho_troi", "tiem_goi_dau", "khu_tro_choi", "showroom_oto"])(
  "%s ignores a restored door position until the player walks away and back",
  (code) => {
    const bridge = createGameBridge();
    const emit = vi.fn();
    bridge.onEvent(emit);
    const { entrance, at } = poiDoorAreas(code)![0]!;
    const onEnter = { type: "openCityPoi", code } as const;
    GatePortal({ bridge, at: [entrance.x, entrance.y], onEnter });
    const tick = capture.mock.lastCall![0];
    function frame({ x, y }: { x: number; y: number }, moved: boolean) {
      Object.assign(player, { x, z: y, moved });
      tick({ clock: { elapsedTime: 1 } });
    }
    frame(INTERIORS[code]!.spawn, false);
    frame(at, false);
    frame(at, true);
    expect(emit).not.toHaveBeenCalled();
    frame({ x: at.x + 8, y: at.y }, true);
    frame(at, true);
    frame(at, true);
    expect(emit).toHaveBeenCalledExactlyOnceWith(onEnter);
  },
);
