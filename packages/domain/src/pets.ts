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
