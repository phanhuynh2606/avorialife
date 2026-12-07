"use client";

import React, { useRef, useState } from "react";
import { ApiRoutes } from "@avoria/contracts";
import { COOKING_CONFIG, CROPS_CONFIG, FIRST_JOB_STORY, PARK_POI_CODE, POIS, idleTip, type IdleTipConfig } from "@avoria/game-config";
import { api, ApiError } from "../lib/api";
import { GiTiedScroll, Icon, type IconName } from "./icons";
import type { DailyQuestResponse } from "./QuestPanel";

type Story = NonNullable<DailyQuestResponse["story"]>;

// Mã NPC cốt truyện (quest.ts) khác mã NPC thành phố nên giữ bảng tên riêng; NPC chưa có chân dung dùng linh vật
export const NPC_NAME: Record<string, string> = {
  ba_tu: "Bà Tư", chu_sau: "Chú Sáu", anh_tin: "Anh Tín", chi_lan: "Chị Lan", bac_si_tam: "Bác sĩ Tâm",
  bac_ba: "Bác Ba", co_hoa: "Cô Hòa", co_mai: "Cô Mai", ong_nam: "Ông Năm", chu_bay: "Chú Bảy", anh_khoa: "Anh Khoa", chi_ngan: "Chị Ngân",
};
// NPC nhắc theo thanh đang thấp nhất, kiêm gợi ý nên đi đâu (28.6 mục 9b)
const NEED_LINE = {
  hungry: "Mặt mày xanh lè vậy con, ghé tiệm Cô Mai kiếm gì ăn đi đã.",
  dirty: "Trời, lấm lem quá. Về ra giếng góc sân tắm cái cho mát đi.",
  sad: "Trông buồn buồn vậy, ra quán trà đá Bà Tư ngồi chơi chút cho khuây.",
};
/** Câu nhắc của NPC `who` theo thanh thấp nhất trong các thanh đang báo động; null = không có gì cần nhắc. */
export function needLine(who: string, p: { hunger?: number | null; mood?: number | null; clean?: number | null; hungry?: boolean; dirty?: boolean; sad?: boolean }) {
  const low = ([["hungry", p.hungry && p.hunger], ["dirty", p.dirty && p.clean], ["sad", p.sad && p.mood]] as const)
    .filter((x): x is readonly [keyof typeof NEED_LINE, number] => typeof x[1] === "number")
    .sort((a, b) => a[1] - b[1])[0];
  return low ? `${who}: ${NEED_LINE[low[0]]}` : null;
}

const MASCOT_IMG = "/icons/hud/mascot_be_ma.webp";

// Việc dở → nút HUD mở đúng bảng; việc ngoài phố chỉ vào Điện thoại (app Bản Đồ). Việc làm trong cảnh 3D chưa chỉ.
const STORY_HUD: Partial<Record<string, IconName>> = {
  order_done: "orders", farm_help: "friends", cook: "kitchen", market_list: "market",
  fashion_buy: "phone", seat_sit: "phone", npc_talk: "phone", fish_catch: "phone", dog_adopt: "phone", job_done: "phone", ship_done: "phone",
};
const STORY_FARM_NPC = { ba_tu: "tu", chu_sau: "sau", anh_tin: "tin" } as const satisfies Record<string, "tu" | "sau" | "tin">;
const FIRST_JOB_POI = POIS.find((p) => p.code === PARK_POI_CODE);

/** Chỉ dẫn cho cốt truyện: mục tiêu dở đầu tiên → nút HUD; nhận/trả việc hoặc nộp đồ → mũi tên trên NPC trong vườn. */
export function storyGuide(story: Story | null): { hud?: IconName; npc?: "tu" | "sau" | "tin" } {
  if (!story || story.status === "LOCKED") return {};
  const todo = story.status === "ACTIVE" ? story.objectives.find((o) => o.progress < o.target) : undefined;
  if (todo) return { hud: STORY_HUD[todo.event] };
  return { npc: STORY_FARM_NPC[story.npc as keyof typeof STORY_FARM_NPC] };
}

/** Tiến độ từng mục tiêu ("Thu trứng 2/3 · Nói chuyện Bà Tư 0/1"); cộng dồn các mục khác loại sẽ sai nghĩa. */
const itemName = (code: string) =>
  Object.values(CROPS_CONFIG).find((c) => c.productCode === code)?.name ??
  (COOKING_CONFIG.recipes as Record<string, { name: string }>)[code]?.name ??
  code;

/** Từng mục tiêu một dòng (nhãn + tiến độ riêng); đồ cần giao chỉ trừ lúc trả việc nên luôn còn phải làm. */
export function storyStepList(story: Story) {
  return [
    ...story.objectives.map((o) => {
      const poi = story.code === FIRST_JOB_STORY && o.event === "job_done" ? FIRST_JOB_POI : undefined;
      const label = poi ? `Làm ${o.target} ca Dọn rác ở Công viên Bến Sen` : o.label ?? "Mục tiêu";
      const progress = `${Math.min(o.progress, o.target)}/${o.target}`;
      return { text: poi ? `${label} (${progress})` : `${label} ${progress}`, done: o.progress >= o.target, poi };
    }),
    ...story.deliver.map((d) => ({ text: `Mang ${d.quantity} ${itemName(d.itemCode)}`, done: false, poi: undefined })),
  ];
}

export function storySteps(story: Story, onlyTodo = false) {
  return storyStepList(story)
    .filter((s) => !onlyTodo || !s.done)
    .map((s) => s.text)
    .join(" · ");
}

interface StoryPinProps {
  story: Story;
  level: number;
  tipConfig: IdleTipConfig | undefined;
  onOpen: () => void;
}

/** Dòng nhiệm vụ cốt truyện ghim trên HUD; bấm để NPC nói (nhận việc / nhắc / trả việc). */
export function StoryPin({ story, level, tipConfig, onOpen }: StoryPinProps) {
  const who = NPC_NAME[story.npc] ?? story.npc;
  const todo = storySteps(story, true);
  // Cốt truyện khoá: nhắc việc đã mở để người mới không đứng chờ
  const tip = story.status === "LOCKED" && tipConfig ? idleTip(level, tipConfig) : undefined;
  const sub =
    story.status === "LOCKED" ? (tip ? `${tip} · Truyện mở ở Cấp ${story.level}` : `Mở ở Cấp ${story.level}`)
    : story.status === "AVAILABLE" ? `${who} có việc nhờ`
    : story.status === "CLAIMABLE" ? `Xong rồi! Về gặp ${who}`
    : todo || `Mang đồ cho ${who}`;
  return <button type="button" className={`story-pin ${story.status.toLowerCase()}`} onClick={onOpen} disabled={story.status === "LOCKED"}>
    <GiTiedScroll />
    <span className="story-pin-txt"><b>{story.name}</b><small>{sub}</small></span>
  </button>;
}

/** Hộp thoại NPC cốt truyện: AVAILABLE nói lời mở + Nhận việc, ACTIVE nhắc việc, CLAIMABLE cảm ơn + nhận thưởng. */
export function StoryDialog({ story, onClose, onChanged }: { story: Story; onClose: () => void; onChanged: () => Promise<void> }) {
  const who = NPC_NAME[story.npc] ?? story.npc;
  const portrait = story.npc === "chi_ngan"
    ? MASCOT_IMG
    : `/icons/npc/npc_${story.npc === "bac_si_tam" ? "bs_tam" : story.npc}.webp`;
  const raw = (story.status === "AVAILABLE" ? story.dialog?.open : story.status === "CLAIMABLE" ? story.dialog?.done : story.dialog?.remind) ?? [story.name];
  // lời mở/lời xong đã ghi "Tên: ..." ở đầu; bỏ đi vì tên đã hiện trên hộp
  const lines = raw.map((l) => (l.startsWith(`${who}: `) ? l.slice(who.length + 2) : l));
  const [line, setLine] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const last = line + 1 >= lines.length;
  const action = last && (story.status === "AVAILABLE" || story.status === "CLAIMABLE") ? story.status : null;
  const steps = storySteps(story);

  async function act() {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError("");
    try {
      const path = action === "AVAILABLE" ? ApiRoutes.QUESTS.STORY_ACCEPT : ApiRoutes.QUESTS.CLAIM;
      await api(`${ApiRoutes.QUESTS.BASE}/${path}`, { method: "POST", body: JSON.stringify({ questCode: story.code }) });
      await onChanged();
      onClose();
    } catch (e) { setError(e instanceof ApiError ? e.message : "Không gửi được, thử lại nhé."); }
    finally { lock.current = false; setBusy(false); }
  }

  return <div className="tut-wrap">
    <section className={`tut-box${action === "CLAIMABLE" ? " claim" : ""}`} role="dialog" aria-label={who}
      onClick={() => { if (!busy && !last) setLine(line + 1); }}>
      <div className="tut-npc" aria-hidden>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          key={portrait}
          src={portrait}
          alt=""
          draggable={false}
          onError={({ currentTarget }) => {
            if (currentTarget.getAttribute("src") === MASCOT_IMG) currentTarget.hidden = true;
            else currentTarget.src = MASCOT_IMG;
          }}
        />
      </div>
      <div className="tut-body">
        <div className="tut-head">
          <span className="tut-name">{who}</span>
          <span className="tut-goal"><GiTiedScroll /> {story.name}{steps ? ` · ${steps}` : ""}</span>
        </div>
        <p className="tut-text" key={line}>{lines[line]}</p>
        {error && <div className="gpn-err" role="alert">{error}</div>}
        <div className="tut-foot">
          {action ? (
            <button type="button" className="gpn-btn tut-claim" disabled={busy} onClick={(e) => { e.stopPropagation(); void act(); }}>
              {action === "CLAIMABLE" ? <><Icon.coin /><span>Nhận +{story.rewardXu} Xu</span></> : <span>Nhận việc</span>}
            </button>
          ) : last ? (
            <button type="button" className="gpn-btn sm" onClick={(e) => { e.stopPropagation(); onClose(); }}>Đã hiểu</button>
          ) : (
            <span className="tut-more" aria-hidden>Chạm để tiếp ▼</span>
          )}
        </div>
      </div>
      <button type="button" className="tut-skip" aria-label="Đóng" title="Đóng" disabled={busy}
        onClick={(e) => { e.stopPropagation(); onClose(); }}>✕</button>
    </section>
  </div>;
}
