import { InviteButton } from "./VoiceDock";
import { JOB_CENTER, POIS, type PoiDef } from "@avoria/game-config";
import { useJobPins } from "../../hooks/use-job-pins";
import { jobPinStatus, type JobPin } from "../../lib/city-discovery";
import type { DailyQuestResponse } from "../QuestPanel";

interface JobBoardProps {
  title: string;
  level: number;
  daily: DailyQuestResponse | null;
  onPin(poi: PoiDef): void;
}

export function JobBoard({ title, level, daily, onPin }: JobBoardProps) {
  const jobs = useJobPins(level, daily);
  const center = POIS.find(poi => poi.code === JOB_CENTER);
  return (
    <section className="gpn-section">
      <h3>{title}</h3>
      <InviteButton />
      <div className="gpn-qlist">
        {center && <button className="gpn-btn alt discovery-row" onClick={()=>onPin(center)}>
          <strong>{center.name}</strong>
          <small>Bảng nghề · Pha chế, Bán hàng và Nhà hàng</small>
        </button>}
        {jobs.map((job) => <JobButton key={job.poi.code} job={job} onPin={onPin} />)}
      </div>
    </section>
  );
}

export function JobButton({ job, onPin }: { job: JobPin; onPin: JobBoardProps["onPin"] }) {
  return (
    <button type="button" className="gpn-btn alt discovery-row" onClick={() => onPin(job.poi)}>
      <strong>{job.name} · {job.poi.name}</strong>
      <small>{jobPinStatus(job)}</small>
    </button>
  );
}
