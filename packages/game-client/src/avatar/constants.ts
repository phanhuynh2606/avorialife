// Tên clip trong anims.glb (scripts/build-anim-library.py); player chọn clip theo trạng thái di chuyển/làm việc.
export const BICYCLE_CLIP = {
  MOUNT: "bicycle_mount",
  DISMOUNT: "bicycle_dismount",
} as const;

// vehicle-transitions.glb (scripts/build-car-transitions.py): lên/xuống ô tô qua cửa lái
export const CAR_CLIP = {
  ENTER: "car_enter",
  EXIT: "car_exit",
} as const;

// Ngồi ghế: dựng thủ tục từ xương (createNpcPoseClips), anims.glb không có clip ngồi
export const SIT_CLIP = "sit";

export const FOOT_CLIP = {
  JUMP: "jumping",
  RUN_JUMP: "running_jump",
  VAULT: "vault",
  SLOW: "run_to_walk",
} as const;

export const AVATAR_CLIPS = ["idle", "walk", "run", "waving", "digging", "planting", "watering", "pick_fruit", "nho_co", "hai_khe", "driving", SIT_CLIP, ...Object.values(FOOT_CLIP), ...Object.values(BICYCLE_CLIP), ...Object.values(CAR_CLIP)] as const;
export type AvatarClip = (typeof AVATAR_CLIPS)[number];

/** Clip lên/xuống xe: gốc nhân vật đổi ở ranh giới clip, bước chân theo chiều cao lúc dựng. */
export function isMountClip(clip: string) {
  return clip === BICYCLE_CLIP.MOUNT || clip === BICYCLE_CLIP.DISMOUNT || clip === CAR_CLIP.ENTER || clip === CAR_CLIP.EXIT;
}
