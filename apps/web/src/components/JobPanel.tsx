"use client";

import { useEffect, useRef, useState } from "react";
import {
  JOBS_CONFIG as J,
  jobAt,
  STALL_INGREDIENTS,
  STALL_RECIPES,
  type JobCode,
} from "@avoria/game-config";
import type { createRealtimeClient } from "../lib/realtime";
import { useJobState } from "../lib/job-state";

type Rt = ReturnType<typeof createRealtimeClient> | null;

export { jobAt } from "@avoria/game-config";

const HOW: Record<JobCode, string> = {
  cleanup: `Đi ngang qua đủ ${J.cleanup.bags} túi rác quanh khu trong ${J.cleanup.timeLimitSec / 60} phút. Thưởng ${J.cleanup.xu} Xu, ${J.ticketPerShift} Phiếu và ${J.cleanStreet.pointsPerShift} điểm Phố Sạch.`,
  paper: `Đi qua cột sáng vàng để giao báo. Cột tiếp theo hiện sau mỗi lần giao, tổng cộng ${J.paper.stops} điểm. Nên đi xe đạp cho kịp giờ. Giao càng nhanh, thưởng càng cao (${J.paper.xuMin}–${J.paper.xuMax} Xu và ${J.ticketPerShift} Phiếu).`,
  stall: `Bấm nguyên liệu theo thứ tự món khách gọi. Bấm sai phải làm lại món đang làm. Hết ${J.stall.timeLimitSec} giây với ít nhất một món đúng, bạn nhận ${J.stall.xuMin}–${J.stall.xuMax} Xu và ${J.ticketPerShift} Phiếu.`,
};

const ING_MAP = new Map(STALL_INGREDIENTS.map((i) => [i.code, i]));
const stallIcon = (code: string) => `/icons/food/stall_${code}.webp`;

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
  const requested = useRef(false);
  const [connectionError, setConnectionError] = useState(false);
  useEffect(() => {
    if (job) rt?.jobInfo();
  }, [job, rt]);
  useEffect(() => {
    if (!requested.current || !st?.session || st.session.job !== job) return;
    if (job === "cleanup" && st.session.area !== poi) return;
    requested.current = false;
    onStarted?.();
  }, [job, onStarted, poi, st?.session]);
  if (!job) return null;
  const today = st?.today;
  const locked = (level ?? 0) < J[job].unlockLevel;
  const full = today && today.shifts >= J.shiftsPerDay;
  return (
    <div className="gpn-qlist">
      <p>
        <b>Làm thêm · {J[job].name}</b>
      </p>
      <p>{HOW[job]}</p>
      <p>Không tốn Thể lực. {today
        ? `Hôm nay đã làm ${today.shifts}/${J.shiftsPerDay} ca và nhận ${today.xu}/${J.dailyXuCap} Xu.`
        : `Tối đa ${J.shiftsPerDay} ca mỗi ngày.`}</p>
      <button
        type="button"
        className="btn btn-primary"
        disabled={locked || full || !!st?.session}
        onClick={() => {
          const sent = rt?.startJob(job, job === "cleanup" ? poi : undefined) ?? false;
          requested.current = sent;
          setConnectionError(!sent);
        }}
      >
        {locked ? `Mở ở Cấp ${J[job].unlockLevel}` : full ? "Hôm nay đã đủ ca" : st?.session ? "Đang làm dở một ca" : `Nhận việc ${J[job].name}`}
      </button>
      {connectionError && <p className="gpn-err" role="alert">Mất kết nối với phố. Hãy thử lại khi đã kết nối.</p>}
    </div>
  );
}

/** Thanh tiến độ ca đang làm (Dọn rác / Phát báo) hoặc bảng bấm nguyên liệu Phụ quán Dì Út. */
export function JobTracker({ rt }: { rt: Rt }) {
  const st = useJobState();
  const s = st?.session;
  const [now, setNow] = useState(() => Date.now());
  const endsAt = s?.endsAt;
  useEffect(() => {
    if (endsAt === undefined) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [endsAt]);
  if (!s) return null;
  const left = Math.max(0, Math.ceil((s.endsAt - Math.max(now, s.startedAt)) / 1000));
  const timerText = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;

  if (s.job === "stall" && s.stall) {
    const stall = s.stall;
    const recipe = STALL_RECIPES.find((r) => r.code === stall.orderCode) ?? STALL_RECIPES[0]!;
    return (
      <div className="stall-panel" role="region" aria-label="Phụ quán Dì Út">
        <div className="stall-head">
          <span>Phụ quán · <b aria-live="polite">{stall.completed} món xong</b> · {timerText}</span>
          <button type="button" className="gpn-btn sm alt" onClick={() => rt?.quitJob()}>
            Bỏ ca
          </button>
        </div>
        <div className="stall-order">
          <div className="stall-dish">
            <img src={stallIcon(recipe.code)} alt="" width={40} height={40} />
            <b>Khách gọi: {recipe.name}</b>
          </div>
          <div className="stall-steps">
            {recipe.steps.map((code, idx) => {
              const ing = ING_MAP.get(code);
              const cls = idx < stall.step ? "done" : idx === stall.step ? "cur" : "";
              return (
                <span key={`${code}-${idx}`} className={`stall-step ${cls}`} aria-current={cls === "cur" ? "step" : undefined}>
                  <img src={stallIcon(code)} alt="" width={18} height={18} />
                  {idx + 1}. {ing?.name ?? code}
                </span>
              );
            })}
          </div>
          <small aria-live="polite">{stall.mistakes > 0
            ? `Đã bấm sai ${stall.mistakes} lần. Khi bấm sai, món đang làm quay về bước đầu.`
            : "Bấm nguyên liệu theo thứ tự."}</small>
        </div>
        <div className="stall-grid">
          {STALL_INGREDIENTS.map((ing) => (
            <button
              key={ing.code}
              type="button"
              className="gpn-btn sm alt stall-ing"
              onClick={() => rt?.actJob(ing.code)}
            >
              <img src={stallIcon(ing.code)} alt="" width={32} height={32} />
              {ing.name}
            </button>
          ))}
        </div>
      </div>
    );
  }

  const n = s.done.filter(Boolean).length;
  return (
    <div className="job-tracker" role="region" aria-label="Ca làm thêm">
      <span>
        <span aria-live="polite">{J[s.job].name}: {n}/{s.points.length}</span> · {timerText}
        <small>{s.job === "cleanup" ? "Đi ngang qua túi rác để nhặt." : "Đi qua cột sáng vàng để giao báo."}</small>
      </span>
      <button type="button" className="gpn-btn sm alt" onClick={() => rt?.quitJob()}>
        Bỏ ca
      </button>
    </div>
  );
}
