import { expect, it } from "vitest";
import { createGameBridge, type GameCommand, type GameEvent } from "../src/bridge";

it("reports only scene metrics and never replays a screenshot request", () => {
  const bridge = createGameBridge();
  bridge.send({ type: "captureFrame", done: () => {} });
  const commands: GameCommand[] = [];
  bridge.onCommand((command) => commands.push(command));
  expect(commands).toEqual([]);
  expect(bridge.frameStats).toBeUndefined();
  bridge.emit({ type: "ready", backend: "WebGL2", gpu: "test" });
  bridge.emit({ type: "fps", fps: 60, frameP95Ms: 19, stutterCount: 1, effectiveDpr: 1, dynamicScale: 1, quality: "Cao" });
  expect(bridge.frameStats).toEqual({
    backend: "WebGL2", gpu: "test", fps: 60, frameP95Ms: 19, stutterCount: 1, quality: "Cao",
  });
});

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

it("khôi phục trạng thái chở khách khi dựng lại cảnh và xóa sau khi trả khách", () => {
  const bridge = createGameBridge();
  const carrying = { type: "shipperPassenger", carrying: true } as const;
  const droppedOff = { type: "shipperPassenger", carrying: false } as const;
  bridge.send(carrying);

  const commands: GameCommand[] = [];
  const unsubscribe = bridge.onCommand((command) => commands.push(command));
  expect(commands).toEqual([carrying]);
  unsubscribe();

  bridge.send(droppedOff);
  bridge.onCommand((command) => commands.push(command));
  expect(commands).toEqual([carrying, droppedOff]);
});
