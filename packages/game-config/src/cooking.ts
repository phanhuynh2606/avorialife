// =============================================================
// Bếp (trang 27 mục 4.1, ADR-038): nhà cấp 3 thêm lò thứ hai; nguyên liệu có thể thay thế trong cùng nhóm.
// =============================================================

import { COMMON_FISH_CODES } from "./fishing";

const EGG = ["prod_egg", "prod_duck_egg"];
// "Cá tươi" = cá ao + cá thường câu được (PD-11)
const FISH = ["prod_fish", ...COMMON_FISH_CODES];

export const CHEF_TITLE = { code: "golden_chef", name: "Đầu bếp vàng" };

export const COOKING_CONFIG = {
  dishBronze: 50,
  dishSilver: 200,
  dishGold: 600,
  bronzeTimePct: 3,
  silverTimePct: 6,
  goldTimePct: 10,
  unlockLevel: 2,
  stovesByHouseTier: { 1: 1, 2: 1, 3: 2 } as const,
  recipes: {
    // Bếp củi nhà cấp 1 (đầu game 05/12/2026): mỗi món mở đúng cấp mở hạt giống nguyên liệu
    dish_banh_mi_nuong: {
      code: "dish_banh_mi_nuong",
      name: "Bánh Mì Nướng",
      unlockLevel: 2,
      ingredients: [
        { codes: ["crop_wheat"], quantity: 3 },
      ],
      cookSeconds: 45,
      energy: 8,
      sellXu: 20,
      xp: 6,
    },
    dish_ca_rot_luoc: {
      code: "dish_ca_rot_luoc",
      name: "Cà Rốt Luộc",
      unlockLevel: 2,
      ingredients: [
        { codes: ["crop_carrot"], quantity: 2 },
      ],
      cookSeconds: 60,
      energy: 10,
      sellXu: 26,
      xp: 8,
    },
    dish_canh_ca_chua: {
      code: "dish_canh_ca_chua",
      name: "Canh Cà Chua",
      unlockLevel: 4,
      ingredients: [
        { codes: ["crop_tomato"], quantity: 2 },
      ],
      cookSeconds: 90,
      energy: 14,
      sellXu: 46,
      xp: 12,
    },
    dish_sinh_to_dau: {
      code: "dish_sinh_to_dau",
      name: "Sinh Tố Dâu",
      unlockLevel: 5,
      ingredients: [
        { codes: ["crop_strawberry"], quantity: 2 },
      ],
      cookSeconds: 60,
      energy: 12,
      sellXu: 65,
      xp: 14,
    },
    dish_khoai_tay_chien: {
      code: "dish_khoai_tay_chien",
      name: "Khoai Tây Chiên",
      unlockLevel: 6,
      ingredients: [
        { codes: ["crop_potato"], quantity: 2 },
      ],
      cookSeconds: 90,
      energy: 15,
      sellXu: 52,
      xp: 16,
    },
    dish_nuoc_ep_dua_hau: {
      code: "dish_nuoc_ep_dua_hau",
      name: "Nước Ép Dưa Hấu",
      unlockLevel: 8,
      ingredients: [
        { codes: ["crop_watermelon"], quantity: 1 },
      ],
      cookSeconds: 60,
      energy: 16,
      sellXu: 78,
      xp: 18,
    },
    dish_keo_lac: {
      code: "dish_keo_lac",
      name: "Kẹo Lạc",
      unlockLevel: 9,
      ingredients: [
        { codes: ["crop_peanut"], quantity: 2 },
      ],
      cookSeconds: 180,
      energy: 20,
      sellXu: 200,
      xp: 24,
    },
    dish_grilled_corn: {
      code: "dish_grilled_corn",
      name: "Bắp Ngô Nướng",
      unlockLevel: 3,
      ingredients: [{ codes: ["crop_corn"], quantity: 2 }],
      cookSeconds: 60,
      energy: 12,
      sellXu: 25,
      xp: 15,
    },
    dish_egg_carrot: {
      code: "dish_egg_carrot",
      name: "Trứng Chiên Cà Rốt",
      unlockLevel: 7,
      ingredients: [
        { codes: EGG, quantity: 1 },
        { codes: ["crop_carrot"], quantity: 1 },
      ],
      cookSeconds: 90,
      energy: 15,
      sellXu: 40,
      xp: 25,
    },
    // Giá 80 (trang 27 ghi 65): món phải bán ≥ 1,25 lần nguyên liệu bán thô (bài học review Avatar)
    dish_strawberry_salad: {
      code: "dish_strawberry_salad",
      name: "Salad Dâu Tây",
      unlockLevel: 16,
      ingredients: [
        { codes: ["crop_strawberry"], quantity: 1 },
        { codes: ["crop_tomato"], quantity: 2 },
      ],
      cookSeconds: 120,
      energy: 18,
      sellXu: 80,
      xp: 40,
    },
    // Giá 100 (trang 27 ghi 90), cùng lý do món Salad
    dish_sour_fish_soup: {
      code: "dish_sour_fish_soup",
      name: "Canh Cá Nấu Chua",
      unlockLevel: 17,
      ingredients: [
        { codes: FISH, quantity: 1 },
        { codes: ["crop_tomato"], quantity: 1 },
      ],
      cookSeconds: 180,
      energy: 22,
      sellXu: 100,
      xp: 60,
    },
    dish_egg_milk_bread: {
      code: "dish_egg_milk_bread",
      name: "Bánh Mì Kẹp Trứng Sữa",
      unlockLevel: 18,
      ingredients: [
        { codes: ["crop_wheat"], quantity: 2 },
        { codes: EGG, quantity: 1 },
        { codes: ["prod_milk"], quantity: 1 },
      ],
      cookSeconds: 240,
      energy: 26,
      sellXu: 125,
      xp: 80,
    },
    dish_corn_cream_soup: {
      code: "dish_corn_cream_soup",
      name: "Súp Kem Ngô Hảo Hạng",
      unlockLevel: 20,
      ingredients: [
        { codes: ["crop_corn"], quantity: 2 },
        { codes: ["prod_milk"], quantity: 1 },
        { codes: ["crop_wheat"], quantity: 1 },
      ],
      cookSeconds: 300,
      energy: 30,
      sellXu: 160,
      xp: 110,
    },
    // Món thịt (vòng đời vật nuôi 05/12/2026): thịt làm từ con già/xuất chuồng; giá món ≥ 1,25 lần nguyên liệu bán thô
    dish_ga_luoc: {
      code: "dish_ga_luoc",
      name: "Gà Luộc Lá Chanh",
      unlockLevel: 15,
      ingredients: [
        { codes: ["meat_chicken"], quantity: 1 },
        { codes: ["crop_onion"], quantity: 1 },
      ],
      cookSeconds: 180,
      energy: 20,
      sellXu: 80,
      xp: 45,
    },
    dish_vit_om: {
      code: "dish_vit_om",
      name: "Vịt Om Cà Rốt",
      unlockLevel: 16,
      ingredients: [
        { codes: ["meat_duck"], quantity: 1 },
        { codes: ["crop_carrot"], quantity: 2 },
      ],
      cookSeconds: 210,
      energy: 22,
      sellXu: 95,
      xp: 55,
    },
    dish_bo_xao: {
      code: "dish_bo_xao",
      name: "Bò Xào Cà Chua",
      unlockLevel: 17,
      ingredients: [
        { codes: ["meat_beef"], quantity: 1 },
        { codes: ["crop_tomato"], quantity: 1 },
      ],
      cookSeconds: 180,
      energy: 22,
      sellXu: 100,
      xp: 60,
    },
    dish_thit_kho: {
      code: "dish_thit_kho",
      name: "Thịt Kho Trứng",
      unlockLevel: 18,
      ingredients: [
        { codes: ["meat_pork"], quantity: 1 },
        { codes: EGG, quantity: 1 },
      ],
      cookSeconds: 240,
      energy: 26,
      sellXu: 125,
      xp: 80,
    },
  },
};

export type CookingConfig = typeof COOKING_CONFIG;

export function dishMastery(count: number, config: Omit<CookingConfig, "recipes" | "stovesByHouseTier">) {
  const { dishBronze, dishSilver, dishGold, bronzeTimePct, silverTimePct, goldTimePct } = config;
  const tier = count >= dishGold ? 3 : count >= dishSilver ? 2 : count >= dishBronze ? 1 : 0;
  const target = [dishBronze, dishSilver, dishGold, dishGold][tier]!;
  const reductionPct = [0, bronzeTimePct, silverTimePct, goldTimePct][tier]!;
  return { count, tier, target, reductionPct };
}

export function cookingSeconds(seconds: number, reductionPct: number) {
  return Math.ceil(seconds * (100 - reductionPct) / 100);
}

/** Mã nguyên liệu trong công thức không có thật (không phải nông sản hay sản phẩm chuồng): món đó không bao giờ nấu được. */
export function findUnknownIngredients(
  cooking: { recipes: Record<string, { ingredients: { codes: string[] }[] }> },
  crops: Record<string, { productCode: string }>,
  livestock: Record<
    string,
    { product?: { code: string }; meat?: { cut: { code: string } }; oldMeat?: { code: string } } | undefined
  >,
): string[] {
  const known = new Set([
    ...COMMON_FISH_CODES,
    ...Object.values(crops).map((c) => c.productCode),
    ...Object.values(livestock).flatMap((l) =>
      [l?.product?.code, l?.meat?.cut.code, l?.oldMeat?.code].filter((c): c is string => !!c),
    ),
  ]);
  const used = Object.values(cooking.recipes).flatMap((r) =>
    r.ingredients.flatMap((i) => i.codes),
  );
  return [...new Set(used.filter((c) => !known.has(c)))];
}
