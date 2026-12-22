import {
  INTERIORS,
  JOB_CODES,
  JOB_LOCATIONS,
  JOBS_CONFIG,
  NPCS,
  POIS,
  affinityKey,
  npcShiftAt,
} from "@avoria/game-config";
import type { DailyQuestResponse } from "../components/QuestPanel";

type SideQuest = DailyQuestResponse["side"][number];
type SideSummary = Pick<SideQuest, "code" | "npc" | "status">;

export function jobPins(level: number, shifts: number | undefined) {
  const remaining =
    shifts === undefined
      ? null
      : Math.max(0, JOBS_CONFIG.shiftsPerDay - shifts);
  return JOB_CODES.flatMap((job) =>
    JOB_LOCATIONS[job].flatMap((code) => {
      const poi = POIS.find((p) => p.code === code);
      const { name, unlockLevel } = JOBS_CONFIG[job];
      return poi
        ? [
            {
              poi,
              job,
              name,
              unlockLevel,
              remaining,
              locked: level < unlockLevel,
            },
          ]
        : [];
    }),
  );
}

export type JobPin = ReturnType<typeof jobPins>[number];
export const isJobPinAvailable = (job: JobPin | undefined) =>
  !!job && !job.locked && (job.remaining ?? 0) > 0;

export const jobPinStatus = ({ locked, unlockLevel, remaining }: JobPin) =>
  `${locked ? `Khóa · Lv ${unlockLevel} · ` : ""}${remaining === null ? "Đang kiểm tra số ca" : `Còn ${remaining} ca hôm nay`}`;

export function sideQuestPins<T extends SideSummary>(
  quests: readonly T[],
  hour: number,
) {
  return quests.flatMap((quest) => {
    const npc = NPCS.find((n) => affinityKey(n.code) === quest.npc);
    const shift = npc && npcShiftAt(npc, hour);
    const code = shift?.poi ?? npc?.schedule[0]?.poi;
    const poi = POIS.find((p) =>
      code ? p.code === code : p.npc && affinityKey(p.npc) === quest.npc,
    );
    if (!poi) return [];
    const present = !npc || !!shift;
    const mark: "!" | "?" | undefined =
      present && quest.status === "AVAILABLE"
        ? "!"
        : present && quest.status === "CLAIMABLE"
          ? "?"
          : undefined;
    return [{ quest, poi, mark, present, streetNpc: INTERIORS[poi.code] ? undefined : npc?.code }];
  });
}

export function newlyAvailableSideQuests<T extends SideSummary>(
  previous: readonly SideSummary[],
  next: readonly T[],
) {
  return next.filter(
    (q) =>
      q.status === "AVAILABLE" &&
      previous.some((p) => p.code === q.code && p.status === "LOCKED"),
  );
}

export const cityHour = () => (new Date().getUTCHours() + 7) % 24;
