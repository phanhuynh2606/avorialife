import type { Outfit, Wardrobe } from "@avoria/contracts";

export interface WardrobeProfile {
  player: { level: number };
  character: { outfit: Outfit; wardrobe: Wardrobe; appearanceSetAt?: string | null } | null;
}
