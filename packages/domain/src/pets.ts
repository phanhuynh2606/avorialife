import { getGameDayStart, HOUR_MS, type PetsConfig } from "@avoria/game-config";

export function petIsFed(pet: { fedUntil: Date | null }, now: Date) {
  return pet.fedUntil !== null && pet.fedUntil > now;
}

export function nextPetFeeding(
  fedUntil: Date | null,
  now: Date,
  config: PetsConfig,
) {
  const next =
    Math.max(fedUntil?.getTime() ?? 0, now.getTime()) +
    config.foodHours * HOUR_MS;
  return next <= now.getTime() + config.maxFedDays * 24 * HOUR_MS
    ? new Date(next)
    : null;
}

export function pettingStatus(
  last: Date | null,
  count: number,
  now: Date,
  config: PetsConfig,
) {
  const day = getGameDayStart(now).getTime();
  const today = last && last.getTime() >= day ? count : 0;
  const cooldown = (last?.getTime() ?? 0) + config.petCooldownMinutes * 60_000;
  const limit = today >= config.petsPerDay ? day + 24 * HOUR_MS : 0;
  const next = Math.max(cooldown, limit);
  return { today, nextPetAt: next > now.getTime() ? new Date(next) : null };
}

export function petIssueChances<
  TCare extends { pestChance: number; weedChance: number },
>(care: TCare, reduction: number): TCare {
  return {
    ...care,
    pestChance: Math.max(0, care.pestChance - reduction),
    weedChance: Math.max(0, care.weedChance - reduction),
  };
}

/** Bậc thân 1..5 theo mốc điểm thân trong config. */
export function petBond(affection: number, config: Pick<PetsConfig, "bondLevels">) {
  return config.bondLevels.filter((min) => affection >= min).length;
}

export function petTrickUnlocked(code: string, affection: number, config: Pick<PetsConfig, "tricks" | "bondLevels">) {
  if (!Object.hasOwn(config.tricks, code)) return false;
  return petBond(affection, config) >= config.tricks[code as keyof PetsConfig["tricks"]].minBond;
}

/** Buff loài chỉ có khi đang no và đủ bậc thân: con vật có ích vì được chăm, không phải vì mua. */
export function petBuffActive(
  pet: { fedUntil: Date | null; affection: number },
  now: Date,
  config: Pick<PetsConfig, "bondLevels" | "buffMinBond">,
) {
  return petIsFed(pet, now) && petBond(pet.affection, config) >= config.buffMinBond;
}

/** Giai đoạn lớn 0 Con non / 1 Nhỡ / 2 Trưởng thành theo bậc thân. */
export function petStage(bond: number, config: Pick<PetsConfig, "growthStageBonds">) {
  return config.growthStageBonds.filter((min) => bond >= min).length - 1;
}

/** Tỉ lệ model, cờ "bạn thân" và giai đoạn: dùng chung cho API (vườn) và realtime (đi dạo). */
export function petLooks(
  affection: number,
  growthScale: readonly number[],
  config: Pick<PetsConfig, "bondLevels" | "growthStageBonds" | "bestieBond">,
) {
  const bond = petBond(affection, config);
  const stage = petStage(bond, config);
  return { bond, stage, scale: growthScale[stage] ?? 1, bestie: bond >= config.bestieBond };
}
