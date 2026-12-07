import { z } from "zod";

export const PET_CHANGED_CHANNEL = "pet:changed";
export const PET_REACTION_EVENT = "pet:reaction";
export const PET_SPOUSE_CARE = { FEED: "PET_SPOUSE_FEED", PET: "PET_SPOUSE_PET" } as const;
export const PetReactionSchema = z.object({
  playerId: z.string().uuid(),
  petId: z.string().uuid(),
  fed: z.boolean(),
  trick: z.string().min(1).max(24).optional(),
});
export type PetReactionEvent = z.infer<typeof PetReactionSchema>;

export const PetNameSchema = z
  .string()
  .transform((name) => name.normalize("NFC").trim().replace(/ {2,}/g, " "))
  .pipe(
    z
      .string()
      .min(2)
      .max(20)
      .regex(
        /^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} .'-]*$/u,
        "Tên thú cưng chứa ký tự không hợp lệ",
      ),
  );

export const PetAdoptSchema = z.object({
  species: z.string().min(1).max(40),
  name: PetNameSchema.optional(),
  guard: z.boolean().optional(),
});
export const PetRenameSchema = z.object({ name: PetNameSchema });
export const PetWalkSchema = z.object({ petId: z.string().uuid().nullable() });
/** Cho ăn: không gửi item = mua thức ăn bằng Xu; gửi mã vật phẩm = món nhà làm ra (cộng thêm điểm thân). */
export const PetFeedSchema = z.object({ item: z.string().min(1).max(64).optional() });
export const PetBuyAccessorySchema = z.object({ code: z.string().min(1).max(24) }).strict();
export const PetEquipAccessorySchema = z.object({ code: z.string().min(1).max(24).nullable() }).strict();
export const PetTrickSchema = PetBuyAccessorySchema;
export type PetFeed = z.infer<typeof PetFeedSchema>;
export type PetAdopt = z.infer<typeof PetAdoptSchema>;
export type PetRename = z.infer<typeof PetRenameSchema>;
export type PetWalk = z.infer<typeof PetWalkSchema>;

export interface PetView {
  id: string;
  species: string;
  name: string;
  tier: number;
  fedUntil: string | null;
  affection: number;
  role: string | null;
  nextPetAt: string | null;
  /** Bậc thân 1..5 và điểm thân cần cho bậc kế (null khi đã tối đa). */
  bond: number;
  nextBondAt: number | null;
  /** Buff loài đang có hiệu lực (no + đủ bậc thân). */
  buffActive: boolean;
  /** Hôm nay nhận được quà (đủ bậc, đang no, chưa nhận). */
  giftReady: boolean;
  /** Giai đoạn 0 Con non / 1 Nhỡ / 2 Trưởng thành, tỉ lệ model và cờ "Bạn thân" (máy chủ tính). */
  stage: number;
  scale: number;
  bestie: boolean;
  accessories: string[];
  accessory: string | null;
}

export interface PetsView {
  config: {
    maxPetsPerPlayer: number;
    foodHours: number;
    species: Record<
      string,
      {
        name: string;
        defaultName: string;
        unlockLevel: number;
        priceXu: number;
        foodPriceXu: number;
        canGuard: boolean;
        energyRegenBonus: number;
        walkSpeedBonus: number;
        pestReduction: number;
        foods: string[];
        gifts: { code: string; name: string; qty: number }[];
        growthScale: number[];
      }
    >;
    feedAffectionPerDay: number;
    growthStageBonds: number[];
    giftBonusBond: number;
    giftBonusMultiplier: number;
    bestieBond: number;
    renameTicket: { code: string; name: string; priceXu: number };
    accessories: Record<string, { name: string; priceXu: number; minBond: number }>;
    tricks: Record<string, { name: string; minBond: number }>;
    bondLevels: number[];
    buffMinBond: number;
    giftMinBond: number;
    feedItemAffection: number;
  };
  guardTiers: { catchChance: number; unlockLevel: number; upgradeXu: number }[];
  pets: PetView[];
  walkingPetId: string | null;
  walkingSpeedBonus: number;
  /** Số vé đổi tên đang có trong túi. */
  renameTickets: number;
  serverTime: string;
}
