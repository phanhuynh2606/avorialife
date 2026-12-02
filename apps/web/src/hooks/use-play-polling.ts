"use client";

import type { createGameBridge } from "@avoria/game-client/bridge";
import { useEffect } from "react";
import type { BarnView } from "../components/BarnPanel";
import type { VisitFarmData } from "../components/FriendsPanel";
import { api, ApiError } from "../lib/api";
import { loadPlayBag } from "../lib/play-inventory";
import { animalGrowthScale, type FarmState } from "./use-farm";

interface PlayPollingOptions {
  bridge: ReturnType<typeof createGameBridge>;
  playerId?: string;
  placeKnown: boolean;
  inFarm: boolean;
  level?: number;
  farm: FarmState | null;
  visiting: VisitFarmData | null;
  refreshFarm(bag: ReturnType<typeof loadPlayBag>): Promise<void>;
  refreshBadges(bag: ReturnType<typeof loadPlayBag>): Promise<void>;
  setError(message: string): void;
}

export function usePlayPolling({
  bridge, playerId, placeKnown, inFarm, level, farm, visiting,
  refreshFarm, refreshBadges, setError,
}: PlayPollingOptions) {
  useEffect(() => {
    if (!playerId || !placeKnown) return;
    let active = true;
    const refresh = () => {
      // HUD và vườn dùng chung một ảnh chụp túi đồ trong cùng lượt tải.
      const bag = loadPlayBag();
      if (inFarm) void refreshFarm(bag).catch((e) => {
        if (active) setError(e instanceof ApiError ? e.message : "Không tải được nông trại.");
      });
      void refreshBadges(bag);
    };
    refresh();
    const id = setInterval(() => {
      if (!document.hidden) refresh();
    }, 30_000);
    return () => { active = false; clearInterval(id); };
  }, [playerId, placeKnown, inFarm, refreshFarm, refreshBadges, setError]);

  // Mua, cho ăn và nâng chuồng đều làm mới dữ liệu vườn; chỉ cập nhật mesh chuồng khi ở vườn.
  useEffect(() => {
    if (!inFarm || !playerId || !level) return;
    if (visiting) {
      // Chưa có API xem chuồng nhà bạn, dùng ba chuồng bậc 1 trống.
      bridge.send({ type: "setBarns", level, visit: true, barns: ["CHICKEN", "COW", "PIG"].map((type) => ({ type, tier: 1, animals: [] })) });
      return;
    }
    if (!farm) return;
    let active = true;
    api<BarnView[]>("v1/livestock/barns")
      .then((all) => {
        if (!active) return;
        const now = Date.now() + farm.offset;
        bridge.send({
          type: "setBarns",
          level,
          visit: false,
          barns: all.map((b) => ({
            type: b.type,
            tier: b.tier,
            animals: b.animals.map((a) => a.species),
            scales: b.animals.map((a) => animalGrowthScale(a, now)),
            feedRatio: b.troughCapacity > 0 ? Math.min(1, b.feedPortions / b.troughCapacity) : 0,
          })),
        });
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [bridge, inFarm, playerId, level, visiting, farm]);
}
