import { randomUUID } from "node:crypto";
import type { Socket } from "socket.io";
import { JobStartIntentSchema, RealtimeEvents, type JobStateEvent } from "@avoria/contracts";
import { JOBS_CONFIG as J } from "@avoria/game-config";
import { sessionComplete, sessionXu, startSession, stepSession, type JobSession } from "./session";
import type { JobStore } from "./store";

type JobSocket = Socket<any, any, any, { playerId: string; pos?: { x: number; y: number }; zoneId?: string; interior?: unknown }>;

export interface JobDeps<S extends JobSocket> {
  store: JobStore;
  fail(socket: S, code: string, error: string): void;
}

/** Làm thêm ngoài phố: ca giữ trong bộ nhớ socket (mất kết nối là mất ca), nhặt/giao tính theo vị trí server đã duyệt. */
export function registerJobHandlers<S extends JobSocket>(socket: S, deps: JobDeps<S>) {
  const playerId = socket.data.playerId;
  let session: JobSession | null = null;
  let timer: NodeJS.Timeout | undefined;

  const view = (s: JobSession | null): JobStateEvent["session"] =>
    s && { job: s.job, area: s.area, points: s.points, done: [...s.done], startedAt: s.startedAt, endsAt: s.endsAt };

  const emit = async (finished?: JobStateEvent["finished"], today?: JobStateEvent["today"]) => {
    today ??= await deps.store.today(playerId, new Date());
    socket.emit(RealtimeEvents.JOB_STATE, { today, session: view(session), ...(finished ? { finished } : {}) } satisfies JobStateEvent);
  };

  const end = async (reason: "done" | "timeout" | "quit") => {
    const s = session;
    if (!s) return;
    session = null;
    clearTimeout(timer);
    if (reason !== "done") return emit({ job: s.job, xu: 0, reason });
    const { paid, today } = await deps.store.pay(playerId, sessionXu(s, Date.now()), randomUUID(), new Date());
    await emit({ job: s.job, xu: paid, reason }, today);
  };
  const safe = (p: Promise<unknown>) => p.catch((e) => console.error("[Realtime] job failed", e));

  socket.on(RealtimeEvents.JOB_INFO, () => void safe(emit()));

  socket.on(RealtimeEvents.JOB_START, async (raw: unknown) => {
    const parse = JobStartIntentSchema.safeParse(raw);
    if (!parse.success) return deps.fail(socket, "BAD_JOB", "Gói nhận việc không hợp lệ");
    const d = socket.data;
    if (!d.pos || !d.zoneId || d.interior) return deps.fail(socket, "NOT_IN_ZONE", "Ra phố rồi nhận việc");
    if (session) return deps.fail(socket, "JOB_ACTIVE", "Đang làm dở một ca");
    try {
      const [level, today] = await Promise.all([deps.store.level(playerId), deps.store.today(playerId, new Date())]);
      if (level < J.unlockLevel) return deps.fail(socket, "LEVEL_LOCKED", `Làm thêm mở ở Cấp ${J.unlockLevel}`);
      if (today.shifts >= J.shiftsPerDay) return deps.fail(socket, "DAILY_LIMIT_REACHED", `Hôm nay đã làm đủ ${J.shiftsPerDay} ca`);
      if (session || !d.pos) return;
      const s = startSession(parse.data.job, parse.data.area, d.pos, Date.now(), Math.random);
      if (typeof s === "string") return deps.fail(socket, "NOT_IN_RANGE", s);
      session = s;
      timer = setTimeout(() => void safe(end("timeout")), s.endsAt - s.startedAt).unref();
      await emit(undefined, today);
    } catch (e) {
      console.error("[Realtime] job start failed", e);
      deps.fail(socket, "JOB_UNAVAILABLE", "Chưa nhận được việc, thử lại sau");
    }
  });

  socket.on(RealtimeEvents.JOB_QUIT, () => void safe(end("quit")));

  return {
    /** Gọi sau mỗi bước đi đã được server duyệt. */
    onMove() {
      const pos = socket.data.pos;
      if (!session || !pos || socket.data.interior || !stepSession(session, pos)) return;
      void safe(sessionComplete(session) ? end("done") : emit());
    },
    dispose() {
      clearTimeout(timer);
      session = null;
    },
  };
}
