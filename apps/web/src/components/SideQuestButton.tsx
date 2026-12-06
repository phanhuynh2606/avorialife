"use client";

import React from "react";
import { cityHour, sideQuestPins } from "../lib/city-discovery";
import type { DailyQuestResponse } from "./QuestPanel";
import { NPC_NAME } from "./StoryDialog";

/** Nút "có việc nhờ" trong bảng NPC ngoài phố: mở hộp thoại nhiệm vụ riêng của NPC đứng ở POI. */
export function SideQuestButton({ poiCode, side, onOpen }: { poiCode: string; side: DailyQuestResponse["side"]; onOpen: (code: string) => void }) {
  const q = sideQuestPins(side, cityHour()).find((pin) => pin.present && pin.poi.code === poiCode)?.quest;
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
