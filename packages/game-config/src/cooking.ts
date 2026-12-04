// =============================================================
// Bếp (trang 27 mục 4.1, ADR-038): Nhà cấp 3 có lò; nguyên liệu theo nhóm (vd. "Trứng" = trứng gà hoặc vịt)
// =============================================================

import { COMMON_FISH_CODES } from "./fishing";

const EGG = ["prod_egg", "prod_duck_egg"];
// "Cá tươi" = cá ao + cá thường câu được (PD-11)
const FISH = ["prod_fish", ...COMMON_FISH_CODES];

export const COOKING_CONFIG = {
  stoves: 2,
  recipes: {
    dish_grilled_corn: {
      code: "dish_grilled_corn",
      name: "Bắp Ngô Nướng",
      unlockLevel: 15,
      ingredients: [{ codes: ["crop_corn"], quantity: 2 }],
      cookSeconds: 60,
      energy: 12,
      sellXu: 25,
      xp: 15,
    },
    dish_egg_carrot: {
      code: "dish_egg_carrot",
      name: "Trứng Chiên Cà Rốt",
      unlockLevel: 15,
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
