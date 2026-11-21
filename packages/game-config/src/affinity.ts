// =============================================================
// Độ thân NPC (28.2 mục 6, 28.6 mục 9b-c): +1 mỗi nhiệm vụ cốt truyện của NPC; ghé/dùng dịch vụ cũng +thân, có trần mỗi ngày
// =============================================================

export const AFFINITY_CONFIG = {
  /** Thân từ ghé thăm và dùng dịch vụ, tối đa mỗi NPC mỗi ngày (nhiệm vụ không tính trần) */
  serviceDailyCap: 2,
  tiers: [
    { min: 5, name: "Quen mặt" },
    { min: 15, name: "Thân quen" },
    { min: 30, name: "Thân thiết" },
    // Chương 2 "Sổ tay ông Hai" (28.10)
    { min: 40, name: "Gắn bó" },
    { min: 50, name: "Tri kỷ" },
  ],
};

/** Mốc độ thân hiện tại (null = chưa tới mốc đầu) và mốc kế tiếp. */
export function affinityTier(points: number) {
  const t = AFFINITY_CONFIG.tiers;
  const cur = [...t].reverse().find((x) => points >= x.min) ?? null;
  return { tier: cur?.name ?? null, next: t.find((x) => points < x.min) ?? null };
}

// Mã NPC ngoài phố (world.ts, "npc_bs_tam") → mã NPC trong cốt truyện ("bac_si_tam") để độ thân chung một dòng
const ALIAS: Record<string, string> = { bs_tam: "bac_si_tam" };
export const affinityKey = (npcCode: string) => {
  const k = npcCode.replace(/^npc_/, "");
  return ALIAS[k] ?? k;
};
