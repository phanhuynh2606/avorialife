import { z } from "zod";
import type { RealtimeMarriage } from "./marriage";
export * from "./ops";
export * from "./minigame";
export * from "./events";
export * from "./analytics";
export * from "./notifications";
export * from "./marriage";

// =============================================================
// Common ID Schemas
// =============================================================
export const AccountIdSchema = z.string().uuid();
// =============================================================
// 0. REST API Routes — dùng chung cho controller (server) và client để đường dẫn không lệch
// =============================================================
export const ApiRoutes = {
  MARRIAGE: { BASE: "v1/marriage" },
  HEALTH: {
    BASE: "health",
  },
  AUTH: {
    BASE: "v1/auth",
    REGISTER: "register",
    LOGIN: "login",
    REFRESH: "refresh",
    DISPLAY_NAME_AVAILABLE: "display-name-available",
    LOGOUT: "logout",
  },
  CHARACTERS: {
    BASE: "v1/characters",
    ME: "me",
    // Chọn nhân vật + màu; mua nhân vật tính phí
    ME_LOOK: "me/look",
    ME_PRESET_BUY: "me/presets/buy",
    // Tắm ở giếng sân nhà: Sạch sẽ về đầy (miễn phí, 28.6 mục 9b)
    ME_WASH: "me/wash",
  },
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
    SALON_WASH: "salon/wash",
    // Câu cá ở Khu Câu Cá (PD-12): mua mồi, quăng, kéo trong lúc cá cắn
    FISHING_BAIT: "fishing/bait",
    FISHING_CAST: "fishing/cast",
    FISHING_REEL: "fishing/reel",
    MOLE_START: "mole/start",
    MOLE_FINISH: "mole/finish",
    VEHICLES: "vehicles",
    VEHICLE_BUY: "vehicles/buy",
    VEHICLE_ACTIVE: "vehicles/active",
    VEHICLE_REFUEL: "vehicles/refuel",
    VEHICLE_FAST_CHARGE: "vehicles/fast-charge",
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
  },
  HOME: {
    BASE: "v1/home",
    HOUSE: "house",
    HOUSE_UPGRADE: "house/upgrade",
    DECOR: "decor",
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
    LOGIN_CLAIM: "v1/login-reward/claim",
    COLLECTION: "v1/collection",
    TITLES: "v1/titles",
    TITLE_ACTIVE: "v1/titles/active",
  },
  SOCIAL: {
    FRIENDS: "v1/friends",
    FARMS: "v1/farms",
    BLOCKS: "v1/blocks",
    GIFTS: "v1/gifts",
    FARM_LOG: "v1/farm-log",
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
  CHAT: {
    BASE: "v1/chat",
    REPORTS: "reports",
  },
} as const;

export const PlayerIdSchema = z.string().uuid();
export const CharacterIdSchema = z.string().uuid();
export const ItemDefinitionIdSchema = z.string().uuid();
export const InventoryItemIdSchema = z.string().uuid();

// =============================================================
// 1. Auth DTOs (Register, Login, Token Response)
// =============================================================
export const RegisterRequestSchema = z.object({
  email: z.string().email("Email không hợp lệ").max(255),
  password: z
    .string()
    .min(8, "Mật khẩu cần ít nhất 8 ký tự")
    .max(128, "Mật khẩu tối đa 128 ký tự"),
  displayName: z
    .string()
    .trim()
    .min(3, "Tên nhân vật cần ít nhất 3 ký tự")
    .max(16, "Tên nhân vật tối đa 16 ký tự"),
  // ID công khai (username) do máy chủ tự sinh từ tên nhân vật, người chơi thấy sau khi đăng ký
});
export type RegisterRequest = z.infer<typeof RegisterRequestSchema>;

export const LoginRequestSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const AuthResponseSchema = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1).optional(),
  expiresIn: z.number().int().optional(),
  account: z.object({
    id: AccountIdSchema,
    email: z.string().email(),
    status: z.enum(["ACTIVE", "BANNED", "SUSPENDED"]),
  }),
  player: z.object({
    id: PlayerIdSchema,
    username: z.string(),
    displayName: z.string(),
    level: z.number().int().positive(),
    currentXp: z.string().optional(),
    energy: z.number().int().min(0).max(100),
    maxEnergy: z.number().int().positive(),
    reputation: z.number().int(),
  }),
});
export type AuthResponse = z.infer<typeof AuthResponseSchema>;

// =============================================================
// 2. Character & Appearance DTOs
// =============================================================
// Dùng hex để renderer và API diễn giải màu thống nhất.
export const ColorSchema = z.string().regex(/^#[0-9a-f]{6}$/i);

// Nhân vật chọn sẵn + màu áo/quần/tóc (mã preset kiểm theo config domain "characters" ở server)
export const PresetCodeSchema = z.string().regex(/^[a-z0-9_]{1,32}$/);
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
  }),
  character: CharacterLookSchema.nullable().optional(),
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
export const FarmHelpSchema = z.object({
  plotIndex: z.number().int().min(0).default(0),
  action: z.enum(["WATER", "CURE_BUG", "WEED"]).default("WATER"),
});
export type FarmHelp = z.infer<typeof FarmHelpSchema>;
export const FarmStealSchema = z
  .object({
    plotIndex: z.number().int().min(0).max(47).optional(),
    treeCode: z.string().min(1).max(64).optional(),
  })
  .refine((b) => (b.plotIndex === undefined) !== (b.treeCode === undefined), {
    message: "Chọn đúng 1: plotIndex hoặc treeCode",
  });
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

// ---------------- Admin (task 42) ----------------
export const AdminLoginRequestSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  totp: z.string().regex(/^\d{6}$/),
});
export type AdminLoginRequest = z.infer<typeof AdminLoginRequestSchema>;

const reason = z.string().trim().min(5, "Lý do tối thiểu 5 ký tự").max(500);

/** Bước 1 gửi không có confirmToken → nhận bản xem trước + token; bước 2 gửi lại kèm token mới thực hiện. */
export const AdminAdjustRequestSchema = z
  .object({
    xu: z.number().int().default(0),
    items: z
      .array(
        z.object({
          code: z.string().min(1),
          quantity: z.number().int().positive(),
        }),
      )
      .default([]),
    reason,
    confirmToken: z.string().optional(),
  })
  .refine((b) => b.xu !== 0 || b.items.length > 0, {
    message: "Cần ít nhất Xu hoặc 1 món đồ",
  });
export type AdminAdjustRequest = z.infer<typeof AdminAdjustRequestSchema>;

// Mute bắt buộc số phút hợp lệ (discriminated union, R6)
const muteMinutes = z
  .number()
  .int()
  .positive()
  .max(30 * 24 * 60);

export const AdminModerateRequestSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("MUTE"),
    minutes: muteMinutes,
    reason,
  }),
  z.object({
    action: z.enum(["UNMUTE", "BAN", "UNBAN"]),
    reason,
  }),
]);
export type AdminModerateRequest = z.infer<typeof AdminModerateRequestSchema>;

export const CreateChatReportSchema = z.object({
  targetId: PlayerIdSchema,
  chatLogId: z.string().uuid().optional(),
  reason: z.string().trim().min(3).max(300),
});
export type CreateChatReportRequest = z.infer<typeof CreateChatReportSchema>;

export const ReportStateSchema = z.enum([
  "PENDING",
  "REVIEWING",
  "RESOLVED",
  "DISMISSED",
]);
export type ReportStateDto = z.infer<typeof ReportStateSchema>;

export const AdminReportsQuerySchema = z.object({
  state: z
    .enum(["PENDING", "REVIEWING", "RESOLVED", "DISMISSED", "ALL"])
    .default("PENDING"),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).max(5000).default(0),
});
export type AdminReportsQuery = z.infer<typeof AdminReportsQuerySchema>;

export const AdminResolveReportSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("MUTE"),
    minutes: muteMinutes,
    reason,
  }),
  z.object({
    action: z.enum(["DISMISS", "WARN", "BAN"]),
    reason,
  }),
]);
export type AdminResolveReportRequest = z.infer<
  typeof AdminResolveReportSchema
>;

export const AdminBannedWordSchema = z.object({
  word: z.string().trim().min(2).max(64),
  reason,
});
export type AdminBannedWordRequest = z.infer<typeof AdminBannedWordSchema>;

export const AdminChatReportItemSchema = z.object({
  id: z.string().uuid(),
  state: ReportStateSchema,
  reason: z.string(),
  createdAt: z.string(),
  resolvedAt: z.string().nullable(),
  resolutionNote: z.string().nullable(),
  reporter: z.object({
    id: PlayerIdSchema,
    username: z.string(),
    displayName: z.string(),
  }),
  target: z.object({
    id: PlayerIdSchema,
    username: z.string(),
    displayName: z.string(),
    chatMutedUntil: z.string().nullable(),
    accountStatus: z.enum(["ACTIVE", "BANNED", "SUSPENDED"]),
  }),
  chatLog: z
    .object({
      id: z.string().uuid(),
      zoneId: z.string(),
      channel: z.string(),
      message: z.string(),
      createdAt: z.string(),
    })
    .nullable(),
  evidenceExpired: z.boolean(),
  contextLogs: z.array(
    z.object({
      id: z.string().uuid(),
      playerId: PlayerIdSchema,
      username: z.string(),
      message: z.string(),
      createdAt: z.string(),
      isReported: z.boolean(),
    }),
  ),
  recentReportCount: z.number().int().nonnegative(),
});
export type AdminChatReportItem = z.infer<typeof AdminChatReportItemSchema>;

export const AdminReportsListResponseSchema = z.object({
  items: z.array(AdminChatReportItemSchema),
  total: z.number().int().nonnegative(),
  limit: z.number().int().positive(),
  offset: z.number().int().nonnegative(),
});
export type AdminReportsListResponse = z.infer<
  typeof AdminReportsListResponseSchema
>;

export const AdminBannedWordItemSchema = z.object({
  word: z.string(),
  addedBy: z.string().uuid().nullable(),
  createdAt: z.string(),
});
export type AdminBannedWordItem = z.infer<typeof AdminBannedWordItemSchema>;

// Publish/rollback cần nhập lại TOTP (MFA cho thao tác production) + lý do
export const AdminPublishRequestSchema = z.object({
  payload: z.unknown(),
  totp: z.string().regex(/^\d{6}$/),
  reason,
});
export type AdminPublishRequest = z.infer<typeof AdminPublishRequestSchema>;

export const AdminGiftcodeCreateSchema = z.object({
  code: z
    .string()
    .trim()
    .min(4)
    .max(32)
    .regex(/^[A-Za-z0-9_-]+$/),
  xu: z.number().int().nonnegative().default(0),
  items: z
    .array(
      z.object({
        code: z.string().min(1),
        quantity: z.number().int().positive(),
      }),
    )
    .default([]),
  maxUses: z.number().int().positive().nullable().default(null),
  startsAt: z.coerce.date().nullable().default(null),
  endsAt: z.coerce.date().nullable().default(null),
  reason,
});
export type AdminGiftcodeCreate = z.infer<typeof AdminGiftcodeCreateSchema>;

export const BarnTypeSchema = z.enum(["CHICKEN", "COW", "PIG", "FISH"]);
// Mua giống theo loài: vịt vào chuồng gà
export const BuyAnimalRequestSchema = z.object({
  species: z.enum(["CHICKEN", "DUCK", "COW", "PIG", "FISH"]),
});
export type BuyAnimalRequest = z.infer<typeof BuyAnimalRequestSchema>;
export const CookRequestSchema = z.object({ recipeCode: z.string().min(1) });
export type CookRequest = z.infer<typeof CookRequestSchema>;
export const StoveRequestSchema = z.object({ stove: z.number().int().min(0) });
export type StoveRequest = z.infer<typeof StoveRequestSchema>;
export const SlotRequestSchema = z.object({ slot: z.number().int().min(0) });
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
  targetStorage: StorageTypeSchema,
  targetSlot: z.number().int().min(0),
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
// Tăng khi đổi payload không tương thích; server từ chối client lệch phiên bản
export const REALTIME_PROTOCOL_VERSION = 1;

export const RealtimeEvents = {
  ZONE_JOIN: "zone:join",
  ZONE_LEAVE: "zone:leave",
  ZONE_SNAPSHOT: "zone:snapshot",
  PLAYER_MOVE: "player:move",
  PLAYER_MOVED: "player:moved",
  PLAYER_MARRIAGE: "player:marriage",
  MARRIAGE_CELEBRATION: "marriage:celebration",
  PLAYER_SPAWN: "player:spawn",
  PLAYER_DESPAWN: "player:despawn",
  MOVEMENT_CORRECTION: "movement:correction",
  CHAT_SEND: "chat:send",
  CHAT_MESSAGE: "chat:message",
  PLAYER_EMOTE: "player:emote",
  COMMAND_ERROR: "command:error",
  VEHICLE_FUEL: "vehicle:fuel",
  // Vào/ra cảnh trong nhà (showroom…): server kiểm đứng ở cửa rồi chuyển sang vùng "in:<mã>"
  INTERIOR_ENTER: "interior:enter",
  INTERIOR_LEAVE: "interior:leave",
  MINIGAME_LOBBY: "minigame:lobby",
  MINIGAME_CREATE: "minigame:create",
  MINIGAME_JOIN: "minigame:join",
  MINIGAME_LEAVE: "minigame:leave",
  MINIGAME_CMD: "minigame:cmd",
  MINIGAME_ACT: "minigame:act",
  MINIGAME_STATE: "minigame:state",
  // Làm thêm ngoài phố: nhận ca, thao tác (Phụ quán), bỏ ca, xem trạng thái
  JOB_START: "job:start",
  JOB_ACT: "job:act",
  JOB_QUIT: "job:quit",
  JOB_INFO: "job:info",
  JOB_STATE: "job:state",
} as const;

export const JobStartIntentSchema = z.object({
  job: z.enum(["cleanup", "paper", "stall"]),
  /** Khu dọn (mã POI) với Dọn rác; Phát báo / Phụ quán bỏ trống. */
  area: z.string().max(32).optional(),
});
export type JobStartIntent = z.infer<typeof JobStartIntentSchema>;

export const JobActIntentSchema = z.object({
  /** Mã nguyên liệu người chơi bấm trong ca Phụ quán (server kiểm thứ tự món). */
  ingredient: z.string().min(1).max(32),
});
export type JobActIntent = z.infer<typeof JobActIntentSchema>;

export interface JobStateEvent {
  /** Hôm nay đã làm bao nhiêu ca / nhận bao nhiêu Xu & Phiếu (trần trong JOBS_CONFIG / MINIGAME_CONFIG). */
  today: { shifts: number; xu: number; tickets: number };
  /** Ca đang làm; null = chưa nhận hoặc vừa xong. */
  session: null | {
    job: "cleanup" | "paper" | "stall";
    area?: string;
    points: { x: number; y: number }[];
    /** Điểm đã xong (Dọn rác: túi đã nhặt; Phát báo: các điểm trước `next`; Phụ quán: rỗng). */
    done: boolean[];
    /** Trạng thái ca Phụ quán (chỉ có khi job === "stall"). */
    stall?: {
      orderCode: string;
      step: number;
      completed: number;
      mistakes: number;
    };
    startedAt: number;
    endsAt: number;
  };
  /** Ca vừa kết thúc: Xu & Phiếu nhận được (0 = hết giờ/bỏ ca, hoặc đã chạm trần). */
  finished?: {
    job: "cleanup" | "paper" | "stall";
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

// Ra phố: server tự chọn zone + vị trí (checkpoint cũ hoặc Cổng Xóm Vườn), client không chọn zone (ADR-033)
export const ZoneJoinIntentSchema = z.object({
  protocolVersion: z.literal(REALTIME_PROTOCOL_VERSION),
});
export type ZoneJoinIntent = z.infer<typeof ZoneJoinIntentSchema>;

export const PlayerMoveIntentSchema = z.object({
  targetX: z.number().finite(),
  targetY: z.number().finite(),
  clientTimestamp: z.number().int().positive(),
  // Số thứ tự tăng dần của client: movement:correction trả lại để client biết bỏ các bước đoán sau đó
  sequence: z.number().int().nonnegative(),
  riding: z.boolean().optional(),
});
export type PlayerMoveIntent = z.infer<typeof PlayerMoveIntentSchema>;

/** Server → client. Dùng chung cho zone:snapshot, player:spawn, player:moved. */
export interface RealtimePlayerState extends Partial<RealtimeMarriage> {
  playerId: string;
  username: string;
  x: number | null;
  y: number | null;
  riding?: boolean;
  vehicle?: PlayerVehicleView["kind"] | null;
  /** Ngoại hình để người khác vẽ đúng nhân vật; chỉ gửi ở snapshot/spawn (player:moved bỏ qua cho nhẹ gói). */
  look?: RealtimeLook;
}
export type RealtimeLook = CharacterLook;
/** Gửi khi ra phố và mỗi lần đi qua ranh giới sang zone khác. */
export interface ZoneSnapshotEvent {
  zoneId: string;
  protocolVersion: number;
  self: { x: number; y: number; marriage?: RealtimeMarriage };
  players: RealtimePlayerState[];
}
export interface PlayerMovedEvent extends RealtimePlayerState {
  timestamp: number;
}
export interface PlayerDespawnEvent {
  playerId: string;
}
export interface MovementCorrectionEvent {
  x: number;
  y: number;
  sequence: number;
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

export const CityRestStartRequestSchema = z.object({
  poiCode: z.enum(["tra_da_ba_tu", "cong_vien"]),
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

export const FishingReelRequestSchema = z.object({ castId: z.string().uuid() });
export type FishingReelRequest = z.infer<typeof FishingReelRequestSchema>;

/** Đặt/dời đồ trang trí (PD-41): id có = dời món đã đặt, không có = lấy itemCode từ túi. x, z là góc ô lưới. */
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
const VehicleKindSchema = z.string().regex(/^[a-z0-9_]{1,32}$/);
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
export interface PlayerVehicleView {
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
