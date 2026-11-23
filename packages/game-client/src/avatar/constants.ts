// Tên clip trong anims.glb (scripts/build-anim-library.py); player chọn clip theo trạng thái di chuyển/làm việc.
export const AVATAR_CLIPS = ["idle", "walk", "run", "waving", "jumping", "digging", "planting", "watering", "pick_fruit", "nho_co", "hai_khe", "driving"] as const;
export type AvatarClip = (typeof AVATAR_CLIPS)[number];
