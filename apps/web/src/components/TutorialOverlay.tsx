"use client";

import React, { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CITY_INTRO_DIALOG, TUTORIAL_DIALOG, TUTORIAL_HINTS, tutorialSpeaker } from "@avoria/game-config";
import { api, ApiError } from "../lib/api";
import { GiPlantSeed, GiPresent, Icon } from "./icons";
import { CloseIcon } from "./svgIcons";
import type { DailyQuestResponse } from "./QuestPanel";
import { unlocksBetween } from "./UnlockCard";

type TutorialQuest = DailyQuestResponse["tutorial"][number];
type DialogKey = keyof typeof TUTORIAL_DIALOG;
interface TutorialOverlayProps {
  quest: TutorialQuest;
  intro: boolean;
  level: number;
  harvestReady: boolean;
  onClose: () => void;
  onIntroDone: () => void;
  onChanged: () => Promise<void>;
}

export function TutorialOverlay({ quest, intro, level, harvestReady, onClose, onIntroDone, onChanged }: TutorialOverlayProps) {
  const code = quest.code as DialogKey;
  const steps: DialogKey[] = [
    ...(intro ? ["letter", "gate"] as DialogKey[] : []),
    ...(code === "tut_eat_city" && level === 2 && !quest.claimable ? ["levelup"] as DialogKey[] : []),
    code === "tut_harvest" && !harvestReady && !quest.claimable ? "wait" : code in TUTORIAL_DIALOG ? code : "gate",
  ];
  const [step, setStep] = useState(0);
  const [line, setLine] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const key = steps[Math.min(step, steps.length - 1)]!;
  const finishIntro = () => { if (intro) onIntroDone(); };
  const close = () => { finishIntro(); onClose(); };
  const who = key === "letter" ? "Thư của Bà Tư" : tutorialSpeaker(key);
  const doneLine = code === "tut_sell" ? "Hàng đẹp quá! Nhận thưởng rồi tiếp tục làm giàu nha." : "Giỏi lắm con! Nhận thưởng rồi mình làm bước tiếp theo.";
  const next3 = unlocksBetween(level, level + 1).items.map((i) => i.label).join(", ");
  const lines: readonly string[] =
    quest.claimable && key !== "letter" && key !== "gate" && key !== "levelup"
      ? code === "tut_eat_city" ? [...TUTORIAL_DIALOG.graduate, doneLine] : [doneLine]
      : key === "levelup" && next3 ? [`${TUTORIAL_DIALOG.levelup[0]} Lên cấp ${level + 1} sẽ mở: ${next3}.`]
      : TUTORIAL_DIALOG[key];
  function next() {
    if (line + 1 < lines.length) return setLine(line + 1);
    if (step + 1 < steps.length) { setStep(step + 1); setLine(0); return; }
    close();
  }
  async function claim() {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError("");
    try {
      await api("v1/quests/claim", { method: "POST", body: JSON.stringify({ questCode: quest.code }) });
      finishIntro();
      await onChanged();
    } catch (e) { setError(e instanceof ApiError ? e.message : "Không nhận được thưởng."); }
    finally { lock.current = false; setBusy(false); }
  }
  const portrait =
    key === "letter"
      ? "/icons/hud/ui_mail.webp"
      : key === "tut_sell"
        ? "/icons/npc/npc_anh_tin.webp"
        : "/icons/npc/npc_ba_tu.webp";
  const canClaim = quest.claimable && key !== "letter" && key !== "gate" && line + 1 >= lines.length && step + 1 >= steps.length;
  return <div className="tut-wrap">
    {/* nhân vật đứng nhô ngoài bên trái + hộp kính tối đồng bộ HUD; chạm để đọc tiếp hoặc bấm nhận thưởng */}
    <section className={`tut-box${key === "letter" ? " letter" : ""}${canClaim ? " claim" : ""}`} role="dialog" aria-label={who}
      onClick={() => { if (!busy && !canClaim) next(); }}>
      <div className={`tut-npc${key === "letter" ? " mail" : ""}`} aria-hidden>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img key={portrait} src={portrait} alt="" draggable={false}
          onError={({ currentTarget }) => { currentTarget.hidden = true; }} />
      </div>
      <div className="tut-body">
        <div className="tut-head">
          <span className="tut-name">{who}</span>
          {key !== "letter" && (
            <span className="tut-goal">
              {quest.name} · {Math.min(quest.progress, quest.target)}/{quest.target}
            </span>
          )}
        </div>
        <p className="tut-text" key={`${key}-${line}`}>{lines[line]}</p>
        {error && <div className="gpn-err" role="alert">{error}</div>}
        <div className="tut-foot">
          {canClaim ? (
            <button type="button" className="gpn-btn tut-claim" disabled={busy} onClick={(e) => { e.stopPropagation(); void claim(); }}>
              <Icon.coin />
              <span>Nhận +{quest.rewardXu} Xu{quest.rewardXp ? ` · +${quest.rewardXp} XP` : ""}</span>
            </button>
          ) : (
            <span className="tut-more" aria-hidden>Chạm để tiếp ▼</span>
          )}
        </div>
      </div>
      <button type="button" className="tut-skip" aria-label="Bỏ qua hướng dẫn" title="Đóng hướng dẫn" disabled={busy}
        onClick={(e) => { e.stopPropagation(); close(); }}><CloseIcon /></button>
    </section>
  </div>;
}

/** Thẻ nhiệm vụ tân thủ ghim trên HUD: luôn nhắc thao tác tiếp theo sau khi đóng hộp thoại. */
export function TutorialPin({
  quest,
  step,
  total,
  hint,
  onOpen,
}: {
  quest: TutorialQuest;
  step: number;
  total: number;
  hint?: string;
  onOpen: () => void;
}) {
  const sub = quest.claimable
    ? "Xong rồi! Bấm nhận thưởng"
    : hint ?? TUTORIAL_HINTS[quest.code] ?? `${Math.min(quest.progress, quest.target)}/${quest.target}`;
  return (
    <button
      type="button"
      className={`story-pin ${quest.claimable ? "claimable" : "active"}`}
      onClick={onOpen}
    >
      {quest.claimable ? <GiPresent /> : <GiPlantSeed />}
      <span className="story-pin-txt">
        <b>{`Tân thủ ${step}/${total}: ${quest.name}`}</b>
        <small>{sub}</small>
      </span>
    </button>
  );
}

/** Hộp thoại hướng dẫn nhanh khi người chơi lần đầu đi ra phố. */
export function CityIntroOverlay({ onClose, onOpenMap }: { onClose: () => void; onOpenMap: () => void }) {
  const [line, setLine] = useState(0);
  const last = line + 1 >= CITY_INTRO_DIALOG.length;
  return createPortal(
    <div className="tut-wrap">
      <section
        className="tut-box"
        role="dialog"
        aria-label="Hướng dẫn ra phố"
        onClick={() => { if (!last) setLine(line + 1); }}
      >
        <div className="tut-npc" aria-hidden>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icons/npc/npc_ba_tu.webp" alt="" draggable={false}
            onError={({ currentTarget }) => { currentTarget.hidden = true; }} />
        </div>
        <div className="tut-body">
          <div className="tut-head">
            <span className="tut-name">Bà Tư</span>
            <span className="tut-goal">Lần đầu ra phố · {line + 1}/{CITY_INTRO_DIALOG.length}</span>
          </div>
          <p className="tut-text" key={line}>{CITY_INTRO_DIALOG[line]}</p>
          <div className="tut-foot">
            {last ? (
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" className="gpn-btn sm" onClick={(e) => { e.stopPropagation(); onOpenMap(); }}>
                  <Icon.map /> Mở Bản đồ
                </button>
                <button type="button" className="gpn-btn sm alt" onClick={(e) => { e.stopPropagation(); onClose(); }}>
                  Tự khám phá
                </button>
              </div>
            ) : (
              <span className="tut-more" aria-hidden>Chạm để tiếp ▼</span>
            )}
          </div>
        </div>
        <button type="button" className="tut-skip" aria-label="Đóng" title="Đóng"
          onClick={(e) => { e.stopPropagation(); onClose(); }}><CloseIcon /></button>
      </section>
    </div>,
    document.body,
  );
}
