import { NPC_ACTION, type NpcAction } from "./npc-animation";

export const NPC_SEAT_TRANSITION_SECONDS = 0.48;
const WALK_SECONDS = 1.45;
const TURN_SECONDS = 0.38;

interface NpcSeatState {
  action: NpcAction;
  progress: number;
  wait: number;
}

export const SEATED_NPC: NpcSeatState = {
  action: NPC_ACTION.SIT,
  progress: 0,
  wait: 0,
};

export function advanceNpcSeat(
  state: NpcSeatState,
  near: boolean,
  delta: number,
): NpcSeatState {
  if (state.wait > 0)
    return { ...state, wait: Math.max(0, state.wait - delta) };
  if (near && state.action === NPC_ACTION.SIT) {
    return {
      ...state,
      action: NPC_ACTION.STAND_UP,
      wait: NPC_SEAT_TRANSITION_SECONDS,
    };
  }

  const target = near ? 1 : 0;
  if (state.progress !== target) {
    const step = delta / WALK_SECONDS;
    const progress = near
      ? Math.min(1, state.progress + step)
      : Math.max(0, state.progress - step);
    return { action: NPC_ACTION.WALK, progress, wait: 0 };
  }
  if (!near && state.action === NPC_ACTION.WALK) {
    return { ...state, action: NPC_ACTION.IDLE, wait: TURN_SECONDS };
  }
  const action = near ? NPC_ACTION.GREET : NPC_ACTION.SIT;
  return state.action === action ? state : { ...state, action };
}
