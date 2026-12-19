import type { SkylineData } from "../hanoi/skyline";
import { buildNhaOngGeometry, NHA_ONG_SIZE, type NhaOngVariant } from "../hanoi/nha-ong";
import { HANOI_MAP, type HanoiMap } from "@avoria/game-config";
import { useEffect, useState } from "react";
import { buildCityDetailPlan } from "../hanoi/city-detail-plan";
import { benchCandidates } from "../hanoi/HanoiPropsLayer";
import type { planStreetBenches } from "../hanoi/hanoi-benches";
import type { GeometryData } from "../geometry-transfer";
type Plan = ReturnType<typeof buildCityDetailPlan> & { flags?: GeometryData; skyline?: SkylineData; benches?: ReturnType<typeof planStreetBenches> };

const plans = new WeakMap<HanoiMap, Promise<Plan>>();

function loadPlan(map: HanoiMap, deferred: boolean) {
  let pending = plans.get(map);
  if (pending) return pending;
  pending = new Promise<Plan>(resolve => {
    let worker: Worker | undefined;
    let settled = false;
    const fallback = () => {
      if (settled) return;
      settled = true;
      worker?.terminate();
      resolve(buildCityDetailPlan(map));
    };
    try {
      worker = new Worker(new URL("../scene-geometry.worker.js", import.meta.url), { type: "module" });
      worker.onmessage = ({ data }: MessageEvent<{ details: Plan }>) => {
        if (!("details" in data)) return;
        if (settled) return;
        settled = true;
        worker?.terminate();
        resolve(data.details);
      };
      worker.onerror = event => {
        event.preventDefault();
        fallback();
      };
      worker.onmessageerror = fallback;
      worker.postMessage({ kind: "details", candidates: deferred ? benchCandidates() : undefined, map: map === HANOI_MAP ? undefined : map });
    } catch {
      fallback();
    }
  });
  plans.set(map, pending);
  return pending;
}

export function useCityDetailPlan(map: HanoiMap & { compactOverview?: boolean }, deferred = false) {
  const [result, setResult] = useState<{ map: HanoiMap; plan: Plan }>();
  useEffect(() => {
    let active = true;
    void loadPlan(map, deferred).then(plan => {
      if (active) setResult({ map, plan });
    });
    // Populate the existing house cache one variant per turn while the details worker runs.
    const variants = Object.keys(NHA_ONG_SIZE) as NhaOngVariant[];
    const warm = () => {
      const variant = variants.shift();
      if (!variant) return;
      buildNhaOngGeometry(variant, !!map.compactOverview && variant !== "goi-dau");
      if (variants.length) timer = setTimeout(warm, 0);
    };
    let timer = setTimeout(warm, 0);
    return () => { active = false; clearTimeout(timer); };
  }, [map, deferred]);
  return result?.map === map ? result.plan : undefined;
}
