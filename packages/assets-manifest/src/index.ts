export const AssetKeys = {
  SPRITES: {
    PLAYER_DEFAULT: "sprite:player:default",
    ANIMAL_CHICKEN: "sprite:animal:chicken",
    CROP_WHEAT: "sprite:crop:wheat",
  },
  MAPS: {
    CITY_ZONE_ALPHA: "map:city:alpha",
  },
  AUDIO: {
    BGM_CITY: "audio:bgm:city",
    SFX_HARVEST: "audio:sfx:harvest",
  },
} as const;

export type AssetKey =
  | (typeof AssetKeys.SPRITES)[keyof typeof AssetKeys.SPRITES]
  | (typeof AssetKeys.MAPS)[keyof typeof AssetKeys.MAPS]
  | (typeof AssetKeys.AUDIO)[keyof typeof AssetKeys.AUDIO];
