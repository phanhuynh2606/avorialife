"use client";

import { ApiRoutes } from "@avoria/contracts";
import { useEffect, useMemo, useState } from "react";
import type { KitchenData } from "../components/KitchenPanel";
import { api } from "../lib/api";

export function useFarmKitchen(active: boolean, serverOffset: number) {
  const [data, setData] = useState<KitchenData | null>(null);
  useEffect(() => {
    if (!active) {
      setData(null);
      return;
    }
    let current = true;
    // Bếp tự đếm theo finishAt; chỉ tải lại khi về vườn hoặc đóng bảng bếp.
    void api<KitchenData>(ApiRoutes.KITCHEN.BASE)
      .then((next) => { if (current) setData(next); })
      .catch(() => { if (current) setData(null); });
    return () => { current = false; };
  }, [active]);

  return useMemo(() => {
    if (!active || !data?.unlocked) return undefined;
    return data.stoves.flatMap(({ cooking }) => cooking ? [{
      label: data.recipes.find(({ code }) => code === cooking.recipeCode)?.name ?? cooking.recipeCode,
      finishAt: cooking.ready ? 0 : Date.parse(cooking.finishAt) - serverOffset,
    }] : []);
  }, [active, data, serverOffset]);
}
