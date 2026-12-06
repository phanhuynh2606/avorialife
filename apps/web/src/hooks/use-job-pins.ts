import { useMemo } from "react";
import { getGameDayKey } from "@avoria/game-config";
import type { DailyQuestResponse } from "../components/QuestPanel";
import { jobPins } from "../lib/city-discovery";
import { getJobStateDay, useJobState } from "../lib/job-state";

export function useJobPins(
  level: number,
  daily: DailyQuestResponse | null | undefined,
) {
  const live = useJobState();
  const day = getGameDayKey();
  const shifts =
    live && getJobStateDay() === day
      ? live.today.shifts
      : daily?.day === day
        ? daily.shiftsToday
        : undefined;
  return useMemo(() => jobPins(level, shifts), [level, shifts]);
}
