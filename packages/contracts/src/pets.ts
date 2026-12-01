import { z } from "zod";

export const PET_CHANGED_CHANNEL = "pet:changed";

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
      }
    >;
  };
  guardTiers: { catchChance: number; unlockLevel: number; upgradeXu: number }[];
  pets: PetView[];
  walkingPetId: string | null;
  walkingSpeedBonus: number;
  serverTime: string;
}
