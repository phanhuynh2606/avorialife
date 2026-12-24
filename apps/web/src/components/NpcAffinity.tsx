"use client";

import React, { useEffect, useState } from "react";
import { AFFINITY_CONFIG, NPCS, affinityKey, npcShiftAt } from "@avoria/game-config";
import { cityHour } from "../lib/city-discovery";
import { useCityDiscovery } from "../lib/city-pin";
import { api } from "../lib/api";

interface Row { npc: string; points: number; tier: string | null; next: { min: number; name: string } | null }

export const NPC_TALK_COMPLETED = "avoria:npc-talk-completed";

/** Dòng Độ thân với NPC đứng ở POI (28.2 mục 6): điểm, mốc hiện tại và còn bao nhiêu tới mốc sau. */
export function NpcAffinity({ poiCode }: { poiCode: string }) {
  const hour = useCityDiscovery()?.hour ?? cityHour();
  const npc = NPCS.find((n) => npcShiftAt(n, hour)?.poi === poiCode);
  const [row, setRow] = useState<Row | null>(null);
  useEffect(() => {
    if (!npc) return;
    const key = affinityKey(npc.code);
    let request: AbortController | undefined;
    function load() {
      request?.abort();
      const controller = new AbortController();
      request = controller;
      void api<Row[]>("v1/city/affinity", { signal: controller.signal })
        .then((rows) => {
          if (!controller.signal.aborted)
            setRow(rows.find((r) => r.npc === key) ?? { npc: key, points: 0, tier: null, next: AFFINITY_CONFIG.tiers[0]! });
        })
        .catch(() => undefined);
    }
    function onTalkCompleted(event: Event) {
      if (event instanceof CustomEvent && event.detail === poiCode) load();
    }
    window.addEventListener(NPC_TALK_COMPLETED, onTalkCompleted);
    load();
    return () => {
      request?.abort();
      window.removeEventListener(NPC_TALK_COMPLETED, onTalkCompleted);
    };
  }, [npc, poiCode]);
  if (!npc || row?.npc !== affinityKey(npc.code)) return null;
  return (
    <p className="npc-affinity">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img key={npc.code} className="npc-portrait" src={`/icons/npc/${npc.code}.webp?v=2`} alt=""
        onError={({ currentTarget }) => { currentTarget.hidden = true; }} />{" "}
      Độ thân với {npc.name}: <b>{row.points}</b>{row.tier && ` · ${row.tier}`}
      {row.next && <small> (còn {row.next.min - row.points} tới “{row.next.name}”)</small>}
    </p>
  );
}
