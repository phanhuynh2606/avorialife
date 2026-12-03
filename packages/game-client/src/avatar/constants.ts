// Tên clip trong anims.glb (scripts/build-anim-library.py); player chọn clip theo trạng thái di chuyển/làm việc.
export const BICYCLE_CLIP = {
  MOUNT: "bicycle_mount",
  DISMOUNT: "bicycle_dismount",
} as const;

export const FOOT_CLIP = {
  JUMP: "jumping",
  VAULT: "vault",
  SLOW: "run_to_walk",
} as const;

export const AVATAR_CLIPS = ["idle", "walk", "run", "waving", "digging", "planting", "watering", "pick_fruit", "nho_co", "hai_khe", "driving", ...Object.values(FOOT_CLIP), ...Object.values(BICYCLE_CLIP)] as const;
export type AvatarClip = (typeof AVATAR_CLIPS)[number];

export function isBicycleClip(clip: string) {
  return clip === BICYCLE_CLIP.MOUNT || clip === BICYCLE_CLIP.DISMOUNT;
}
