import { InviteButton } from "./VoiceDock";
import type { PoiDef } from "@avoria/game-config";
import { useJobPins } from "../../hooks/use-job-pins";
import { jobPinStatus } from "../../lib/city-discovery";
import type { DailyQuestResponse } from "../QuestPanel";

interface JobBoardProps {
  title: string;
  level: number;
  daily: DailyQuestResponse | null;
  onPin(poi: PoiDef): void;
}

export function JobBoard({ title, level, daily, onPin }: JobBoardProps) {
  const jobs = useJobPins(level, daily);
  return (
    <section className="gpn-section">
      <h3>{title}</h3>
      <InviteButton />
      <div className="gpn-qlist">
        {jobs.map((job) => (
          <button
            key={job.poi.code}
            type="button"
            className="gpn-btn alt discovery-row"
            onClick={() => onPin(job.poi)}
          >
            <strong>
              {job.name} · {job.poi.name}
            </strong>
            <small>{jobPinStatus(job)}</small>
          </button>
        ))}
      </div>
    </section>
  );
}
