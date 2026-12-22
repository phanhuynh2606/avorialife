export const BRAKE_HEAT = {
  /**
   * Phanh gấp là giảm tốc hơn `share` × tốc độ tối đa, không dùng con số m/s² cố định:
   * nhả ga đã giảm tốc 0,29 × tốc độ tối đa × (1 + 0,2 × cấp động cơ), tức trên 6 m/s² ở hầu hết xe đã nâng cấp,
   * còn phanh hết lực thì từ 1,6 lần (động cơ gốc) đến 2,6 lần (động cơ cấp 3).
   */
  share: 0.9,
  /** Chỉ nóng khi đang nhanh hơn 40% tốc độ tối đa. */
  speed: 0.4,
  /** Nhiệt thêm mỗi giây phanh gấp; trừ phần nguội thì đỏ hết sau khoảng 0,4 s. */
  rise: 3,
  /** Nhiệt mất mỗi giây khi không phanh: nguội hết trong 3 s. */
  cool: 1 / 3,
} as const;

const unit = (value: number) => (Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0);

/** Nhiệt kẹp phanh 0..1 chỉ để kẹp phanh sáng đỏ; không đổi lực phanh. `speed`, `prevSpeed` theo m/s. */
export function brakeHeat(prev: number, speed: number, prevSpeed: number, maxSpeed: number, dt: number): number {
  const heat = unit(prev);
  // Khung không trôi thời gian hoặc số đọc được bị hỏng: giữ nguyên nhiệt thay vì lan NaN.
  if (!(dt > 0) || !Number.isFinite(speed) || !Number.isFinite(prevSpeed)) return heat;
  const hard =
    Math.abs(prevSpeed) - Math.abs(speed) > maxSpeed * BRAKE_HEAT.share * dt &&
    Math.abs(speed) > maxSpeed * BRAKE_HEAT.speed;
  return unit(heat + (hard ? BRAKE_HEAT.rise - BRAKE_HEAT.cool : -BRAKE_HEAT.cool) * dt);
}
