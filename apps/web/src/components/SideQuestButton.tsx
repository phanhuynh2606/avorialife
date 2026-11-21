"use client";

import React from "react";
import { NPCS, affinityKey } from "@avoria/game-config";
import type { DailyQuestResponse } from "./QuestPanel";
import { NPC_NAME } from "./StoryDialog";

// Tiệm Gội Đầu chưa có NPC trong lịch phố (NPCS) nên ghép tay
const POI_NPC: Record<string, string> = { tiem_goi_dau: "chi_ngan" };

/** Nút "có việc nhờ" trong bảng NPC ngoài phố: mở hộp thoại nhiệm vụ riêng của NPC đứng ở POI. */
export function SideQuestButton({ poiCode, side, onOpen }: { poiCode: string; side: DailyQuestResponse["side"]; onOpen: (code: string) => void }) {
  const street = NPCS.find((n) => n.schedule.some((s) => s.poi === poiCode));
  const npc = POI_NPC[poiCode] ?? (street && affinityKey(street.code));
  const q = npc && side.find((x) => x.npc === npc);
  if (!q) return null;
  const who = NPC_NAME[q.npc] ?? q.npc;
  if (q.status === "LOCKED")
    return <p className="side-quest locked">🔒 {who} còn chuyện muốn kể khi hai bên thân hơn (Độ thân {q.affinity}/{q.minAffinity}).</p>;
  const label = q.status === "AVAILABLE" ? `${who} có việc nhờ` : q.status === "CLAIMABLE" ? "Xong rồi! Báo cho " + who : "Đang làm";
  return (
    <button type="button" className="btn btn-primary side-quest" onClick={() => onOpen(q.code)}>
      📜 {q.name} — {label}
    </button>
  );
}
