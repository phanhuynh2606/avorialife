import { FOOD_CONFIG, JOBS_CONFIG } from "@avoria/game-config";
import type { FarmState } from "../hooks/use-farm";

interface TutorialTarget {
  action?: "sell" | "eat" | "buy" | "extra" | "gift" | "wait" | "city";
  label?: string;
  hint?: string;
  plotIndex?: number;
}

export function tutorialTarget(
  code: string | null,
  farm: FarmState | null,
  giftReady: boolean,
  inCity = false,
): TutorialTarget {
  if (!code || !farm) return {};
  const { plots, items } = farm;
  const empty = plots.find((p) => p.status === "EMPTY");
  const ripe = plots.find((p) => p.status === "READY");
  const wheat = items.some((i) => i.code === "seed_wheat" && i.quantity > 0);
  const sow = {
    label: "Gieo Lúa Mì",
    plotIndex: empty?.plotIndex,
    hint: "Bấm để tới ô đất và gieo Lúa Mì",
  };
  if (code === "tut_plant" || code === "tut_care") return sow;
  if (code === "tut_sell")
    return {
      action: "sell",
      label: "Bán cho Anh Tín",
      hint: "Bấm để bán nông sản cho Anh Tín",
    };
  if (code === "tut_harvest") {
    if (ripe)
      return {
        plotIndex: ripe.plotIndex,
        hint: "Chín rồi! Bấm để tới ô thu hoạch",
      };
  } else if (code === "tut_eat_city") {
    const food = items.find((i) => FOOD_CONFIG.raw[i.code] && i.quantity > 0);
    if (food)
      return {
        action: "eat",
        label: "Mở Túi để ăn",
        hint: `Mở Túi → chọn ${food.name} → Dùng`,
      };
    const carrot = plots.find(
      (p) => p.cropKey === "seed_carrot" && p.status === "READY",
    );
    if (carrot)
      return {
        label: "Thu Cà Rốt",
        plotIndex: carrot.plotIndex,
        hint: "Bấm để thu Cà Rốt",
      };
    if (
      !plots.some((p) => p.cropKey === "seed_carrot" && p.status === "GROWING")
    ) {
      if (!items.some((i) => i.code === "seed_carrot" && i.quantity > 0))
        return {
          action: "buy",
          label: "Mua Hạt Cà Rốt",
          hint: "Bấm để mua Hạt Cà Rốt ở Chú Sáu",
        };
      if (empty)
        return {
          label: "Gieo Cà Rốt",
          plotIndex: empty.plotIndex,
          hint: "Bấm để tới ô đất và gieo Cà Rốt",
        };
    }
    if (ripe)
      return {
        action: "extra",
        label: "Thu cây chín",
        plotIndex: ripe.plotIndex,
        hint: "Thu cây đã chín để lấy XP",
      };
  } else return {};

  if (giftReady)
    return {
      action: "gift",
      label: "Quà điểm danh",
      hint: "Trong lúc chờ, bấm nhận quà điểm danh",
    };
  if (
    code === "tut_eat_city" &&
    plots.some((p) => p.cropKey === "seed_carrot" && p.status === "GROWING")
  )
    return {
      action: "city",
      label: inCity ? "Tìm quán Bà Tư" : "Ra phố gặp Bà Tư",
      hint: `${inCity ? "Chỉ đường đến quán trà" : "Ra phố gặp Bà Tư"} · Cấp ${JOBS_CONFIG.unlockLevel} mở việc làm thêm`,
    };
  if (empty && wheat)
    return { ...sow, action: "extra", hint: "Gieo thêm Lúa Mì trong lúc chờ" };
  return {
    action: "wait",
    label: "Xem giờ thu",
    plotIndex: plots.find((p) => p.status === "GROWING")?.plotIndex,
    hint: `Bấm xem giờ thu hoạch · Cấp ${JOBS_CONFIG.unlockLevel} ra phố làm thêm kiếm Xu`,
  };
}
