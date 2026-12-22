import { ANALYTICS_EVENT } from "@avoria/contracts";
import { BadRequestException, NotFoundException } from "@nestjs/common";
import { readPetsConfig, type Prisma } from "@avoria/database";
import { petBond } from "@avoria/domain";
import {
  EnergyConfig,
  NeedsConfig,
  NeedsState,
  type PetsConfig,
  applyMoodEvent,
  applyWork,
  calculateLazyEnergyRecovery,
  calculateXpGain,
  isHungry,
  isPetSpecies,
  moodXp,
} from "@avoria/game-config";

import { onlineSeconds } from "../modules/analytics/playtime";
import { afterAnalyticsCommit, recordEvent } from "../modules/analytics/record-event";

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

/**
 * Cộng XP (lên cấp, danh vọng khi chạm trần) trên dòng người chơi đã khóa; mọi nguồn XP đi qua đây để luật lên cấp chỉ ở 1 chỗ.
 * Truyền `needs` thì Tâm trạng cao được thưởng thêm XP (28.6 mục 9b).
 * Dùng `withAnalyticsTransaction` ở caller để chỉ ghi lượt lên cấp sau khi commit.
 */
export async function grantXp(tx: Tx, playerId: string, xp: number, needs?: NeedsConfig, flatBonus = 0) {
  const current = await lockPlayer(tx, playerId);
  const res = xpAfterGrant(current, xp, needs, flatBonus);
  const player = await tx.player.update({
    where: { id: playerId },
    data: {
      level: res.newLevel,
      currentXp: res.newXp,
      reputation: { increment: res.reputationGained },
    },
  });
  recordLevelUps(tx, current, player.level);
  return { player, reputationGained: res.reputationGained, xp: res.xp };
}

export function xpAfterGrant(
  current: { level: number; currentXp: bigint; mood: number },
  xp: number,
  needs?: NeedsConfig,
  flatBonus = 0,
) {
  const gained = (needs ? moodXp(xp, current.mood, current.level, needs) : xp) + flatBonus;
  return { ...calculateXpGain(current.level, current.currentXp, gained), xp: gained };
}

export function recordLevelUps(
  tx: Tx,
  current: { id: string; level: number },
  nextLevel: number,
  now = new Date(),
) {
  if (nextLevel <= current.level) return;
  const { id, level: previous } = current;
  afterAnalyticsCommit(tx, db => {
    void onlineSeconds(db, id, now).then(seconds => {
      for (let level = previous + 1; level <= nextLevel; level++)
        recordEvent(db, id, { name: ANALYTICS_EVENT.LEVEL_UP,
          payload: { level, playtime: seconds ?? 0, clock: seconds === null ? "missing" : "online" } }, now);
    }).catch(() => undefined);
  });
}

/** Đọc phần nhu cầu trên dòng người chơi (mood_gains là JSON). */
export function needsOf(p: {
  hunger: number;
  clean: number;
  mood: number;
  needsDay: Date | null;
  moodDropToday: number;
  moodGains: Prisma.JsonValue;
}): NeedsState {
  return {
    hunger: p.hunger,
    clean: p.clean,
    mood: p.mood,
    needsDay: p.needsDay,
    moodDropToday: p.moodDropToday,
    moodGains: (p.moodGains ?? {}) as Record<string, number>,
  };
}

/**
 * Sự kiện vui (trà đá, giúp vườn…) cộng Tâm trạng nếu nguồn đã mở và còn lượt hôm nay.
 * ponytail: ngoài transaction thì đọc-rồi-ghi không khoá, 2 sự kiện song song có thể mất 1 lượt cộng; khoá dòng nếu cần chính xác.
 */
export async function gainMood(tx: Tx, playerId: string, event: string, needs: NeedsConfig, now = new Date()) {
  const p = await tx.player.findUnique({ where: { id: playerId } });
  if (!p) return;
  const next = applyMoodEvent(needsOf(p), event, p.level, needs, now);
  if (!next) return;
  await tx.player.update({
    where: { id: playerId },
    data: { mood: next.mood, needsDay: next.needsDay, moodDropToday: next.moodDropToday, moodGains: next.moodGains },
  });
}

/** Thể lực thực tế tại `now` (đã cộng phần hồi tự nhiên, tính cả nghỉ ×2), không ghi DB. */
export async function getEffectiveEnergy(
  db: Pick<Tx, "pet" | "configVersion">,
  player: PlayerEnergySnapshot & { id: string },
  energy: EnergyConfig,
  now = new Date(),
) {
  const pets = player.energy < player.maxEnergy && player.energyUpdatedAt < now
    ? await db.pet.findMany({
      where: { ownerId: player.id, fedSince: { lt: now }, fedUntil: { gt: player.energyUpdatedAt } },
      select: { species: true, fedSince: true, fedUntil: true, affection: true },
    })
    : [];
  const config = pets.length ? await readPetsConfig(db) : null;
  return effectiveEnergyFromSnapshot(player, energy, pets, config, now);
}

export interface PlayerEnergySnapshot {
  energy: number;
  maxEnergy: number;
  energyUpdatedAt: Date;
  restUntil?: Date | null;
  hunger?: number;
  level?: number;
}

export interface PetEnergySnapshot {
  species: string;
  fedSince: Date | null;
  fedUntil: Date | null;
  affection: number;
}

export function effectiveEnergyFromSnapshot(
  player: PlayerEnergySnapshot,
  energy: EnergyConfig,
  pets: PetEnergySnapshot[],
  config: PetsConfig | null,
  now: Date,
) {
  // No bụng chỉ đổi lúc chốt Thể lực, nên tốc độ hồi giữa hai mốc không đổi.
  const slow =
    player.hunger != null && isHungry(player.hunger, player.level ?? 1, energy.needs)
      ? energy.needs.hunger.slowRecoverFactor
      : 1;
  // ponytail: chỉ xét bậc thân hiện tại (điểm thân không giảm), không tách mốc lúc vừa lên bậc giữa kỳ no
  const bonuses = config ? pets.flatMap(({ species, fedSince, fedUntil, affection }) =>
    isPetSpecies(species) && fedSince && fedUntil && config.species[species].energyRegenBonus > 0 &&
    petBond(affection, config) >= config.buffMinBond
      ? [{ from: fedSince, until: fedUntil, rate: config.species[species].energyRegenBonus }]
      : [],
  ) : [];
  return calculateLazyEnergyRecovery(
    player.energy,
    player.maxEnergy,
    player.energyUpdatedAt,
    now,
    { ...energy, NATURAL_RECOVER_MINUTES: energy.NATURAL_RECOVER_MINUTES * slow },
    player.restUntil,
    undefined,
    bonuses,
  );
}

/**
 * Cộng (delta > 0) hoặc trừ (delta < 0) Thể lực sau khi tính phần hồi tự nhiên; không đủ thì từ chối.
 * Công việc đã hoàn thành có thể dùng allowPartialSpend để tiêu tối đa phần còn lại.
 * Trả về Thể lực còn lại.
 */
export async function changeEnergy(
  tx: Tx,
  playerId: string,
  delta: number,
  energyCfg: EnergyConfig,
  now = new Date(),
  options?: { allowPartialSpend: boolean },
): Promise<number> {
  const player = await lockPlayer(tx, playerId);
  const recovery = await getEffectiveEnergy(tx, player, energyCfg, now);
  const data = energyAfterChange(player, recovery, delta, energyCfg, now, options?.allowPartialSpend);
  await tx.player.update({ where: { id: playerId }, data });
  return data.energy;
}

export function energyAfterChange(
  player: Parameters<typeof needsOf>[0] & { level: number; maxEnergy: number },
  { newEnergy, anchor }: { newEnergy: number; anchor: Date },
  delta: number,
  energyCfg: EnergyConfig,
  now: Date,
  allowPartialSpend = false,
) {
  const appliedDelta = allowPartialSpend ? Math.max(-newEnergy, delta) : delta;
  if (newEnergy + appliedDelta < 0) {
    throw new BadRequestException(
      `Không đủ Thể lực (cần ${-delta}, hiện có ${newEnergy})`,
    );
  }
  const energy = Math.min(player.maxEnergy, newEnergy + appliedDelta);
  // Đang đầy rồi mới trừ thì bắt đầu hồi từ bây giờ
  const energyUpdatedAt = newEnergy >= player.maxEnergy ? now : anchor;
  // Làm việc (trừ Thể lực) thì đói và mệt dần theo đúng số Thể lực đã tiêu
  const needs = appliedDelta < 0 ? applyWork(needsOf(player), -appliedDelta, player.level, energyCfg.needs, now) : null;
  return {
    energy,
    energyUpdatedAt,
    ...(needs && { hunger: needs.hunger, clean: needs.clean, mood: needs.mood, needsDay: needs.needsDay, moodDropToday: needs.moodDropToday, moodGains: needs.moodGains }),
  };
}
