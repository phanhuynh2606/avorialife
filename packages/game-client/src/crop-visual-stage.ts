import type { FarmPlotView } from "./bridge";

const GROWING_PROGRESS = 0.5;
const NEAR_RIPE_PROGRESS = 0.75;

export function cropVisualStage(
  plot: Pick<FarmPlotView, "status" | "cropKey" | "plantedAt" | "harvestDueAt">,
  now: number,
) {
  if (plot.status === "EMPTY" || !plot.cropKey) return { stage: -1, model: null } as const;
  if (plot.status === "WITHERED") return { stage: 4, model: "chin" } as const;
  if (plot.status === "READY") return { stage: 3, model: "chin" } as const;

  const planted = plot.plantedAt ? Date.parse(plot.plantedAt) : now;
  const due = plot.harvestDueAt ? Date.parse(plot.harvestDueAt) : now;
  const progress = due > planted ? (now - planted) / (due - planted) : GROWING_PROGRESS;
  if (progress < 0.15) return { stage: 0, model: null } as const;
  if (progress < GROWING_PROGRESS) return { stage: 1, model: "mam" } as const;
  // Đổi mesh ở đoạn cuối thời gian lớn, chờ trạng thái READY từ server mới vẽ cây chín.
  return { stage: 2, model: progress >= NEAR_RIPE_PROGRESS ? "gan_chin" : "lon" } as const;
}
