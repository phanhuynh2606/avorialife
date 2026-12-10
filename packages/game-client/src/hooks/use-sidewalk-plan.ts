import { HANOI_MAP, type HanoiMap } from "@avoria/game-config";
import { useEffect, useState } from "react";
import { planSidewalkLife, type SidewalkPlacement } from "../hanoi/sidewalk-plan";

const plans = new WeakMap<HanoiMap, Promise<SidewalkPlacement[]>>();

function loadPlan(map: HanoiMap) {
  let pending = plans.get(map);
  if (pending) return pending;
  pending = new Promise<SidewalkPlacement[]>(resolve => {
    let worker: Worker | undefined;
    let settled = false;
    const fallback = () => {
      if (settled) return;
      settled = true;
      worker?.terminate();
      resolve(planSidewalkLife(map));
    };
    try {
      worker = new Worker(new URL("../scene-geometry.worker.js", import.meta.url), { type: "module" });
      worker.onmessage = ({ data }: MessageEvent<{ sidewalk: SidewalkPlacement[] }>) => {
        if (!("sidewalk" in data)) return;
        if (settled) return;
        settled = true;
        worker?.terminate();
        resolve(data.sidewalk);
      };
      worker.onerror = event => {
        event.preventDefault();
        fallback();
      };
      worker.onmessageerror = fallback;
      worker.postMessage({ kind: "sidewalk", map: map === HANOI_MAP ? undefined : map });
    } catch {
      fallback();
    }
  });
  plans.set(map, pending);
  return pending;
}

export function useSidewalkPlan(map: HanoiMap) {
  const [result, setResult] = useState<{ map: HanoiMap; plan: SidewalkPlacement[] }>();
  useEffect(() => {
    let active = true;
    void loadPlan(map).then(plan => {
      if (active) setResult({ map, plan });
    });
    return () => { active = false; };
  }, [map]);
  return result?.map === map ? result.plan : undefined;
}
