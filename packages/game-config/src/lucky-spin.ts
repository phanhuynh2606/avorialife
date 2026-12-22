import { z } from "zod";

export const GOLDEN_HAND = { code: "ban_tay_vang", name: "Bàn Tay Vàng" };
export const SPIN_ITEM = "fert_basic";
export const SPIN_KINDS = [
  "xu",
  "tickets",
  "seeds",
  "xu",
  "item",
  "tickets",
  "xu",
  "jackpot",
] as const;
export const SPIN_DEFAULT = {
  unlockLevel: 5,
  spinSlots: [
    { percent: 30, amount: 20 },
    { percent: 20, amount: 5 },
    { percent: 15, amount: 3 },
    { percent: 12, amount: 50 },
    { percent: 10, amount: 1 },
    { percent: 8, amount: 10 },
    { percent: 4, amount: 150 },
    { percent: 1, amount: 500 },
  ],
};

export const SpinSchema = z.object({
  unlockLevel: z.number().int().positive(),
  spinSlots: z
    .array(
      z.object({
        percent: z.number().int().positive().max(100),
        amount: z.number().int().positive().max(2147483647),
      }),
    )
    .length(SPIN_KINDS.length)
    .refine(
      (spinSlots) =>
        spinSlots.reduce((sum, slot) => sum + slot.percent, 0) === 100,
      "Tổng tỉ lệ phải bằng 100%",
    ),
});

export function spinIndex(
  spinSlots: typeof SPIN_DEFAULT.spinSlots,
  roll: number,
) {
  for (const [index, slot] of spinSlots.entries()) {
    if (roll < slot.percent) return index;
    roll -= slot.percent;
  }
  throw new RangeError("Lượt quay không hợp lệ");
}

export function spinLabels(spin: typeof SPIN_DEFAULT, itemName: string) {
  const units = {
    xu: "Xu",
    tickets: "Phiếu Giải Trí",
    seeds: "hạt giống ngẫu nhiên đã mở",
    item: itemName,
    jackpot: "Xu + " + GOLDEN_HAND.name,
  };
  return spin.spinSlots.map(({ amount, percent }, i) => ({
    label: amount + " " + units[SPIN_KINDS[i]!],
    percent,
  }));
}
