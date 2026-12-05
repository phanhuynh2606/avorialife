// Mock data và kiểu dữ liệu quản trị chuẩn ADR-026 & ADR-027 cho Avoria Admin

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: "Owner" | "Operator" | "Support";
  /** Vai trò gốc phía server (OWNER/OPERATOR/SUPPORT) để tra ma trận quyền */
  apiRole: string;
  avatar: string;
  totpEnabled: boolean;
}

export interface RoleMatrixRow {
  module: string;
  cells: {
    text: "Toàn quyền" | "Sửa / xử lý" | "Chỉ xem" | "—";
    type: "full" | "edit" | "view" | "none";
  }[];
}

export interface AuditLogEntry {
  id: string;
  time: string;
  actor: string;
  role: string;
  module: string;
  action: string;
  target: string;
  scope: "Production";
  ip: string;
  reason: string;
  diff: string;
  beforeData?: unknown;
  afterData?: unknown;
}

export interface PlayerData {
  id: string;
  name: string;
  email: string;
  avatar: string;
  level: number;
  xp: number;
  xpMax: number;
  xu: number;
  gems: number; // Tiền tệ cao cấp: Lượng (gems) theo chuẩn thiết kế v0.3
  ruby?: number; // fallback alias
  energy: number;
  energyMax: number;
  plots: string;
  house: string;
  status: "active" | "muted" | "banned";
  statusLabel: string;
  location: string;
  registeredAt: string;
  penalties: {
    type: string;
    reason: string;
    actor: string;
    time: string;
    duration: string;
  }[];
}

export interface LedgerEntry {
  id: string;
  playerId: string;
  playerName: string;
  type: string;
  amount: number;
  currency: "Xu" | "Lượng" | "Ruby";
  balanceAfter: number;
  reason: string;
  time: string;
  actor?: string;
}

export interface LivestockConfig {
  code: string;
  liveVersion: string;
  draftVersion: string;
  isPublished: boolean;
  buyPrice: number;
  cycleMinutes: number;
  outputAmount: number;
  xpReward: number;
  sellPrice: number;
  feedPerCycle: number;
  troughCapacity: number;
  showInShop: boolean;
  allowPurchase: boolean;
}

// 27 Domain cấu hình độc lập theo packages/game-config/src/config.ts (ADR-026)
export type ConfigDomain =
  | "crops"
  | "livestock"
  | "inventory"
  | "energy"
  | "shop"
  | "quest"
  | "care"
  | "food"
  | "home"
  | "cooking"
  | "orders"
  | "retention"
  | "social"
  | "market"
  | "trees"
  | "steal"
  | "mail"
  | "chat"
  | "minigame"
  | "events"
  | "characters"
  | "shipper"
  | "weather"
  | "marriage"
  | "guild"
  | "pets"
  | "vehicles";

export interface CropConfigItem {
  code: string;
  name: string;
  productCode: string;
  unlockLevel: number;
  seedCostXu: number;
  growSeconds: number;
  harvestQuantity: number;
  sellXuPerUnit: number;
  xpReward: number;
}

export interface BarnTierItem {
  tier: number;
  capacity: number;
  unlockLevel: number;
  costXu: number;
}

export interface FeedSpecItem {
  code: string;
  name: string;
  bagPriceXu: number;
  portionsPerBag: number;
  cropRecipe: Record<string, number>;
}

export interface LivestockConfigItem {
  type: "CHICKEN" | "DUCK" | "COW" | "PIG" | "FISH";
  barn?: "CHICKEN" | "COW" | "PIG" | "FISH";
  name: string;
  unlockLevel: number;
  animalCostXu: number;
  kind: "PRODUCE" | "MEAT";
  cycleMinutes: number;
  feedPerCycle: number;
  xpPerCycle: number;
  product?: { code: string; name: string; sellXu: number; quantity: number };
  lifespanCycles?: number;
  oldMeat?: LivestockConfigItem["product"];
  meat?: {
    wholeXu: number;
    cut: { code: string; name: string; sellXu: number; quantity: number };
  };
  feed?: FeedSpecItem;
  tiers?: BarnTierItem[];
}

export interface InventoryDomainConfig {
  MAX_STACK: number;
  BASE_SLOTS: number;
  bagUpgrades: { slots: number; unlockLevel: number; costXu: number }[];
}

export interface EnergyDomainConfig {
  DEFAULT_MAX_ENERGY: number;
  PLANT_SEED_COST: number;
  CARE_PLOT_COST: number;
  CARE_PLOT_XP: number;
  CLEAR_WITHERED_COST: number;
  HARVEST_COST: number;
  NATURAL_RECOVER_MINUTES: number;
  OVERNIGHT_HOURS: number;
  FILL_TROUGH_COST: number;
}

export interface CareDomainConfig {
  dryMultiplier: number;
  pestChance: number;
  weedChance: number;
  minGrowSecondsForPests: number;
  witherAfterSeconds: number;
  penaltyPerIssue: number;
  plotExpand: { xuPerIndex: number; energy: number };
  fertilizers: Record<
    string,
    {
      code: string;
      name: string;
      unlockLevel: number;
      priceXu: number;
      reduction: number;
    }
  >;
}

export interface HomeDomainConfig {
  houseLevels: {
    level: number;
    unlockLevel: number;
    costXu: number;
    buildMinutes: number;
    chestSlots: number;
    unlocks: string[];
  }[];
}

// Dữ liệu mở rộng cho Giftcode, Vật phẩm & Shop, Cấu hình game, Thế giới & Zone
export interface GiftcodeItem {
  /** id trên server (có khi đọc từ API) để tắt/bật mã */
  id?: string;
  code: string;
  kind: "newbie" | "event" | "compensation";
  kindLabel: string;
  xuReward: number;
  items: { name: string; quantity: number }[];
  usedCount: number;
  maxUses: number;
  expiresAt: string;
  status: "active" | "expired" | "disabled";
}

export interface ShopOffer {
  id: string;
  name: string;
  category: string;
  priceXu: number;
  priceRuby?: number;
  requiredLevel: number;
  stock: number | "unlimited";
  status: "active" | "hidden";
  note: string;
}

export interface ZoneData {
  id: string;
  name: string;
  description: string;
  ccu: number;
  maxCcu: number;
  channels: number;
  status: "normal" | "busy" | "maintenance";
}

export interface SystemGameConfig {
  key: string;
  title: string;
  category: string;
  version: string;
  updatedAt: string;
  parameters: {
    key: string;
    label: string;
    value: string | number;
    unit?: string;
  }[];
}



