const models = new Set([
  "crop_wheat",
  "crop_green_rice",
  "crop_sugarcane",
  "crop_rose",
  "crop_lotus",
  "crop_sunflower",
  "crop_peach_blossom",
  "crop_daisy",
  "crop_corn",
  "crop_aloe",
  "crop_watermelon",
  "crop_pumpkin",
  "crop_starfruit",
  "crop_carrot",
  "crop_chili",
  "crop_tomato",
  "crop_strawberry",
  "crop_potato",
  "crop_peanut",
  "crop_onion",
  "dish_grilled_corn",
  "dish_banh_mi_nuong",
  "prod_egg",
  "prod_duck_egg",
  "fish_chep",
  "fish_ro_dong",
]);

export function modelFor(code: string) {
  return models.has(code) ? code : undefined;
}

export function displayCount(quantity: number, low: boolean) {
  if (quantity <= 0) return 0;
  if (quantity < 5) return 1;
  if (quantity < 20) return low ? 2 : 3;
  return low ? 3 : 5;
}
