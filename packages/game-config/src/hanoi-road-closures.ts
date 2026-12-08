import { z } from "zod";
import type { HanoiPoint as Point } from "./hanoi-map";

export const HanoiRoadClosuresSchema = z.array(
  z
    .object({
      west: z.number().finite(),
      east: z.number().finite(),
      north: z.number().finite(),
      south: z.number().finite(),
    })
    .strict()
    .refine((area) => area.west < area.east, {
      path: ["east"],
      message: "Phải nằm phía đông mép tây",
    })
    .refine((area) => area.north < area.south, {
      path: ["south"],
      message: "Phải nằm phía nam mép bắc",
    }),
);

export type HanoiRoadClosure = z.infer<typeof HanoiRoadClosuresSchema>[number];

// Tọa độ mét theo HANOI_MAP. Xóa vùng khỏi danh sách khi đường mở lại.
export const HANOI_ROAD_CLOSURES: readonly HanoiRoadClosure[] =
  HanoiRoadClosuresSchema.parse([]);

export function roadClosureClearance(closures: readonly HanoiRoadClosure[]) {
  return (a: Point, b: Point) =>
    !closures.some(({ west, east, north, south }) => {
      let start = 0;
      let end = 1;
      for (const [from, to, min, max] of [
        [a.x, b.x, west, east],
        [a.y, b.y, north, south],
      ] as const) {
        if (from === to) {
          if (from < min || from > max) return false;
          continue;
        }
        const first = (min - from) / (to - from);
        const last = (max - from) / (to - from);
        start = Math.max(start, Math.min(first, last));
        end = Math.min(end, Math.max(first, last));
        if (start > end) return false;
      }
      return true;
    });
}
