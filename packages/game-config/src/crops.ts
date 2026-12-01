import { SEASONAL_CROPS, type SeasonCode } from "./weather";

// =============================================================
// Crop Balancing Definition (Kinh tế Nông sản)
// =============================================================
export interface CropConfig {
  code: string;
  name: string;
  productCode: string;
  unlockLevel: number;
  seedCostXu: number;
  growSeconds: number;
  harvestQuantity: number;
  sellXuPerUnit: number;
  xpReward: number;
  season?: SeasonCode;
}

export const CROPS_CONFIG: Record<string, CropConfig> = {
  seed_wheat: {
    code: "seed_wheat",
    name: "Lúa Mì",
    productCode: "crop_wheat",
    unlockLevel: 1,
    seedCostXu: 5,
    growSeconds: 120,
    harvestQuantity: 2,
    sellXuPerUnit: 5,
    xpReward: 10,
  },
  seed_carrot: {
    code: "seed_carrot",
    name: "Cà Rốt",
    productCode: "crop_carrot",
    unlockLevel: 2,
    seedCostXu: 10,
    growSeconds: 300,
    harvestQuantity: 2,
    sellXuPerUnit: 10,
    xpReward: 25,
  },
  seed_corn: {
    code: "seed_corn",
    name: "Bắp Ngô",
    productCode: "crop_corn",
    unlockLevel: 3,
    seedCostXu: 15,
    growSeconds: 600,
    harvestQuantity: 3,
    sellXuPerUnit: 10,
    xpReward: 45,
  },
  seed_tomato: {
    code: "seed_tomato",
    name: "Cà Chua",
    productCode: "crop_tomato",
    unlockLevel: 4,
    seedCostXu: 25,
    growSeconds: 1200,
    harvestQuantity: 3,
    sellXuPerUnit: 18,
    xpReward: 60,
  },
  seed_strawberry: {
    code: "seed_strawberry",
    name: "Dâu Tây",
    productCode: "crop_strawberry",
    unlockLevel: 5,
    seedCostXu: 50,
    growSeconds: 2700,
    harvestQuantity: 4,
    sellXuPerUnit: 25,
    xpReward: 90,
  },
  // Cây Lv 6–20 (PD-10, trang 28.1): bán thô ≈ ×2 vốn, cây dài cho lúc offline
  seed_potato: {
    code: "seed_potato",
    name: "Khoai Tây",
    productCode: "crop_potato",
    unlockLevel: 6,
    seedCostXu: 30,
    growSeconds: 1800,
    harvestQuantity: 3,
    sellXuPerUnit: 20,
    xpReward: 75,
  },
  seed_watermelon: {
    code: "seed_watermelon",
    name: "Dưa Hấu",
    productCode: "crop_watermelon",
    unlockLevel: 8,
    seedCostXu: 60,
    growSeconds: 3600,
    harvestQuantity: 2,
    sellXuPerUnit: 60,
    xpReward: 110,
  },
  // Cây qua đêm: lãi mỗi lần trồng cao, Xu/giờ thấp hơn cây ngắn — cho người chơi bận (bài học review Avatar)
  seed_peanut: {
    code: "seed_peanut",
    name: "Đậu Phộng",
    productCode: "crop_peanut",
    unlockLevel: 9,
    seedCostXu: 160,
    growSeconds: 28800,
    harvestQuantity: 4,
    sellXuPerUnit: 80,
    xpReward: 240,
  },
  seed_sunflower: {
    code: "seed_sunflower",
    name: "Hướng Dương",
    productCode: "crop_sunflower",
    unlockLevel: 10,
    seedCostXu: 45,
    growSeconds: 5400,
    harvestQuantity: 3,
    sellXuPerUnit: 30,
    xpReward: 130,
  },
  seed_onion: {
    code: "seed_onion",
    name: "Hành Tây",
    productCode: "crop_onion",
    unlockLevel: 11,
    seedCostXu: 35,
    growSeconds: 2400,
    harvestQuantity: 4,
    sellXuPerUnit: 18,
    xpReward: 95,
  },
  // Cây qua đêm 12 giờ, cùng nguyên tắc Đậu Phộng
  seed_aloe: {
    code: "seed_aloe",
    name: "Nha Đam",
    productCode: "crop_aloe",
    unlockLevel: 12,
    seedCostXu: 240,
    growSeconds: 43200,
    harvestQuantity: 4,
    sellXuPerUnit: 120,
    xpReward: 320,
  },
  seed_pumpkin: {
    code: "seed_pumpkin",
    name: "Bí Đỏ",
    productCode: "crop_pumpkin",
    unlockLevel: 13,
    seedCostXu: 80,
    growSeconds: 7200,
    harvestQuantity: 2,
    sellXuPerUnit: 80,
    xpReward: 160,
  },
  seed_chili: {
    code: "seed_chili",
    name: "Ớt Cay",
    productCode: "crop_chili",
    unlockLevel: 14,
    seedCostXu: 40,
    growSeconds: 1800,
    harvestQuantity: 5,
    sellXuPerUnit: 16,
    xpReward: 90,
  },
  seed_sugarcane: {
    code: "seed_sugarcane",
    name: "Mía",
    productCode: "crop_sugarcane",
    unlockLevel: 16,
    seedCostXu: 100,
    growSeconds: 10800,
    harvestQuantity: 4,
    sellXuPerUnit: 50,
    xpReward: 210,
  },
  seed_rose: {
    code: "seed_rose",
    name: "Hoa Hồng",
    productCode: "crop_rose",
    unlockLevel: 19,
    seedCostXu: 150,
    growSeconds: 14400,
    harvestQuantity: 5,
    sellXuPerUnit: 60,
    xpReward: 260,
  },
  ...Object.fromEntries(SEASONAL_CROPS.map((crop) => [crop.code, crop])),
};
