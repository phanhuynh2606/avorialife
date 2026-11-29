import { expect, it } from "vitest";
import { createGameBridge, type GameEvent } from "../src/bridge";

it("replays the latest loading state when the game UI subscribes again", () => {
  const bridge = createGameBridge();
  const loading = { type: "sceneLoading", active: true, label: "Đang chuyển tầng…" } as const;
  const finished = { type: "sceneLoading", active: false } as const;

  bridge.emit(loading);
  const events: GameEvent[] = [];
  const unsubscribe = bridge.onEvent((event) => events.push(event));
  expect(events).toEqual([loading]);
  unsubscribe();

  bridge.emit(finished);
  const nextEvents: GameEvent[] = [];
  bridge.onEvent((event) => nextEvents.push(event));
  expect(nextEvents).toEqual([finished]);
});
