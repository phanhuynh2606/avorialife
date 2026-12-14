import { expect, test } from "vitest";
import { SIT_DOWN_SECONDS, STAND_UP_SECONDS } from "../src/npc-animation";
import {
  approachBench,
  stepBench,
  stepRemoteBench,
  type BenchMove,
  type RemoteBench,
} from "../src/bench-transition";

const DT = 1 / 60;
test("bench: a long walk through the garden gate keeps the sit request until arrival", () => {
  const move: BenchMove = { stage: "walk", seconds: 0 };
  for (let i = 0; i < 600; i++)
    expect(approachBench(move, DT, true, true, 15 - i * 1.5 * DT)).toBe(true);
  expect(approachBench(move, DT, false, false, 0.05)).toBe(true);
  expect(move.stage).toBe("turn");
});

test("bench: stop waiting when blocked or redirected away from the seat", () => {
  const move: BenchMove = { stage: "walk", seconds: 0 };
  expect(approachBench(move, DT, false, true, 2)).toBe(false);
  expect(approachBench(move, 9, true, false, 2)).toBe(false);
});

const offBy = (yaw: number, face: number) =>
  Math.abs(Math.atan2(Math.sin(yaw - face), Math.cos(yaw - face)));
// Xoay tới khi quay xong rồi trả về số giây đã tốn
const turning = (from: number, face: number) => {
  const move: BenchMove = { stage: "turn", seconds: 0 };
  const yaw = { current: from };
  let seconds = 0, minAbs = Infinity;
  while (move.stage === "turn" && seconds < 2) {
    stepBench(move, DT, yaw, face);
    seconds += DT;
    minAbs = Math.min(minAbs, Math.abs(yaw.current));
  }
  return { move, yaw: yaw.current, seconds, minAbs };
};
// Tính số giây (bước DT) cho tới khi `done` đúng, tối đa 3 giây
const playRemote = (step: () => void, done: () => boolean) => {
  let seconds = 0;
  while (!done() && seconds < 3) {
    step();
    seconds += DT;
  }
  return seconds;
};

test("bench: turns to face away from the bench the short way before sitting down", () => {
  // đang nhìn thẳng vào ghế
  const around = turning(0, Math.PI);
  expect(around.move.stage).toBe("down");
  // quay xong thì thẳng hàng hẳn với ghế (không lệch vài độ)
  expect(around.yaw).toBe(Math.PI);
  expect(around.seconds).toBeLessThan(0.6);
  // lệch một chút: quay tắt, không vòng ra phía trước ghế
  const slight = turning(Math.PI * 0.9, -Math.PI * 0.9);
  expect(slight.move.stage).toBe("down");
  expect(slight.seconds).toBeLessThan(0.2);
  expect(slight.yaw).toBe(-Math.PI * 0.9);
  // góc xoay không bao giờ nhỏ đi: không vòng qua phía trước ghế
  expect(slight.minAbs).toBeGreaterThan(2.8);
});

test("bench: seated only once the sit-down clip has played", () => {
  const move: BenchMove = { stage: "down", seconds: 0 };
  const yaw = { current: 1 };
  let event: ReturnType<typeof stepBench> = null;
  for (let t = 0; t < SIT_DOWN_SECONDS - 0.02; t += 1 / 30)
    event = stepBench(move, 1 / 30, yaw, 5);
  expect(event).toBeNull();
  expect(yaw.current).toBe(1);
  expect(stepBench(move, DT, yaw, 5)).toBe("seated");
});

test("bench: walking resumes only after the stand-up clip", () => {
  const move: BenchMove = { stage: "up", seconds: 0 };
  const yaw = { current: 1 };
  let event: ReturnType<typeof stepBench> = null;
  for (let t = 0; t < STAND_UP_SECONDS - 0.02; t += 1 / 30)
    event = stepBench(move, 1 / 30, yaw, 1);
  expect(event).toBeNull();
  expect(stepBench(move, DT, yaw, 1)).toBe("stood");
});

test("bench: the walk to the bench is driven by the movement code, not by the step", () => {
  const move: BenchMove = { stage: "walk", seconds: 0 };
  const yaw = { current: 1 };
  expect(stepBench(move, DT, yaw, 2)).toBeNull();
  expect(move).toEqual({ stage: "walk", seconds: 0 });
  expect(yaw.current).toBe(1);
});

// Vị trí server của người đó so với ghế: "far" = lên xe/chạy xa, "near" = chưa đứng yên trước ghế,
// "front" = đang ở chỗ đứng trước ghế, "left" = đã rời chỗ đứng
test("remote bench: sits once the other player settles in front, stands when they leave", () => {
  let bench: RemoteBench | null = { phase: "approach", seconds: 0 };
  expect(stepRemoteBench(bench, DT, "near")!.phase).toBe("approach");
  // đi vòng qua chỗ khác để tới trước ghế: vẫn chờ
  expect(stepRemoteBench(bench, DT, "left")!.phase).toBe("approach");
  bench = stepRemoteBench(bench, DT, "front");
  expect(bench!.phase).toBe("down");
  // chuyển sang ngồi đúng khi clip ngồi xuống chạy xong (không sớm hơn)
  expect(
    playRemote(
      () => (bench = stepRemoteBench(bench, DT, "front")),
      () => bench!.phase !== "down",
    ),
  ).toBeCloseTo(SIT_DOWN_SECONDS, 1);
  expect(bench!.phase).toBe("seated");
  // gói vị trí nhích chút không làm đứng dậy
  bench = stepRemoteBench(bench, DT, "near");
  expect(bench!.phase).toBe("seated");
  bench = stepRemoteBench(bench, DT, "left");
  expect(bench!.phase).toBe("up");
  // đã đi thật rồi (thậm chí lên xe): clip đứng dậy vẫn chạy nốt đúng thời lượng
  expect(
    playRemote(
      () => (bench = stepRemoteBench(bench, DT, "far")),
      () => bench === null,
    ),
  ).toBeCloseTo(STAND_UP_SECONDS, 1);
});

test("remote bench: gives up when the player rides off or never reaches the bench", () => {
  expect(
    stepRemoteBench({ phase: "approach", seconds: 0 }, DT, "far"),
  ).toBeNull();
  expect(stepRemoteBench({ phase: "down", seconds: 0 }, DT, "far")).toBeNull();
  expect(
    stepRemoteBench({ phase: "seated", seconds: 0 }, DT, "far"),
  ).toBeNull();
  let bench: RemoteBench | null = { phase: "approach", seconds: 0 };
  for (let t = 0; t < 4 && bench; t += DT)
    bench = stepRemoteBench(bench, DT, "near");
  expect(bench!.phase).toBe("approach");
  for (let t = 0; t < 2 && bench; t += DT)
    bench = stepRemoteBench(bench, DT, "near");
  expect(bench).toBeNull();
});
