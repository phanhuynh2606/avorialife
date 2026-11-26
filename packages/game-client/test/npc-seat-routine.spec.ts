import { expect, test } from "vitest";
import { NPC_ACTION } from "../src/npc-animation";
import { advanceNpcSeat, SEATED_NPC } from "../src/npc-seat-routine";

test("the NPC stands up, walks to greet, then turns before sitting down again", () => {
  let state = advanceNpcSeat(SEATED_NPC, true, 0.01);
  expect(state).toMatchObject({ action: NPC_ACTION.STAND_UP, progress: 0 });
  state = advanceNpcSeat(state, true, 0.5);
  state = advanceNpcSeat(state, true, 0.5);
  expect(state.action).toBe(NPC_ACTION.WALK);
  expect(state.progress).toBeGreaterThan(0);
  expect(state.progress).toBeLessThan(1);
  state = advanceNpcSeat(state, true, 2);
  state = advanceNpcSeat(state, true, 0.01);
  expect(state).toMatchObject({ action: NPC_ACTION.GREET, progress: 1 });

  state = advanceNpcSeat(state, false, 0.5);
  expect(state.action).toBe(NPC_ACTION.WALK);
  expect(state.progress).toBeLessThan(1);
  state = advanceNpcSeat(state, false, 2);
  state = advanceNpcSeat(state, false, 0.01);
  expect(state).toMatchObject({ action: NPC_ACTION.IDLE, progress: 0 });
  state = advanceNpcSeat(state, false, 0.5);
  expect(advanceNpcSeat(state, false, 0.01)).toEqual(SEATED_NPC);
});

test("leaving during the approach returns the NPC along the same path", () => {
  let state = advanceNpcSeat(SEATED_NPC, true, 0.01);
  state = advanceNpcSeat(state, true, 0.5);
  state = advanceNpcSeat(state, true, 0.5);
  const returning = advanceNpcSeat(state, false, 0.25);
  expect(returning.action).toBe(NPC_ACTION.WALK);
  expect(returning.progress).toBeGreaterThan(0);
  expect(returning.progress).toBeLessThan(state.progress);
});
