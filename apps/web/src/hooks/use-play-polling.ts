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
  farmRef: { current: FarmState | null };
  visiting: VisitFarmData | null;
  /** Tăng sau mỗi thao tác chuồng để tải lại chuồng; tưới/gieo/thu không cần tải chuồng. */
  barnVersion: number;
  refreshFarm(bag: ReturnType<typeof loadPlayBag>): Promise<void>;
  refreshBadges(bag: ReturnType<typeof loadPlayBag>): Promise<void>;
  setError(message: string): void;
}

export function usePlayPolling({
  bridge, playerId, placeKnown, inFarm, level, farm, farmRef, visiting, barnVersion,
  refreshFarm, refreshBadges, setError,
}: PlayPollingOptions) {
  // Server mới tính READY: hẹn tải lại vườn ngay lúc ô sớm nhất tới giờ chín, khỏi chờ vòng 30 giây
  useEffect(() => {
    if (!inFarm || !farm || visiting) return;
    const now = Date.now() + farm.offset;
    const next = Math.min(
      ...farm.plots
        .filter((p) => p.status === "GROWING" && p.harvestDueAt)
        .map((p) => Date.parse(p.harvestDueAt!))
        .filter((due) => due > now),
    );
    if (!Number.isFinite(next)) return;
    // +500 ms bù lệch đồng hồ; quá 30 giây thì vòng polling lo
    const delay = next - now + 500;
    if (delay > 30_000) return;
    const id = setTimeout(() => void refreshFarm(loadPlayBag()).catch(() => undefined), delay);
    return () => clearTimeout(id);
  }, [inFarm, farm, visiting, refreshFarm]);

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

  // Mesh chuồng: tải khi vào vườn, sau thao tác chuồng (barnVersion) và mỗi 30 giây cho con vật lớn dần
  const farmReady = !!farm;
  useEffect(() => {
    if (!inFarm || !playerId || !level || !farmReady) return;
    let active = true;
    const send = (all: BarnView[], visit: boolean) => {
      const now = Date.now() + (farmRef.current?.offset ?? 0);
      bridge.send({
        type: "setBarns",
        level,
        visit,
        barns: all.map((b) => ({
          type: b.type,
          tier: b.tier,
          animals: b.animals.map((a) => a.species),
          scales: b.animals.map((a) => animalGrowthScale(a, now)),
          feedRatio: b.troughCapacity > 0 ? Math.min(1, b.feedPortions / b.troughCapacity) : 0,
        })),
      });
    };
    if (visiting) {
      // Chuồng thật của chủ vườn (API thăm vườn trả kèm)
      send(visiting.barns ?? [], true);
      return;
    }
    const load = () =>
      api<BarnView[]>("v1/livestock/barns")
        .then((all) => active && send(all, false))
        .catch(() => undefined);
    void load();
    const id = setInterval(() => {
      if (!document.hidden) void load();
    }, 30_000);
    return () => { active = false; clearInterval(id); };
  }, [bridge, inFarm, playerId, level, visiting, farmReady, farmRef, barnVersion]);
}
