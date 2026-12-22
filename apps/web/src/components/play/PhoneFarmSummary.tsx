"use client";

import { CROPS_CONFIG, LIVESTOCK_CONFIG } from "@avoria/game-config";
import type { FarmPlotView } from "@avoria/game-client/bridge";
import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import type { BarnView } from "../BarnPanel";

interface PhoneFarmSummaryProps {
  pets: readonly { id: string; name: string }[];
}

// Giữ cùng ưu tiên với bảng chuồng: lượt có sản phẩm được thu trước.
export const isHungry = (animal: BarnView["animals"][number]) => !animal.old && !animal.readyAt && !animal.pendingCycles;

interface FarmSummary {
  plots: FarmPlotView[];
  barns: BarnView[];
  trees: { wilted?: boolean; code: string; name: string; owned: boolean; ripe: boolean; readyAt: string | null }[];
}

export function usePhoneFarmSummary() {
  const [summary, setSummary] = useState<FarmSummary>();
  const [error, setError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    void Promise.all([
      api<{ plots: FarmPlotView[] }>("v1/farming/plots", options),
      api<BarnView[]>("v1/livestock/barns", options),
      api<{ trees: FarmSummary["trees"] }>("v1/trees", options),
    ])
      .then(([{ plots }, barns, { trees }]) => {
        if (!controller.signal.aborted) setSummary({ plots, barns, trees });
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, []);

  return { summary, error };
}

export function PhoneFarmSummary({ pets }: PhoneFarmSummaryProps) {
  const { summary, error } = usePhoneFarmSummary();
  if (error) return <p role="status">Không tải được vườn và chuồng.</p>;
  if (!summary) return <p role="status">Đang tải vườn và chuồng…</p>;
  const ripePlots = summary.plots.filter((plot) => plot.status === "READY");
  const ripeTrees = summary.trees.filter((tree) => tree.owned && tree.ripe);
  const barns = summary.barns.filter((barn) => barn.tier > 0);
  const hungryCount = barns.reduce((sum, barn) => sum + barn.animals.filter(isHungry).length, 0);

  return (
    <>
      <div className="ph-farm-stats" aria-label="Tóm tắt vườn">
        <div><b>{ripePlots.length}</b><small>Ô đất chín</small></div>
        <div><b>{ripeTrees.length}</b><small>Cây ăn quả chín</small></div>
        <div className={hungryCount ? "warn" : undefined}><b>{hungryCount}</b><small>Con vật đang đói</small></div>
        <div><b>{pets.length}</b><small>Thú cưng</small></div>
      </div>
      <article>
        <strong>Sẵn sàng thu hoạch</strong>
        {ripePlots.length + ripeTrees.length === 0 && (
          <p>Chưa có cây nào chín.</p>
        )}
        {ripePlots.map((plot) => (
          <p key={plot.plotIndex}>
            Ô {plot.plotIndex + 1} ·{" "}
            {CROPS_CONFIG[plot.cropKey ?? ""]?.name ?? "Cây trồng"}
          </p>
        ))}
        {ripeTrees.map((tree) => (
          <p key={tree.code}>{tree.name}</p>
        ))}
      </article>
      {barns.length === 0 && <article><p>Bạn chưa có chuồng nuôi.</p></article>}
      {barns.map((barn) => {
        const hungry = barn.animals.filter(isHungry);
        return (
          <article key={barn.type}>
            <strong>{LIVESTOCK_CONFIG[barn.type].name}</strong>
            <p>
              Thức ăn trong máng: {barn.feedPortions}/{barn.troughCapacity}
            </p>
            {hungry.length ? (
              hungry.map((animal) => (
                <p key={animal.id}>
                  {LIVESTOCK_CONFIG[animal.species].name} · Đói
                </p>
              ))
            ) : (
              <p>Không có con nào đói.</p>
            )}
          </article>
        );
      })}
      {pets.length > 0 && (
        <article>
          <strong>Thú cưng</strong>
          <p>{pets.map((pet) => pet.name).join(", ")}</p>
        </article>
      )}
    </>
  );
}
