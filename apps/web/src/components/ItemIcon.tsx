"use client";

/* eslint-disable @next/next/no-img-element -- icon tĩnh nhỏ trong public/icons */
import React from "react";
import { DECOR_CONFIG, SEASONAL_CROPS } from "@avoria/game-config";

// Ảnh đại diện cho từng loại cây / quả theo khóa (dùng chung cho gói hạt và nông sản thu hoạch)
const CROP_IMG: Record<string, string> = {
  aloe: "/icons/care/stage_sprout.webp",
  immortal: "/icons/guild/myth_immortal_peach.webp",
  wheat: "/icons/crops/item_lua_mi.webp",
  carrot: "/icons/crops/carrot_item.webp",
  corn: "/icons/crops/corn_item.webp",
  tomato: "/icons/crops/item_ca_chua.webp",
  strawberry: "/icons/crops/strawberry_item.webp",
  potato: "/icons/crops/potato_item.webp",
  watermelon: "/icons/crops/watermelon_item.webp",
  peanut: "/icons/crops/item_lac.webp",
  sunflower: "/icons/crops/sunflower_item.webp",
  onion: "/icons/crops/item_hanh_tim.webp",
  pumpkin: "/icons/crops/pumpkin_item.webp",
  chili: "/icons/crops/chili_item.webp",
  sugarcane: "/icons/crops/item_mia.webp",
  rose: "/icons/crops/item_hoa_hong.webp",
  starfruit: "/icons/crops/tree_fruit_starfruit.webp",
  apple: "/icons/crops/tree_fruit_apple.webp",
  orange: "/icons/crops/tree_fruit_orange.webp",
  golden_fruit: "/icons/crops/item_vu_sua.webp",
  golden: "/icons/crops/item_vu_sua.webp",
};

// Ảnh vật tư nông nghiệp & thức ăn chăn nuôi theo đúng code
const ITEM_IMG: Record<string, string> = {
  ...Object.fromEntries(SEASONAL_CROPS.flatMap(({ code, productCode }) =>
    [code, productCode].map(itemCode => [itemCode, `/icons/crops/${itemCode}.webp`]),
  )),
  fert_basic: "/icons/farming/item_phan_chuong.webp",
  fert_premium: "/icons/farming/item_fertilizer.webp",
  feed_chicken: "/icons/farming/good_feed_chicken.webp",
  feed_cow: "/icons/farming/good_feed_cow.webp",
  feed_pig: "/icons/farming/good_feed_pig.webp",
  feed_fish: "/icons/farming/item_moi_cau.webp",
  // Món nấu ở Bếp + sản phẩm chuồng trại (bộ icon GPT Image, /icons/food/)
  ...Object.fromEntries(
    ["dish_grilled_corn", "dish_egg_carrot", "dish_strawberry_salad", "dish_sour_fish_soup", "dish_egg_milk_bread", "dish_corn_cream_soup", "prod_egg", "prod_duck_egg", "prod_milk", "meat_pork", "prod_fish", "meat_chicken", "meat_duck", "meat_beef", "dish_ga_luoc", "dish_vit_om", "dish_bo_xao", "dish_thit_kho", "dish_banh_mi_nuong", "dish_ca_rot_luoc", "dish_canh_ca_chua", "dish_sinh_to_dau", "dish_khoai_tay_chien", "dish_nuoc_ep_dua_hau", "dish_keo_lac"].map((c) => [c, `/icons/food/${c}.webp`]),
  ),
};

// Ảnh dự phòng theo nhóm vật phẩm
const TYPE_IMG: Record<string, string> = {
  ANIMAL_FEED: "/icons/farming/good_feed_chicken.webp",
  FASHION: "/icons/items/item_ao_ba_ba.webp",
  TOOL: "/icons/items/tool_axe.webp",
  FOOD: "/icons/items/food_banh_xeo.webp",
  MATERIAL: "/icons/items/mat_plank.webp",
};

const DEFAULT_CROP_ICON = "/icons/care/stage_sprout.webp";

// Màu viền gói hạt theo loại để nhìn lướt cũng phân biệt
const TINT: Record<string, string> = {
  wheat: "#d9a83a", carrot: "#e8762a", corn: "#e3b737", tomato: "#d8352a", strawberry: "#e0405a", potato: "#9a6a3a",
  watermelon: "#3f8f3a", peanut: "#b08350", sunflower: "#e3b737", onion: "#9a5a8a", aloe: "#5f9a6a", pumpkin: "#e98a2a",
  chili: "#c8302a", sugarcane: "#8fa83a", rose: "#d84a7a", apple: "#d8352a", orange: "#e8762a", starfruit: "#e3b737", golden_fruit: "#e3b737",
};

const cropOf = (code: string) => code.replace(/^(seed|crop|tree)_/, "");

export function exactItemIcon(code: string): string | undefined {
  if (Object.hasOwn(ITEM_IMG, code)) return ITEM_IMG[code];
  const key = cropOf(code);
  return Object.hasOwn(CROP_IMG, key) ? CROP_IMG[key] : undefined;
}

/**
 * Icon vật phẩm dùng chung (túi đồ, bảng ô đất, NPC):
 * - Hạt giống (`seed_*`): gói hạt giấy viền màu, in ảnh cây ở giữa và nhãn "Hạt".
 * - Nông sản / Phân bón / Thức ăn / Dụng cụ: dùng trực tiếp icon .webp trong /icons/<nhóm>/.
 */
export function ItemIcon({ code, type, size = 40 }: { code: string; type?: string; size?: number }) {
  const key = cropOf(code);
  const cropSrc = CROP_IMG[key];
  const style = { "--sz": `${size}px`, "--tint": TINT[key] ?? "#8a6a48" } as React.CSSProperties;

  if ((code.startsWith("seed_") || type === "SEED") && !ITEM_IMG[code]) {
    return (
      <span className="ii-seed" style={style} aria-hidden>
        <span className="ii-art">
          <img src={cropSrc ?? DEFAULT_CROP_ICON} alt="" draggable={false} />
        </span>
        <span className="ii-tag">Hạt</span>
      </span>
    );
  }

  const directSrc = Object.hasOwn(DECOR_CONFIG.items, code) ? `/icons/decor/${code}.webp` : exactItemIcon(code) ?? TYPE_IMG[type ?? ""] ?? DEFAULT_CROP_ICON;
  return (
    <span className="ii-img" style={style} aria-hidden>
      <img src={directSrc} alt="" width={size} height={size} draggable={false} />
    </span>
  );
}
