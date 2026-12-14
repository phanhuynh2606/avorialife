// Nhịp ngồi/xuống ghế đá: đi tới trước ghế → quay lưng vào ghế → ngồi xuống; đứng dậy xong mới đi tiếp.
import { SIT_DOWN_SECONDS, STAND_UP_SECONDS } from "./npc-animation";

const TURN_RATE = 12;
// còn lệch dưới ngưỡng này là coi như đã quay xong
const TURN_SETTLED = 0.12;
// người chơi khác quá lâu mà chưa tới trước ghế thì bỏ lệnh ngồi
const APPROACH_SECONDS = 5;
// đi mãi không tới trước ghế (vướng gì đó) thì thôi không ngồi
const BENCH_WALK_SECONDS = 8;

export interface BenchMove {
  stage: "walk" | "turn" | "down" | "up";
  seconds: number;
}

/** Chỉ đếm thời gian bị kẹt. Đi từ sân ra ghế ngoài ngõ có thể mất hơn 8 giây. */
export function approachBench(
  move: BenchMove,
  dt: number,
  following: boolean,
  progressed: boolean,
  distance: number,
) {
  if (!following) {
    if (distance >= 0.15) return false;
    move.stage = "turn";
    move.seconds = 0;
    return true;
  }
  move.seconds = progressed ? 0 : move.seconds + dt;
  return move.seconds <= BENCH_WALK_SECONDS;
}

/** Tiến một khung sau khi đã tới trước ghế (bước đi "walk" do code di chuyển đảm nhiệm). */
export function stepBench(
  move: BenchMove,
  dt: number,
  yaw: { current: number },
  face: number,
): "seated" | "stood" | null {
  if (move.stage === "walk") return null;
  if (move.stage === "turn") {
    const turn = Math.atan2(
      Math.sin(face - yaw.current),
      Math.cos(face - yaw.current),
    );
    yaw.current += turn * Math.min(1, dt * TURN_RATE);
    if (Math.abs(turn) < TURN_SETTLED) {
      // dừng quay sớm vài độ: đặt thẳng hàng hẳn với ghế, tránh ngồi lệch hẳn hướng
      yaw.current = face;
      move.stage = "down";
      move.seconds = 0;
    }
    return null;
  }
  move.seconds += dt;
  if (
    move.seconds < (move.stage === "down" ? SIT_DOWN_SECONDS : STAND_UP_SECONDS)
  )
    return null;
  return move.stage === "down" ? "seated" : "stood";
}

export type RemoteBenchPhase = "approach" | "down" | "seated" | "up";
export interface RemoteBench {
  phase: RemoteBenchPhase;
  seconds: number;
}
/**
 * Vị trí server của người chơi khác so với ghế: "far" = lên xe hoặc chạy xa, "near" = chưa đứng yên
 * trước ghế, "front" = đang ở chỗ đứng trước ghế, "left" = đã rời chỗ đứng.
 */
export type BenchSpot = "far" | "near" | "front" | "left";

/**
 * Người chơi khác bấm "Ngồi": trước đó họ còn phải đi tới trước ghế, nên chờ đứng yên nơi đó mới diễn
 * clip ngồi; rời chỗ là diễn clip đứng dậy rồi mới bám theo vị trí server. Trả về null = thôi ngồi.
 */
export function stepRemoteBench(
  bench: RemoteBench,
  dt: number,
  spot: BenchSpot,
): RemoteBench | null {
  // lên xe/chạy xa: thôi ngồi ngay (đang đứng dậy thì cho clip chạy nốt)
  if (spot === "far" && bench.phase !== "up") return null;
  if (bench.phase === "approach") {
    if (spot === "front") return { phase: "down", seconds: 0 };
    bench.seconds += dt;
    return bench.seconds < APPROACH_SECONDS ? bench : null;
  }
  bench.seconds += dt;
  if (bench.phase === "down")
    return bench.seconds < SIT_DOWN_SECONDS
      ? bench
      : { phase: "seated", seconds: 0 };
  // ngồi hẳn rồi mà vị trí server rời chỗ đứng: đứng dậy
  if (bench.phase === "seated" && spot === "left")
    return { phase: "up", seconds: 0 };
  return bench.phase === "up" && bench.seconds >= STAND_UP_SECONDS
    ? null
    : bench;
}
