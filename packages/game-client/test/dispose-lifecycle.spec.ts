import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useDispose } from "../src/hooks/use-dispose";

const lifecycle = vi.hoisted(() => ({ effects: [] as (() => () => void)[] }));
vi.mock("react", () => ({
  useEffect: (effect: () => () => void) => lifecycle.effects.push(effect),
}));
beforeEach(() => {
  vi.useFakeTimers();
  lifecycle.effects.length = 0;
});
afterEach(() => {
  vi.runOnlyPendingTimers();
  vi.useRealTimers();
});

it("keeps a pipeline alive across the StrictMode setup-cleanup-setup replay", () => {
  const pipeline = { dispose: vi.fn() };
  useDispose(pipeline, (value) => value.dispose());
  const setup = lifecycle.effects[0]!;
  setup()();
  const finalCleanup = setup();
  vi.runAllTimers();
  expect(pipeline.dispose).not.toHaveBeenCalled();
  finalCleanup();
  expect(pipeline.dispose).not.toHaveBeenCalled();
  vi.runAllTimers();
  expect(pipeline.dispose).toHaveBeenCalledOnce();
});

it("disposes the old pipeline while leaving its replacement alive", () => {
  const first = { dispose: vi.fn() },
    second = { dispose: vi.fn() };
  useDispose(first, (value) => value.dispose());
  lifecycle.effects[0]!()();
  useDispose(second, (value) => value.dispose());
  const cleanup = lifecycle.effects[1]!();
  vi.runAllTimers();
  expect(first.dispose).toHaveBeenCalledOnce();
  expect(second.dispose).not.toHaveBeenCalled();
  cleanup();
  vi.runAllTimers();
  expect(second.dispose).toHaveBeenCalledOnce();
});
