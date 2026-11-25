"use client";

import { useEffect, useState } from "react";
import { JOBS_CONFIG as J, type JobCode } from "@avoria/game-config";
import type { createRealtimeClient } from "../lib/realtime";
import { useJobState } from "../lib/job-state";

type Rt = ReturnType<typeof createRealtimeClient> | null;

/** Việc làm thêm có ở điểm này: Phát báo ở Nhà Văn Hóa, Dọn rác ở các khu công cộng. */
export const jobAt = (poi: string): JobCode | null =>
  poi === J.paper.poi ? "paper" : (J.cleanup.areas as readonly string[]).includes(poi) ? "cleanup" : null;

const HOW: Record<JobCode, string> = {
  cleanup: `Nhặt hết ${J.cleanup.bags} túi rác quanh khu trong ${J.cleanup.timeLimitSec / 60} phút (đi ngang qua là nhặt) · ${J.cleanup.xu} Xu`,
  paper: `Giao báo lần lượt ${J.paper.stops} điểm theo cột sáng vàng, đi xe đạp cho nhanh · ${J.paper.xuMin}–${J.paper.xuMax} Xu (nhanh nhiều hơn)`,
};

/** Nút nhận ca trong bảng điểm ngoài phố. */
export function JobPanel({ poi, level, rt }: { poi: string; level: number | undefined; rt: Rt }) {
  const job = jobAt(poi);
  const st = useJobState();
  useEffect(() => {
    if (job) rt?.jobInfo();
  }, [job, rt]);
  if (!job) return null;
  const today = st?.today ?? { shifts: 0, xu: 0 };
  const locked = (level ?? 0) < J.unlockLevel;
  const full = today.shifts >= J.shiftsPerDay;
  return (
    <div className="gpn-qlist">
      <p>
        <b>Làm thêm · {J[job].name}</b> — {HOW[job]}. Không tốn Thể lực, tối đa {J.shiftsPerDay} ca/ngày ({today.shifts}/{J.shiftsPerDay} ca, {today.xu}/{J.dailyXuCap} Xu hôm nay).
      </p>
      <button
        type="button"
        className="btn btn-primary"
        disabled={locked || full || !!st?.session}
        onClick={() => rt?.startJob(job, job === "cleanup" ? poi : undefined)}
      >
        {locked ? `Mở ở Cấp ${J.unlockLevel}` : full ? "Hôm nay đã đủ ca" : st?.session ? "Đang làm dở một ca" : `Nhận việc ${J[job].name}`}
      </button>
    </div>
  );
}

/** Thanh tiến độ ca đang làm (góc trên màn hình) + nút bỏ ca. */
export function JobTracker({ rt }: { rt: Rt }) {
  const st = useJobState();
  const s = st?.session;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!s) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [s]);
  if (!s) return null;
  const left = Math.max(0, Math.ceil((s.endsAt - now) / 1000));
  const n = s.done.filter(Boolean).length;
  return (
    <div className="job-tracker" role="status">
      <span>
        {s.job === "cleanup" ? "🗑️" : "📰"} {J[s.job].name}: {n}/{s.points.length} · {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
      </span>
      <button type="button" onClick={() => rt?.quitJob()}>
        Bỏ ca
      </button>
    </div>
  );
}
