import { expect, it, vi } from "vitest";
import { shipperClockNow } from "../src/hooks/use-shipper";

it("giữ bộ đếm giờ hẹn theo đồng hồ máy chủ khi đồng hồ máy người chơi nhảy", () => {
  const issuedAt = Date.parse("2026-12-07T09:00:00Z");
  const promisedAt = issuedAt + 72_000;
  const deadlineAt = issuedAt + 90_000;
  const clock = vi.spyOn(Date, "now").mockReturnValue(issuedAt);
  const elapsed = vi.spyOn(performance, "now").mockReturnValue(0);
  try {
    const offset = issuedAt - shipperClockNow();
    clock.mockReturnValue(issuedAt + 3_600_000);
    elapsed.mockReturnValue(1000);
    expect(promisedAt - (shipperClockNow() + offset)).toBe(71_000);
    elapsed.mockReturnValue(89_000);
    expect(promisedAt - (shipperClockNow() + offset)).toBeLessThan(0);
    expect(deadlineAt - (shipperClockNow() + offset)).toBe(1000);
  } finally {
    clock.mockRestore();
    elapsed.mockRestore();
  }
});
