import type { EconomyMode, MinigameConfig } from "@avoria/game-config";
import type { GameResult, Seat } from "./types";

/** Luật PO 22/11: bàn có Bot từ đầu ván không bao giờ chạy bằng Xu. */
export function resolveEconomy(requested: EconomyMode, hasBot: boolean): EconomyMode {
  return hasBot ? "free_chips" : requested;
}

/**
 * Chia pot cược: mỗi ghế góp `stake`, người thắng chia đều phần sau phí sàn.
 * Tổng net + rake luôn = 0 (phần lẻ khi chia vào rake) để Xu không tự sinh ra.
 */
export function wagerPayout(
  stake: number,
  seats: number,
  result: GameResult,
  rakePercent: number,
): { net: number[]; rake: number } {
  const winners = [...new Set(result.winners)].filter((s) => s >= 0 && s < seats);
  if (result.draw || winners.length === 0) return { net: Array(seats).fill(0), rake: 0 };
  const pot = stake * seats;
  const fee = Math.floor((pot * rakePercent) / 100);
  const share = Math.floor((pot - fee) / winners.length);
  const net = Array.from({ length: seats }, (_, s) => (winners.includes(s) ? share : 0) - stake);
  return { net, rake: pot - share * winners.length };
}

/** Xu hệ thống thưởng cho 1 ghế người thật, cắt theo phần trần ngày còn lại. */
export function rewardFor(
  cfg: MinigameConfig["economy"]["xu_reward"],
  result: GameResult,
  seat: Seat,
  earnedToday: number,
): number {
  const base = result.draw ? cfg.draw : result.winners.includes(seat) ? cfg.win : cfg.lose;
  return Math.max(0, Math.min(base, cfg.dailyCap - earnedToday));
}

/** Phiếu Giải Trí thưởng sau ván PvP (không có bot), cắt theo trần ngày chung (30 phiếu/ngày). */
export function ticketRewardFor(
  cfg: MinigameConfig["economy"]["ticket"],
  game: string,
  result: GameResult,
  seat: Seat,
  earnedToday: number,
): number {
  const win = game === "oanquan" ? cfg.oanquanWin : cfg.win;
  const lose = game === "oanquan" ? cfg.oanquanLose : cfg.lose;
  const base = result.draw ? cfg.draw : result.winners.includes(seat) ? win : lose;
  return Math.max(0, Math.min(base, cfg.dailyCap - earnedToday));
}
