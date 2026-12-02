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
  },
};

export type PetSpecies = keyof typeof PET_SPECIES;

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

export const PetsSchema = z.object({
  maxPetsPerPlayer: positive.max(3),
  foodHours: positive,
  maxFedDays: positive,
  affectionPerPet: positive,
  petCooldownMinutes: positive,
  petsPerDay: positive,
  moodPerPet: positive,
  species: z.object({
    [SHIBA_PET_SPECIES]: species,
    tabby_cat: species,
    corgi: species,
    white_rabbit: species,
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
  species: PET_SPECIES,
};
