// Mock data và kiểu dữ liệu quản trị chuẩn ADR-026 & ADR-027 cho Avoria Admin

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: 'Owner' | 'Super Admin' | 'Content Admin' | 'Support' | 'Moderator' | 'Dev / Ops';
  avatar: string;
  totpEnabled: boolean;
  sessions: {
    id: string;
    device: string;
    ip: string;
    expiresIn: string;
    isCurrent: boolean;
  }[];
}

export interface RoleMatrixRow {
  module: string;
  cells: {
    text: 'Toàn quyền' | 'Sửa / xử lý' | 'Chỉ xem' | '—';
    type: 'full' | 'edit' | 'view' | 'none';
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
  scope: 'Production' | 'Staging';
  ip: string;
  reason: string;
  diff: string;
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
  status: 'active' | 'muted' | 'banned';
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
  currency: 'Xu' | 'Lượng' | 'Ruby';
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

// 9 Domain độc lập theo tài liệu "Cấu trúc Game Config thật" (ADR-026)
export type ConfigDomain =
  | 'crops'
  | 'livestock'
  | 'inventory'
  | 'energy'
  | 'shop'
  | 'quest'
  | 'care'
  | 'food'
  | 'home'
  | 'cooking';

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
  type: 'CHICKEN' | 'DUCK' | 'COW' | 'PIG' | 'FISH';
  barn?: 'CHICKEN' | 'COW' | 'PIG' | 'FISH';
  name: string;
  unlockLevel: number;
  animalCostXu: number;
  kind: 'PRODUCE' | 'MEAT';
  cycleMinutes: number;
  feedPerCycle: number;
  xpPerCycle: number;
  product?: { code: string; name: string; sellXu: number; quantity: number };
  meat?: { wholeXu: number; cut: { code: string; name: string; sellXu: number; quantity: number } };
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
  fertilizers: Record<string, { code: string; name: string; unlockLevel: number; priceXu: number; reduction: number }>;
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

export const INITIAL_ADMIN_USER: AdminUser = {
  id: 'adm-01',
  name: 'Chủ dự án',
  email: 'owner@avoria.vn',
  role: 'Owner',
  avatar: 'CD',
  totpEnabled: true,
  sessions: [
    { id: 's-1', device: 'Chrome · macOS', ip: '14.241.12.89', expiresIn: 'còn 6 giờ', isCurrent: true },
    { id: 's-2', device: 'Safari · iOS 18', ip: '118.69.182.4', expiresIn: 'còn 2 ngày', isCurrent: false },
  ],
};

export const INITIAL_ROLES_INFO = [
  { name: 'Owner', desc: 'Toàn quyền mọi module, quản lý tài khoản và publish Production.', members: '1 thành viên' },
  { name: 'Content Admin', desc: 'Chỉnh sửa config gameplay, cây trồng, vật nuôi, sự kiện, shop.', members: '2 thành viên' },
  { name: 'Support', desc: 'Tra cứu thông tin người chơi, hỗ trợ, xem ledger giao dịch.', members: '4 thành viên' },
  { name: 'Moderator', desc: 'Kiểm duyệt chat khu phố, xử lý báo cáo, cảnh cáo, mute/ban.', members: '3 thành viên' },
  { name: 'Dev / Ops', desc: 'Giám sát hệ thống, health check, bảo trì server và canary.', members: '2 thành viên' },
];

export const INITIAL_ROLE_MATRIX: RoleMatrixRow[] = [
  {
    module: 'Người chơi (Tra cứu & Chi tiết)',
    cells: [
      { text: 'Toàn quyền', type: 'full' },
      { text: 'Chỉ xem', type: 'view' },
      { text: 'Sửa / xử lý', type: 'edit' },
      { text: 'Sửa / xử lý', type: 'edit' },
      { text: 'Chỉ xem', type: 'view' },
    ],
  },
  {
    module: 'Kiểm duyệt (Mute / Ban người chơi)',
    cells: [
      { text: 'Toàn quyền', type: 'full' },
      { text: '—', type: 'none' },
      { text: 'Chỉ xem', type: 'view' },
      { text: 'Sửa / xử lý', type: 'edit' },
      { text: '—', type: 'none' },
    ],
  },
  {
    module: 'Ví & Ledger (Xem giao dịch)',
    cells: [
      { text: 'Toàn quyền', type: 'full' },
      { text: 'Chỉ xem', type: 'view' },
      { text: 'Chỉ xem', type: 'view' },
      { text: '—', type: 'none' },
      { text: 'Chỉ xem', type: 'view' },
    ],
  },
  {
    module: 'Điều chỉnh ví (ADMIN_ADJUST 2-bước)',
    cells: [
      { text: 'Toàn quyền', type: 'full' },
      { text: '—', type: 'none' },
      { text: '—', type: 'none' },
      { text: '—', type: 'none' },
      { text: '—', type: 'none' },
    ],
  },
  {
    module: 'Cấu hình game (Sửa nháp & Validate)',
    cells: [
      { text: 'Toàn quyền', type: 'full' },
      { text: 'Sửa / xử lý', type: 'edit' },
      { text: 'Chỉ xem', type: 'view' },
      { text: '—', type: 'none' },
      { text: 'Chỉ xem', type: 'view' },
    ],
  },
  {
    module: 'Publish Config Staging / Production',
    cells: [
      { text: 'Toàn quyền', type: 'full' },
      { text: 'Sửa / xử lý', type: 'edit' },
      { text: '—', type: 'none' },
      { text: '—', type: 'none' },
      { text: 'Sửa / xử lý', type: 'edit' },
    ],
  },
  {
    module: 'Phân quyền & Thu hồi phiên quản trị',
    cells: [
      { text: 'Toàn quyền', type: 'full' },
      { text: '—', type: 'none' },
      { text: '—', type: 'none' },
      { text: '—', type: 'none' },
      { text: '—', type: 'none' },
    ],
  },
];

export const INITIAL_AUDIT_LOGS: AuditLogEntry[] = [
  {
    id: 'aud-001',
    time: '12/11/2026 15:32',
    actor: 'Chủ dự án (Owner)',
    role: 'Owner',
    module: 'LIVESTOCK_CONFIG',
    action: 'CONFIG_PUBLISH',
    target: 'v12 → Production',
    scope: 'Production',
    ip: '14.241.12.89',
    reason: 'Áp dụng cân bằng giá bò sữa và chu kỳ thu hoạch theo quyết định PD-42.',
    diff: 'cycleMinutes: 120 → 90\noutputAmount: 2 → 3\nxpReward: 50 → 65\nbuyPrice: 1500 → 1800',
  },
  {
    id: 'aud-002',
    time: '12/11/2026 14:15',
    actor: 'Chủ dự án (Owner)',
    role: 'Owner',
    module: 'ECONOMY',
    action: 'ADMIN_ADJUST',
    target: 'Minh Khang (P-10231)',
    scope: 'Production',
    ip: '14.241.12.89',
    reason: 'Bù 500 Xu do lỗi thu hoạch cà chua không ghi nhận kho, ticket hỗ trợ #218.',
    diff: 'xu: 4320 → 4820 (+500 Xu)\ntxId: TX-7F3A2C',
  },
  {
    id: 'aud-003',
    time: '12/11/2026 11:05',
    actor: 'Minh Hoàng (Mod)',
    role: 'Moderator',
    module: 'MODERATION',
    action: 'PLAYER_MUTE',
    target: 'Tuấn Anh (P-10233)',
    scope: 'Production',
    ip: '27.72.61.102',
    reason: 'Spam nội dung quấy rối và chửi bới người chơi khác trên chat kênh 1.',
    diff: 'status: active → muted\nduration: 24h\nmuteUntil: 13/11/2026 11:05',
  },
  {
    id: 'aud-004',
    time: '11/11/2026 17:40',
    actor: 'Chủ dự án (Owner)',
    role: 'Owner',
    module: 'CROPS_CONFIG',
    action: 'CONFIG_PUBLISH',
    target: 'v11 → Staging',
    scope: 'Staging',
    ip: '14.241.12.89',
    reason: 'Thử nghiệm phân bón siêu tốc giảm 50% thời gian chín.',
    diff: 'fertilizer_speed_boost: 0.3 → 0.5',
  },
  {
    id: 'aud-005',
    time: '10/11/2026 09:20',
    actor: 'Chủ dự án (Owner)',
    role: 'Owner',
    module: 'AUTH_SESSION',
    action: 'SESSION_REVOKE',
    target: 'Admin Session s-9',
    scope: 'Production',
    ip: '14.241.12.89',
    reason: 'Thu hồi phiên đăng nhập từ thiết bị cũ lạ.',
    diff: 'session: s-9 (Firefox · Windows) → REVOKED',
  },
];

export const INITIAL_PLAYERS: PlayerData[] = [
  {
    id: 'P-10231',
    name: 'Minh Khang',
    email: 'minhkhang.dev@gmail.com',
    avatar: 'MK',
    level: 14,
    xp: 5420,
    xpMax: 8880, // Theo chuẩn getRequiredXpForLevel(14) = 100 * 14^1.7 = 8880
    xu: 4820,
    gems: 120, // Chuẩn tiền tệ cao cấp: Lượng (gems)
    ruby: 120,
    energy: 62,
    energyMax: 100,
    plots: '28 / 28',
    house: 'Cấp 2',
    status: 'active',
    statusLabel: 'Hoạt động',
    location: 'Online · Quảng trường kênh 1',
    registeredAt: '02/11/2026',
    penalties: [],
  },
  {
    id: 'P-10232',
    name: 'Thảo Vy',
    email: 'thaovy.cute@gmail.com',
    avatar: 'TV',
    level: 18,
    xp: 41200,
    xpMax: 50000,
    xu: 12450,
    gems: 450,
    ruby: 450,
    energy: 95,
    energyMax: 100,
    plots: '32 / 32',
    house: 'Cấp 3',
    status: 'active',
    statusLabel: 'Hoạt động',
    location: 'Online · Nông trại gia đình',
    registeredAt: '28/10/2026',
    penalties: [],
  },
  {
    id: 'P-10233',
    name: 'Tuấn Anh',
    email: 'tuananh.pro@gmail.com',
    avatar: 'TA',
    level: 8,
    xp: 12500,
    xpMax: 18000,
    xu: 1200,
    gems: 10,
    ruby: 10,
    energy: 30,
    energyMax: 100,
    plots: '16 / 16',
    house: 'Cấp 1',
    status: 'muted',
    statusLabel: 'Bị cấm chat (24h)',
    location: 'Offline',
    registeredAt: '05/11/2026',
    penalties: [
      {
        type: 'Mute chat',
        reason: 'Spam quấy rối tại kênh thế giới',
        actor: 'Minh Hoàng (Mod)',
        time: '12/11/2026 11:05',
        duration: '24 giờ',
      },
    ],
  },
  {
    id: 'P-10234',
    name: 'Hoàng Nam',
    email: 'hnam.bot@cheat.net',
    avatar: 'HN',
    level: 25,
    xp: 99999,
    xpMax: 100000,
    xu: 999990,
    gems: 5000,
    ruby: 5000,
    energy: 100,
    energyMax: 100,
    plots: '32 / 32',
    house: 'Cấp 3',
    status: 'banned',
    statusLabel: 'Bị cấm vĩnh viễn',
    location: 'Banned',
    registeredAt: '01/11/2026',
    penalties: [
      {
        type: 'Khóa tài khoản vĩnh viễn',
        reason: 'Sử dụng công cụ can thiệp packet di chuyển và hack thể lực',
        actor: 'Chủ dự án (Owner)',
        time: '08/11/2026 16:20',
        duration: 'Vĩnh viễn',
      },
    ],
  },
  {
    id: 'P-10235',
    name: 'Bảo Ngọc',
    email: 'baongoc99@gmail.com',
    avatar: 'BN',
    level: 12,
    xp: 22100,
    xpMax: 30000,
    xu: 3100,
    gems: 80,
    ruby: 80,
    energy: 80,
    energyMax: 100,
    plots: '24 / 24',
    house: 'Cấp 2',
    status: 'active',
    statusLabel: 'Hoạt động',
    location: 'Offline (2 giờ trước)',
    registeredAt: '04/11/2026',
    penalties: [],
  },
];

export const INITIAL_LEDGER_TRANSACTIONS: LedgerEntry[] = [
  {
    id: 'TX-7F3A2C',
    playerId: 'P-10231',
    playerName: 'Minh Khang',
    type: 'ADMIN_ADJUST',
    amount: 500,
    currency: 'Xu',
    balanceAfter: 4820,
    reason: 'Bù 500 Xu do lỗi thu hoạch cà chua không ghi nhận kho, ticket #218',
    time: '12/11/2026 14:15',
    actor: 'Chủ dự án (Owner)',
  },
  {
    id: 'TX-7F3A1B',
    playerId: 'P-10231',
    playerName: 'Minh Khang',
    type: 'SHOP_BUY',
    amount: -150,
    currency: 'Xu',
    balanceAfter: 4320,
    reason: 'Mua 10 hạt giống Lúa mì (seed_wheat) từ Cửa hàng',
    time: '12/11/2026 13:40',
  },
  {
    id: 'TX-7F29E0',
    playerId: 'P-10231',
    playerName: 'Minh Khang',
    type: 'FARM_HARVEST',
    amount: 320,
    currency: 'Xu',
    balanceAfter: 4470,
    reason: 'Bán 16 củ cà rốt chất lượng cao vào chợ phiên',
    time: '12/11/2026 12:10',
  },
  {
    id: 'TX-7F1D88',
    playerId: 'P-10232',
    playerName: 'Thảo Vy',
    type: 'LIVESTOCK_COLLECT',
    amount: 450,
    currency: 'Xu',
    balanceAfter: 12450,
    reason: 'Thu hoạch 6 bình sữa bò tươi từ chuồng bò cấp 2',
    time: '12/11/2026 11:20',
  },
  {
    id: 'TX-7F0C15',
    playerId: 'P-10231',
    playerName: 'Minh Khang',
    type: 'QUEST_REWARD',
    amount: 200,
    currency: 'Xu',
    balanceAfter: 4150,
    reason: 'Hoàn thành nhiệm vụ ngày: Trồng 10 cây rau',
    time: '12/11/2026 09:30',
  },
  {
    id: 'TX-7EE941',
    playerId: 'P-10231',
    playerName: 'Minh Khang',
    type: 'HOUSE_UPGRADE',
    amount: -2500,
    currency: 'Xu',
    balanceAfter: 3950,
    reason: 'Nâng cấp nhà chính lên Cấp 2 (Tăng rương đồ lên 40 ô)',
    time: '11/11/2026 18:00',
  },
];

export const INITIAL_LIVESTOCK_CONFIG: LivestockConfig = {
  code: 'LIVESTOCK_CONFIG',
  liveVersion: 'v3',
  draftVersion: 'v4-draft',
  isPublished: false,
  buyPrice: 200, // Giá con giống Bò sữa chuẩn v0.3 / Notion spec (chuồng cấp 1 là 1.500 Xu)
  cycleMinutes: 40, // Chu kỳ cho sữa 40 phút
  outputAmount: 1, // 1 bình sữa tươi mỗi lứa
  xpReward: 35, // 35 XP mỗi chu kỳ
  sellPrice: 35, // Bán sữa tươi được 35 Xu
  feedPerCycle: 1,
  troughCapacity: 8,
  showInShop: true,
  allowPurchase: true,
};

export const LIVE_V12_LIVESTOCK_CONFIG = {
  buyPrice: 200,
  cycleMinutes: 40,
  outputAmount: 1,
  xpReward: 35,
  sellPrice: 35,
  feedPerCycle: 1,
  troughCapacity: 8,
  showInShop: true,
  allowPurchase: true,
};

// =============================================================
// DỮ LIỆU GAMEPLAY CONFIG THẬT (9 DOMAIN THEO NOTION & ADR-026)
// =============================================================

export const INITIAL_DOMAIN_VERSIONS: Record<ConfigDomain, number> = {
  crops: 3,
  livestock: 3,
  inventory: 2,
  energy: 1,
  shop: 1,
  quest: 1,
  care: 1,
  food: 1,
  home: 1,
  cooking: 1,
};

export const REAL_CROPS_CONFIG: Record<string, CropConfigItem> = {
  seed_wheat: { code: 'seed_wheat', name: 'Lúa Mì', productCode: 'crop_wheat', unlockLevel: 1, seedCostXu: 5, growSeconds: 120, harvestQuantity: 2, sellXuPerUnit: 5, xpReward: 10 },
  seed_carrot: { code: 'seed_carrot', name: 'Cà Rốt', productCode: 'crop_carrot', unlockLevel: 2, seedCostXu: 10, growSeconds: 300, harvestQuantity: 2, sellXuPerUnit: 10, xpReward: 25 },
  seed_corn: { code: 'seed_corn', name: 'Bắp Ngô', productCode: 'crop_corn', unlockLevel: 3, seedCostXu: 15, growSeconds: 600, harvestQuantity: 3, sellXuPerUnit: 10, xpReward: 45 },
  seed_tomato: { code: 'seed_tomato', name: 'Cà Chua', productCode: 'crop_tomato', unlockLevel: 4, seedCostXu: 25, growSeconds: 1200, harvestQuantity: 3, sellXuPerUnit: 18, xpReward: 60 },
  seed_strawberry: { code: 'seed_strawberry', name: 'Dâu Tây', productCode: 'crop_strawberry', unlockLevel: 5, seedCostXu: 50, growSeconds: 2700, harvestQuantity: 4, sellXuPerUnit: 25, xpReward: 90 },
  seed_potato: { code: 'seed_potato', name: 'Khoai Tây', productCode: 'crop_potato', unlockLevel: 6, seedCostXu: 30, growSeconds: 1800, harvestQuantity: 3, sellXuPerUnit: 20, xpReward: 75 },
  seed_watermelon: { code: 'seed_watermelon', name: 'Dưa Hấu', productCode: 'crop_watermelon', unlockLevel: 8, seedCostXu: 60, growSeconds: 3600, harvestQuantity: 2, sellXuPerUnit: 60, xpReward: 110 },
  seed_peanut: { code: 'seed_peanut', name: 'Đậu Phộng', productCode: 'crop_peanut', unlockLevel: 9, seedCostXu: 160, growSeconds: 28800, harvestQuantity: 4, sellXuPerUnit: 80, xpReward: 240 },
  seed_sunflower: { code: 'seed_sunflower', name: 'Hướng Dương', productCode: 'crop_sunflower', unlockLevel: 10, seedCostXu: 45, growSeconds: 5400, harvestQuantity: 3, sellXuPerUnit: 30, xpReward: 130 },
  seed_onion: { code: 'seed_onion', name: 'Hành Tây', productCode: 'crop_onion', unlockLevel: 11, seedCostXu: 35, growSeconds: 2400, harvestQuantity: 4, sellXuPerUnit: 18, xpReward: 95 },
  seed_aloe: { code: 'seed_aloe', name: 'Nha Đam', productCode: 'crop_aloe', unlockLevel: 12, seedCostXu: 240, growSeconds: 43200, harvestQuantity: 4, sellXuPerUnit: 120, xpReward: 320 },
  seed_pumpkin: { code: 'seed_pumpkin', name: 'Bí Đỏ', productCode: 'crop_pumpkin', unlockLevel: 13, seedCostXu: 80, growSeconds: 7200, harvestQuantity: 2, sellXuPerUnit: 80, xpReward: 160 },
  seed_chili: { code: 'seed_chili', name: 'Ớt Cay', productCode: 'crop_chili', unlockLevel: 14, seedCostXu: 40, growSeconds: 1800, harvestQuantity: 5, sellXuPerUnit: 16, xpReward: 90 },
  seed_sugarcane: { code: 'seed_sugarcane', name: 'Mía', productCode: 'crop_sugarcane', unlockLevel: 16, seedCostXu: 100, growSeconds: 10800, harvestQuantity: 4, sellXuPerUnit: 50, xpReward: 210 },
  seed_rose: { code: 'seed_rose', name: 'Hoa Hồng', productCode: 'crop_rose', unlockLevel: 18, seedCostXu: 150, growSeconds: 14400, harvestQuantity: 3, sellXuPerUnit: 100, xpReward: 280 },
};

export const REAL_LIVESTOCK_CONFIG: Record<string, LivestockConfigItem> = {
  CHICKEN: {
    type: 'CHICKEN',
    name: 'Gà',
    unlockLevel: 7,
    animalCostXu: 50,
    kind: 'PRODUCE',
    cycleMinutes: 20,
    feedPerCycle: 1,
    xpPerCycle: 15,
    product: { code: 'prod_egg', name: 'Trứng Gà', sellXu: 15, quantity: 1 },
    feed: {
      code: 'feed_chicken',
      name: 'Cám Gà',
      bagPriceXu: 50,
      portionsPerBag: 10,
      cropRecipe: { crop_wheat: 1 },
    },
    tiers: [
      { tier: 1, capacity: 4, unlockLevel: 7, costXu: 300 },
      { tier: 2, capacity: 6, unlockLevel: 10, costXu: 800 },
      { tier: 3, capacity: 8, unlockLevel: 16, costXu: 1500 },
    ],
  },
  DUCK: {
    type: 'DUCK',
    barn: 'CHICKEN', // Sống chung chuồng gà theo ADR-032
    name: 'Vịt',
    unlockLevel: 7,
    animalCostXu: 60,
    kind: 'PRODUCE',
    cycleMinutes: 25,
    feedPerCycle: 1,
    xpPerCycle: 18,
    product: { code: 'prod_duck_egg', name: 'Trứng Vịt', sellXu: 18, quantity: 1 },
  },
  COW: {
    type: 'COW',
    name: 'Bò Sữa',
    unlockLevel: 12,
    animalCostXu: 200,
    kind: 'PRODUCE',
    cycleMinutes: 40,
    feedPerCycle: 1,
    xpPerCycle: 35,
    product: { code: 'prod_milk', name: 'Sữa Tươi', sellXu: 35, quantity: 1 },
    feed: {
      code: 'feed_cow',
      name: 'Cỏ Khô',
      bagPriceXu: 150,
      portionsPerBag: 10,
      cropRecipe: { crop_wheat: 1, crop_corn: 1 },
    },
    tiers: [
      { tier: 1, capacity: 4, unlockLevel: 12, costXu: 1500 },
      { tier: 2, capacity: 6, unlockLevel: 14, costXu: 2500 },
      { tier: 3, capacity: 8, unlockLevel: 18, costXu: 4000 },
    ],
  },
  PIG: {
    type: 'PIG',
    name: 'Heo Thịt',
    unlockLevel: 14,
    animalCostXu: 120,
    kind: 'MEAT',
    cycleMinutes: 90,
    feedPerCycle: 2,
    xpPerCycle: 70,
    meat: {
      wholeXu: 240,
      cut: { code: 'meat_pork', name: 'Thịt Ba Chỉ', sellXu: 85, quantity: 3 },
    },
    feed: {
      code: 'feed_pig',
      name: 'Cám Heo',
      bagPriceXu: 200,
      portionsPerBag: 10,
      cropRecipe: { crop_corn: 1, crop_carrot: 1 },
    },
    tiers: [
      { tier: 1, capacity: 4, unlockLevel: 14, costXu: 1200 },
      { tier: 2, capacity: 6, unlockLevel: 16, costXu: 2000 },
      { tier: 3, capacity: 8, unlockLevel: 20, costXu: 3500 },
    ],
  },
  FISH: {
    type: 'FISH',
    name: 'Cá Đồng',
    unlockLevel: 17,
    animalCostXu: 80,
    kind: 'PRODUCE',
    cycleMinutes: 60,
    feedPerCycle: 1,
    xpPerCycle: 50,
    product: { code: 'prod_fish', name: 'Cá Tươi', sellXu: 60, quantity: 1 },
    feed: {
      code: 'feed_fish',
      name: 'Thính Cá',
      bagPriceXu: 100,
      portionsPerBag: 10,
      cropRecipe: { crop_corn: 1 },
    },
    tiers: [
      { tier: 1, capacity: 4, unlockLevel: 17, costXu: 2500 },
      { tier: 2, capacity: 6, unlockLevel: 18, costXu: 4000 },
      { tier: 3, capacity: 8, unlockLevel: 20, costXu: 6500 },
    ],
  },
};

export const REAL_INVENTORY_CONFIG: InventoryDomainConfig = {
  MAX_STACK: 99,
  BASE_SLOTS: 30,
  bagUpgrades: [
    { slots: 35, unlockLevel: 8, costXu: 500 },
    { slots: 40, unlockLevel: 12, costXu: 1200 },
    { slots: 45, unlockLevel: 16, costXu: 2500 },
    { slots: 50, unlockLevel: 20, costXu: 5000 },
  ],
};

export const REAL_ENERGY_CONFIG: EnergyDomainConfig = {
  DEFAULT_MAX_ENERGY: 100,
  PLANT_SEED_COST: 2,
  CARE_PLOT_COST: 1,
  CARE_PLOT_XP: 2,
  CLEAR_WITHERED_COST: 1,
  HARVEST_COST: 2,
  NATURAL_RECOVER_MINUTES: 5,
  OVERNIGHT_HOURS: 6,
  FILL_TROUGH_COST: 1,
};

export const REAL_CARE_CONFIG: CareDomainConfig = {
  dryMultiplier: 1.5,
  pestChance: 0.15,
  weedChance: 0.2,
  minGrowSecondsForPests: 300,
  witherAfterSeconds: 86400, // Héo sau 24 giờ
  penaltyPerIssue: 1,
  fertilizers: {
    fert_basic: { code: 'fert_basic', name: 'Phân bón sinh học', unlockLevel: 2, priceXu: 15, reduction: 0.15 },
    fert_fast: { code: 'fert_fast', name: 'Phân bón tăng tốc', unlockLevel: 5, priceXu: 40, reduction: 0.3 },
    fert_premium: { code: 'fert_premium', name: 'Phân bón thượng hạng', unlockLevel: 10, priceXu: 90, reduction: 0.5 },
  },
};

export const REAL_HOME_CONFIG: HomeDomainConfig = {
  houseLevels: [
    { level: 1, unlockLevel: 1, costXu: 0, buildMinutes: 0, chestSlots: 20, unlocks: ['chest'] },
    { level: 2, unlockLevel: 10, costXu: 2500, buildMinutes: 120, chestSlots: 40, unlocks: ['home_chest_40'] },
    { level: 3, unlockLevel: 15, costXu: 8000, buildMinutes: 360, chestSlots: 60, unlocks: ['kitchen_2_stoves', 'home_chest_60'] },
  ],
};

// Dữ liệu mở rộng cho Hỗ trợ người chơi, Giftcode, Vật phẩm & Shop, Cấu hình game, Thế giới & Zone
export interface SupportTicket {
  id: string;
  playerId: string;
  playerName: string;
  playerLevel: number;
  category: 'lost_item' | 'bug' | 'account' | 'feedback';
  categoryLabel: string;
  title: string;
  content: string;
  createdAt: string;
  status: 'new' | 'investigating' | 'resolved';
  systemFacts: { time: string; text: string }[];
  reply?: string;
}

export interface GiftcodeItem {
  code: string;
  kind: 'newbie' | 'event' | 'compensation';
  kindLabel: string;
  xuReward: number;
  items: { name: string; quantity: number }[];
  usedCount: number;
  maxUses: number;
  expiresAt: string;
  status: 'active' | 'expired' | 'disabled';
}

export interface ShopOffer {
  id: string;
  name: string;
  category: string;
  priceXu: number;
  priceRuby?: number;
  requiredLevel: number;
  stock: number | 'unlimited';
  status: 'active' | 'hidden';
  note: string;
}

export interface ZoneData {
  id: string;
  name: string;
  description: string;
  ccu: number;
  maxCcu: number;
  channels: number;
  status: 'normal' | 'busy' | 'maintenance';
}

export interface SystemGameConfig {
  key: string;
  title: string;
  category: string;
  version: string;
  updatedAt: string;
  parameters: { key: string; label: string; value: string | number; unit?: string }[];
}

export const INITIAL_SUPPORT_TICKETS: SupportTicket[] = [
  {
    id: 'TK-8812',
    playerId: 'P-10231',
    playerName: 'Minh Khang',
    playerLevel: 14,
    category: 'lost_item',
    categoryLabel: 'Mất đồ / tiền',
    title: 'Bị trừ Xu khi mua Bò sữa nhưng không thấy bò trong chuồng',
    content: 'Em mua 1 con bò sữa giống giá 200 Xu lúc 02:40 sáng, tiền đã trừ nhưng chuồng bò cấp 1 vẫn báo trống không có con nào. Nhờ admin kiểm tra và hoàn Xu giúp em!',
    createdAt: '12/11/2026 02:45',
    status: 'new',
    systemFacts: [
      { time: '02:40:12', text: 'POST /v1/shop/livestock/buy → 200 OK, trừ 200 Xu' },
      { time: '02:40:13', text: 'BullMQ job add_animal_to_barn timeout (Redis connection glitch)' },
      { time: '02:40:15', text: 'Transaction DB rollback chuồng bò nhưng ví chưa kịp revert' },
    ],
  },
  {
    id: 'TK-8794',
    playerId: 'P-10482',
    playerName: 'Hải Đăng',
    playerLevel: 9,
    category: 'account',
    categoryLabel: 'Tài khoản',
    title: 'Kháng nghị lệnh mute chat 24 giờ',
    content: 'Em chỉ rao bán lúa mì trên kênh thế giới 3 lần cách nhau 5 phút, không spam mà bị hệ thống tự động mute. Mong admin xem xét gỡ mute giúp em.',
    createdAt: '12/11/2026 01:15',
    status: 'investigating',
    systemFacts: [
      { time: '01:05:00', text: 'Gửi 5 tin cùng nội dung trong 12 giây tại Quảng trường Kênh 1' },
      { time: '01:05:02', text: 'Hệ thống Auto-mod kích hoạt Mute 24h (Rate limit trigger)' },
    ],
  },
  {
    id: 'TK-8650',
    playerId: 'P-09311',
    playerName: 'Thu Trang',
    playerLevel: 18,
    category: 'bug',
    categoryLabel: 'Lỗi kỹ thuật',
    title: 'Kẹt nhân vật không di chuyển được sau khi vào Khu mua sắm',
    content: 'Mỗi lần đi qua cổng chuyển cảnh vào Khu mua sắm là nhân vật bị đứng yên, dù ping vẫn 35ms.',
    createdAt: '11/11/2026 21:30',
    status: 'resolved',
    reply: 'Hệ thống đã reset toạ độ về Đài phun nước trung tâm và vá lỗi va chạm tại cổng số 2.',
    systemFacts: [
      { time: '21:30:00', text: 'Player position kẹt tại mesh boundary (X: 142.5, Y: 88.0)' },
      { time: '21:40:00', text: 'Admin tele player về Spawn Point (Quảng trường)' },
    ],
  },
];

export const INITIAL_GIFTCODES: GiftcodeItem[] = [
  {
    code: 'TANTHU2026',
    kind: 'newbie',
    kindLabel: 'Tân thủ',
    xuReward: 500,
    items: [
      { name: 'Gói hạt giống lúa mì', quantity: 10 },
      { name: 'Bình tưới nước cơ bản', quantity: 1 },
      { name: 'Áo thun Avoria Xanh', quantity: 1 },
    ],
    usedCount: 3412,
    maxUses: 10000,
    expiresAt: '31/12/2026',
    status: 'active',
  },
  {
    code: 'AVORIAOPEN',
    kind: 'event',
    kindLabel: 'Sự kiện',
    xuReward: 1000,
    items: [
      { name: 'Phân bón tăng tốc', quantity: 5 },
      { name: 'Thức ăn gia súc cao cấp', quantity: 3 },
    ],
    usedCount: 5000,
    maxUses: 5000,
    expiresAt: '10/11/2026',
    status: 'expired',
  },
  {
    code: 'DENBU1112',
    kind: 'compensation',
    kindLabel: 'Đền bù',
    xuReward: 300,
    items: [{ name: 'Bánh mỳ hồi thể lực', quantity: 2 }],
    usedCount: 840,
    maxUses: 2000,
    expiresAt: '20/11/2026',
    status: 'active',
  },
];

export const INITIAL_SHOPS = {
  seed: {
    name: 'Cửa hàng hạt giống (Bác Năm)',
    offers: [
      { id: 'seed_wheat', name: 'Hạt giống Lúa Mì', category: 'Nông nghiệp', priceXu: 20, requiredLevel: 1, stock: 'unlimited', status: 'active', note: 'Thu hoạch sau 15 phút, tỷ lệ nảy mầm 100%' },
      { id: 'seed_corn', name: 'Hạt giống Bắp Ngô', category: 'Nông nghiệp', priceXu: 50, requiredLevel: 5, stock: 'unlimited', status: 'active', note: 'Thu hoạch sau 45 phút, cần tưới nước 2 lần' },
      { id: 'seed_tomato', name: 'Hạt giống Cà Chua', category: 'Nông nghiệp', priceXu: 120, requiredLevel: 10, stock: 'unlimited', status: 'active', note: 'Cây nhiều lứa, thu hoạch 3 đợt' },
      { id: 'seed_strawberry', name: 'Hạt giống Dâu Tây', category: 'Đặc sản', priceXu: 350, requiredLevel: 15, stock: 'unlimited', status: 'active', note: 'Cần phân bón hữu cơ, giá trị cao' },
    ] as ShopOffer[],
  },
  feed: {
    name: 'Vật tư & Thức ăn gia súc',
    offers: [
      { id: 'feed_chicken', name: 'Cám gà dinh dưỡng', category: 'Chăn nuôi', priceXu: 30, requiredLevel: 3, stock: 'unlimited', status: 'active', note: 'Dùng cho chuồng gà, 1 phần / chu kỳ 30p' },
      { id: 'feed_hay', name: 'Cỏ khô hảo hạng', category: 'Chăn nuôi', priceXu: 80, requiredLevel: 7, stock: 'unlimited', status: 'active', note: 'Thức ăn chuẩn cho bò sữa và cừu' },
      { id: 'vaccine_chicken', name: 'Vắc-xin phòng cúm gà', category: 'Thú y', priceXu: 250, requiredLevel: 8, stock: 'unlimited', status: 'active', note: 'Tránh dịch bệnh trong 7 ngày' },
    ] as ShopOffer[],
  },
  general: {
    name: 'Tiệm tạp hóa trung tâm',
    offers: [
      { id: 'bread_energy', name: 'Bánh mỳ lúa mạch', category: 'Hồi phục', priceXu: 100, requiredLevel: 1, stock: 'unlimited', status: 'active', note: 'Hồi 30 điểm Thể Lực ngay lập tức' },
      { id: 'milk_coffee', name: 'Cà phê sữa tươi', category: 'Hồi phục', priceXu: 180, requiredLevel: 5, stock: 'unlimited', status: 'active', note: 'Hồi 50 Thể Lực + Tăng 10% tốc độ di chuyển trong 15p' },
      { id: 'backpack_up', name: 'Túi vải mở rộng (+5 ô)', category: 'Tiện ích', priceXu: 1500, requiredLevel: 10, stock: 'unlimited', status: 'active', note: 'Tối đa nâng cấp 3 lần' },
    ] as ShopOffer[],
  },
  fashion: {
    name: 'Shop thời trang phong cách',
    offers: [
      { id: 'hat_straw', name: 'Nón lá truyền thống', category: 'Trang phục', priceXu: 600, priceRuby: 20, requiredLevel: 2, stock: 'unlimited', status: 'active', note: 'Giảm 5% tiêu hao thể lực khi cuốc đất' },
      { id: 'overalls_farmer', name: 'Quần yếm nông dân xanh', category: 'Trang phục', priceXu: 1200, priceRuby: 50, requiredLevel: 5, stock: 'unlimited', status: 'active', note: 'Trang phục thịnh hành vùng đồng quê' },
    ] as ShopOffer[],
  },
};

export const INITIAL_ZONES: ZoneData[] = [
  {
    id: 'plaza',
    name: 'Quảng trường trung tâm',
    description: 'Khu vực tụ họp chính, đài phun nước, bảng tin tức & cổng giao thương',
    ccu: 142,
    maxCcu: 200,
    channels: 2,
    status: 'normal',
  },
  {
    id: 'shopping',
    name: 'Khu phố mua sắm',
    description: 'Tập trung các NPC Shop thời trang, Tiệm tiện lợi, Ngân hàng Avoria',
    ccu: 88,
    maxCcu: 200,
    channels: 1,
    status: 'normal',
  },
  {
    id: 'park',
    name: 'Công viên Avoria',
    description: 'Khu vực cắm trại, hồ câu cá thư giãn & vườn ươm sinh thái',
    ccu: 45,
    maxCcu: 150,
    channels: 1,
    status: 'normal',
  },
  {
    id: 'harbor',
    name: 'Bến cảng giao thương',
    description: 'Thuyền buôn cập bến trao đổi nguyên liệu hiếm liên server',
    ccu: 28,
    maxCcu: 150,
    channels: 1,
    status: 'normal',
  },
];

export const INITIAL_SYSTEM_CONFIGS: SystemGameConfig[] = [
  {
    key: 'EXP_LEVEL_CURVE',
    title: 'Đường cong XP & Thăng cấp',
    category: 'Tiến trình người chơi',
    version: 'v4.2',
    updatedAt: '05/11/2026',
    parameters: [
      { key: 'base_xp', label: 'XP cấp 1 → 2', value: 100, unit: 'XP' },
      { key: 'exponent_low', label: 'Hệ số tăng trưởng (Lv 1–10)', value: 1.5 },
      { key: 'exponent_mid', label: 'Hệ số tăng trưởng (Lv 11–30)', value: 1.85 },
      { key: 'max_level', label: 'Cấp độ trần MVP', value: 50, unit: 'Level' },
    ],
  },
  {
    key: 'STAMINA_RULES',
    title: 'Quy tắc Thể lực & Giới hạn hằng ngày',
    category: 'Cân bằng sinh thái',
    version: 'v2.1',
    updatedAt: '01/11/2026',
    parameters: [
      { key: 'max_stamina', label: 'Thể lực tối đa ban đầu', value: 100, unit: 'Điểm' },
      { key: 'stamina_per_level', label: 'Thể lực cộng thêm mỗi cấp', value: 5, unit: 'Điểm' },
      { key: 'recovery_rate', label: 'Tốc độ hồi phục tự nhiên', value: 1, unit: 'Điểm / 3 phút' },
      { key: 'daily_meal_limit', label: 'Giới hạn ăn uống tăng lực trong ngày', value: 3, unit: 'Lần / ngày' },
    ],
  },
  {
    key: 'DROP_RATES',
    title: 'Tỷ lệ rơi vật phẩm & Thu hoạch bội thu',
    category: 'Kinh tế & Nông nghiệp',
    version: 'v1.8',
    updatedAt: '08/11/2026',
    parameters: [
      { key: 'bumper_harvest_rate', label: 'Tỷ lệ x2 sản lượng thu hoạch', value: 8.5, unit: '%' },
      { key: 'rare_seed_drop_rate', label: 'Tỷ lệ rơi hạt giống hiếm khi cuốc đất', value: 3.0, unit: '%' },
      { key: 'golden_egg_chance', label: 'Tỷ lệ gà đẻ trứng vàng', value: 1.2, unit: '%' },
    ],
  },
];
