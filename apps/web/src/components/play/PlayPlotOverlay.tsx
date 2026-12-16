"use client";

import { useState, type ComponentProps } from "react";
import { PlotPanel } from "../PlotPanel";
import { NpcShopPanel } from "./PlayPanels";

type Props = Omit<ComponentProps<typeof PlotPanel>, "onBuySupplies"> &
  Pick<ComponentProps<typeof NpcShopPanel>, "gold" | "gems" | "onBalancePatch">;

export function PlayPlotOverlay({
  gold,
  gems,
  onBalancePatch,
  ...plot
}: Props) {
  const [category, setCategory] = useState<"seed" | "fert">();

  if (category) {
    return (
      <NpcShopPanel
        npc="sau"
        initialCategory={category}
        season={plot.season}
        level={plot.level}
        gold={gold}
        gems={gems}
        onClose={() => setCategory(undefined)}
        onChanged={() => void plot.onChanged().catch(() => undefined)}
        onBalancePatch={onBalancePatch}
        onToast={plot.onError}
      />
    );
  }

  return <PlotPanel {...plot} onBuySupplies={setCategory} />;
}
