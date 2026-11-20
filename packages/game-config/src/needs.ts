// =============================================================
// Nhu cầu nhân vật ngoài Thể lực (Notion 28.6 mục 9b): No bụng + Tâm trạng (đợt 1), Sạch sẽ (đợt 2).
// Chỉ giảm theo việc làm (không trôi khi offline), có sàn, mở dần theo cấp; số khởi đầu chỉnh qua Admin (domain energy).
// =============================================================
import { getGameDayStart } from "./game-day";

export interface MoodSource {
  unlockLevel: number;
  gain: number;
  perDay: number;
}

export const NEEDS_CONFIG = {
  max: 100,
  /** No bụng và Tâm trạng không xuống dưới mức này: không bao giờ khoá người chơi. */
  floor: 20,
  hunger: {
    unlockLevel: 2,
    /** Mỗi điểm Thể lực tiêu khi làm việc trừ bấy nhiêu No bụng. */
    perEnergy: 0.5,
    /** Dưới ngưỡng này Thể lực tự hồi chậm đi `slowRecoverFactor` lần. */
    hungryBelow: 40,
    slowRecoverFactor: 2,
    /** Mỗi điểm Thể lực của món ăn cũng cộng bấy nhiêu No bụng (kể cả khi Thể lực đã đầy). */
    perFoodPoint: 1,
  },
  mood: {
    unlockLevel: 4,
    perEnergy: 0.4,
    /** Tối đa giảm mỗi ngày game: mức cần bù cố định ở mọi cấp. */
    dailyDropCap: 60,
    happyFrom: 70,
    /** Dưới ngưỡng này NPC nhắc đi chơi cho vui (chỉ là lời thoại). */
    sadBelow: 40,
    /** Tâm trạng từ `happyFrom` trở lên thì XP nhận thêm bấy nhiêu %. */
    xpBonusPct: 10,
    /** Nguồn vui theo sự kiện nhiệm vụ; mỗi nguồn có cấp mở và giới hạn lượt/ngày. */
    sources: {
      seat_sit: { unlockLevel: 1, gain: 15, perDay: 2 },
      eat: { unlockLevel: 1, gain: 5, perDay: 3 },
      farm_visit: { unlockLevel: 4, gain: 5, perDay: 2 },
      farm_help: { unlockLevel: 4, gain: 10, perDay: 3 },
      gift_send: { unlockLevel: 4, gain: 10, perDay: 1 },
      tree_harvest: { unlockLevel: 5, gain: 10, perDay: 1 },
      fashion_buy: { unlockLevel: 6, gain: 15, perDay: 1 },
      market_list: { unlockLevel: 8, gain: 5, perDay: 2 },
      dog_feed: { unlockLevel: 9, gain: 10, perDay: 1 },
      minigame_play: { unlockLevel: 10, gain: 10, perDay: 3 },
      cook: { unlockLevel: 15, gain: 10, perDay: 3 },
      fish_catch: { unlockLevel: 17, gain: 5, perDay: 4 },
      // Gội đầu ở tiệm Chị Ngân và tắm nhà tắm sân vườn: vừa sạch vừa vui (giếng chỉ sạch)
      hair_wash: { unlockLevel: 7, gain: 15, perDay: 1 },
      bath: { unlockLevel: 7, gain: 5, perDay: 1 },
    } as Record<string, MoodSource>,
  },
  clean: {
    unlockLevel: 7,
    perEnergy: 0.4,
    /** Dưới ngưỡng này là "bẩn": nguồn vui chỉ cộng `dirtyMoodFactor` phần, nhân vật có ruồi bay quanh; không chặn việc gì. */
    dirtyBelow: 40,
    dirtyMoodFactor: 0.5,
    /** Giá gội đầu ở Tiệm Gội Đầu Chị Ngân (Xu). */
    salonPriceXu: 30,
  },
};

export type NeedsConfig = typeof NEEDS_CONFIG;

/** Phần trạng thái nhu cầu lưu trên dòng người chơi. */
export interface NeedsState {
  hunger: number;
  clean: number;
  mood: number;
  needsDay: Date | null;
  moodDropToday: number;
  /** Số lượt đã cộng Tâm trạng trong ngày theo nguồn. */
  moodGains: Record<string, number>;
}

/** Sang ngày game mới thì xoá bộ đếm ngày; giá trị thanh giữ nguyên. */
function today(s: NeedsState, now: Date) {
  const day = getGameDayStart(now);
  return s.needsDay?.getTime() === day.getTime()
    ? { day, moodDropToday: s.moodDropToday, moodGains: s.moodGains }
    : { day, moodDropToday: 0, moodGains: {} as Record<string, number> };
}

/** Làm việc tốn `spent` Thể lực: trừ No bụng và Tâm trạng (đã mở), không qua sàn, Tâm trạng có trần giảm/ngày. */
export function applyWork(s: NeedsState, spent: number, level: number, cfg: NeedsConfig, now: Date): NeedsState {
  const t = today(s, now);
  let { hunger, mood, clean } = s;
  if (level >= cfg.hunger.unlockLevel)
    hunger = Math.max(Math.min(hunger, cfg.floor), hunger - spent * cfg.hunger.perEnergy);
  if (level >= cfg.clean.unlockLevel)
    clean = Math.max(Math.min(clean, cfg.floor), clean - spent * cfg.clean.perEnergy);
  let moodDropToday = t.moodDropToday;
  if (level >= cfg.mood.unlockLevel) {
    const drop = Math.min(spent * cfg.mood.perEnergy, cfg.mood.dailyDropCap - moodDropToday);
    const next = Math.max(Math.min(mood, cfg.floor), mood - Math.max(0, drop));
    moodDropToday += mood - next;
    mood = next;
  }
  return { hunger, mood, clean, needsDay: t.day, moodDropToday, moodGains: t.moodGains };
}

/** Sự kiện vui (trà đá, giúp vườn bạn…): cộng Tâm trạng nếu nguồn đã mở và còn lượt hôm nay. `null` = không đổi. */
export function applyMoodEvent(s: NeedsState, event: string, level: number, cfg: NeedsConfig, now: Date): NeedsState | null {
  const src = cfg.mood.sources[event];
  if (!src || level < cfg.mood.unlockLevel || level < src.unlockLevel) return null;
  const t = today(s, now);
  const used = t.moodGains[event] ?? 0;
  if (used >= src.perDay) return null;
  return {
    ...s,
    mood: Math.min(cfg.max, s.mood + (isDirty(s.clean, level, cfg) ? Math.round(src.gain * cfg.clean.dirtyMoodFactor) : src.gain)),
    needsDay: t.day,
    moodDropToday: t.moodDropToday,
    moodGains: { ...t.moodGains, [event]: used + 1 },
  };
}

/** No bụng sau khi ăn món có `foodPoints` điểm Thể lực (0 nếu chưa mở thì giữ nguyên). */
export function hungerAfterFood(hunger: number, foodPoints: number, level: number, cfg: NeedsConfig) {
  if (level < cfg.hunger.unlockLevel) return hunger;
  return Math.min(cfg.max, hunger + foodPoints * cfg.hunger.perFoodPoint);
}

export const isDirty = (clean: number, level: number, cfg: NeedsConfig) =>
  level >= cfg.clean.unlockLevel && clean < cfg.clean.dirtyBelow;

export const isHungry = (hunger: number, level: number, cfg: NeedsConfig) =>
  level >= cfg.hunger.unlockLevel && hunger < cfg.hunger.hungryBelow;

/** XP sau thưởng Tâm trạng cao. */
export function moodXp(xp: number, mood: number, level: number, cfg: NeedsConfig) {
  if (level < cfg.mood.unlockLevel || mood < cfg.mood.happyFrom) return xp;
  return Math.round(xp * (1 + cfg.mood.xpBonusPct / 100));
}

/** Tổng Tâm trạng tối đa/ngày lấy được ở `level` (để kiểm mỗi cấp đều đủ bù dailyDropCap). */
export function moodSupplyAt(level: number, cfg: NeedsConfig) {
  return Object.values(cfg.mood.sources)
    .filter((s) => s.unlockLevel <= level)
    .reduce((sum, s) => sum + s.gain * s.perDay, 0);
}
