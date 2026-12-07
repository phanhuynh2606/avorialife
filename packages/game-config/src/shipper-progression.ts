import { z } from "zod";
import { SHIPPER_APPRENTICE_TITLE } from "./shipper-content";
import { DAY_MS, DAYS_PER_WEEK, getGameWeekStart } from "./game-day";
import { CROPS_CONFIG } from "./crops";

const tripCount = z.number().int().positive().max(1_000_000);

export const shipperProgressionFields = {
  affinityPerDelivery: z.number().int().min(1).max(100).default(1),
  regularAfter: tripCount.default(5),
  regularGift: z.object({
    every: tripCount.default(10),
    seedCode: z.string().refine((code) => Object.hasOwn(CROPS_CONFIG, code), "Hãy chọn mã hạt giống trong danh mục").default("seed_carrot"),
    quantity: z.number().int().min(1).max(99).default(2),
  }).strict().default({}),
  tiers: z.tuple([tripCount, tripCount, tripCount, tripCount, tripCount])
    .refine((tiers) => tiers.every((trips, index) => trips > (tiers[index - 1] ?? 0)), "Số đơn của các bậc phải tăng dần")
    .default([30, 150, 600, 2_000, 6_000]),
  minTrips: tripCount.default(10),
};

export const SHIPPER_QUALIFYING_STARS = 4;
export const SHIPPER_WEEKLY_PLACES = 10;
export const SHIPPER_REGULAR_GREETING = "Lại gặp bạn rồi! Cảm ơn bạn ghé giao giúp tôi nhé.";

export const SHIPPER_TIER_STYLES = [
  { label: "Tập sự", title: SHIPPER_APPRENTICE_TITLE, palette: "Cam gạch", color: "#d65c41" },
  { label: "Quen tay", title: { code: "shipper_regular", name: "Shipper Quen tay" }, palette: "Xanh lá", color: "#6aa769" },
  { label: "Lành nghề", title: { code: "shipper_skilled", name: "Shipper Lành nghề" }, palette: "Xanh lam", color: "#639fc4" },
  { label: "Bậc thầy", title: { code: "shipper_master", name: "Shipper Bậc thầy" }, palette: "Tím", color: "#ab84cb" },
  { label: "Huyền thoại", title: { code: "shipper_legend", name: "Shipper Huyền thoại" }, palette: "Vàng", color: "#e2b654" },
] as const;

export function shipperCareerTier(completed: number, tiers: readonly number[]) {
  return tiers.filter((threshold) => completed >= threshold).length;
}

export function shipperWeekWindow(now: Date) {
  const start = getGameWeekStart(now);
  const span = DAY_MS * DAYS_PER_WEEK;
  return { start, end: new Date(+start + span), previous: new Date(+start - span) };
}
