import { z } from "zod";

// =============================================================
// Câu cá (PD-12, ADR-039): máy chủ rút cá và giờ cắn từ seed riêng cho từng lượt.
// =============================================================

export interface FishDef {
  code: string;
  name: string;
  sellXu: number;
  xp: number;
  /** Cân nặng kg [min, max], rơi theo seed */
  kg: [number, number];
}

export const FISHING_CONFIG = {
  poi: "khu_cau_ca" as const,
  eastPoi: "choi_cau_bo_dong" as const,
  unlockLevel: 4,
  rareUnlockLevel: 17,
  energyCost: 2,
  bait: { code: "bait_worm", name: "Mồi Giun", packSize: 10, packPriceXu: 20 },
  biteMinMs: 4_000,
  biteMaxMs: 15_000,
  reelWindowMs: 1_500,
  networkGraceMs: 1_500,
  // Sai số tối đa khi client báo thời gian dài hơn máy chủ.
  latencyGraceMs: 400,
  fight: { durationMs: 10_000, initialTension: 0.15, redTension: 0.7, pullPerSecond: 0.28, strainPerSecond: 0.52, relaxPerSecond: 0.95 },
  junkChance: 0.08,
  common: [
    { code: "fish_ro_dong", name: "Cá Rô Đồng", chance: 0.45, sellXu: 25, xp: 15, kg: [0.1, 0.4] },
    { code: "fish_chep", name: "Cá Chép", chance: 0.3, sellXu: 40, xp: 25, kg: [0.5, 2.5] },
    { code: "fish_loc", name: "Cá Lóc", chance: 0.15, sellXu: 70, xp: 40, kg: [0.6, 2] },
  ],
  rareXp: 80,
  // cá hiếm theo giờ VN [fromHour, toHour); giờ khác ra rareDefault. Không bán ở chợ (PD-14)
  rare: [
    { fromHour: 5, toHour: 9, code: "fish_chach_vang", name: "Cá Chạch Vàng", sellXu: 300, kg: [0.2, 0.6] },
    { fromHour: 17, toHour: 20, code: "fish_koi_gam", name: "Cá Koi Gấm", sellXu: 500, kg: [1, 4] },
    { fromHour: 21, toHour: 24, code: "fish_tra_khong_lo", name: "Cá Tra Khổng Lồ", sellXu: 800, kg: [8, 25] },
  ],
  rareDefault: { code: "fish_loc_bong", name: "Cá Lóc Bông", sellXu: 150, kg: [1, 3] },
};
export const FISHING_SPECIES = [...FISHING_CONFIG.common, ...FISHING_CONFIG.rare, FISHING_CONFIG.rareDefault];

export function isFishingCatch(code: string) {
  return FISHING_SPECIES.some((fish) => fish.code === code);
}

export type FishingConfig = typeof FISHING_CONFIG;

export const FishingPublishedSchema = z.object({
  trophies: z.array(z.object({
    name: z.string().trim().min(1).max(40),
    minSizeRatio: z.number().min(0).max(1),
  }).strict()).min(1).max(10).refine(
    (ranks) => ranks[0]?.minSizeRatio === 0 &&
      ranks.every((rank, i) => i === 0 || rank.minSizeRatio > ranks[i - 1]!.minSizeRatio),
    "Hạng đầu phải bắt đầu ở 0 và các mốc sau phải tăng dần",
  ),
}).strict();

export const FISHING_PUBLISHED = {
  trophies: [
    { name: "Cỡ thường", minSizeRatio: 0 },
    { name: "Cỡ lớn", minSizeRatio: 0.5 },
    { name: "Cúp (Trophy)", minSizeRatio: 0.85 },
  ],
} satisfies z.infer<typeof FishingPublishedSchema>;

export function fishTrophy(fish: { kg: [number, number]; weightKg: number }, config: z.infer<typeof FishingPublishedSchema>) {
  const [min, max] = fish.kg;
  const ratio = max > min ? (fish.weightKg - min) / (max - min) : 0;
  return config.trophies.filter((rank) => ratio + Number.EPSILON >= rank.minSizeRatio).at(-1)!;
}

export const FISHING_FIGHT = { ACTIVE: "active", LANDED: "landed", SNAPPED: "snapped", EXPIRED: "expired" } as const;

/** Tính lại giằng co từ các mốc đổi giữa nhả và giữ, bắt đầu ở trạng thái nhả. */
export function simulateFishingFight(elapsedMs: number, switchesMs: readonly number[]) {
  const fight = FISHING_CONFIG.fight;
  const end = Math.min(elapsedMs, fight.durationMs);
  let tension = fight.initialTension;
  let progress = 0;
  let held = false;
  let previous = 0;
  for (const next of [...switchesMs, end]) {
    const seconds = (next - previous) / 1000;
    if (held) {
      const untilSnap = (1 - tension) / fight.strainPerSecond;
      const untilLand = (1 - progress) / fight.pullPerSecond;
      if (untilSnap <= seconds && untilSnap <= untilLand)
        return { tension: 1, progress: progress + untilSnap * fight.pullPerSecond, status: FISHING_FIGHT.SNAPPED };
      if (untilLand <= seconds)
        return { tension: tension + untilLand * fight.strainPerSecond, progress: 1, status: FISHING_FIGHT.LANDED };
      tension += seconds * fight.strainPerSecond;
      progress += seconds * fight.pullPerSecond;
    } else {
      tension = Math.max(0, tension - seconds * fight.relaxPerSecond);
    }
    previous = next;
    held = !held;
  }
  return { tension, progress, status: end === fight.durationMs ? FISHING_FIGHT.EXPIRED : FISHING_FIGHT.ACTIVE };
}

/** Mã cá thường: dùng làm nguyên liệu "Cá tươi" ở bếp (PD-11). */
export const COMMON_FISH_CODES = FISHING_CONFIG.common.map((f) => f.code);

// FNV-1a + xorshift: chuỗi số [0,1) cố định theo castId
function rng(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619) >>> 0;
  return () => {
    h ^= h << 13; h >>>= 0;
    h ^= h >>> 17;
    h ^= h << 5; h >>>= 0;
    return h / 4294967296;
  };
}

export interface CastResult {
  biteMs: number;
  /** null = vớt phải rác */
  fish: (FishDef & { rare: boolean; weightKg: number }) | null;
}

/** Kết quả 1 lần quăng câu: giờ cắn + cá (theo giờ VN lúc quăng). */
export function rollCast(seed: string, hourVN: number, cfg: FishingConfig, level: number): CastResult {
  const r = rng(seed);
  const biteMs = Math.round(cfg.biteMinMs + r() * (cfg.biteMaxMs - cfg.biteMinMs));
  let roll = r();
  const weigh = (kg: readonly number[]) => Math.round((kg[0]! + r() * (kg[1]! - kg[0]!)) * 100) / 100;
  if (roll < cfg.junkChance) return { biteMs, fish: null };
  roll -= cfg.junkChance;
  if (level < cfg.rareUnlockLevel) {
    // Giữ xác suất rác và chia phần cá hiếm cho cá thường theo tỷ lệ cũ.
    roll *= cfg.common.reduce((total, fish) => total + fish.chance, 0) / (1 - cfg.junkChance);
  }
  for (const f of cfg.common) {
    if (roll < f.chance) return { biteMs, fish: { ...f, kg: f.kg as [number, number], rare: false, weightKg: weigh(f.kg) } };
    roll -= f.chance;
  }
  const rare = cfg.rare.find((x) => x.fromHour <= hourVN && hourVN < x.toHour) ?? cfg.rareDefault;
  return { biteMs, fish: { ...rare, kg: rare.kg as [number, number], xp: cfg.rareXp, rare: true, weightKg: weigh(rare.kg) } };
}
