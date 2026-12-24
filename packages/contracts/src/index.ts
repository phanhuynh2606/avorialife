import { z } from "zod";
export * from "./wallet";
import { InventoryItemIdSchema, PlayerIdSchema } from "./ids";
import type { RealtimeMarriage } from "./marriage";
import type { WeeklyNameBadge } from "./weekly-leaderboard";
export * from "./ids";
export * from "./admin";
export * from "./admin-presence";
export * from "./admin-observations";
export * from "./account";
export * from "./auth";
export * from "./ops";
export * from "./feedback";
export * from "./support";
export * from "./weather";
export * from "./minigame";
export * from "./events";
import { FISHING_RESULT } from "./analytics";
export * from "./analytics";
export * from "./notifications";
export * from "./shipper";
export * from "./npc-ride";
export * from "./weekly-leaderboard";
import { DrivingYawSchema } from "./driving-exam";
export * from "./driving-exam";
export * from "./marriage";
export * from "./guild";
export * from "./realtime-session";

// =============================================================
// 0. REST API Routes — dùng chung cho controller (server) và client để đường dẫn không lệch
// =============================================================
export const ApiRoutes = {
  DRIVING_EXAM: { BASE: "v1/driving-exam" },
  MARRIAGE: { BASE: "v1/marriage" },
  HEALTH: {
    BASE: "health",
  },
  AUTH: {
    BASE: "v1/auth",
    REGISTER: "register",
    LOGIN: "login",
    CHANGE_PASSWORD: "change-password",
    FORGOT_PASSWORD: "forgot-password",
    RESET_PASSWORD: "reset-password",
    REFRESH: "refresh",
    DISPLAY_NAME_AVAILABLE: "display-name-available",
    LOGOUT: "logout",
  },
  ACCOUNT: {
    BASE: "v1/account",
    OVERVIEW: "overview",
  },
  CHARACTERS: {
    BASE: "v1/characters",
    ME: "me",
    // Chọn nhân vật + màu; mua nhân vật tính phí
    ME_OUTFIT: "me/outfit",
    ME_WARDROBE_BUY: "me/wardrobe/buy",
    ME_LOOK: "me/look",
    ME_PRESET_BUY: "me/presets/buy",
    // Tắm ở giếng sân nhà: Sạch sẽ về đầy (miễn phí, 28.6 mục 9b)
    ME_WASH: "me/wash",
    // Ai được xem hồ sơ và vườn (UPG-13b): GET đọc, PUT đặt lại
    ME_PRIVACY: "me/privacy",
  },
  WORLD: { BASE: "v1/world", WEATHER: "weather" },
  FARMING: {
    BASE: "v1/farming",
    PLOTS: "plots",
    PLANT: "plant",
    CARE: "care",
    HARVEST: "harvest",
    CLEAR: "clear",
    EXPAND: "expand",
    FERTILIZE: "fertilize",
    BATCH: "batch",
  },
  SHOP: {
    BASE: "v1/shop",
    ITEMS: "items",
    BUY: "buy",
    SELL: "sell",
    EAT: "eat",
  },
  EVENTS: {
    BASE: "v1/events",
    ACTIVE: "active",
    QUEST_CLAIM: ":scheduleId/quests/claim",
    COMMUNITY_CONTRIBUTE: ":scheduleId/community/contribute",
    SHOP_REDEEM: ":scheduleId/shop/redeem",
  },
  CITY: {
    BASE: "v1/city",
    REST_START: "rest/start",
    NPC_TALK: "npc/talk",
    // Độ thân với NPC (28.2 mục 6)
    AFFINITY: "affinity",
    // Gội đầu ở Tiệm Gội Đầu Chị Ngân: trả Xu, Sạch sẽ đầy + Tâm trạng
    RAINBOW_CLAIM: "rainbow/claim",
    SALON_WASH: "salon/wash",
    // Lời chúc Đền Ngọc Sơn: 1 lần/ngày theo ngày game giờ VN, thưởng Thể lực (UPG-09)
    TEMPLE_BLESSING: "temple/blessing",
    TEMPLE_BLESSING_CLAIM: "temple/blessing/claim",
    // Câu cá ở Khu Câu Cá (PD-12)
    FISHING_BAIT: "fishing/bait",
    FISHING_CAST: "fishing/cast",
    FISHING_HOOK: "fishing/hook",
    FISHING_REEL: "fishing/reel",
    FISHING_LOG: "fishing/log",
    MOLE_START: "mole/start",
    MOLE_FINISH: "mole/finish",
    VEHICLES: "vehicles",
    VEHICLE_PLATE: "vehicles/plate",
    VEHICLE_PAINT: "vehicles/paint",
    VEHICLE_UPGRADE: "vehicles/upgrade",
    VEHICLE_BUY: "vehicles/buy",
    VEHICLE_ACTIVE: "vehicles/active",
    VEHICLE_REFUEL: "vehicles/refuel",
    VEHICLE_FAST_CHARGE: "vehicles/fast-charge",
    VEHICLE_RESCUE: "vehicles/rescue",
    // Quầy Đổi Quà bằng Phiếu Giải Trí (Khu Trò Chơi Anh Phúc) và thưởng tuần Phố Sạch (28.7, task 62)
    TICKET_SHOP: "ticket-shop",
    TICKET_REDEEM: "ticket-shop/redeem",
    CLEAN_STREET_CLAIM: "clean-street/claim",
  },
  FARM_NPCS: {
    BASE: "v1/farm-npcs",
    ITEMS: "items",
    BUY: "buy",
    FEED_BUY: "feed/buy",
    SELL: "sell",
  },
  QUESTS: {
    BASE: "v1/quests",
    CAREERS: "careers",
    CLAIM: "claim",
    REROLL: "reroll",
    STORY_ACCEPT: "story/accept",
    WEEKLY: "weekly",
    WEEKLY_CLAIM: "weekly/claim",
  },
  LIVESTOCK: {
    BASE: "v1/livestock",
    BARNS: "barns",
    BUILD: "build",
    UPGRADE: "upgrade",
    ANIMALS_BUY: "animals/buy",
    FEED_BUY: "feed/buy",
    FILL: "fill",
    COLLECT: "collect",
    BUTCHER: "butcher",
  },
  HOME: {
    BASE: "v1/home",
    HOUSE: "house",
    ROOM: "room",
    HOUSE_UPGRADE: "house/upgrade",
    DECOR: "decor",
    GARDEN: "decor/collection",
    PLAQUE: "decor/plaque",
    DECOR_PLACE: "decor/place",
    DECOR_REMOVE: "decor/remove",
  },
  CONFIG: {
    BASE: "v1/config",
  },
  INVENTORY: {
    BASE: "v1/inventory",
    EAT: "eat",
    UPGRADE: "upgrade",
    MOVE: "move",
  },
  KITCHEN: {
    BASE: "v1/kitchen",
    COOK: "cook",
    COLLECT: "collect",
    CANCEL: "cancel",
  },
  RETENTION: {
    STATUS: "v1/retention",
    ACHIEVEMENTS: "v1/retention/achievements",
    SPIN: "v1/retention/spin",
    LOGIN_CLAIM: "v1/login-reward/claim",
    COLLECTION: "v1/collection",
    TITLES: "v1/titles",
    TITLE_ACTIVE: "v1/titles/active",
  },
  PETS: "v1/pets",
  SOCIAL: {
    FRIENDS: "v1/friends",
    REFERRALS: "v1/referrals",
    FARMS: "v1/farms",
    BLOCKS: "v1/blocks",
    GIFTS: "v1/gifts",
    FARM_LOG: "v1/farm-log",
    FARM_LOG_RESPOND: "v1/farm-log/:id/respond",
    FARM_HELP: "v1/farm-help",
    DOG: "v1/dog",
  },
  MARKET: {
    BASE: "v1/market",
    MINE: "mine",
    LISTINGS: "listings",
    NPC: "npc",
  },
  TREES: {
    BASE: "v1/trees",
    PLANT: "plant",
    HARVEST: "harvest",
    REVIVE: "revive",
    DIG: "dig",
  },
  GIFTCODES: {
    BASE: "v1/giftcodes",
    REDEEM: "redeem",
  },
  MAIL: {
    BASE: "v1/mail",
    CLAIM: ":id/claim",
    CLAIM_ALL: "claim-all",
  },
  ORDERS: {
    BASE: "v1/orders",
    DELIVER: "deliver",
    REROLL: "reroll",
  },
  SHIPPER: {
    BASE: "v1/shipper",
    LEADERBOARD: "leaderboard",
    ACTION: ":action",
    PROFILE: "profile/:op",
    SHIFT: "shift",
    PARCELS: "parcels",
    PARCEL_QUOTE: "parcels/quote",
    PARCEL_CANCEL: "parcels/:id/cancel",
  },
  LEADERBOARD: { BASE: "v1/leaderboards" },
  CHAT: {
    BASE: "v1/chat",
    REPORTS: "reports",
  },
} as const;

// =============================================================
// 2. Character & Appearance DTOs
// =============================================================
// Dùng hex để renderer và API diễn giải màu thống nhất.
export const ColorSchema = z.string().regex(/^#[0-9a-f]{6}$/i);

// Nhân vật chọn sẵn + màu áo/quần/tóc (mã preset kiểm theo config domain "characters" ở server)
export const PresetCodeSchema = z.string().regex(/^[a-z0-9_]{1,32}$/);
export const OUTFIT_CHANGED_CHANNEL = "outfit:changed";
const wardrobeCode = z.string().regex(/^[a-z0-9-]{1,64}$/);
export const OutfitSchema = z
  .object({
    body: z.enum(["nam", "nu"]),
    items: z
      .array(wardrobeCode)
      .max(16)
      .refine((items) => new Set(items).size === items.length),
    colors: z.record(wardrobeCode, wardrobeCode),
  })
  .strict();
export type Outfit = z.infer<typeof OutfitSchema>;
export const BuyWardrobeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("item"), code: wardrobeCode }).strict(),
  z.object({ kind: z.literal("preset"), code: wardrobeCode }).strict(),
  z.object({ kind: z.literal("palette"), code: wardrobeCode, palette: wardrobeCode }).strict(),
]);
export type BuyWardrobe = z.infer<typeof BuyWardrobeSchema>;
export const WardrobeOwnershipSchema = z.object({
  items: z.array(wardrobeCode),
  palettes: z.array(z.string().regex(/^[a-z0-9-]{1,64}:[a-z0-9-]{1,64}$/)),
  presets: z.array(wardrobeCode),
}).strict();
export type Wardrobe = z.infer<typeof WardrobeOwnershipSchema>;

export const CharacterLookSchema = z
  .object({
    preset: PresetCodeSchema,
    colors: z.object({ top: ColorSchema, bottom: ColorSchema, hair: ColorSchema }).strict(),
  })
  .strict();
export type CharacterLook = z.infer<typeof CharacterLookSchema>;
export const BuyPresetSchema = z.object({ preset: PresetCodeSchema }).strict();
export type BuyPreset = z.infer<typeof BuyPresetSchema>;

export const PlayerProfileSchema = z.object({
  player: z.object({
    id: PlayerIdSchema,
    username: z.string(),
    displayName: z.string(),
    level: z.number().int(),
    currentXp: z.string(),
    energy: z.number().int(),
    maxEnergy: z.number().int(),
    reputation: z.number().int(),
    drivingLicenses: z.array(z.string()).optional(),
  }),
  character: CharacterLookSchema.extend({
    outfit: OutfitSchema,
    wardrobe: WardrobeOwnershipSchema,
    appearanceSetAt: z.string().datetime().nullable().optional(),
    owned: z.array(PresetCodeSchema).optional(),
    savedColors: z.record(CharacterLookSchema.shape.colors).optional(),
  }).nullable().optional(),
  wallet: z
    .object({
      gold: z.string(),
      gems: z.number().int(),
    })
    .nullable()
    .optional(),
  home: z
    .object({
      id: z.string().uuid(),
      houseLevel: z.number().int(),
      plots: z.array(z.any()).optional(),
    })
    .nullable()
    .optional(),
});
export type PlayerProfile = z.infer<typeof PlayerProfileSchema>;

// =============================================================
// 3. Inventory & Shop DTOs
// =============================================================
export const StorageTypeSchema = z.enum(["INVENTORY", "CHEST"]);
export type StorageType = z.infer<typeof StorageTypeSchema>;

export const ItemTypeSchema = z.enum([
  "SEED",
  "CROP",
  "ANIMAL_FEED",
  "FASHION",
  "TOOL",
  "FOOD",
  "MATERIAL",
]);
export type ItemType = z.infer<typeof ItemTypeSchema>;

export const InventoryItemDtoSchema = z.object({
  id: InventoryItemIdSchema,
  slotIndex: z.number().int().min(0),
  storageType: StorageTypeSchema,
  quantity: z.number().int().positive(),
  isEquipped: z.boolean(),
  item: z.object({
    id: z.string(),
    code: z.string(),
    name: z.string(),
    type: ItemTypeSchema,
    maxStack: z.number().int(),
    sellPriceGold: z.string(),
  }),
  expiresAt: z.string().datetime().nullable(),
});
export type InventoryItemDto = z.infer<typeof InventoryItemDtoSchema>;

// offerId: hạt/phân bán Xu dùng chính mã vật phẩm; suất khác lấy id trong config shop.offers
export const ShopBuyRequestSchema = z.object({
  offerId: z.string().min(1),
  quantity: z.number().int().positive().max(99),
});
export type ShopBuyRequest = z.infer<typeof ShopBuyRequestSchema>;

export const ShopSellRequestSchema = z.object({
  inventoryItemId: InventoryItemIdSchema,
  quantity: z.number().int().positive(),
});
export type ShopSellRequest = z.infer<typeof ShopSellRequestSchema>;

export const EatItemRequestSchema = z.object({
  itemCode: z.string().min(1),
});
export type EatItemRequest = z.infer<typeof EatItemRequestSchema>;

export const ShopEatRequestSchema = z.object({
  mealCode: z.string().min(1),
});
export type ShopEatRequest = z.infer<typeof ShopEatRequestSchema>;

export const QuestClaimRequestSchema = z.object({
  questCode: z.string().min(1),
});
export type QuestClaimRequest = z.infer<typeof QuestClaimRequestSchema>;

export const DishMasterySchema = z.object({
  count: z.number().int().nonnegative(),
  tier: z.number().int().min(0).max(3),
  target: z.number().int().positive(),
  reductionPct: z.number().int().min(0).max(99),
});
export type DishMastery = z.infer<typeof DishMasterySchema>;
export const DiscoveryBookSchema = z.object({
  discoveries: z.array(z.string()),
  pages: z.object({
    dishes: z.array(z.object({
      code: z.string(),
      name: z.string(),
      mastery: DishMasterySchema,
    })).or(
      // Older servers only returned counts. Keep landmark stamps available during rollout.
      z.array(z.object({ code: z.string(), count: z.number(), firstAt: z.string().nullable() }).strict()).transform(() => []),
    ),
  }).optional(),
});
export const LandmarkDiscoveredSchema = z.object({ code: z.string(), completed: z.boolean() });
export type LandmarkDiscovered = z.infer<typeof LandmarkDiscoveredSchema>;

const SpinPrizesSchema = z.array(z.object({
  label: z.string().min(1),
  percent: z.number().int().positive().max(100),
})).length(8);
export const AchievementClaimSchema = z.object({ code: z.string().min(1).max(40) }).strict();
export const AchievementListSchema = z.array(AchievementClaimSchema.extend({
  name: z.string(), progress: z.number().int().nonnegative(), target: z.number().int().positive(),
  rewardXu: z.number().int().positive(), title: z.string().nullable(), claimed: z.boolean(),
}));
export type AchievementList = z.infer<typeof AchievementListSchema>;

export const SpinStatusSchema = z.object({
  prizes: SpinPrizesSchema,
  level: z.number().int().nonnegative(),
  unlockLevel: z.number().int().positive(),
  played: z.boolean(),
});
export const SpinResultSchema = z.object({
  prizes: SpinPrizesSchema,
  index: z.number().int().min(0).max(7),
  result: z.string().min(1),
});
export type SpinStatus = z.infer<typeof SpinStatusSchema>;
export type SpinResult = z.infer<typeof SpinResultSchema>;

export const ActiveTitleSchema = z.object({
  code: z.string().min(1).nullable(),
});
export type ActiveTitle = z.infer<typeof ActiveTitleSchema>;

// ---------------- Xã hội (task 56) ----------------
export const UsernameRequestSchema = z.object({
  username: z.string().trim().min(3).max(24),
});
export type UsernameRequest = z.infer<typeof UsernameRequestSchema>;
export const FriendRespondSchema = z.object({
  playerId: z.string().uuid(),
  accept: z.boolean(),
});
export type FriendRespond = z.infer<typeof FriendRespondSchema>;
/** Tin nhắn riêng: máy chủ mới kiểm độ dài sau chuẩn hóa, link và từ cấm. */
export const DirectMessageSendSchema = z.object({ message: z.string().min(1).max(512) });
export type DirectMessageSend = z.infer<typeof DirectMessageSendSchema>;
export interface DirectMessage {
  id: string;
  senderId: string;
  message: string;
  createdAt: string;
}
export const FarmHelpSchema = z.object({
  plotIndex: z.number().int().min(0).default(0),
  action: z.enum(["WATER", "CURE_BUG", "WEED"]).default("WATER"),
  plantedAt: z.string().datetime().optional(),
});
export type FarmHelp = z.infer<typeof FarmHelpSchema>;
// Hàng đợi Giúp nhanh (UPG-06): mỗi việc giúp là 1 thao tác chăm của API giúp sẵn có; plantedAt chặn giúp nhầm vụ mới
export const FarmHelpTaskSchema = z.object({
  plotIndex: z.number().int().min(0),
  action: FarmHelpSchema.shape.action.removeDefault(),
  plantedAt: z.string().datetime(),
});
export const FarmHelpQueueSchema = z.object({
  seconds: z.number().int().positive(),
  friends: z
    .array(
      z.object({
        player: z.object({ id: z.string(), username: z.string(), displayName: z.string() }),
        tasks: z.array(FarmHelpTaskSchema).min(1),
      }),
    ),
});
export type FarmHelpQueue = z.infer<typeof FarmHelpQueueSchema>;
export const FarmStealSchema = z
  .object({
    plotIndex: z.number().int().min(0).max(47).optional(),
    treeCode: z.string().min(1).max(64).optional(),
    cycle: z.string().datetime().optional(),
  })
  .refine((b) => (b.plotIndex === undefined) !== (b.treeCode === undefined), {
    message: "Chọn đúng 1: plotIndex hoặc treeCode",
  });
// Trộm có chiều sâu (UPG-06): chủ vườn chọn 1 lần với dòng nhật ký "X vặt trộm vườn bạn", trong 3 ngày
export const STEAL_RESPONSE = { FORGIVE: "FORGIVE", RETALIATE: "RETALIATE" } as const;
export const FarmStealResponseSchema = z.object({
  response: z.enum([STEAL_RESPONSE.FORGIVE, STEAL_RESPONSE.RETALIATE]),
});
export type FarmStealResponse = z.infer<typeof FarmStealResponseSchema>;
// Quyền riêng tư hồ sơ/vườn (UPG-13b): PUBLIC ai cũng xem; FRIENDS bạn ACCEPTED hoặc đang kết hôn; PRIVATE chỉ chính mình.
// Không chặn vặt trộm, giúp đỡ, BXH và bảng tên ngoài phố (tránh ẩn vườn để né trộm).
export const PROFILE_VISIBILITY = { PUBLIC: "PUBLIC", FRIENDS: "FRIENDS", PRIVATE: "PRIVATE" } as const;
export type ProfileVisibility = (typeof PROFILE_VISIBILITY)[keyof typeof PROFILE_VISIBILITY];
export const ProfilePrivacySchema = z
  .object({ profileVisibility: z.nativeEnum(PROFILE_VISIBILITY) })
  .strict();
export type ProfilePrivacy = z.infer<typeof ProfilePrivacySchema>;
export const MarketListSchema = z.object({
  itemCode: z.string().min(1).max(64),
  quantity: z.number().int().positive(),
  unitPrice: z.number().int().positive(),
});
export type MarketList = z.infer<typeof MarketListSchema>;
export const MarketBuySchema = z.object({
  quantity: z.number().int().positive(),
});
export type MarketBuy = z.infer<typeof MarketBuySchema>;
export const MarketNpcBuySchema = MarketBuySchema.extend({
  itemCode: z.string().min(1).max(64),
});
export type MarketNpcBuy = z.infer<typeof MarketNpcBuySchema>;

export const TreeCodeSchema = z.object({
  treeCode: z.string().min(1).max(64),
});
export const TreeReviveSchema = TreeCodeSchema.extend({ readyAt: z.string().datetime() }).strict();
export type TreeRevive = z.infer<typeof TreeReviveSchema>;
export type TreeCode = z.infer<typeof TreeCodeSchema>;
export type FarmSteal = z.infer<typeof FarmStealSchema>;
export const GiftSendSchema = z.object({
  username: z.string().trim().min(3).max(24),
  itemCode: z.string().min(1),
  quantity: z.number().int().positive(),
});
export type GiftSend = z.infer<typeof GiftSendSchema>;

export const GiftcodeRedeemRequestSchema = z.object({
  code: z.string().trim().min(1).max(32),
});
export type GiftcodeRedeemRequest = z.infer<typeof GiftcodeRedeemRequestSchema>;

export const BarnTypeSchema = z.enum(["CHICKEN", "COW", "PIG", "FISH"]);
// Mua giống theo loài: vịt vào chuồng gà
export const BuyAnimalRequestSchema = z.object({
  species: z.enum(["CHICKEN", "DUCK", "COW", "PIG", "FISH"]),
});
export type BuyAnimalRequest = z.infer<typeof BuyAnimalRequestSchema>;
export const CookRequestSchema = z.object({ recipeCode: z.string().min(1) });
export type CookRequest = z.infer<typeof CookRequestSchema>;
export const StoveRequestSchema = z.object({
  stove: z.number().int().min(0),
  // Tuỳ chọn để tab bản cũ không lỗi trong lúc deploy; client mới luôn gửi
  jobId: z.string().uuid().optional(),
});
export type StoveRequest = z.infer<typeof StoveRequestSchema>;
// version: phiên bản đơn bảng đang hiện (id:lần đổi); lệch thì server bắt tải lại thay vì giao/đổi nhầm đơn mới
export const SlotRequestSchema = z.object({ slot: z.number().int().min(0), version: z.string().min(1).max(80) });
export type SlotRequest = z.infer<typeof SlotRequestSchema>;
export const BarnRequestSchema = z.object({ type: BarnTypeSchema });
export type BarnRequest = z.infer<typeof BarnRequestSchema>;
export const BuyFeedRequestSchema = z.object({
  type: BarnTypeSchema,
  bags: z.number().int().positive().max(20),
});
export type BuyFeedRequest = z.infer<typeof BuyFeedRequestSchema>;
export const FillTroughRequestSchema = z.object({
  type: BarnTypeSchema,
  useCrops: z.boolean().default(false),
});
export type FillTroughRequest = z.infer<typeof FillTroughRequestSchema>;
export const CollectBarnRequestSchema = z.object({
  type: BarnTypeSchema,
  mode: z.enum(["WHOLE", "CUT"]).default("WHOLE"),
});
export type CollectBarnRequest = z.infer<typeof CollectBarnRequestSchema>;

export const MoveItemRequestSchema = z.object({
  sourceStorage: StorageTypeSchema,
  sourceSlot: z.number().int().min(0),
  sourceItemId: z.string().uuid().optional(),
  targetStorage: StorageTypeSchema,
  targetSlot: z.number().int().min(0),
  targetItemId: z.string().uuid().nullable().optional(),
});
export type MoveItemRequest = z.infer<typeof MoveItemRequestSchema>;

// =============================================================
// 4. Farming & Plot DTOs
// =============================================================
export const PlotStatusSchema = z.enum([
  "EMPTY",
  "GROWING",
  "READY",
  "WITHERED",
]);
export type PlotStatus = z.infer<typeof PlotStatusSchema>;

export const FarmPlotDtoSchema = z.object({
  plotIndex: z.number().int().min(0).max(47),
  status: PlotStatusSchema,
  lastFamily: z.string().nullable().optional(),
  cropKey: z.string().nullable(),
  plantedAt: z.string().datetime().nullable(),
  harvestDueAt: z.string().datetime().nullable(),
  hasBug: z.boolean(),
  hasWeed: z.boolean(),
  hasWater: z.boolean(),
  fertilized: z.boolean(),
});
export type FarmPlotDto = z.infer<typeof FarmPlotDtoSchema>;

export const PlantCropRequestSchema = z.object({
  plotIndex: z.number().int().min(0).max(47),
  seedItemCode: z.string().min(1),
});
export type PlantCropRequest = z.infer<typeof PlantCropRequestSchema>;

export const CarePlotRequestSchema = z.object({
  plotIndex: z.number().int().min(0).max(47),
  action: z.enum(["WATER", "CURE_BUG", "WEED"]),
});
export type CarePlotRequest = z.infer<typeof CarePlotRequestSchema>;

export const BatchFarmRequestSchema = z.object({
  action: z.enum(["HARVEST", "CARE", "PLANT"]),
  seedCode: z.string().min(1).max(64).optional(),
});
export type BatchFarmRequest = z.infer<typeof BatchFarmRequestSchema>;

export const HarvestCropRequestSchema = z.object({
  plotIndex: z.number().int().min(0).max(47),
});
export type HarvestCropRequest = z.infer<typeof HarvestCropRequestSchema>;

export const ClearPlotRequestSchema = z.object({
  plotIndex: z.number().int().min(0).max(47),
  plantedAt: z.string().datetime().optional(),
  /** Nhổ bỏ cây đang lớn (gieo nhầm): phải gửi rõ cờ này, không hoàn hạt. */
  uproot: z.boolean().optional(),
});
export type ClearPlotRequest = z.infer<typeof ClearPlotRequestSchema>;

export const FertilizePlotRequestSchema = z.object({
  plotIndex: z.number().int().min(0).max(47),
  fertilizerCode: z.string().min(1),
});
export type FertilizePlotRequest = z.infer<typeof FertilizePlotRequestSchema>;

export const ExpandPlotRequestSchema = z.object({
  plotIndex: z.number().int().min(0).max(47),
});
export type ExpandPlotRequest = z.infer<typeof ExpandPlotRequestSchema>;

// =============================================================
// 5. Realtime WebSocket Events & Intents
// =============================================================
export const JobStartIntentSchema = z.object({
  job: z.enum(["cleanup", "paper", "stall", "pour", "snip", "repair", "papers"]),
  /** Khu dọn (mã POI) với Dọn rác; Phát báo / Phụ quán bỏ trống. */
  area: z.string().max(32).optional(),
});
export type JobStartIntent = z.infer<typeof JobStartIntentSchema>;

export const JobActIntentSchema = z.union([
  z
    .object({
      /** Mã nguyên liệu người chơi bấm trong ca Phụ quán (server kiểm thứ tự món). */
      ingredient: z.string().min(1).max(32),
    })
    .strict(),
  z
    .object({
      round: z.string().uuid(),
      action: z.enum(["hold", "release", "hit", "pump", "oil", "key", "approve", "return"]),
    })
    .strict(),
]);
export type JobActIntent = z.infer<typeof JobActIntentSchema>;

export const RegisterSchema = z.object({
  goods:z.array(z.object({name:z.string(), price:z.number(), icon:z.string()})),
  shelf:z.array(z.number()), basket:z.array(z.number()), scanned:z.array(z.number()), bag:z.array(z.number()),
  cancelled:z.number().nullable(), returned:z.boolean(), cash:z.number(), change:z.array(z.number()), notes:z.array(z.number()),
  transferAt:z.number().nullable(), verified:z.boolean(), shortages:z.number(), mistakes:z.number(),
  waitingSince:z.number(), nextCustomer:z.number(), stocked:z.boolean(), counter:z.boolean(),
});
export type Register = z.infer<typeof RegisterSchema>;
const DiningSchema = z.array(z.object({
  dish:z.string(),icon:z.string(),noOnions:z.boolean(),
  changed:z.boolean().optional(),state:z.enum(["guest","ordered","ready","preparing","cooking","tray","dirty"]),readyAt:z.number(),
})).length(2);
export type Dining = z.infer<typeof DiningSchema>;
const shopSlot = z.number().int().positive().max(1000);
const leaseKey = {leaseId: z.string().uuid(), slot: shopSlot};
const shopVersion = { ...leaseKey, version:z.number().int().nonnegative() };
export const BusinessCommand = z.discriminatedUnion("op", [
  z.object({op:z.literal("list")}).strict(),
  z.object({op:z.literal("rent"), week:z.number().int(), career:z.string().min(1).max(32), rent:z.number().int().positive()}).strict(),
  z.object({op:z.literal("renew"), ...shopVersion, renew:z.boolean()}).strict(),
  z.object({op:z.literal("manage"), ...shopVersion, openHour:z.number().int().min(0).max(23), closeHour:z.number().int().min(1).max(24), stock:z.number().int().min(0).max(10000), hiring:z.boolean()}).strict(),
]);
export type BusinessCommand = z.infer<typeof BusinessCommand>;
export interface BusinessBoard {
  week:number; end:number; rent:number; slots:number; requiredSeconds:number; ownerRank:number;
  eligible:string[]; queue?:number; notice?:string;
  shops:{
    id:string; slot:number; version:number; career:string; owner:string; mine:boolean;
    openHour:number; closeHour:number; stock:number; hiring:boolean; open:boolean; busyUntil?:number;
    deposit:number; salaryPct:number;
    accounts?:{renew:boolean;workedSeconds:number;gross:number;supplies:number;tax:number;salary:number;held:number;selfDeposit:number};
  }[];
}
export const DiningInviteSchema = z.union([
  z.object({action:z.literal("friends")}).strict(),
  z.object({action:z.literal("invite"),friend:z.string().uuid(),chef:z.boolean()}).strict(),
  z.object({action:z.enum(["accept","decline"]),invite:z.string().uuid()}).strict(),
]);
export type DiningInvite = z.infer<typeof DiningInviteSchema>;
export const CareerIntentSchema = z.union([
  z.object({action:z.literal("business"), command:BusinessCommand}).strict(),
  z.object({ shop:z.object(leaseKey).strict().optional(), chef:z.literal(true).optional(), restaurant:z.literal(true).optional(), retail:z.literal(true).optional(), action: z.enum(["apply","learn","start"]), request: z.string().uuid() }).strict().refine(x=>(!x.shop||x.action==='start')&&!(x.restaurant&&x.retail)&&(!x.chef||(x.restaurant&&x.action!=="apply"))),
  z.object({id:z.string().uuid(),version:z.number().int().nonnegative(),
    action:z.enum(["cookPlain","cookOnions","plate","order","collect","deliverA","deliverB","clear","stock","scan","bag","void","return","note"]),index:z.number().int().min(0).max(40),
  }).strict(),
  z.object({ id: z.string().uuid(), version: z.number().int().nonnegative(),
    action: z.enum(["shelf","counter","undo","checkout","verify","base","milk","stop","drain","ice","sugar","pearls","pudding","shake","reset","serve","quit"]),
  }).strict(),
]);
export type CareerIntent = z.infer<typeof CareerIntentSchema>;
export const CupSchema = z.object({
  partner:z.string().uuid().optional(),
  graceSeconds:z.number().int().positive().optional(),
  replaced:z.boolean().optional(),
  chef:z.boolean().optional(),
  dining:DiningSchema.optional(),
  register:RegisterSchema.optional(),
  version:z.number(), completed:z.number(), fixes:z.number(),
  base:z.number(), milk:z.number(), ice:z.boolean(), sugar:z.boolean(),
  topping:z.enum(["pearls","pudding"]).nullable(), mixed:z.boolean(),
  pouring:z.enum(["base","milk"]).nullable(), since:z.number(),
  target:z.object({ drink:z.string(), base:z.number(), milk:z.number(), ice:z.boolean(), sugar:z.boolean(), topping:z.enum(["pearls","pudding"]) }),
  message:z.string(), quit:z.boolean(), xp:z.number(), remainder:z.number(),
});
export type Cup = z.infer<typeof CupSchema>;
const CareerCardSchema = z.object({
  rank: z.number().int().nonnegative(), title: z.string(), points: z.number().int().nonnegative(),
  remaining: z.number().int().nonnegative().nullable(), nextLevel: z.number().int().positive().nullable(),
  history: z.array(z.object({
    at: z.string().datetime(), completed: z.number().int().nonnegative(), net: z.number().int(), quit: z.boolean(),
  })).max(10),
});
export const CareerBoardSchema = z.object({
  restaurant: CareerCardSchema.extend({ trained:z.boolean(), pay:z.number().int().positive() }).nullable(),
  retail: CareerCardSchema.extend({ trained:z.boolean(), pay:z.number().int().positive() }).nullable(),
  barista: CareerCardSchema.extend({ trained:z.boolean(), pay:z.number().int().positive() }).nullable(),
  driver: CareerCardSchema.nullable(),
  shipper: z.object({registered:z.boolean(),className:z.string(),hourly:z.number(),level:z.number(),fee:z.number()}),
});
export type CareerBoard = z.infer<typeof CareerBoardSchema>;
export interface CareerView {
  friends?:{id:string;displayName:string}[];
  invitation?:{id:string;name:string;chef:boolean;incoming:boolean;until:number};
  business?: BusinessBoard;
  restaurant:CareerView["retail"];
  retail:{applied:boolean;trained:boolean;title:string;points:number;hourly:number;pay:number;next:string};
  points:number; applied:boolean; trained:boolean; hourly:number; title:string; pay:number; cups:number; seconds:number;
  pourMs:number; tolerance:number; nextAt:number; cupXp:number; next:string;
  shift?: Cup & {slot?:number;id:string; endsAt:number|null; deadline:number};
  result?: {mistakes?:number;shortages?:number;restaurant:boolean;retail:boolean;id:string; paid:number; xp:number; completed:number; fixes:number; quit:boolean; practice:boolean};
}
/** Hồ sơ người dân đưa ở quầy phường; người chơi tự soi, máy chủ không báo chỗ sai trước khi chốt. */
export interface WardDossier {
  person: string;
  purpose: string;
  form: { name: string; born: number; signed: boolean } | null;
  card: { name: string; born: number; expires: number; photo: string } | null;
}

export interface JobStateEvent {
  career?: CareerView;
  /** Hôm nay đã làm bao nhiêu ca / nhận bao nhiêu Xu & Phiếu (trần trong JOBS_CONFIG / MINIGAME_CONFIG). */
  today: { shifts: number; xu: number; tickets: number };
  cleanupBagsNext?: number;
  paperPreviewMeters?: number;
  /** Giờ server lúc gửi gói (epoch ms, cùng gốc với startedAt/endsAt) để máy khách hiệu chỉnh khi đồng hồ máy lệch. */
  serverNow?: number;
  /** Ca đang làm; null = chưa nhận hoặc vừa xong. */
  session: null | {
    job: JobStartIntent["job"];
    area?: string;
    points: { x: number; y: number }[];
    /** Điểm đã xong (Dọn rác: túi đã nhặt; Phát báo: các điểm trước `next`; Phụ quán: rỗng). */
    done: boolean[];
    routeMeters?: number;
    cleanupMapHints?: number;
    /** Trạng thái ca Phụ quán (chỉ có khi job === "stall"). */
    challenge?: {
      round: string;
      prompt: string;
      startedAt: number;
      target: number;
      sweepMs: number;
      holding: boolean;
      completed: number;
      hits: number;
      correct?: boolean;
      dossier?: WardDossier;
      /** Lỗi thật của hồ sơ vừa chốt, để giải thích khi duyệt nhầm. */
      lastFault?: string;
    };
    stall?: {
      orderCode: string;
      step: number;
      completed: number;
      mistakes: number;
      orderStartedAt: number;
      orderEndsAt: number;
      orderDurationMs: number;
      targetOrders: number;
    };
    startedAt: number;
    endsAt: number;
  };
  /** Ca vừa kết thúc: Xu & Phiếu nhận được (0 = hết giờ/bỏ ca, hoặc đã chạm trần). */
  finished?: {
    job: JobStartIntent["job"];
    xu: number;
    tickets: number;
    cleanStreetAdded?: number;
    reason: "done" | "timeout" | "quit";
  };
}

// room: vào đúng phòng (đổi phòng / theo bạn); bỏ trống thì server chọn phòng đông nhất còn chỗ
export const InteriorEnterIntentSchema = z.object({
  code: z.string().regex(/^[a-z0-9_]{1,32}$/),
  room: z.number().int().min(1).max(999).optional(),
});

const VehicleKindSchema = z.string().regex(/^[a-z0-9_]{1,32}$/);
export const VehicleTransitionIntentSchema = z.object({
  vehicle: VehicleKindSchema,
  mount: z.boolean(),
  side: z.union([z.literal(1), z.literal(-1)]).default(1),
  pose: z.object({
    x: z.number().finite(),
    y: z.number().finite(),
    yaw: z.number().min(-Math.PI).max(Math.PI),
  }),
});
export type VehicleTransitionIntent = z.infer<typeof VehicleTransitionIntentSchema>;
export interface VehicleTransitionEvent extends VehicleTransitionIntent {
  playerId: string;
}

export const PillionAskSchema = z.object({ targetId: z.string().min(1).max(128) }).strict();
export const PillionAnswerSchema = z.object({ id: z.string().uuid(), accept: z.boolean() }).strict();
export const ConvoyInviteSchema = z.object({ id: z.string().uuid(), name: z.string(), expiresAt: z.number() }).strict();
export const ConvoyStateSchema = z.object({
  leaderId: z.string(), name: z.string(), count: z.number().int().positive(), limit:z.number().int().positive(), leading: z.boolean(),
}).strict().nullable();
export type ConvoyState = z.infer<typeof ConvoyStateSchema>;
export type PillionInvite = { id: string; name: string; expiresAt: number };
export type PillionState = { driverId: string; driver: string | null; vehicle: string; pose: import("./npc-ride").RidePose };

export const PlayerMoveIntentSchema = z.object({
  targetX: z.number().finite(),
  targetY: z.number().finite(),
  clientTimestamp: z.number().int().positive(),
  // Số thứ tự tăng dần của client: movement:correction trả lại để client biết bỏ các bước đoán sau đó
  sequence: z.number().int().nonnegative(),
  riding: z.boolean().optional(),
  vault: z.literal(true).optional(),
  vehicleYaw: DrivingYawSchema.optional(),
});
export type PlayerMoveIntent = z.infer<typeof PlayerMoveIntentSchema>;

export * from "./pets";

/** Server → client. Dùng chung cho zone:snapshot, player:spawn, player:state. */
export interface RealtimePlayerState extends Partial<RealtimeMarriage> {
  passengerVehicle?: string;
  npcRideYaw?: number;
  shipperOnDuty?: boolean;
  shipperPassenger?: true;
  shipperCareerTier?: number;
  shipperWeeklyRank?: number | null;
  /** Huy hiệu BXH tuần duy nhất trên bảng tên (đã xếp ưu tiên giữa các bảng); server cũ không gửi. */
  activeTitleName?: string | null;
  weeklyBadge?: WeeklyNameBadge | null;
  shipperCargoBoxSkin?: string | null;
  petSpecies?: string | null;
  petName?: string | null;
  /** Tỉ lệ model theo giai đoạn lớn và cờ "Bạn thân" (máy chủ tính từ bậc thân). */
  petScale?: number | null;
  petBestie?: boolean | null;
  petAccessory?: string | null;
  petId?: string | null;
  playerId: string;
  username: string;
  guildTag?: string | null;
  guildBadge?: string | null;
  x: number | null;
  y: number | null;
  riding?: boolean;
  vehicleYaw?: number;
  vehiclePlate?: string;
  vehiclePaint?: VehiclePaintRequest["customization"];
  /** Cấp nâng cấp của xe đang đi, để người khác thấy ống xả/má phanh. */
  vehicleUpgrades?: PlayerVehicleView["upgrades"];
  vehicle?: PlayerVehicleView["kind"] | null;
  /** Ngoại hình để người khác vẽ đúng nhân vật; chỉ gửi ở snapshot/spawn (player:moved bỏ qua cho nhẹ gói). */
  outfit?: Outfit;
  look?: RealtimeLook;
}
export type RealtimeLook = CharacterLook & { outfit?: Outfit };
/** Gửi khi ra phố và mỗi lần đi qua ranh giới sang zone khác. */
export interface ZoneSnapshotEvent {
  zoneId: string;
  protocolVersion: number;
  self: { x: number; y: number; marriage?: RealtimeMarriage; riding?: boolean; vehicleYaw?: number };
  players: RealtimePlayerState[];
}
export interface PlayerMovedEvent {
  id: string;
  x: number;
  y: number;
  /** 0..255 over one turn. Null on foot, non-null without riding for NPC passengers. */
  yaw: number | null;
  riding: boolean;
  t: number;
}

export function encodeMoveYaw(yaw: number | undefined) {
  return yaw === undefined ? null : Math.round(yaw * 128 / Math.PI) & 255;
}

export function decodeMoveYaw(yaw: number | null) {
  return yaw === null ? undefined : (yaw >= 128 ? yaw - 256 : yaw) * Math.PI / 128;
}
export interface PlayerDespawnEvent {
  playerId: string;
}
export const MOVEMENT_CORRECTION_REASON = {
  SPEED: "speed",
  TURN: "turn",
  COLLISION: "collision",
} as const;
export type MovementCorrectionReason =
  (typeof MOVEMENT_CORRECTION_REASON)[keyof typeof MOVEMENT_CORRECTION_REASON];
export interface MovementCorrectionEvent {
  x: number;
  y: number;
  sequence: number;
  reason?: MovementCorrectionReason;
  vehicleYaw?: number;
  riding?: boolean;
}
export interface CommandErrorEvent {
  code: string;
  error: string;
}

// Chat vào zone đang đứng (server biết), client không chỉ định zone.
// Giới hạn thô 512 trước khi sanitize control chars; sau sanitize kiểm tra <= 200 ký tự ở domain.
export const ChatSendIntentSchema = z.object({
  message: z.string().min(1).max(512),
  clientTimestamp: z.number().int().positive(),
});
export type ChatSendIntent = z.infer<typeof ChatSendIntentSchema>;

export type ChatSendAck =
  | { ok: true; id: string; message: string; timestamp: number }
  | { ok: false; code: string; error: string };

export interface ChatMessageEvent {
  id: string;
  senderId: string;
  senderName: string;
  message: string;
  timestamp: number;
}

export const EmoteCodeSchema = z.enum([
  "heart",
  "wave",
  "hug",
  "blow_kiss",
  "cheer",
  "sit",
  "laugh",
  "sad",
  "triumph",
]);
export type EmoteCodeContract = z.infer<typeof EmoteCodeSchema>;

export const PlayerEmoteIntentSchema = z.object({
  code: EmoteCodeSchema,
  clientTimestamp: z.number().int().positive(),
});
export type PlayerEmoteIntent = z.infer<typeof PlayerEmoteIntentSchema>;

export interface PlayerEmoteEvent {
  playerId: string;
  code: EmoteCodeContract;
  timestamp: number;
}

// Món ở quán Trà Đá Bà Tư; giá và hiệu quả nằm ở TEA_MENU trong game-config
export const TeaMenuCodeSchema = z.enum(["tra_da", "tra_chanh", "huong_duong"]);
export type TeaMenuCodeContract = z.infer<typeof TeaMenuCodeSchema>;

// Bỏ trống `item` = gọi Trà đá như client cũ
export const CityRestStartRequestSchema = z.object({
  poiCode: z.enum(["tra_da_ba_tu", "cong_vien"]),
  item: TeaMenuCodeSchema.optional(),
});
export type CityRestStartRequest = z.infer<typeof CityRestStartRequestSchema>;

export const TicketRedeemRequestSchema = z.object({
  code: z.string().min(1).max(64),
});
export type TicketRedeemRequest = z.infer<typeof TicketRedeemRequestSchema>;

// Bấm vào NPC ngoài phố: server kiểm đứng gần POI rồi ghi sự kiện npc_talk (nhiệm vụ S13/S20)
// Tắm ở vườn nhà: giếng (chỉ sạch) hoặc nhà tắm (sạch + Tâm trạng); bỏ trống = giếng
export const WashRequestSchema = z.object({ spot: z.enum(["well", "bath"]).default("well") });
export type WashRequest = z.infer<typeof WashRequestSchema>;

export const CityNpcTalkRequestSchema = z.object({ poiCode: z.string().min(1).max(64) });
export type CityNpcTalkRequest = z.infer<typeof CityNpcTalkRequestSchema>;

const GameDayKeySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
/** Trạng thái lời chúc Đền Ngọc Sơn hôm nay; đã nhận thì kèm đúng câu đã nhận. */
export const TempleBlessingStatusSchema = z.object({
  claimedToday: z.boolean(),
  dayKey: GameDayKeySchema,
  blessing: z.string().nullable(),
});
export type TempleBlessingStatus = z.infer<typeof TempleBlessingStatusSchema>;
export const TempleBlessingClaimSchema = z.object({
  blessing: z.string().min(1),
  energy: z.number().int().nonnegative(),
  dayKey: GameDayKeySchema,
});
export type TempleBlessingClaim = z.infer<typeof TempleBlessingClaimSchema>;

export const FishingHookRequestSchema = z.object({ castId: z.string().uuid() }).strict();
export type FishingHookRequest = z.infer<typeof FishingHookRequestSchema>;
export const FISHING_MAX_SWITCHES = 128;
export const FishingReelRequestSchema = FishingHookRequestSchema.extend({
  elapsedMs: z.number().int().nonnegative(),
  switchesMs: z.array(z.number().int().nonnegative()).max(FISHING_MAX_SWITCHES),
}).refine(({ elapsedMs, switchesMs }) =>
  switchesMs.every((at, index) => at <= elapsedMs && (index === 0 || at > switchesMs[index - 1]!)),
  { path: ["switchesMs"], message: "Các mốc giữ và nhả phải tăng dần trong thời gian của lượt kéo" },
);
export type FishingReelRequest = z.infer<typeof FishingReelRequestSchema>;

export interface FishingCastResponse {
  castId: string;
  biteInMs: number;
  reelWindowMs: number;
  bait: number;
}

export type FishingHookResponse =
  | { result: typeof FISHING_RESULT.HOOKED }
  | { result: typeof FISHING_RESULT.EARLY | typeof FISHING_RESULT.LATE };

export type FishingReelResponse =
  | { result: typeof FISHING_RESULT.CATCH; fish: { code: string; name: string; weightKg: number; rare: boolean; trophy: string }; xpGained: number; newLevel: number; personalBest: boolean }
  | { result: typeof FISHING_RESULT.JUNK | typeof FISHING_RESULT.SNAPPED | typeof FISHING_RESULT.ESCAPED };

export type FishingLogResponse = { code: string; name: string; bestWeightKg: number | null }[];

/** Đặt/dời đồ trang trí (PD-41): id có = dời món đã đặt, không có = lấy itemCode từ túi. x, z là góc ô lưới. */
export const GardenCollectionSchema = z.object({
  points: z.number().int().nonnegative(),
  maxPoints: z.number().int().positive(),
  sets: z.array(z.object({ name: z.string(), missing: z.array(z.string()) })),
  inscription: z.string().nullable(),
  costXu: z.number().int().positive(),
});
export type GardenCollection = z.infer<typeof GardenCollectionSchema>;

const roomCode=z.string().min(1).max(32)
const roomPiece=z.object({floor:z.number().int().min(0).max(1).optional(),code:roomCode,x:z.number().int(),z:z.number().int(),rot:z.number().int().min(0).max(3)}).strict()
export const RoomSchema=z.object({stored:z.array(roomCode).optional(),level:z.number().int().positive(),owned:z.array(roomCode),placed:z.array(roomPiece)})
export type RoomState=z.infer<typeof RoomSchema>
export const RoomActionSchema=z.union([roomPiece.extend({action:z.literal("place")}),z.object({action:z.enum(["buy","store"]),code:roomCode}).strict()])
export type RoomAction=z.infer<typeof RoomActionSchema>

export const DecorPlaceRequestSchema = z.object({
  id: z.string().uuid().optional(),
  itemCode: z.string().min(1).max(64),
  x: z.number().int().min(-50).max(50),
  z: z.number().int().min(-50).max(50),
  rot: z.number().int().min(0).max(3),
});
export type DecorPlaceRequest = z.infer<typeof DecorPlaceRequestSchema>;
export const DecorRemoveRequestSchema = z.object({ id: z.string().uuid() });

// kind = mã mẫu xe (VEHICLES trong game-config); server kiểm mã có thật
export const VehiclePlateRequestSchema = z.object({ kind: VehicleKindSchema }).strict();
export type VehiclePlateRequest = z.infer<typeof VehiclePlateRequestSchema>;

export const VehicleBuyRequestSchema = z.object({ kind: VehicleKindSchema, currency: z.enum(["GOLD", "GEMS"]).default("GOLD") });
export type VehicleBuyRequest = z.infer<typeof VehicleBuyRequestSchema>;
// null = cất xe, đi bộ
export const VehicleActiveRequestSchema = z.object({
  kind: VehicleKindSchema.nullable(),
});
export type VehicleActiveRequest = z.infer<typeof VehicleActiveRequestSchema>;
export const VehicleRefuelRequestSchema = z.object({
  stationCode: z.string().min(1).max(40),
});
export type VehicleRefuelRequest = z.infer<typeof VehicleRefuelRequestSchema>;
export const VehiclePaintRequestSchema = VehicleBuyRequestSchema.extend({
  customization: z.object({
    paint: z.number().int(),
    finish: z.number().int(),
    stripe: z.number().int(),
    rim: z.number().int(),
    rimStyle: z.number().int().min(0).max(4).default(0),
  }).strict(),
}).strict();
export type VehiclePaintRequest = z.infer<typeof VehiclePaintRequestSchema>;
// Lên đúng 1 cấp của một nhóm; server tự tính cấp kế tiếp và giá.
export const VehicleUpgradeRequestSchema = VehicleBuyRequestSchema.extend({
  currency: z.literal("GOLD"),
  group: z.enum(["engine", "fuel", "charge", "tires", "brakes"]),
}).strict();
export type VehicleUpgradeRequest = z.infer<typeof VehicleUpgradeRequestSchema>;
export type VehicleUpgradeGroupView = VehicleUpgradeRequest["group"];
export interface PlayerVehicleView {
  /** Cấp hiện tại từng nhóm (thiếu = 0). */
  upgrades?: Partial<Record<VehicleUpgradeGroupView, number>>;
  /** Giá lên cấp kế tiếp; null = đã tối đa, nhóm vắng = xe không có nhóm đó. */
  upgradePrices?: Partial<Record<VehicleUpgradeGroupView, { GOLD: number; requiredLevel: number; locked: boolean } | null>>;
  customization?: VehiclePaintRequest["customization"];
  paintPrice?: { GOLD: number; GEMS: number | null };
  plate?: string;
  registeredAt?: string;
  kind: string;
  fuelM: number;
  /** ISO; còn ở tương lai = đang cắm sạc, chưa đi được. */
  chargeUntil?: string | null;
}
/** Server → client khi mức xăng/pin xe đang đi thay đổi. */
export interface VehicleFuelEvent {
  kind: PlayerVehicleView["kind"] | null;
  fuelM: number;
  chargeUntil?: string | null;
}
