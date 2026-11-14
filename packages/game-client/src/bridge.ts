import type { Quality } from "./world";

/** Lệnh HUD gửi xuống cảnh 3D. */
export type GameCommand =
  { type: "setQuality"; quality: Quality } | { type: "setHour"; hour: number };

/** Sự kiện cảnh 3D báo lên HUD. */
export type GameEvent =
  | { type: "ready"; backend: "WebGPU" | "WebGL2"; gpu: string }
  | { type: "fps"; fps: number }
  // Người chơi bấm vào NPC vườn (hoặc đứng gần bấm E): HUD mở bảng mua bán của NPC đó; id = khoá trong FARM_NPCS
  | { type: "openNpc"; npc: "sau" | "tin" };

type Listener<T> = (msg: T) => void;

/** Kênh 2 chiều giữa HUD (React) và cảnh 3D: HUD không đụng vào object Three.js, cảnh không đụng vào state React. */
export function createGameBridge() {
  const toGame = new Set<Listener<GameCommand>>();
  const toHud = new Set<Listener<GameEvent>>();
  const sub = <T>(set: Set<Listener<T>>, fn: Listener<T>) => {
    set.add(fn);
    return () => void set.delete(fn);
  };
  // HUD có thể gắn sau khi cảnh đã báo "ready": nhớ sự kiện mới nhất mỗi loại để gửi lại cho người đến sau
  const last = new Map<GameEvent["type"], GameEvent>();
  return {
    send: (cmd: GameCommand) => toGame.forEach((fn) => fn(cmd)),
    emit: (ev: GameEvent) => {
      last.set(ev.type, ev);
      toHud.forEach((fn) => fn(ev));
    },
    onCommand: (fn: Listener<GameCommand>) => sub(toGame, fn),
    onEvent: (fn: Listener<GameEvent>) => {
      last.forEach(fn);
      return sub(toHud, fn);
    },
  };
}
export type GameBridge = ReturnType<typeof createGameBridge>;
