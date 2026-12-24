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

export const VEHICLE_IMPACT_AUDIO = "/mp3/vehicle-impact.mp3";
export const SHOWROOM_ENVIRONMENT = "/textures/environments/st-fagans-interior-1k.hdr";
export const RAINCOATS_MODEL = "/models/outfits/raincoats.glb?v=52801af8";
export const FISHING_MODELS = "/models/fishing";
export const SHIPPER_CARGO_MODEL = "/models/crab-cargo.glb";
export const SHIPPER_HELMET_MODEL = "/models/crab-helmet.glb?v=half-shell-v2";

export const AMBIENT_VEHICLE_MODELS = {
  car: [2, 3, 4, 7, 8, 9, 10].map((id) => `/models/vehicles/npc/npc_lp${id}.glb`),
  motorbike: ["/models/vehicles/npc/bicycle.glb", "/models/vehicles/npc/ebike.glb"],
} as const;

export const DRIVING_GROUND_ASSETS = {
  facility: "/models/driving-ground/facility.glb",
  barrier: "/models/driving-ground/barrier.glb",
  bench: "/models/driving-ground/park-bench.glb",
  ramp: "/models/driving-ground/ramp.glb",
  shelter: "/models/driving-ground/shelter.glb",
} as const;

export const GAME_HALL_ASSETS = {
  floors: [
    "/models/game-hall/floor-1.glb?v=bf5092a3",
    "/models/game-hall/floor-2.glb?v=bf5092a3",
    "/models/game-hall/floor-3.glb?v=bf5092a3",
  ],
  wood: "/models/game-hall/wood.webp",
  felt: "/models/game-hall/felt.webp",
} as const;

export const HANOI_MODELS = {
  thap_rua: "/models/city/thap_rua.glb",
  cau_the_huc: "/models/city/cau_the_huc.glb?v=lod-2012",
  den_ngoc_son: "/models/city/den_ngoc_son.glb",
  dinh_tran_ba: "/models/city/dinh_tran_ba.glb",
  dac_nguyet_lau: "/models/city/dac_nguyet_lau.glb",
  cong_chao_ha_noi: "/models/city/cong_chao_ha_noi.glb",
  buu_dien_ha_noi: "/models/city/buu_dien_ha_noi.glb?v=lod-2012",
  trang_tien_plaza: "/models/city/trang_tien_plaza.glb?v=lod-2012",
  nha_tho_lon: "/models/city/nha_tho_lon.glb?v=lod-2012",
  bac_bo_phu: "/models/city/bac_bo_phu.glb?v=lod-2012",
  nha_bat_giac: "/models/city/nha_bat_giac.glb?v=lod-2012",
  mua_roi_thang_long: "/models/city/mua_roi_thang_long.glb?v=lod-2012",
  thap_hoa_phong: "/models/city/thap_hoa_phong.glb",
  den_ba_kieu: "/models/city/den_ba_kieu.glb?v=lod-2012",
  trien_lam_trang_tien: "/models/city/trien_lam_trang_tien.glb?v=lod-2012",
  apricot_hotel: "/models/city/apricot_hotel.glb?v=lod-2012",
  rap_cong_nhan: "/models/city/rap_cong_nhan.glb?v=lod-2012",
  dinh_nam_huong: "/models/city/dinh_nam_huong.glb?v=lod-2012",
  tuong_dai_ly_thai_to: "/models/city/tuong_dai_ly_thai_to.glb",
  tuong_duc_me: "/models/city/tuong_duc_me.glb",
  dai_vua_le: "/models/city/dai_vua_le.glb?v=lod-2012",
  cam_tu_quan: "/models/city/cam_tu_quan.glb?v=lod-2012",
  kem_trang_tien: "/models/city/kem_trang_tien.glb",
  bao_ha_noi_moi: "/models/city/bao_ha_noi_moi.glb",
  cot_moc_km0: "/models/city/cot_moc_km0.glb",
  thap_but: "/models/city/thap_but.glb?v=lod-2012",
  dong_kinh_nghia_thuc: "/models/city/dong_kinh_nghia_thuc.glb?v=lod-2012",
  npc_tra_da_ba_tu: "/models/city/npc_tra_da_ba_tu.glb?v=lod-2012",
  npc_tiem_xe_dap: "/models/city/npc_tiem_xe_dap.glb",
  // Đổi cache key để service worker và CDN tải mẫu có biển cổng mới.
  npc_trung_tam_sat_hach: "/models/city/npc_trung_tam_sat_hach.glb?v=sat-hach-gate-1912",
  npc_tiem_may: "/models/city/npc_tiem_may.glb",
  npc_cho_troi: "/models/city/npc_cho_troi.glb",
  npc_nha_van_hoa: "/models/city/npc_nha_van_hoa.glb",
  npc_van_phong_phuong: "/models/city/npc_van_phong_phuong.glb",
  npc_quan_an_vat: "/models/city/npc_quan_an_vat.glb",
  npc_thu_y: "/models/city/npc_thu_y.glb",
  npc_khu_cau_ca: "/models/city/npc_khu_cau_ca.glb",
  npc_choi_cau_bo_dong: "/models/city/npc_choi_cau_bo_dong.glb",
  npc_ben_tau: "/models/city/npc_ben_tau.glb",
  sap_hoa_qua: "/models/city/sap_hoa_qua.glb",
  xe_mia: "/models/city/xe_mia.glb",
  ghe_da: "/models/city/ghe_da.glb",
  polyfork_french_villa: "/models/polyfork/french-quarter-townhouse.glb",
  polyfork_walkup: "/models/polyfork/narrow-walk-up.glb",
  polyfork_moped: "/models/polyfork/delivery-moped.glb",
  polyfork_litter_bin: "/models/polyfork/seafront-litter-bin.glb",
  polyfork_promenade_bench: "/models/polyfork/promenade-bench.glb",
  polyfork_corner_shophouse: "/models/polyfork/corner-shophouse.glb",
  polyfork_three_storey_shophouse:
    "/models/polyfork/three-storey-shophouse.glb",
  polyfork_apartment_block: "/models/polyfork/apartment-block.glb",
  polyfork_restaurant_cafe: "/models/polyfork/modern-restaurant-cafe.glb",
} as const;

export const FARM_ANIMAL_MODELS = {
  CHICKEN: "/models/animals/chicken.glb",
  DUCK: "/models/animals/duck.glb",
  COW: "/models/animals/cow.glb",
  PIG: "/models/animals/pig.glb",
  DOG: "/models/animals/dog.glb",
} as const;

export const PET_MODELS = {
  tabby_cat: "/models/animals/tabby-cat.glb",
  corgi: "/models/animals/corgi.glb",
  white_rabbit: "/models/animals/white-rabbit.glb",
} as const;

export const NPC_MODEL_CODES = [
  "npc_anh_khoa", "npc_anh_phuc", "npc_anh_tin", "npc_ba_tu", "npc_bac_ba",
  "npc_bs_tam", "npc_chi_lan", "npc_chi_ngan", "npc_chu_bay", "npc_chu_sau", "npc_co_hoa",
  "npc_co_mai", "npc_di_ut", "npc_ong_nam",
] as const;

export function hasNpcModel(code: string) {
  return NPC_MODEL_CODES.some((available) => available === code);
}

export function npcModelPath(code: string) {
  return `/models/npcs/${code}.glb`;
}
