"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { DAILY_QUEST_POOL, POIS, type PoiDef } from "@avoria/game-config";
import { GiCheckMark, GiChest, GiCycle, GiLaurelCrown, GiPadlock, GiStarMedal, GiTiedScroll } from "./icons";
import { api, ApiError } from "../lib/api";
import { playSound } from "@avoria/game-client/audio";
import { Icon } from "./icons";
import { ItemIcon } from "./ItemIcon";
import { GamePanel } from "./ui";
import { NPC_NAME, storyStepList } from "./StoryDialog";
import { JobBoard } from "./play/JobBoard";
import { cityHour, sideQuestPins } from "../lib/city-discovery";
import { pinCityPoi } from "../lib/city-pin";

export type RewardItem = { code: string; name: string; type: string; quantity: number };

export type DailyQuestResponse = {
  day: string;
  level?: number;
  shiftsToday?: number;
  tutorial: { code: string; name: string; progress: number; target: number; rewardXu: number; rewardXp?: number; claimable: boolean; claimed: boolean }[];
  daily: {
    quests: { code: string; name: string; progress: number; target: number; done: boolean; rewardXu: number; claimable: boolean; claimed: boolean }[];
    rerollsLeft: number;
    code: string;
    rewardXu: number;
    claimable: boolean;
    claimed: boolean;
  };
  story: {
    code: string;
    name: string;
    npc: string;
    level: number;
    status: "LOCKED" | "AVAILABLE" | "ACTIVE" | "CLAIMABLE";
    objectives: { event: string; target: number; progress: number; filter?: string; distinct?: boolean; label?: string }[];
    deliver: { itemCode: string; quantity: number }[];
    rewardXu: number;
    rewardXp: number;
    title: string | null;
    tree: string | null;
    dialog: { open: string[]; remind: string[]; done: string[] } | null;
  } | null;
  // Nhiệm vụ riêng NPC: mỗi NPC 1 bước kế tiếp, mở theo Độ thân
  side: (NonNullable<DailyQuestResponse["story"]> & { minAffinity: number; affinity: number; rewardMood: number; items: { code: string; name: string; quantity: number }[] })[];
  plotMilestones: { code: string; plots: number; rewardXu: number; claimable: boolean; claimed: boolean }[];
  plotCount: number;
};

export type WeeklyQuestResponse = {
  week: string;
  quests: { code: string; name: string; progress: number; target: number; items: RewardItem[]; claimable: boolean; claimed: boolean }[];
  attendance: {
    points: number;
    max: number;
    days: { day: string; done: boolean; rested: boolean }[];
    milestones: { code: string; points: number; items: RewardItem[]; claimable: boolean; claimed: boolean }[];
  };
  restTickets: number;
};

export function countDailyClaimable(d: DailyQuestResponse | null): number {
  if (!d) return 0;
  return (
    d.daily.quests.filter((q) => q.claimable).length +
    (d.daily.claimable ? 1 : 0) +
    d.tutorial.filter((q) => q.claimable).length +
    d.plotMilestones.filter((m) => m.claimable).length +
    (d.story?.status === "CLAIMABLE" ? 1 : 0)
  );
}

export function countWeeklyClaimable(w: WeeklyQuestResponse | null): number {
  if (!w) return 0;
  return w.quests.filter((q) => q.claimable).length + w.attendance.milestones.filter((m) => m.claimable).length;
}

interface QuestPanelProps {
  embedded?: boolean;
  onClose: () => void;
  onChanged: () => void;
  onToast?: (text: string) => void;
  onPinned?: () => void;
  onOpenTracked?: () => void;
  mockData?: { daily: DailyQuestResponse; weekly: WeeklyQuestResponse };
}

type QuestTab = "daily" | "weekly" | "street";

function sideQuestStatus(quest: DailyQuestResponse["side"][number], who: string) {
  if (quest.status === "LOCKED") return `Khoá · Cần Độ thân ${quest.affinity}/${quest.minAffinity}`;
  if (quest.status === "AVAILABLE") return "Có việc nhờ";
  if (quest.status === "CLAIMABLE") return `Xong · Báo ${who}`;
  const progress = storyStepList(quest).map((step) => step.text).join(" · ");
  return progress ? `Đang làm · ${progress}` : "Đang làm";
}

/** Bảng Nhiệm vụ theo khung GamePanel: Hằng ngày (gồm Cốt truyện/Tân thủ/Mốc đất) & Hằng tuần (Chuyên cần + Rương tuần). */
export function QuestPanel({ embedded = false, onClose, onChanged, onToast, onPinned, onOpenTracked, mockData }: QuestPanelProps) {
  const [tab, setTab] = useState<QuestTab>("daily");
  const [daily, setDaily] = useState<DailyQuestResponse | null>(mockData?.daily ?? null);
  const [weekly, setWeekly] = useState<WeeklyQuestResponse | null>(mockData?.weekly ?? null);
  const [loading, setLoading] = useState(!mockData);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busyRef = useRef(false);

  const load = useCallback(async () => {
    if (mockData) return;
    const [d, w] = await Promise.all([
      api<DailyQuestResponse>("v1/quests"),
      api<WeeklyQuestResponse>("v1/quests/weekly"),
    ]);
    setDaily(d);
    setWeekly(w);
  }, [mockData]);

  useEffect(() => {
    if (mockData) return;
    setLoading(true);
    load()
      .catch((e) => setError(e instanceof ApiError ? e.message : "Không tải được danh sách nhiệm vụ."))
      .finally(() => setLoading(false));
  }, [load, mockData]);

  async function runAction(path: string, questCode: string, okMsg: string) {
    if (busyRef.current) return;
    if (mockData) {
      onToast?.(okMsg);
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      await api(`v1/quests/${path}`, {
        method: "POST",
        body: JSON.stringify({ questCode }),
      });
      playSound("ui_quest_done");
      onToast?.(okMsg);
      await load();
      onChanged();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Không thực hiện được thao tác.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  const dailyBadge = countDailyClaimable(daily);
  const weeklyBadge = countWeeklyClaimable(weekly);
  const activeTutorial = daily?.tutorial.filter((t) => !t.claimed) ?? [];
  const nextMilestones = daily?.plotMilestones.filter((m) => !m.claimed).slice(0, 2) ?? [];
  const sidePins = sideQuestPins(daily?.side ?? [], cityHour());
  const pinPoi = (poi: PoiDef) => {
    pinCityPoi(poi);
    onClose();
    onPinned?.();
    onToast?.(`Đã ghim ${poi.name} trên bản đồ.`);
  };

  return (
    <GamePanel embedded={embedded}
      title="Nhiệm vụ"
      icon={<Icon.quests />}
      onClose={onClose}
      tabs={[
        { id: "daily", label: "Hằng ngày", icon: <GiTiedScroll />, badge: dailyBadge || undefined },
        { id: "weekly", label: "Hằng tuần", icon: <GiChest />, badge: weeklyBadge || undefined },
        { id: "street", label: "Ngoài phố" },
      ]}
      tab={tab}
      onTab={(t) => {
        if (t === "daily" || t === "weekly" || t === "street") setTab(t);
        setError(null);
      }}
    >
      {onOpenTracked && tab === "daily" && (
        <button type="button" className="gpn-btn alt sm" onClick={onOpenTracked}>Xem hướng dẫn đang theo</button>
      )}
      {error && (
        <div className="gpn-alert" role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <div className="gpn-empty">Đang mở sổ nhiệm vụ…</div>
      ) : tab === "street" ? (
        <div className="gpn-qlist">
          <JobBoard title="Làm thêm hôm nay" level={daily?.level ?? 1} daily={daily} onPin={pinPoi} />
          <section className="gpn-section">
            <h3>Chuyện riêng NPC</h3>
            {sidePins.length === 0 && <p>Chưa có chuyện riêng nào trong sổ.</p>}
            <div className="gpn-qlist">
              {sidePins.map(({ quest, poi, mark, present }) => {
                const who = NPC_NAME[quest.npc] ?? quest.npc;
                return (
                  <button type="button" key={quest.code} className="gpn-btn alt discovery-row" onClick={() => pinPoi(poi)}>
                    <strong>{mark && `${mark} `}{who} · {quest.name}</strong>
                    <small>{poi.name}{!present && " · Hiện vắng mặt"}</small>
                    <small>{sideQuestStatus(quest, who)}</small>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      ) : tab === "daily" ? (
        !daily ? (
          <div className="gpn-empty">Chưa có nhiệm vụ hôm nay.</div>
        ) : (
          <div className="gpn-qlist">
            {/* Dải tiến độ tổng quan nhiệm vụ trong ngày (Milestone Track) */}
            <section className="gpn-mtrack" aria-label="Tiến độ nhiệm vụ hôm nay">
              <span className="gpn-mtrack-pill num">
                {daily.daily.quests.filter((q) => q.done).length}/{daily.daily.quests.length}
              </span>
              <div className="gpn-mtrack-nodes">
                {daily.daily.quests.map((q, idx) => (
                  <React.Fragment key={q.code}>
                    {idx > 0 && <span className={`gpn-mtrack-line${q.done ? " on" : ""}`} aria-hidden />}
                    <span
                      className={`gpn-mtrack-node${q.done ? " done" : q.progress > 0 ? " cur" : ""}`}
                      title={`${q.name} (${q.progress}/${q.target})`}
                    >
                      <GiTiedScroll />
                      {q.done && (
                        <i className="gpn-mtrack-ok" aria-hidden>
                          <GiCheckMark />
                        </i>
                      )}
                    </span>
                  </React.Fragment>
                ))}
                <span className={`gpn-mtrack-line${daily.daily.claimable || daily.daily.claimed ? " on" : ""}`} aria-hidden />
                <span
                  className={`gpn-mtrack-node${daily.daily.claimed ? " done" : daily.daily.claimable ? " cur" : ""}`}
                  title="Thưởng hoàn thành ngày"
                >
                  <GiLaurelCrown />
                  {daily.daily.claimed && (
                    <i className="gpn-mtrack-ok" aria-hidden>
                      <GiCheckMark />
                    </i>
                  )}
                </span>
              </div>
            </section>
            <div className="gpn-qhead">
              <strong>Nhiệm vụ hôm nay</strong>
              <span className="num">
                Đã xong {daily.daily.quests.filter((q) => q.done).length}/{daily.daily.quests.length}
              </span>
            </div>

            {/* Thưởng hoàn thành tất cả nhiệm vụ ngày */}
            <QuestCard
              icon={<GiLaurelCrown />}
              name="Thưởng hoàn thành ngày"
              desc={`Xong đủ ${daily.daily.quests.length} nhiệm vụ trong ngày`}
              progress={daily.daily.quests.filter((q) => q.done).length}
              target={daily.daily.quests.length}
              xu={daily.daily.rewardXu}
              state={daily.daily.claimed ? "claimed" : daily.daily.claimable ? "done" : "active"}
              actionLabel="Nhận"
              disabled={busy}
              onAction={() => void runAction("claim", daily.daily.code, "✓ Đã nhận thưởng ngày")}
            />

            {/* Các nhiệm vụ ngày */}
            {daily.daily.quests.map((q) => (
              <QuestCard
                key={q.code}
                icon={<GiTiedScroll />}
                name={q.name}
                desc={<DailyQuestLocation code={q.code} onPin={pinPoi} />}
                progress={q.progress}
                target={q.target}
                xu={q.rewardXu}
                state={q.claimed ? "claimed" : q.claimable ? "done" : "active"}
                actionLabel="Nhận"
                disabled={busy}
                onAction={() => void runAction("claim", q.code, `✓ Hoàn thành: ${q.name}`)}
                extraAction={
                  !q.done && !q.claimed && daily.daily.rerollsLeft > 0
                    ? {
                        label: `Đổi (${daily.daily.rerollsLeft})`,
                        icon: <GiCycle />,
                        onClick: () => void runAction("reroll", q.code, "✓ Đã đổi sang nhiệm vụ khác"),
                      }
                    : undefined
                }
              />
            ))}

            {/* Cốt truyện hiện tại */}
            {daily.story && (
              <QuestCard
                icon={<GiStarMedal />}
                name={daily.story.name}
                desc={
                  daily.story.status === "LOCKED" ? (
                    `Cốt truyện · Mở khoá ở Cấp ${daily.story.level}`
                  ) : (
                    <>
                      Cốt truyện
                      <span className="gpn-qsteps">
                        {storyStepList(daily.story).map(({ poi, text, done }) => poi ? (
                          <button key={text} type="button" className={`gpn-btn sm alt discovery-row${done ? " done" : ""}`} onClick={() => pinPoi(poi)}>{text}</button>
                        ) : <span key={text} className={done ? "done" : undefined}>{text}</span>)}
                      </span>
                    </>
                  )
                }
                // thanh tiến độ đếm số mục tiêu đã xong, không cộng dồn số lượng khác loại
                progress={daily.story.objectives.filter((o) => o.progress >= o.target).length}
                target={daily.story.objectives.length}
                xu={daily.story.rewardXu}
                xp={daily.story.rewardXp}
                state={
                  daily.story.status === "LOCKED"
                    ? "locked"
                    : daily.story.status === "CLAIMABLE"
                      ? "done"
                      : "active"
                }
                actionLabel={daily.story.status === "AVAILABLE" ? "Nhận việc" : "Nhận"}
                canAct={daily.story.status === "AVAILABLE" || daily.story.status === "CLAIMABLE"}
                disabled={busy}
                onAction={() =>
                  daily.story!.status === "AVAILABLE"
                    ? void runAction("story/accept", daily.story!.code, `✓ Đã nhận: ${daily.story!.name}`)
                    : void runAction("claim", daily.story!.code, `✓ Xong cốt truyện: ${daily.story!.name}`)
                }
              />
            )}

            {/* Nhiệm vụ tân thủ chưa nhận */}
            {activeTutorial.map((t) => (
              <QuestCard
                key={t.code}
                icon={<GiTiedScroll />}
                name={t.name}
                desc="Hướng dẫn làm vườn"
                progress={t.progress}
                target={t.target}
                xu={t.rewardXu}
                state={t.claimable ? "done" : "active"}
                actionLabel="Nhận"
                disabled={busy}
                onAction={() => void runAction("claim", t.code, `✓ Đã nhận thưởng: ${t.name}`)}
              />
            ))}

            {/* Mốc khai hoang ô đất */}
            {nextMilestones.map((m) => (
              <QuestCard
                key={m.code}
                icon={<GiCheckMark />}
                name={`Mở đủ ${m.plots} ô đất`}
                desc="Mốc khai hoang nông trại"
                progress={Math.min(daily.plotCount, m.plots)}
                target={m.plots}
                xu={m.rewardXu}
                state={m.claimable ? "done" : "locked"}
                lockedText="Sắp tới"
                actionLabel="Nhận"
                disabled={busy}
                onAction={() => void runAction("claim", m.code, `✓ Đạt mốc ${m.plots} ô đất`)}
              />
            ))}
          </div>
        )
      ) : !weekly ? (
        <div className="gpn-empty">Chưa có dữ liệu nhiệm vụ tuần.</div>
      ) : (
        <div className="gpn-qlist">
          {/* Thanh mốc thưởng tuần (Chuyên Cần) ở đầu bảng */}
          <section className="gpn-att">
            <div className="gpn-att-head">
              <div>
                <strong>Chuyên cần tuần</strong>
                <span className="num">
                  {" "}
                  · {weekly.attendance.points}/{weekly.attendance.max} điểm
                </span>
              </div>
              <span className="gpn-att-ticket num">Phiếu nghỉ đang có: {weekly.restTickets}</span>
            </div>

            <div className="gpn-att-days">
              {weekly.attendance.days.map((d, idx) => (
                <span
                  key={d.day}
                  className={`gpn-att-dot${d.done ? " done" : d.rested ? " rest" : ""}`}
                  title={d.done ? `${d.day}: Hoàn thành` : d.rested ? `${d.day}: Dùng Phiếu Nghỉ` : d.day}
                >
                  {idx === 6 ? "CN" : `T${idx + 2}`}
                </span>
              ))}
            </div>

            <div className="gpn-att-miles">
              {weekly.attendance.milestones.map((m) => (
                <div
                  key={m.code}
                  className={`gpn-mile${m.claimable ? " done" : m.claimed ? " claimed" : ""}`}
                >
                  <div className="gpn-mile-pts num">{m.points} ngày</div>
                  <div className="gpn-mile-items">
                    {m.items.map((it) => (
                      <span key={it.code} className="gpn-rw num" title={it.name}>
                        <ItemIcon code={it.code} type={it.type} size={24} /> ×{it.quantity}
                      </span>
                    ))}
                  </div>
                  {m.claimed ? (
                    <span className="gpn-qbadge claimed">Đã nhận</span>
                  ) : m.claimable ? (
                    <button
                      type="button"
                      className="gpn-btn sm"
                      disabled={busy}
                      onClick={() => void runAction("weekly/claim", m.code, `✓ Nhận mốc chuyên cần ${m.points} ngày`)}
                    >
                      Nhận
                    </button>
                  ) : (
                    <span className="gpn-qbadge lock num">
                      {weekly.attendance.points}/{m.points}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* Danh sách nhiệm vụ tuần */}
          {weekly.quests.map((q) => (
            <QuestCard
              key={q.code}
              icon={<GiChest />}
              name={q.name}
              desc="Nhiệm vụ hằng tuần"
              progress={q.progress}
              target={q.target}
              items={q.items}
              state={q.claimed ? "claimed" : q.claimable ? "done" : "active"}
              actionLabel="Nhận"
              disabled={busy}
              onAction={() => void runAction("weekly/claim", q.code, `✓ Đã nhận rương: ${q.name}`)}
            />
          ))}
        </div>
      )}
    </GamePanel>
  );
}

function DailyQuestLocation({ code, onPin }: { code: string; onPin: (poi: PoiDef) => void }) {
  const locations = DAILY_QUEST_POOL.find((quest) => quest.code === code)?.locations;
  if (!locations) return "Nhiệm vụ hằng ngày";

  return <>{locations.map(({ label, poi }, index) => {
    const destination = POIS.find((point) => point.code === poi);
    const text = index === 0 ? `Ở ${label}` : label;
    return <React.Fragment key={label}>
      {index > 0 && (index === locations.length - 1 ? " hoặc " : ", ")}
      {destination ? (
        <button type="button" className="gpn-qplace" onClick={() => onPin(destination)} aria-label={`Ghim ${label} trên bản đồ`}>
          {text}
        </button>
      ) : text}
    </React.Fragment>;
  })}</>;
}

function QuestCard({
  icon,
  name,
  desc,
  progress,
  target,
  xu,
  xp,
  items,
  state,
  lockedText = "Sắp tới",
  actionLabel,
  canAct,
  disabled,
  onAction,
  extraAction,
}: {
  icon: React.ReactNode;
  name: string;
  desc: React.ReactNode;
  progress: number;
  target: number;
  xu?: number;
  xp?: number;
  items?: RewardItem[];
  state: "done" | "active" | "locked" | "claimed";
  lockedText?: string;
  actionLabel: string;
  canAct?: boolean;
  disabled?: boolean;
  onAction: () => void;
  extraAction?: { label: string; icon: React.ReactNode; onClick: () => void };
}) {
  const pct = target > 0 ? Math.min(100, (progress / target) * 100) : 0;
  const showBtn = canAct ?? state === "done";
  return (
    <article className={`gpn-qcard ${state}`}>
      <div className="gpn-qtop">
        <div className="gpn-qic" aria-hidden>
          {icon}
        </div>
        <strong className="gpn-qname">{name}</strong>
        <div className="gpn-qstat">
          {state === "locked" ? (
            <span className="gpn-qlock-ic" aria-label="Đang khóa">
              <GiPadlock />
            </span>
          ) : target > 0 ? (
            <span className={`gpn-qprog num${state === "done" || state === "claimed" ? " ok" : ""}`}>
              {progress}/{target}
            </span>
          ) : null}
        </div>
      </div>

      <div className="gpn-qbody">
        <div className="gpn-qmid">
          <small className="gpn-qdesc">{desc}</small>
          {/* Thanh tiến độ gọn khi đang làm dở */}
          {target > 0 && state === "active" && (
            <div className="gpn-qbar">
              <i style={{ width: `${pct}%` }} />
              <span className="num">
                {progress}/{target}
              </span>
            </div>
          )}

          <div className="gpn-qrewards">
            {xu ? (
              <span className="gpn-rw-chip coin" title={`${xu.toLocaleString("vi-VN")} Xu`}>
                <Icon.coin />
                <b className="num">{xu.toLocaleString("vi-VN")}</b>
              </span>
            ) : null}
            {xp ? (
              <span className="gpn-rw-chip xp" title={`${xp.toLocaleString("vi-VN")} EXP`}>
                <Icon.xp />
                <b className="num">{xp.toLocaleString("vi-VN")}</b>
              </span>
            ) : null}
            {items?.map((it) => (
              <span key={it.code} className="gpn-rw-chip item" title={`${it.name} ×${it.quantity}`}>
                <ItemIcon code={it.code} type={it.type} size={26} />
                <b className="num">×{it.quantity}</b>
              </span>
            ))}
          </div>
        </div>

        <div className="gpn-qact">
          {state === "claimed" ? (
            <span className="gpn-qbadge claimed">Đã nhận</span>
          ) : state === "locked" ? (
            <span className="gpn-qbadge lock">{lockedText}</span>
          ) : (
            <>
              {showBtn && (
                <button type="button" className="gpn-btn sm" disabled={disabled} onClick={onAction}>
                  {actionLabel}
                </button>
              )}
              {extraAction && (
                <button type="button" className="gpn-btn alt sm" disabled={disabled} onClick={extraAction.onClick}>
                  {extraAction.icon} {extraAction.label}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </article>
  );
}
