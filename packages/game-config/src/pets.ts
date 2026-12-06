import { z } from "zod";

export const PET_ROLE = { GUARD: "guard" } as const;
export const SHIBA_PET_SPECIES = "shiba";

export const PET_SPECIES = {
  [SHIBA_PET_SPECIES]: {
    name: "Chó Cỏ / Shiba",
    defaultName: "Cậu Vàng",
    unlockLevel: 9,
    priceXu: 2500,
    foodPriceXu: 120,
    canGuard: true,
    energyRegenBonus: 0,
    walkSpeedBonus: 0,
    pestReduction: 0,
    foods: ["crop_potato", "fish_ro_dong"],
    gifts: [{ code: "seed_corn", name: "Hạt giống Bắp Ngô", type: "SEED" as const, qty: 2 }],
    growthScale: [0.7, 1, 1.4] as [number, number, number],
  },
  tabby_cat: {
    name: "Mèo Mướp (Chiêu Tài)",
    defaultName: "Mướp",
    unlockLevel: 5,
    priceXu: 1500,
    foodPriceXu: 80,
    canGuard: false,
    energyRegenBonus: 0.1,
    walkSpeedBonus: 0,
    pestReduction: 0,
    foods: ["fish_ro_dong", "fish_chep"],
    gifts: [{ code: "fish_ro_dong", name: "Cá Rô Đồng", type: "MATERIAL" as const, qty: 1 }],
    growthScale: [0.7, 1, 1.25] as [number, number, number],
  },
  corgi: {
    name: "Corgi (Năng Động)",
    defaultName: "Corgi",
    unlockLevel: 10,
    priceXu: 5000,
    foodPriceXu: 150,
    canGuard: false,
    energyRegenBonus: 0,
    walkSpeedBonus: 0.05,
    pestReduction: 0,
    foods: ["crop_corn", "crop_potato"],
    gifts: [{ code: "crop_peanut", name: "Đậu Phộng", type: "CROP" as const, qty: 2 }],
    growthScale: [0.7, 1, 1.4] as [number, number, number],
  },
  white_rabbit: {
    name: "Thỏ Trắng (Bàn Tay Xanh)",
    defaultName: "Bông",
    unlockLevel: 15,
    priceXu: 8000,
    foodPriceXu: 180,
    canGuard: false,
    energyRegenBonus: 0,
    walkSpeedBonus: 0,
    pestReduction: 0.05,
    foods: ["crop_carrot", "crop_wheat"],
    gifts: [{ code: "crop_carrot", name: "Cà Rốt", type: "CROP" as const, qty: 2 }],
    growthScale: [0.7, 1, 1.25] as [number, number, number],
  },
};

export type PetSpecies = keyof typeof PET_SPECIES;

export type PetGait = "idle" | "walk" | "run";

// Tốc độ khớp bước chân của clip ở scale 1 (m/s), ngưỡng chuyển dáng và nhịp chạy tối đa.
export const PET_LOCOMOTION = {
  [SHIBA_PET_SPECIES]: { walkSpeed: 0.9, runSpeed: 3.2, runFrom: 2.2, maxRate: 2 },
  tabby_cat: { walkSpeed: 0.8, runSpeed: 3, runFrom: 2.1, maxRate: 2 },
  corgi: { walkSpeed: 0.9, runSpeed: 3.2, runFrom: 2.2, maxRate: 2 },
  white_rabbit: { walkSpeed: 1.6, runSpeed: 1.6, runFrom: 2.1, maxRate: 3 },
} satisfies Record<PetSpecies, { walkSpeed: number; runSpeed: number; runFrom: number; maxRate: number }>;

export function getPetGait(species: PetSpecies, speed: number, scale: number, previous: PetGait, gaitSpeed = speed) {
  const { walkSpeed, runSpeed, runFrom, maxRate } = PET_LOCOMOTION[species];
  const idle = gaitSpeed < (previous === "idle" ? 0.25 : 0.12);
  const run = gaitSpeed >= runFrom - (previous === "run" ? 0.35 : 0);
  const gait: PetGait = idle ? "idle" : run ? "run" : "walk";
  return {
    gait,
    timeScale: idle ? 1 : run ? Math.min(maxRate, speed / (runSpeed * scale)) : speed / (walkSpeed * scale),
  };
}

export function isPetSpecies(value: string): value is PetSpecies {
  return Object.hasOwn(PET_SPECIES, value);
}

const positive = z.number().int().positive();
const bonus = z.number().min(0).max(1);
const species = z.object({
  name: z.string().min(1),
  defaultName: z.string().trim().min(2).max(20),
  unlockLevel: positive,
  priceXu: positive,
  foodPriceXu: positive,
  canGuard: z.boolean(),
  energyRegenBonus: bonus,
  walkSpeedBonus: bonus,
  pestReduction: bonus,
});
// Món ăn từ vườn/ao (mã vật phẩm trong túi) và quà hằng ngày khi đủ thân; default để config cũ đã publish vẫn đọc được
const petItem = z.string().min(1).max(64);
const gift = z.object({
  code: petItem,
  name: z.string().min(1),
  type: z.enum(["SEED", "CROP", "FOOD", "MATERIAL"]),
  qty: positive.max(20),
}).strict();
const scale = z.number().min(0.3).max(3);
const speciesFor = (key: PetSpecies) =>
  species.extend({
    foods: z.array(petItem).max(6).default(PET_SPECIES[key].foods),
    gifts: z.array(gift).max(4).default(PET_SPECIES[key].gifts),
    /** Tỉ lệ model theo giai đoạn Con non / Nhỡ / Trưởng thành (1 = model gốc). */
    growthScale: z.tuple([scale, scale, scale]).default(PET_SPECIES[key].growthScale),
  });

export const PetsSchema = z.object({
  maxPetsPerPlayer: positive.max(3),
  foodHours: positive,
  maxFedDays: positive,
  affectionPerPet: positive,
  petCooldownMinutes: positive,
  petsPerDay: positive,
  moodPerPet: positive,
  /** Điểm thân tối thiểu của bậc 1..5 (phần tử đầu luôn 0). */
  bondLevels: z
    .array(z.number().int().min(0))
    .length(5)
    .refine((l) => l[0] === 0 && l.every((v, i) => !i || v > l[i - 1]!), "Mốc thân phải tăng dần, bắt đầu từ 0")
    .default([0, 30, 100, 250, 500]),
  /** Buff loài chỉ có khi đang no và đạt bậc thân này. */
  buffMinBond: positive.max(5).default(2),
  /** Quà hằng ngày mở từ bậc thân này. */
  giftMinBond: positive.max(5).default(3),
  /** Điểm thân cộng thêm khi cho ăn bằng món nhà làm ra. */
  feedItemAffection: positive.default(3),
  /** Số lần cho ăn món nhà làm được cộng điểm thân mỗi ngày game (chặn đút liền 7 bữa để lên bậc). */
  feedAffectionPerDay: positive.max(10).default(1),
  /** Bậc thân tối thiểu của giai đoạn Con non / Nhỡ / Trưởng thành. */
  growthStageBonds: z
    .tuple([positive.max(5), positive.max(5), positive.max(5)])
    .refine(([a, b, c]) => a === 1 && b > a && c > b, "Mốc giai đoạn phải tăng dần, bắt đầu từ bậc 1")
    .default([1, 3, 5]),
  /** Từ bậc thân này quà ngày nhân giftBonusMultiplier. */
  giftBonusBond: positive.max(5).default(4),
  giftBonusMultiplier: positive.max(5).default(2),
  /** Từ bậc thân này nhãn tên hiện "Bạn thân của {chủ}". */
  bestieBond: positive.max(5).default(5),
  /** Đặt tên miễn phí lúc nhận nuôi; đổi tên sau đó dùng 1 vé mua ở Phòng khám Thú y. */
  renameTicket: z
    .object({ code: petItem, name: z.string().min(1), priceXu: positive })
    .strict()
    .default({ code: "pet_rename_ticket", name: "Vé đổi tên thú cưng", priceXu: 500 }),
  species: z.object({
    [SHIBA_PET_SPECIES]: speciesFor(SHIBA_PET_SPECIES),
    tabby_cat: speciesFor("tabby_cat"),
    corgi: speciesFor("corgi"),
    white_rabbit: speciesFor("white_rabbit"),
  }),
});

export type PetsConfig = z.infer<typeof PetsSchema>;
export const PETS_CONFIG: PetsConfig = {
  maxPetsPerPlayer: 3,
  foodHours: 24,
  maxFedDays: 7,
  affectionPerPet: 5,
  petCooldownMinutes: 60,
  petsPerDay: 3,
  moodPerPet: 2,
  bondLevels: [0, 30, 100, 250, 500],
  buffMinBond: 2,
  giftMinBond: 3,
  feedItemAffection: 3,
  feedAffectionPerDay: 1,
  growthStageBonds: [1, 3, 5],
  giftBonusBond: 4,
  giftBonusMultiplier: 2,
  bestieBond: 5,
  renameTicket: { code: "pet_rename_ticket", name: "Vé đổi tên thú cưng", priceXu: 500 },
  species: PET_SPECIES,
};
