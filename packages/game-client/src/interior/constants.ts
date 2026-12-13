import { DRIVING_PRECINCTS } from "@avoria/game-config";

// Cao độ mặt ván và mép trước đo trên park-bench.glb, tính từ gốc model.
export const PARK_BENCH_HEIGHT = 0.446;
export const LOBBY_BENCH_BASE = 0.015;

export const LOBBY_BENCHES = [-1, 1].map((side) => ({
  x: 162 + side * 4.3,
  z: 114.7,
  yaw: 0,
}));

function yardBench({
  gate,
}: typeof DRIVING_PRECINCTS.A1 | typeof DRIVING_PRECINCTS.B) {
  return { x: gate.x + 9, z: gate.y - 4.7, yaw: 0 };
}

export const YARD_BENCHES = {
  A1: [yardBench(DRIVING_PRECINCTS.A1)],
  B: [yardBench(DRIVING_PRECINCTS.B)],
} as const;
