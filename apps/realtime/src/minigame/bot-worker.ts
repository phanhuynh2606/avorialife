import { randomInt } from "node:crypto";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { Worker, isMainThread, parentPort } from "node:worker_threads";
import { MINIGAMES, type BotLevel } from "@avoria/domain";
import type { MinigameCode } from "@avoria/game-config";

interface Job { id: number; code: MinigameCode; view: unknown; seat: number; level: BotLevel }
type Reply = { id: number; action: unknown } | { id: number; error: string };

const rng = () => randomInt(0x100000000) / 0x100000000;

// Trong luồng phụ: nhận thế cờ, tính nước bot rồi trả về; tính lâu cũng không chặn socket ở luồng chính
if (!isMainThread)
  parentPort!.on("message", (job: Job) => {
    try {
      const action = MINIGAMES[job.code]!.bot(job.view, job.seat, job.level, rng);
      parentPort!.postMessage({ id: job.id, action } satisfies Reply);
    } catch (e) {
      parentPort!.postMessage({ id: job.id, error: String(e) } satisfies Reply);
    }
  });

export type BotRunner = (code: MinigameCode, view: unknown, seat: number, level: BotLevel) => Promise<unknown>;

/** Nhóm luồng phụ chạy bot, chia việc xoay vòng; luồng chết thì tự dựng lại. */
export function createBotPool(size: number): BotRunner {
  const pending = new Map<number, { slot: number; resolve(a: unknown): void; reject(e: Error): void }>();
  let seq = 0;
  let next = 0;
  // Chạy dev bằng tsx thì file là .ts, cần nạp tsx trong luồng phụ
  // tìm tsx theo vị trí file này chứ không theo cwd (chạy test từ gốc repo không có tsx)
  const execArgv = __filename.endsWith(".ts") ? ["--import", pathToFileURL(createRequire(__filename).resolve("tsx")).href] : [];
  const spawn = (slot: number): Worker => {
    const w = new Worker(__filename, { execArgv });
    w.unref();
    w.on("message", (r: Reply) => {
      const p = pending.get(r.id);
      pending.delete(r.id);
      if ("error" in r) p?.reject(new Error(r.error));
      else p?.resolve(r.action);
    });
    w.on("error", (e) => console.error("[Minigame] Luồng bot lỗi:", e));
    w.on("exit", () => {
      // Việc đang chờ ở luồng chết thì báo lỗi để hub tự tính lại ở luồng chính
      for (const [id, p] of pending)
        if (p.slot === slot) {
          pending.delete(id);
          p.reject(new Error("Luồng bot đã dừng"));
        }
      workers[slot] = spawn(slot);
    });
    return w;
  };
  const workers: Worker[] = [];
  for (let i = 0; i < size; i++) workers.push(spawn(i));
  return (code, view, seat, level) =>
    new Promise((resolve, reject) => {
      const id = ++seq;
      const slot = next++ % size;
      pending.set(id, { slot, resolve, reject });
      workers[slot]!.postMessage({ id, code, view, seat, level } satisfies Job);
    });
}
