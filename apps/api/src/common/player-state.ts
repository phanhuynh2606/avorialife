import { BadRequestException, NotFoundException } from "@nestjs/common";
import type { Prisma } from "@avoria/database";
import {
  EnergyConfig,
  calculateLazyEnergyRecovery,
  calculateXpGain,
} from "@avoria/game-config";

type Tx = Prisma.TransactionClient;

/**
 * Khóa dòng người chơi tới hết transaction. Mọi thao tác đổi Thể lực hoặc túi đồ của cùng
 * người chơi xếp hàng ở đây nên không có 2 request cùng trừ Thể lực hay cùng chọn 1 ô túi.
 */
export async function lockPlayerRow(tx: Tx, playerId: string) {
  await tx.$queryRaw`SELECT id FROM players WHERE id = ${playerId} FOR UPDATE`;
}

/** Khóa dòng người chơi rồi đọc lại bản ghi (dùng khi cần cấp, Thể lực, bộ đếm bữa ăn…). */
export async function lockPlayer(tx: Tx, playerId: string) {
  await lockPlayerRow(tx, playerId);
  const player = await tx.player.findUnique({ where: { id: playerId } });
  if (!player) throw new NotFoundException("Không tìm thấy người chơi");
  return player;
}

/** Cộng XP (lên cấp, danh vọng khi chạm trần) trên dòng người chơi đã khóa; mọi nguồn XP đi qua đây để luật lên cấp chỉ ở 1 chỗ. */
export async function grantXp(tx: Tx, playerId: string, xp: number) {
  const current = await lockPlayer(tx, playerId);
  const res = calculateXpGain(current.level, current.currentXp, xp);
  const player = await tx.player.update({
    where: { id: playerId },
    data: {
      level: res.newLevel,
      currentXp: res.newXp,
      reputation: { increment: res.reputationGained },
    },
  });
  return { player, reputationGained: res.reputationGained };
}

/** Thể lực thực tế tại `now` (đã cộng phần hồi tự nhiên, tính cả nghỉ ×2), không ghi DB. */
export function getEffectiveEnergy(
  player: {
    energy: number;
    maxEnergy: number;
    energyUpdatedAt: Date;
    restUntil?: Date | null;
  },
  energy: EnergyConfig,
  now = new Date(),
) {
  return calculateLazyEnergyRecovery(
    player.energy,
    player.maxEnergy,
    player.energyUpdatedAt,
    now,
    energy,
    player.restUntil,
  );
}

/**
 * Cộng (delta > 0) hoặc trừ (delta < 0) Thể lực sau khi tính phần hồi tự nhiên; không đủ thì từ chối.
 * Trả về Thể lực còn lại.
 */
export async function changeEnergy(
  tx: Tx,
  playerId: string,
  delta: number,
  energyCfg: EnergyConfig,
  now = new Date(),
): Promise<number> {
  const player = await lockPlayer(tx, playerId);
  const { newEnergy, anchor } = getEffectiveEnergy(player, energyCfg, now);
  if (newEnergy + delta < 0) {
    throw new BadRequestException(
      `Không đủ Thể lực (cần ${-delta}, hiện có ${newEnergy})`,
    );
  }
  const energy = Math.min(player.maxEnergy, newEnergy + delta);
  // Đang đầy rồi mới trừ thì bắt đầu hồi từ bây giờ
  const energyUpdatedAt = newEnergy >= player.maxEnergy ? now : anchor;
  await tx.player.update({
    where: { id: playerId },
    data: { energy, energyUpdatedAt },
  });
  return energy;
}
