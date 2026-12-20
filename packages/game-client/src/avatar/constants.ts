// Tên clip trong anims.glb (scripts/build-anim-library.py); player chọn clip theo trạng thái di chuyển/làm việc.
export const VEHICLE_ANIMATIONS_URL = "/models/characters/vehicle-transitions.glb?v=door-72";
export const MOTORBIKE_CLIP = {
  MOUNT: "motorbike_mount",
  DISMOUNT: "motorbike_dismount",
} as const;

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
// Clip ngồi xuống/đứng dậy trên ghế (chỉ người chơi): hông lùi về ghế trong khi gốc nhân vật đứng yên.
// Đặt tên khác NPC_ACTION.STAND_UP để clip này không lọt vào bảng động tác của NPC.
export const BENCH_CLIP = {
  DOWN: "bench_down",
  REST: "bench_rest",
  UP: "bench_up",
} as const;
// Chỗ đứng trước khi ngồi xuống (tính từ tâm ghế): đúng quãng hông lùi lại trong clip sit_down
export const BENCH_FRONT = 0.5;

export const FOOT_CLIP = {
  JUMP: "jumping",
  RUN_JUMP: "running_jump",
  VAULT: "vault",
  SLOW: "run_to_walk",
} as const;

export const AVATAR_CLIPS = ["idle", "walk", "run", "waving", "digging", "planting", "watering", "pick_fruit", "nho_co", "hai_khe", "driving", SIT_CLIP, ...Object.values(BENCH_CLIP), ...Object.values(FOOT_CLIP), ...Object.values(MOTORBIKE_CLIP), ...Object.values(BICYCLE_CLIP), ...Object.values(CAR_CLIP)] as const;
export type AvatarClip = (typeof AVATAR_CLIPS)[number];

/** Clip lên/xuống xe: gốc nhân vật đổi ở ranh giới clip, bước chân theo chiều cao lúc dựng. */
export function isMountClip(clip: string) {
  return clip === MOTORBIKE_CLIP.MOUNT || clip === MOTORBIKE_CLIP.DISMOUNT ||
    clip === BICYCLE_CLIP.MOUNT || clip === BICYCLE_CLIP.DISMOUNT ||
    clip === CAR_CLIP.ENTER || clip === CAR_CLIP.EXIT ||
    clip.startsWith(CAR_CLIP.ENTER + "_") || clip.startsWith(CAR_CLIP.EXIT + "_");
}
