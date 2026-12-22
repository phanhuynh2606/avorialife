import { FOOD_CONFIG } from "@avoria/game-config";
import type { FarmPlotView } from "@avoria/game-client/bridge";
import type { FarmItem } from "../components/PlotPanel";

type Plot = Pick<FarmPlotView, "cropKey" | "status" | "harvestDueAt">;

export function tutorialFoodStage(items: Pick<FarmItem, "code" | "quantity">[], plots: Plot[]) {
  if (items.some((i) => i.code in FOOD_CONFIG.raw && i.quantity > 0)) return "eat";
  const carrots = plots.filter((p) => p.cropKey === "seed_carrot");
  if (carrots.some((p) => p.status === "READY")) return "harvest";
  // Chỉ cần ăn một món, không bắt gieo hết hạt còn dư.
  if (carrots.some((p) => p.status === "GROWING")) return "wait";
  if (!plots.some((p) => p.status === "EMPTY")) return "full";
  return items.some((i) => i.code === "seed_carrot" && i.quantity > 0) ? "plant" : "buy";
}

export function tutorialHarvestDue(plots: Plot[], now: number, carrotOnly: boolean) {
  const targets = carrotOnly ? plots.filter((p) => p.cropKey === "seed_carrot") : plots;
  return !targets.some((p) => p.status === "READY") &&
    targets.some((p) => p.status === "GROWING" && p.harvestDueAt && Date.parse(p.harvestDueAt) <= now);
}
