import { CHARACTERS_CONFIG } from "@avoria/game-config";

export function characterPortrait(preset: string | null) {
  return preset && Object.hasOwn(CHARACTERS_CONFIG.presets, preset)
    ? `/images/characters/${preset}.webp`
    : "/brand/xomvuon-icon.webp";
}
