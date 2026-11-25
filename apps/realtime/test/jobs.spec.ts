import { describe, expect, it } from "vitest";
import { JOBS_CONFIG as J, POIS, isWalkable } from "@avoria/game-config";
import { sessionComplete, sessionXu, startSession, stepSession, type JobSession } from "../src/jobs/session";

// rng cố định để tuyến/túi rác tái lập được
const seeded = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const at = (code: string) => POIS.find((p) => p.code === code)!.at;

describe("Làm thêm ngoài phố", () => {
  it("Dọn rác: phải đứng ở khu, túi rác đủ số, đều ở chỗ đi được", () => {
    const area = J.cleanup.areas[0];
    expect(startSession("cleanup", area, { x: 0, y: 0 }, 0, seeded())).toBeTypeOf("string");
    expect(startSession("cleanup", "khong_co", at(area), 0, seeded())).toBeTypeOf("string");
    for (const a of J.cleanup.areas) {
      const s = startSession("cleanup", a, at(a), 0, seeded()) as JobSession;
      expect(s.points.length, a).toBe(J.cleanup.bags);
      expect(s.points.every(isWalkable)).toBe(true);
    }
  });

  it("Dọn rác: đi ngang qua túi là nhặt, nhặt hết là xong, Xu cố định", () => {
    const area = J.cleanup.areas[0];
    const s = startSession("cleanup", area, at(area), 0, seeded()) as JobSession;
    expect(stepSession(s, { x: -999, y: -999 })).toBe(false);
    for (const p of s.points) expect(stepSession(s, p)).toBe(true);
    expect(sessionComplete(s)).toBe(true);
    expect(sessionXu(s, 1)).toBe(J.cleanup.xu);
  });

  it("Phát báo: nhận ở Nhà Văn Hóa, giao đúng thứ tự, nhanh nhiều Xu hơn chậm", () => {
    expect(startSession("paper", undefined, { x: 0, y: 0 }, 0, seeded())).toBeTypeOf("string");
    const s = startSession("paper", undefined, at(J.paper.poi), 0, seeded()) as JobSession;
    expect(s.points).toHaveLength(J.paper.stops);
    expect(stepSession(s, s.points[1]!)).toBe(false); // nhảy cóc không tính
    s.points.forEach((p) => expect(stepSession(s, p)).toBe(true));
    expect(sessionComplete(s)).toBe(true);
    expect(sessionXu(s, s.parMs)).toBe(J.paper.xuMax);
    expect(sessionXu(s, s.endsAt)).toBe(J.paper.xuMin);
    expect(sessionXu(s, s.parMs * 1.5)).toBeGreaterThan(J.paper.xuMin);
    expect(sessionXu(s, s.parMs * 1.5)).toBeLessThan(J.paper.xuMax);
  });
});
