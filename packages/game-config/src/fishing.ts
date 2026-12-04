// =============================================================
// Câu cá (PD-12, ADR-039): server quyết định cá + giờ cắn bằng hash(castId) nên thử lại không đổi kết quả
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
  // bù độ trễ mạng cho lượt kéo
  latencyGraceMs: 400,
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
export type FishingConfig = typeof FISHING_CONFIG;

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
export function rollCast(castId: string, hourVN: number, cfg: FishingConfig, level: number): CastResult {
  const r = rng(castId);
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
