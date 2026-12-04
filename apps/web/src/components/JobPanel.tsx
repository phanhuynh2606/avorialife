"use client";

import { useEffect, useState } from "react";
import {
  JOBS_CONFIG as J,
  STALL_INGREDIENTS,
  STALL_RECIPES,
  type JobCode,
} from "@avoria/game-config";
import type { createRealtimeClient } from "../lib/realtime";
import { useJobState } from "../lib/job-state";

type Rt = ReturnType<typeof createRealtimeClient> | null;

/** Việc làm thêm có ở điểm này: Phát báo ở Nhà Văn Hóa, Phụ quán ở Quán Ăn Vặt Dì Út, Dọn rác ở các khu công cộng. */
export const jobAt = (poi: string): JobCode | null =>
  poi === J.paper.poi
    ? "paper"
    : poi === J.stall.poi
      ? "stall"
      : (J.cleanup.areas as readonly string[]).includes(poi)
        ? "cleanup"
        : null;

const HOW: Record<JobCode, string> = {
  cleanup: `Nhặt hết ${J.cleanup.bags} túi rác quanh khu trong ${J.cleanup.timeLimitSec / 60} phút (đi ngang qua là nhặt) · ${J.cleanup.xu} Xu + ${J.ticketPerShift} 🎟️ + ${J.cleanStreet.pointsPerShift} điểm Phố Sạch`,
  paper: `Giao báo lần lượt ${J.paper.stops} điểm theo cột sáng vàng, đi xe đạp cho nhanh · ${J.paper.xuMin}–${J.paper.xuMax} Xu + ${J.ticketPerShift} 🎟️`,
  stall: `Khách gọi món theo hình, bấm đúng thứ tự nguyên liệu trong ${J.stall.timeLimitSec} giây · ${J.stall.xuMin}–${J.stall.xuMax} Xu + ${J.ticketPerShift} 🎟️`,
};

const ING_MAP = new Map(STALL_INGREDIENTS.map((i) => [i.code, i]));

/** Nút nhận ca trong bảng điểm ngoài phố. */
export function JobPanel({
  poi,
  level,
  rt,
  onStarted,
}: {
  poi: string;
  level: number | undefined;
  rt: Rt;
  onStarted?: () => void;
}) {
  const job = jobAt(poi);
  const st = useJobState();
  useEffect(() => {
    if (job) rt?.jobInfo();
  }, [job, rt]);
  if (!job) return null;
  const today = st?.today ?? { shifts: 0, xu: 0, tickets: 0 };
  const locked = (level ?? 0) < J[job].unlockLevel;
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
        onClick={() => {
          rt?.startJob(job, job === "cleanup" ? poi : undefined);
          onStarted?.();
        }}
      >
        {locked ? `Mở ở Cấp ${J[job].unlockLevel}` : full ? "Hôm nay đã đủ ca" : st?.session ? "Đang làm dở một ca" : `Nhận việc ${J[job].name}`}
      </button>
    </div>
  );
}

/** Thanh tiến độ ca đang làm (Dọn rác / Phát báo) hoặc bảng bấm nguyên liệu Phụ quán Dì Út. */
export function JobTracker({ rt }: { rt: Rt }) {
  const st = useJobState();
  const s = st?.session;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!s) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [s]);
  if (!s) return null;
  const left = Math.max(0, Math.ceil((s.endsAt - now) / 1000));
  const timerText = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;

  if (s.job === "stall" && s.stall) {
    const recipe = STALL_RECIPES.find((r) => r.code === s.stall!.orderCode) ?? STALL_RECIPES[0]!;
    return (
      <div className="stall-panel" role="region" aria-label="Phụ quán Dì Út">
        <div className="stall-head">
          <span>🍢 Phụ quán · Đã xong: <b>{s.stall.completed}</b> món · ⏱ {timerText}</span>
          <button type="button" onClick={() => rt?.quitJob()}>
            Bỏ ca
          </button>
        </div>
        <div className="stall-order">
          <div className="stall-dish">
            <span>{recipe.icon}</span>
            <b>Khách gọi: {recipe.name}</b>
          </div>
          <div className="stall-steps">
            {recipe.steps.map((code, idx) => {
              const ing = ING_MAP.get(code);
              const cls = idx < s.stall!.step ? "done" : idx === s.stall!.step ? "cur" : "";
              return (
                <span key={`${code}-${idx}`} className={`stall-step ${cls}`}>
                  {ing?.icon} {ing?.name ?? code}
                </span>
              );
            })}
          </div>
        </div>
        <div className="stall-grid">
          {STALL_INGREDIENTS.map((ing) => (
            <button
              key={ing.code}
              type="button"
              className="stall-ing"
              onClick={() => rt?.actJob(ing.code)}
            >
              <span>{ing.icon}</span>
              <span>{ing.name}</span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  const n = s.done.filter(Boolean).length;
  return (
    <div className="job-tracker" role="status">
      <span>
        {s.job === "cleanup" ? "🗑️" : "📰"} {J[s.job].name}: {n}/{s.points.length} · {timerText}
      </span>
      <button type="button" onClick={() => rt?.quitJob()}>
        Bỏ ca
      </button>
    </div>
  );
}
