"use client";

import { LIVESTOCK_CONFIG } from "@avoria/game-config";
import { useCallback, useRef, useState } from "react";
import { playSound } from "@avoria/game-client/audio";
import type { createGameBridge, FarmPlotView } from "@avoria/game-client/bridge";
import type { BarnView } from "../components/BarnPanel";
import { api } from "../lib/api";
import type { FarmItem, TreeView } from "../components/PlotPanel";
import type { VisitFarmData } from "../components/FriendsPanel";
import { loadPlayBag } from "../lib/play-inventory";

export type FarmState = { mastery?: Record<string,number>; plots: FarmPlotView[]; trees: TreeView[]; items: FarmItem[]; offset: number };
type Bridge = ReturnType<typeof createGameBridge>;

/** Vườn nhà + vườn bạn đang thăm, đồng bộ sang cảnh 3D. Ref giữ bản mới nhất cho callback/sự kiện cảnh đọc không bị cũ. */
export function useFarm(bridge: Bridge) {
  const [farm, setFarm] = useState<FarmState | null>(null);
  const farmRef = useRef<FarmState | null>(null);
  const [visiting, setVisiting] = useState<VisitFarmData | null>(null);
  const visitingRef = useRef<VisitFarmData | null>(null);

  const sendFarm = useCallback((value: FarmState) => {
    bridge.send({ type: "setFarm", plots: value.plots, unlocked: value.plots.length, trees: value.trees, serverNow: new Date(Date.now() + value.offset).toISOString() });
  }, [bridge]);

  const sendVisitFarm = useCallback((visit: VisitFarmData) => {
    const offset = farmRef.current?.offset ?? 0;
    bridge.send({ type: "setFarm", plots: visit.plots, unlocked: visit.plots.length, trees: visit.trees ?? [], serverNow: new Date(Date.now() + offset).toISOString() });
    bridge.send({ type: "setDecor", items: visit.decor ?? [], edit: null });
  }, [bridge]);

  const commitFarm = useCallback((next: FarmState) => {
    const previous = farmRef.current;
    if (!visitingRef.current && previous && next.plots.some((plot) =>
      plot.status === "READY" && previous.plots.some((old) =>
        old.plotIndex === plot.plotIndex && old.plantedAt === plot.plantedAt && old.status === "GROWING"
      )
    )) playSound("farm_ripe");
    farmRef.current = next;
    setFarm(next);
    if (!visitingRef.current) sendFarm(next);
  }, [sendFarm]);

  const commitVisit = useCallback((next: VisitFarmData | null) => {
    visitingRef.current = next;
    setVisiting(next);
    if (next) sendVisitFarm(next);
    else if (farmRef.current) sendFarm(farmRef.current);
  }, [sendFarm, sendVisitFarm]);

  // vẽ trước kết quả thao tác lên ô (chờ server ~1 giây mới thấy là chậm); lần tải lại sau sẽ ghi đè bằng dữ liệu thật
  const patchPlot = useCallback((plotIndex: number, patch: Partial<FarmPlotView>) => {
    const apply = <T extends { plots: FarmPlotView[] }>(v: T): T => ({ ...v, plots: v.plots.map((p) => (p.plotIndex === plotIndex ? { ...p, ...patch } : p)) });
    if (visitingRef.current) return commitVisit(apply(visitingRef.current));
    if (farmRef.current) commitFarm(apply(farmRef.current));
  }, [commitFarm, commitVisit]);

  const patchPlots = useCallback((patches: Map<number, Partial<FarmPlotView>>) => {
    const cur = farmRef.current;
    if (cur) commitFarm({ ...cur, plots: cur.plots.map((p) => ({ ...p, ...patches.get(p.plotIndex) })) });
  }, [commitFarm]);

  const refreshFarm = useCallback(async (bag = loadPlayBag()) => {
    let serverDate: string | null = null;
    const [plots, trees, items] = await Promise.all([
      api<{ mastery?: Record<string,number>; plots: FarmPlotView[] }>("v1/farming/plots", undefined, (date) => { serverDate = date; }),
      api<{ trees: TreeView[] }>("v1/trees"),
      bag,
    ]);
    const parsed = serverDate ? Date.parse(serverDate) : NaN;
    const value = { mastery: plots.mastery, plots: plots.plots, trees: trees.trees, items, offset: Number.isFinite(parsed) ? parsed - Date.now() : 0 };
    commitFarm(value);
  }, [commitFarm]);

  // Tải lại vườn bạn đang thăm; bỏ kết quả nếu người chơi đã sang vườn khác trong lúc chờ
  const refreshVisit = useCallback(async () => {
    const cur = visitingRef.current;
    if (!cur) return;
    const next = await api<VisitFarmData>(`v1/farms/${encodeURIComponent(cur.owner.username)}`).catch(() => null);
    if (next && visitingRef.current?.owner.username === cur.owner.username) commitVisit(next);
  }, [commitVisit]);

  // cảnh 3D dựng lại thì gửi lại vườn đang hiện
  const resendScene = useCallback(() => {
    if (visitingRef.current) sendVisitFarm(visitingRef.current);
    else if (farmRef.current) sendFarm(farmRef.current);
  }, [sendFarm, sendVisitFarm]);

  return { farm, farmRef, visiting, visitingRef, setVisit: commitVisit, patchPlot, patchPlots, refreshFarm, refreshVisit, resendScene };
}

const BABY_ANIMAL_SCALE = 0.58;

/** Vật nuôi mới mua lớn dần trong chu kỳ đầu, chỉ áp dụng khi hiển thị. */
export function animalGrowthScale(a: BarnView["animals"][number], now: number) {
  const cfg = LIVESTOCK_CONFIG[a.species];
  const cycleMs = cfg.cycleMinutes * 60_000;
  if (cfg.kind === "MEAT") {
    if (a.pendingCycles > 0) return 1;
    if (!a.readyAt) return BABY_ANIMAL_SCALE;
    const p = Math.min(1, Math.max(0, 1 - (Date.parse(a.readyAt) - now) / cycleMs));
    return BABY_ANIMAL_SCALE + (1 - BABY_ANIMAL_SCALE) * p;
  }
  if (!a.createdAt) return 1;
  const p = Math.min(1, Math.max(0, (now - Date.parse(a.createdAt)) / cycleMs));
  return BABY_ANIMAL_SCALE + (1 - BABY_ANIMAL_SCALE) * p;
}
