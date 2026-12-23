"use client";

import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import type { JobStateEvent } from "@avoria/contracts";
import {
  RETAIL_POI, JOB_CENTER, JOBS_CONFIG as J,
  POIS,
  jobAt, jobGauge,
  STALL_INGREDIENTS,
  STALL_RECIPES,
  WARD_RESIDENTS,
  type JobCode,
} from "@avoria/game-config";
import type { createRealtimeClient } from "../lib/realtime";
import { useJobState } from "../lib/job-state";
import { Barista } from "./Barista";
import { InviteButton } from "./play/VoiceDock";
import { AlertDialog } from "./ui";
import { WardShift, WorkResult } from "./work/WardShift";
import { StallShift } from "./work/FoodShift";
import { TeaShift } from "./work/DrinkShift";
import { RepairShift, SnipShift } from "./work/CraftShift";

type Rt = ReturnType<typeof createRealtimeClient> | null;

export { jobAt } from "@avoria/game-config";

/** POI đứng ở điểm giao của tuyến Phát báo (tuyến lấy đúng toạ độ POI.at); lệch toạ độ thì không có. */
const paperStop = (point: { x: number; y: number }) => POIS.find((p) => p.at.x === point.x && p.at.y === point.y);
const paperStopName = (point: { x: number; y: number }) => paperStop(point)?.name;

/** Mã POI làm đích chỉ đường: điểm giao kế tiếp của ca Phát báo; ca khác hoặc giao hết thì không có. */
export function paperNavTarget(session: JobStateEvent["session"] | undefined): string | null {
  if (session?.job !== "paper") return null;
  const next = session.points[session.done.indexOf(false)];
  return (next && paperStop(next)?.code) ?? null;
}

const HOW: Record<JobCode, string> = {
  pour: "Giữ để rót, thả khi mực trà vào vùng xanh.",
  snip: "Bấm khi kéo lướt vào vùng xanh. Đủ "+J.snip.hits+" nhịp đúng để phục vụ một khách.",
  repair: "Nhìn vòng vàng trên xe xem hỏng gì rồi lấy đúng đồ nghề. Lấy sai bị trừ một xe.",
  papers: "So đơn với căn cước và người trước quầy. Khớp hết thì duyệt, có chỗ sai thì trả lại.",
  cleanup: `Đi ngang qua chai lọ, thùng giấy để nhặt trong ${J.cleanup.timeLimitSec / 60} phút. Thưởng ${J.cleanup.xu} Xu, ${J.ticketPerShift} Phiếu và ${J.cleanStreet.pointsPerShift} điểm Phố Sạch.`,
  paper: `Đi qua cột sáng vàng để giao báo. Cột tiếp theo hiện sau mỗi lần giao, tổng cộng ${J.paper.stops} điểm. Giao càng nhanh, thưởng càng cao (${J.paper.xuMin}–${J.paper.xuMax} Xu và ${J.ticketPerShift} Phiếu).`,
  stall: `Bấm nguyên liệu theo thứ tự món khách gọi. Món sau có ít thời gian hơn. Bấm sai vừa mất thời gian vừa quay về bước đầu. Đủ ${J.stall.targetOrders} món là nhận công ngay, hết ${J.stall.timeLimitSec} giây thì cần ít nhất một món đúng. Thưởng ${J.stall.xuMin}–${J.stall.xuMax} Xu và ${J.ticketPerShift} Phiếu.`,
};

const PAPER_BIKE_TIP = "Đi xe đạp sẽ nhanh hơn";
const ING_MAP = new Map(STALL_INGREDIENTS.map((i) => [i.code, i]));
const stallIcon = (code: string) => `/icons/food/stall_${code}.webp`;

/** Nút nhận ca trong bảng điểm ngoài phố. */
export function JobPanel({
  onNavigate,
  poi,
  level,
  rt,
  onStarted,
}: {
  poi: string;
  level: number | undefined;
  rt: Rt;
  onNavigate?: (code:string)=>void;
  onStarted?: () => void;
}) {
  const retail=poi===RETAIL_POI;
  const job = jobAt(poi);
  const st = useJobState();
  const requested = useRef(false);
  const [rest,setRest]=useState(0);
  const nextAt=st?.career?.nextAt;
  useEffect(()=>{
    if(!nextAt||!st?.serverNow){setRest(0);return;}
    const until=Date.now()+nextAt-st.serverNow;
    const tick=()=>setRest(Math.max(0,Math.ceil((until-Date.now())/1000)));
    tick();
    const timer=setInterval(tick,1000);
    return ()=>clearInterval(timer);
  },[nextAt,st?.serverNow]);
  const [connectionError, setConnectionError] = useState(false);
  useEffect(() => {
    if (job||retail) rt?.jobInfo(job === "paper");
  }, [job, rt,retail]);
  useEffect(() => {
    if (!requested.current || !st?.session || st.session.job !== job) return;
    if (job === "cleanup" && st.session.area !== poi) return;
    requested.current = false;
    onStarted?.();
  }, [job, onStarted, poi, st?.session]);
  useEffect(()=>{
    if(st?.career?.shift) onStarted?.();
  },[st?.career?.shift,onStarted]);
  const view=st?.career;
  const [chef,setChef]=useState(false);
  const dining=job==="stall";
  const v=dining?view?.restaurant:retail?view?.retail:view;
  const unit=dining ? "phiếu" : retail ? "giỏ":"ly";
  const title=dining ? "Nhà hàng" : retail ? "Bán hàng":"Pha chế";
  const role=dining?{restaurant:true as const,...(chef?{chef:true as const}:{})}:retail?{retail:true as const}:{};
  const enrollment=view&&v&&(dining||retail||job==="pour")&&<>
    <b>Nghề {title} · {v.trained?v.title:"Chưa học"} · {v.points} điểm</b>
    <p>Mỗi ca {view.cups} {unit}, tối đa {Math.round(view.seconds/60)} phút. Mỗi {unit} {v.pay} Xu và {view.cupXp} XP, làm càng nhiều trong ngày thì công mỗi {unit} giảm dần. {v.next}</p>
    {dining&&v.applied&&!view.invitation&&<div className="job-roles" role="group" aria-label="Vị trí trong ca">
      <button className={chef?"gpn-btn alt":"gpn-btn"} aria-pressed={!chef} onClick={()=>setChef(false)}>Phục vụ bàn</button>
      <button className={chef?"gpn-btn":"gpn-btn alt"} aria-pressed={chef} onClick={()=>setChef(true)}>Đứng bếp</button>
      <p>{chef?"Nhận phiếu, đợi sơ chế rồi chọn nấu có hành hoặc không hành. Ra món khi chuông reo.":"Gọi món ở hai bàn trước để bưng chung khay. Nếu khách đổi ý, xem lại phiếu và chờ bếp làm lại."} Hai vị trí dùng chung thẻ và điểm Nhà hàng.</p>
    </div>}
    {dining&&v.trained&&!rest&&<div aria-live="polite">
      {view.invitation ? <>
        <p>{view.invitation.incoming?view.invitation.name+" mời bạn":"Đang chờ "+view.invitation.name} · Bạn {view.invitation.chef?"đứng bếp":"phục vụ"}</p>
        {view.invitation.incoming&&<>
          <button className="gpn-btn" onClick={()=>rt?.careerAct({action:"accept",invite:view.invitation!.id})}>Nhận ca cùng bạn</button>
          <button className="gpn-btn alt" onClick={()=>rt?.careerAct({action:"decline",invite:view.invitation!.id})}>Từ chối</button>
        </>}
      </>:<>
        <button className="gpn-btn alt" onClick={()=>rt?.careerAct({action:"friends"})}>Tìm bạn cùng ca tại quán</button>
        {view.friends?.length===0&&<p>Chưa có bạn rảnh ở quán.</p>}
        {view.friends?.map(f=><button className="gpn-btn" key={f.id} onClick={()=>rt?.careerAct({action:"invite",friend:f.id,chef})}>Mời {f.displayName} {chef?"phục vụ":"đứng bếp"}</button>)}
      </>}
    </div>}
    {!(dining&&view.invitation)&&<>
    {v.applied?<button className="gpn-btn alt" onClick={()=>rt?.careerAct({...role,action:"learn",request:crypto.randomUUID()})}>{v.trained?"Luyện lại":"Ca thử"} · {dining?chef?"nấu một món":"phục vụ một bàn":retail?"xếp kệ và tính tiền":"pha một ly theo phiếu"}</button>:
    <button className="gpn-btn alt" onClick={()=>onNavigate?.(JOB_CENTER)}>Tới Trung tâm để ứng tuyển</button>}
    {v.trained&&<button disabled={rest>0||!!st?.session} className="gpn-btn" onClick={()=>rt?.careerAct({...role,action:"start",request:crypto.randomUUID()})}>{rest>0?`Nghỉ giữa ca · ${rest}s`:"Nhận ca "+title}</button>}
    </>}
  </>;
  if(!job)return retail?<div className="gpn-qlist">{enrollment}</div>:null;
  const today = st?.today;
  const rule = J[job];
  const locked = (level ?? 0) < rule.unlockLevel;
  const full = today && today.shifts >= J.shiftsPerDay;
  const paperMeters = st?.session?.routeMeters ?? st?.paperPreviewMeters;
  return (
    <div className="gpn-qlist">
      {enrollment}
      <InviteButton />
      <p>
        <b>Làm thêm · {rule.name}</b>
      </p>
      <p>{HOW[job]}</p>
      {"sweepMs" in rule && <p>Ca {rule.timeLimitSec} giây · Đạt từ 1 đến {rule.targetOrders} lượt nhận {rule.xuMin}–{rule.xuMax} Xu và {J.ticketPerShift} Phiếu. Đủ {rule.targetOrders} lượt thì được về sớm.</p>}
      {job === "cleanup" && !full && !st?.session && st?.cleanupBagsNext !== undefined && <p>Ca tiếp theo có {st.cleanupBagsNext} túi rác.</p>}
      {job === "paper" && <p>{PAPER_BIKE_TIP}.{paperMeters !== undefined && ` Tuyến phát báo dài ${paperMeters} m.`}</p>}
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
        {locked ? `Mở ở Cấp ${rule.unlockLevel}` : full ? "Hôm nay đã đủ ca" : st?.session ? "Đang làm dở một ca" : `Nhận việc ${rule.name}`}
      </button>
      {connectionError && <p className="gpn-err" role="alert">Mất kết nối với phố. Hãy thử lại khi đã kết nối.</p>}
    </div>
  );
}

/** Thanh tiến độ ca đang làm (Dọn rác / Phát báo) hoặc bảng bấm nguyên liệu Phụ quán Dì Út. */
export function JobTracker({ rt }: { rt: Rt }) {
  const st = useJobState();
  const s = st?.session;
  // Thời điểm trong ca là giờ server; đồng hồ máy có thể lệch nên hiệu chỉnh theo serverNow của gói job:state vừa nhận.
  const [clockOffset, setClockOffset] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const endsAt = s?.endsAt;
  const [held, setHeld] = useState<number>();
  const [plain, setPlain] = useState(false);
  // Quầy 3D tự vẽ mực nước; chỉ bảng 2D mới cần nhịp 16 ms.
  const moving = !!s?.challenge?.sweepMs && plain;
  useEffect(() => {
    if (st?.serverNow !== undefined) setClockOffset(st.serverNow - Date.now());
  }, [st]);
  useEffect(() => {
    setHeld(undefined);
    if (endsAt === undefined) return;
    const t = setInterval(() => setNow(Date.now()), moving ? 16 : 250);
    return () => clearInterval(t);
  }, [endsAt, moving]);
  const last = useRef<typeof s>(undefined);
  const [closed, setClosed] = useState<typeof finished>();
  const finished = st?.finished;
  const ended = last.current;
  useEffect(() => {
    if (s) last.current = s;
  }, [s]);
  if (!s && finished?.reason === "done" && finished !== closed && ended)
    return (
      <WorkResult
        name={J[ended.job].name}
        done={(ended.challenge ?? ended.stall)?.completed ?? ended.done.length}
        goal={ended.stall?.targetOrders ?? J.papers.targetOrders}
        time={ended.challenge || ended.stall ? undefined : {
          left: Math.max(0, Math.round((ended.endsAt - (st?.serverNow ?? Date.now())) / 1000)),
          total: (ended.endsAt - ended.startedAt) / 1000,
        }}
        finished={finished}
        onClose={() => setClosed(finished)}
      />
    );
  if (!s) return st?.career && rt ? <Barista view={st.career} send={rt.careerAct} serverNow={st.serverNow??Date.now()}/> : null;
  const serverNow = now + clockOffset;
  const left = Math.max(0, Math.ceil((s.endsAt - Math.max(serverNow, s.startedAt)) / 1000));
  const timerText = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;

  const c = s.challenge;
  const rule = J[s.job];
  if (c?.dossier && !plain)
    return (
      <WardShift
        challenge={c}
        left={left}
        serverNow={() => Date.now() + clockOffset}
        onAct={(round, action) => rt?.actJob({ round, action })}
        onQuit={() => rt?.quitJob()}
        onFailed={() => setPlain(true)}
      />
    );
  if (c && s.job === "pour" && !plain)
    return (
      <TeaShift
        challenge={c}
        left={left}
        onAct={(round, action) => rt?.actJob({ round, action })}
        onQuit={() => rt?.quitJob()}
        onFailed={() => setPlain(true)}
      />
    );
  if (c && (s.job === "repair" || s.job === "snip") && !plain) {
    const Shift = s.job === "repair" ? RepairShift : SnipShift;
    return (
      <Shift
        challenge={c}
        left={left}
        serverNow={() => Date.now() + clockOffset}
        onAct={(round, action) => rt?.actJob({ round, action })}
        onQuit={() => rt?.quitJob()}
        onFailed={() => setPlain(true)}
      />
    );
  }
  if (c && "sweepMs" in rule) {
    const pour = s.job === "pour";
    const elapsed = pour ? (held === undefined ? 0 : now - held) : serverNow - c.startedAt;
    const position = moving ? Math.min(1, jobGauge(elapsed, c.sweepMs, !pour)) : 0;
    const choices =
      s.job === "repair"
        ? ([
            ["pump", "Bơm"],
            ["oil", "Dầu xích"],
            ["key", "Cờ lê"],
          ] as const)
        : ([
            ["approve", "Duyệt"],
            ["return", "Trả lại"],
          ] as const);
    function hold() {
      if (held !== undefined || !c) return;
      setHeld(Date.now());
      rt?.actJob({ round: c.round, action: "hold" });
    }
    function release() {
      if (!c) return;
      setHeld(undefined);
      rt?.actJob({ round: c.round, action: "release" });
    }
    return (
      <div className="stall-panel" role="region" aria-label={rule.name}>
        <div className="stall-head">
          <img src={"/icons/actions/job_" + s.job + ".webp"} alt="" width={44} height={44} />
          <span>
            {rule.name} · {timerText}
          </span>
          <button
            type="button"
            className="gpn-btn sm alt"
            onClick={() => {
              setHeld(undefined);
              rt?.quitJob();
            }}
          >
            Bỏ ca
          </button>
        </div>
        <div className="stall-order">
          <span>{HOW[s.job]}</span>
          <b aria-live="polite">
            {c.completed} lượt đạt {s.job === "snip" && " · " + c.hits + "/" + rule.hits + " nhịp"}{" "}
            {c.correct === undefined ? "" : c.correct ? " · Đúng!" : " · Chưa đúng"}
          </b>
          {moving ? (
            <>
              <div className="job-gauge">
                {pour && <i style={{ width: position * 100 + "%" }} />}
                <i style={{ left: (c.target - rule.margin) * 100 + "%", width: rule.margin * 200 + "%" }} />
                <b style={{ left: position * 100 + "%" }} />
              </div>
              {pour ? (
                <button
                  type="button"
                  className="gpn-btn job-hold"
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    hold();
                  }}
                  onPointerUp={release}
                  onPointerCancel={release}
                  onBlur={() => {
                    if (held !== undefined) release();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === " " || e.key === "Enter") hold();
                  }}
                  onKeyUp={(e) => {
                    if (e.key === " " || e.key === "Enter") release();
                  }}
                  onContextMenu={(e) => e.preventDefault()}
                >
                  {held === undefined ? "Giữ để rót" : "Thả để dừng"}
                </button>
              ) : (
                <button
                  type="button"
                  className="gpn-btn"
                  onClick={() => rt?.actJob({ round: c.round, action: "hit" })}
                >
                  Bắt nhịp
                </button>
              )}
            </>
          ) : (
            <>
              <strong aria-live="polite">{c.prompt}</strong>
              {c.dossier && (
                <p>
                  Người tới: {WARD_RESIDENTS.find((r) => r.npc === c.dossier!.person)?.name}.{" "}
                  {c.dossier.form
                    ? `Đơn: ${c.dossier.form.name}, sinh ${c.dossier.form.born}, ${c.dossier.form.signed ? "đã ký" : "chưa ký"}.`
                    : "Không có đơn."}{" "}
                  {c.dossier.card
                    ? `Căn cước: ${c.dossier.card.name}, sinh ${c.dossier.card.born}, ảnh ${WARD_RESIDENTS.find((r) => r.npc === c.dossier!.card!.photo)?.name}, hạn hết năm ${c.dossier.card.expires}.`
                    : "Không có căn cước."}
                </p>
              )}
              <div className="gpn-row-wrap">
                {choices.map(([action, label]) => (
                  <button
                    type="button"
                    className="gpn-btn"
                    key={action}
                    onClick={() => rt?.actJob({ round: c.round, action })}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  if (s.job === "stall" && s.stall) {
    const stall = s.stall;
    if (!plain) return <StallShift stall={stall} now={serverNow} left={left} onAct={(code) => rt?.actJob(code)}
      onQuit={() => rt?.quitJob()} onFailed={() => setPlain(true)} />;
    const recipe = STALL_RECIPES.find((r) => r.code === stall.orderCode) ?? STALL_RECIPES[0]!;
    const orderRemaining = Math.max(0, stall.orderEndsAt - Math.max(serverNow, stall.orderStartedAt));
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
          <label className="stall-timer">
            <span>Thời gian món · {Math.ceil(orderRemaining / 1000)} giây</span>
            <progress value={orderRemaining} max={stall.orderDurationMs} />
          </label>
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
            ? `Đã bấm sai ${stall.mistakes} lần. Bấm sai bị trừ thời gian của món.`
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
  const next = s.job === "paper" ? s.points[s.done.indexOf(false)] : undefined;
  const nextStop = next && paperStopName(next);
  return (
    <div className="job-tracker" role="region" aria-label="Ca làm thêm">
      <span>
        <span aria-live="polite">{J[s.job].name}: {n}/{s.points.length}</span> · {timerText}
        <small>{s.job === "cleanup" ? "Theo mũi tên vàng tới chai, hộp gần nhất." : "Đi qua cột sáng vàng để giao báo."}</small>
        {nextStop && <small>Điểm giao kế tiếp: <b>{nextStop}</b></small>}
        {s.job === "paper" && <small className="job-bike-tip">{PAPER_BIKE_TIP}.{s.routeMeters !== undefined && ` Tuyến phát báo dài ${s.routeMeters} m.`}</small>}
      </span>
      <button type="button" className="gpn-btn sm alt" onClick={() => rt?.quitJob()}>
        Bỏ ca
      </button>
    </div>
  );
}

interface JobLeaveDialogProps {
  onCancel: () => void;
  onAction: () => void;
}

export function JobLeaveDialog({ onCancel, onAction }: JobLeaveDialogProps) {
  const session = useJobState()?.session;
  const progress = session?.challenge ? session.challenge.completed+" lượt đạt" : session?.stall
    ? `${session.stall.completed}/${session.stall.targetOrders}`
    : session && `${session.done.filter(Boolean).length}/${session.points.length}`;
  return (
    <AlertDialog
      title="Rời phố"
      message={progress ? `Rời phố sẽ bỏ ca đang làm (${progress}). Vẫn rời?` : "Ca đã kết thúc. Vẫn rời phố?"}
      cancel="Ở lại"
      action="Vẫn rời"
      destructive
      onCancel={onCancel}
      onAction={onAction}
    />
  );
}

/**
 * Đang làm ca Phát báo thì dẫn đường tới điểm giao kế tiếp, giao xong thì chuyển sang điểm sau.
 * Hết ca hoặc bỏ ca chỉ bỏ đích khi đích đó là của ca (như đơn Crab), giữ đích người chơi tự chọn.
 * Component rỗng: chỉ nó render lại theo job:state, không kéo cả trang chơi render lại.
 */
export function JobNavigation({ setNavTarget }: { setNavTarget: Dispatch<SetStateAction<string | null>> }) {
  const target = paperNavTarget(useJobState()?.session);
  const previous = useRef<string | null>(null);
  useEffect(() => {
    const old = previous.current;
    previous.current = target;
    if (target) setNavTarget(target);
    else if (old) setNavTarget((current) => (current === old ? null : current));
  }, [setNavTarget, target]);
  return null;
}
