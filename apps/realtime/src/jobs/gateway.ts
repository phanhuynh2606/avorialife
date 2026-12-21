import { InsufficientBalanceError } from "@avoria/database";
import { ShopError } from "./business";
import { randomUUID } from "node:crypto";
import type { Socket } from "socket.io";
import { CareerIntentSchema, type CareerIntent, type CareerView, JobActIntentSchema, JobStartIntentSchema, RealtimeEvents, type JobStateEvent } from "@avoria/contracts";
import { SHOP_SITES, RETAIL_POI, JOB_CENTER, JOBS_CONFIG as J, STALL_RECIPES, cleanupBagsForShift, getGameDayKey, isNearPoi, type JobsConfig } from "@avoria/game-config";
import { actChallenge, actStallSession, createPaperRoute, expireStallOrder, sessionComplete, sessionXu, startSession, stepSession, type JobSession } from "./session";
import type { JobPayResult, JobStore, JobToday } from "./store";

const PAY_RETRY_DELAYS_MS = [250, 750] as const;

type JobSocket = Socket<any, any, any, { playerId: string; pos?: { x: number; y: number }; zoneId?: string; passengerVehicle?: string; interior?: unknown }>;

export interface JobDeps<S extends JobSocket> {
  store: JobStore;
  fail(socket: S, code: string, error: string): void;
}

/** Làm thêm ngoài phố: ca giữ trong bộ nhớ socket (mất kết nối là mất ca), nhặt/giao/bấm nguyên liệu đều do server duyệt. */
export function registerJobHandlers<S extends JobSocket>(socket: S, deps: JobDeps<S>) {
  const playerId = socket.data.playerId;
  let session: JobSession | null = null;
  let timer: NodeJS.Timeout | undefined;
  let settling = false;
  let lastToday: JobToday | undefined;
  let rules: JobsConfig = J;
  let preparedRoute: ReturnType<typeof createPaperRoute> = null;
  let cityVisit = 0;
  let career: CareerView | undefined;
  const hasShift = () => !!career?.shift;
  let careerTimer: NodeJS.Timeout | undefined;
  let pending = false;
  let disposed = false;

  const view = (s: JobSession | null): JobStateEvent["session"] =>
    s && {
      job: s.job,
      challenge: s.challenge && { ...s.challenge },
      area: s.area,
      points: s.points,
      done: [...s.done],
      routeMeters: s.routeMeters,
      cleanupMapHints: s.cleanupMapHints,
      ...(s.stall
        ? {
            stall: {
              orderCode: STALL_RECIPES[s.stall.orderIdx]!.code,
              step: s.stall.step,
              completed: s.stall.completed,
              mistakes: s.stall.mistakes,
              orderStartedAt: s.stall.orderStartedAt,
              orderEndsAt: s.stall.orderEndsAt,
              orderDurationMs: s.stall.orderDurationMs,
              targetOrders: J.stall.targetOrders,
            },
          }
        : {}),
      startedAt: s.startedAt,
      endsAt: s.endsAt,
    };

  const emit = async (finished?: JobStateEvent["finished"], today?: JobStateEvent["today"]) => {
    today ??= await deps.store.today(playerId, new Date());
    lastToday = today;
    socket.emit(RealtimeEvents.JOB_STATE, {
      career, today, session: view(session), serverNow: Date.now(),
      cleanupBagsNext: cleanupBagsForShift(today.shifts, rules),
      ...(preparedRoute && { paperPreviewMeters: Math.round(preparedRoute.meters) }),
      ...(finished ? { finished } : {}),
    } satisfies JobStateEvent);
  };

  const end = async (reason: "done" | "timeout" | "quit") => {
    const s = session;
    if (!s || settling) return;
    const finishedAt = Date.now();
    clearTimeout(timer);
    // Ca tại quầy chỉ trả thưởng khi hết giờ và có ít nhất một lượt đạt.
    const outcome = reason === "quit" && finishedAt >= s.endsAt ? "timeout" : reason;
    const effectiveReason = outcome === "timeout" && (s.challenge?.completed ?? s.stall?.completed ?? 0) >= 1 ? "done" : outcome;
    if (effectiveReason !== "done") {
      session = null;
      return emit({ job: s.job, xu: 0, tickets: 0, reason: effectiveReason }, lastToday);
    }
    const key = randomUUID();
    // Ca hết giờ dùng deadline của server; thử lại qua nửa đêm vẫn ghi đúng ngày.
    const completedAt = outcome === "timeout" ? s.endsAt : finishedAt;
    const xu = sessionXu(s, completedAt);
    settling = true;
    try {
      for (let attempt = 0; ; attempt++) {
        let result: JobPayResult;
        try {
          result = await deps.store.pay(playerId, s.job, xu, key, new Date(completedAt));
        } catch (error) {
          const retryDelay = PAY_RETRY_DELAYS_MS[attempt];
          if (retryDelay === undefined) throw error;
          await new Promise<void>((resolve) => setTimeout(resolve, retryDelay));
          continue;
        }
        const { paid, tickets, cleanStreetAdded, today } = result;
        const visibleToday = getGameDayKey(new Date(completedAt)) === getGameDayKey()
          ? today
          : await deps.store.today(playerId, new Date()).catch(() => today);
        session = null;
        await emit(
          { job: s.job, xu: paid, tickets, ...(cleanStreetAdded ? { cleanStreetAdded } : {}), reason: effectiveReason },
          visibleToday,
        );
        return;
      }
    } catch (error) {
      session = null;
      console.error("[Realtime] job payout failed", { playerId, key, error });
      deps.fail(socket, "JOB_PAYOUT_FAILED", "Chưa xác nhận được thưởng ca. Hãy kiểm tra lại số dư.");
      await emit(undefined, lastToday);
    } finally {
      settling = false;
    }
  };
  const safe = (p: Promise<unknown>) => p.catch((e) => console.error("[Realtime] job failed", e));

  const scheduleDeadline = (s: JobSession) => {
    clearTimeout(timer);
    const deadline = s.stall?.orderEndsAt ?? s.endsAt;
    timer = setTimeout(() => {
      if (s !== session || settling) return;
      const now = Date.now();
      if (now >= s.endsAt) return void safe(end("timeout"));
      if (expireStallOrder(s, now, Math.random)) void safe(emit(undefined, lastToday));
      scheduleDeadline(s);
    }, Math.max(1, deadline - Date.now())).unref();
  };

  async function refreshCareer(intent?:CareerIntent) {
    if (disposed || !deps.store.career || pending || session || settling) return;
    pending = true;
    clearTimeout(careerTimer);
    try {
      rules = await deps.store.config?.get() ?? J;
      if(disposed) return;
      career = await deps.store.career(playerId,rules.career,intent);
      if(disposed) return;
      await emit(undefined,intent ? lastToday : undefined);
      const end = career.shift?.deadline;
      if(end) careerTimer=setTimeout(()=>void safe(refreshCareer()),Math.max(1,end-Date.now())).unref();
    } catch (e) {
      deps.fail(socket,"CAREER_FAILED",e instanceof ShopError ? e.message : e instanceof InsufficientBalanceError ? "Chủ quán không đủ Xu ký quỹ." : "Kiểm tra ca Shipper, thời gian nghỉ và kết nối rồi thử lại.");
      if(career?.shift?.deadline && !disposed)
        careerTimer=setTimeout(()=>void safe(refreshCareer()),1500).unref();
    } finally { pending=false; }
  }
  const attempts:number[]=[];
  socket.on(RealtimeEvents.CAREER_ACT,(raw:unknown)=>{
    const now=Date.now();
    while(attempts.length && attempts[0]!<=now-1000) attempts.shift();
    if(attempts.length>=8) return;
    attempts.push(now);
    const parsed=CareerIntentSchema.safeParse(raw);
    if(!parsed.success) return deps.fail(socket,"BAD_JOB_ACT","Thao tác không hợp lệ");
    const d=socket.data;
    const applying = parsed.data.action === "apply";
    const dining="request" in parsed.data ? parsed.data.restaurant : !!career?.shift?.dining;
    const selling="request" in parsed.data ? parsed.data.retail : !!career?.shift?.register;
    if ("id" in parsed.data && parsed.data.id !== career?.shift?.id) return deps.fail(socket,"STALE_SHIFT","Ca đã thay đổi. Mở lại bảng nghề để cập nhật.");
    const cmd=parsed.data.action==="business"?parsed.data.command:undefined;
    const slot="request" in parsed.data ? parsed.data.shop?.slot : career?.shift?.slot;
    const target=slot ? SHOP_SITES[slot-1]?.code : applying ? JOB_CENTER : dining ? J.stall.poi : selling ? RETAIL_POI : J.pour.poi;
    const pos=d.pos;
    const near=pos && (cmd ? isNearPoi(pos,JOB_CENTER) || (cmd.op==="list" && SHOP_SITES.some(site=>isNearPoi(pos,site.code))) : target && isNearPoi(pos,target));
    if(parsed.data.action!=="quit" && (!near||!d.zoneId||d.passengerVehicle||d.interior))
      return deps.fail(socket,"NOT_IN_RANGE",applying ? "Hãy tới Trung tâm Giới thiệu Việc làm" : "Hãy trở lại nơi làm việc");
    if(session||settling) return deps.fail(socket,"JOB_ACTIVE","Đang làm dở một ca");
    void safe(refreshCareer(parsed.data));
  });

  socket.on(RealtimeEvents.JOB_INFO, (paperPreview?: unknown) => {
    if (settling) return;
    if(deps.store.career && !session && (paperPreview !== true || !career)) return void safe(refreshCareer());
    const previous = lastToday;
    const visit = cityVisit;
    void safe((async () => {
      const [today, config] = await Promise.all([deps.store.today(playerId, new Date()), deps.store.config?.get() ?? J]);
      // Kết quả đọc cũ không được ghi đè số ca vừa thanh toán.
      if (!settling && lastToday === previous && visit === cityVisit) {
        rules = config;
        if (paperPreview === true && !session && socket.data.zoneId && !socket.data.interior && today.shifts < J.shiftsPerDay) {
          preparedRoute ??= createPaperRoute(Math.random);
        }
        await emit(undefined, today);
      }
    })());
  });

  socket.on(RealtimeEvents.JOB_START, async (raw: unknown) => {
    const parse = JobStartIntentSchema.safeParse(raw);
    if (!parse.success) return deps.fail(socket, "BAD_JOB", "Gói nhận việc không hợp lệ");
    const d = socket.data;
    if (!d.pos || !d.zoneId || d.interior) return deps.fail(socket, "NOT_IN_ZONE", "Ra phố rồi nhận việc");
    if (settling) return deps.fail(socket, "JOB_SETTLING", "Đang xác nhận thưởng ca trước");
    if (pending || hasShift() || session) return deps.fail(socket, "JOB_ACTIVE", "Đang làm dở một ca");
    const visit = cityVisit;
    if(deps.store.career && !career) {
      await refreshCareer();
      if(!career || hasShift() || disposed || pending) return;
    }
    try {
      const [level, today, config] = await Promise.all([
        deps.store.level(playerId), deps.store.today(playerId, new Date()), deps.store.config?.get() ?? J,
      ]);
      const job = J[parse.data.job];
      if (level < job.unlockLevel) return deps.fail(socket, "LEVEL_LOCKED", `${job.name} mở ở Cấp ${job.unlockLevel}`);
      if (today.shifts >= J.shiftsPerDay) return deps.fail(socket, "DAILY_LIMIT_REACHED", `Hôm nay đã làm đủ ${J.shiftsPerDay} ca`);
      if (pending || career?.shift || d.passengerVehicle || visit !== cityVisit || session || settling || !d.pos || !d.zoneId || d.interior) return;
      rules = config;
      const s = startSession(parse.data.job, parse.data.area, d.pos, Date.now(), Math.random, today.shifts, config, preparedRoute);
      if (typeof s === "string") return deps.fail(socket, "NOT_IN_RANGE", s);
      if (s.job === "paper") preparedRoute = null;
      session = s;
      scheduleDeadline(s);
      await emit(undefined, today);
    } catch (e) {
      console.error("[Realtime] job start failed", e);
      deps.fail(socket, "JOB_UNAVAILABLE", "Chưa nhận được việc, thử lại sau");
    }
  });

  const actions: number[] = [];
  socket.on(RealtimeEvents.JOB_ACT, (raw: unknown) => {
    const now = Date.now();
    while (actions.length && actions[0]! <= now - 1000) actions.shift();
    if (actions.length >= 10) return;
    actions.push(now);
    const parse = JobActIntentSchema.safeParse(raw);
    if (!parse.success) return deps.fail(socket, "BAD_JOB_ACT", "Thao tác không hợp lệ");
    if (!session || settling || (!session.stall && !session.challenge)) return;
    if (now >= session.endsAt) return void safe(end("timeout"));
    const { pos, zoneId, interior } = socket.data;
    if (!pos || !zoneId || interior || !session.area || !isNearPoi(pos, session.area))
      return deps.fail(socket, "NOT_IN_RANGE", "Hãy trở lại nơi nhận việc để tiếp tục ca");
    if (session.challenge) {
      if (actChallenge(session, parse.data, now, Math.random)) void safe(emit(undefined, lastToday));
      return;
    }
    if (!("ingredient" in parse.data)) return;
    if (expireStallOrder(session, now, Math.random) || actStallSession(session, parse.data.ingredient, Math.random, now)) {
      scheduleDeadline(session);
      void safe(emit(undefined, lastToday));
    }
  });

  socket.on(RealtimeEvents.JOB_QUIT, () => void safe(end("quit")));
  socket.on(RealtimeEvents.ZONE_LEAVE, () => {
    cityVisit++;
    preparedRoute = null;
    void safe(end("quit"));
  });

  return {
    /** Gọi sau mỗi bước đi đã được server duyệt. */
    busy: () => !!career?.shift || !!session || settling,
    onMove() {
      const pos = socket.data.pos;
      if (!session || settling || !pos || socket.data.interior) return;
      if (Date.now() >= session.endsAt) return void safe(end("timeout"));
      if (!stepSession(session, pos)) return;
      void safe(sessionComplete(session) ? end("done") : emit(undefined, lastToday));
    },
    dispose() {
      disposed=true;
      clearTimeout(careerTimer);
      cityVisit++;
      clearTimeout(timer);
      session = null;
    },
  };
}
