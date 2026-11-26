"use client";

import React, { useEffect, useState } from "react";
import { AFFINITY_CONFIG, NPCS, affinityKey } from "@avoria/game-config";
import { api } from "../lib/api";

interface Row { npc: string; points: number; tier: string | null; next: { min: number; name: string } | null }

/** Dòng Độ thân với NPC đứng ở POI (28.2 mục 6): điểm, mốc hiện tại và còn bao nhiêu tới mốc sau. */
export function NpcAffinity({ poiCode }: { poiCode: string }) {
  const npc = NPCS.find((n) => n.schedule.some((s) => s.poi === poiCode));
  const [row, setRow] = useState<Row | null>(null);
  useEffect(() => {
    if (!npc) return;
    // trễ chút để npc/talk (gửi lúc mở bảng) cộng thân trước khi đọc
    const t = window.setTimeout(() => {
      void api<Row[]>("v1/city/affinity").then((rows) => setRow(rows.find((r) => r.npc === affinityKey(npc.code)) ?? { npc: "", points: 0, tier: null, next: AFFINITY_CONFIG.tiers[0]! })).catch(() => undefined);
    }, 600);
    return () => clearTimeout(t);
  }, [npc]);
  if (!npc || !row) return null;
  return (
    <p className="npc-affinity">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img key={npc.code} className="npc-portrait" src={`/icons/npc/${npc.code}.webp`} alt=""
        onError={({ currentTarget }) => { currentTarget.hidden = true; }} />{" "}
      ❤ Độ thân với {npc.name}: <b>{row.points}</b>{row.tier && ` · ${row.tier}`}
      {row.next && <small> (còn {row.next.min - row.points} tới “{row.next.name}”)</small>}
    </p>
  );
}
