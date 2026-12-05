import type { LucideIcon } from "lucide-react";
import {
  Apple,
  Backpack,
  Beef,
  Bike,
  Building2,
  CalendarClock,
  Car,
  CloudSun,
  ClipboardList,
  Droplets,
  Gamepad2,
  Gift,
  Heart,
  Home,
  Mail,
  MessageCircle,
  PawPrint,
  ScrollText,
  ShieldAlert,
  ShoppingCart,
  Store,
  TreePine,
  User,
  Users,
  UtensilsCrossed,
  Wheat,
  Zap,
} from "lucide-react";
import type { ConfigDomain } from "../lib/admin-mock-data";

export type DomainGroupId = "farm" | "economy" | "world" | "ops";

export interface DomainMeta {
  id: ConfigDomain;
  label: string;
  desc: string;
  group: DomainGroupId;
  icon: LucideIcon;
}

export const DOMAIN_GROUPS: { id: DomainGroupId; label: string }[] = [
  { id: "farm", label: "Nông trại & Chế biến" },
  { id: "economy", label: "Kinh tế & Mua bán" },
  { id: "world", label: "Xã hội & Thế giới" },
  { id: "ops", label: "Nhiệm vụ & Vận hành" },
];

export const CONFIG_DOMAINS_META: DomainMeta[] = [
  // Nông trại & Chế biến
  {
    id: "crops",
    label: "Cây trồng",
    desc: "Hạt giống, thời gian chín, sản lượng và giá bán nông sản",
    group: "farm",
    icon: Wheat,
  },
  {
    id: "livestock",
    label: "Chăn nuôi",
    desc: "Gà, Vịt, Bò Sữa, Heo, Cá Đồng, bậc chuồng & thức ăn",
    group: "farm",
    icon: Beef,
  },
  {
    id: "trees",
    label: "Cây ăn quả",
    desc: "Cây lâu năm, thời gian trưởng thành, sản lượng và trộm hái",
    group: "farm",
    icon: TreePine,
  },
  {
    id: "care",
    label: "Chăm sóc & Phân bón",
    desc: "Tỉ lệ sâu bệnh, cỏ dại, héo, khai hoang ô & 3 loại phân bón",
    group: "farm",
    icon: Droplets,
  },
  {
    id: "cooking",
    label: "Bếp nấu",
    desc: "Số lò bếp, công thức nấu ăn, nguyên liệu & hồi thể lực",
    group: "farm",
    icon: UtensilsCrossed,
  },
  {
    id: "food",
    label: "Ăn uống",
    desc: "Trần hồi thể lực hằng ngày và điểm no của nông sản thô",
    group: "farm",
    icon: Apple,
  },
  {
    id: "energy",
    label: "Thể lực & Nhu cầu",
    desc: "Thể lực tối đa, hồi phục, no bụng, tâm trạng & sạch sẽ",
    group: "farm",
    icon: Zap,
  },

  // Kinh tế & Mua bán
  {
    id: "shop",
    label: "Cửa hàng & Bữa ăn",
    desc: "3 bữa ăn hằng ngày và suất bán vật phẩm Xu / Kim cương",
    group: "economy",
    icon: ShoppingCart,
  },
  {
    id: "market",
    label: "Chợ Trời",
    desc: "Số sạp, biên độ giá sàn/trần, thuế bán và sạp NPC",
    group: "economy",
    icon: Store,
  },
  {
    id: "orders",
    label: "Bảng đơn hàng",
    desc: "Số đơn mỗi ngày, hệ số thưởng Xu/XP thường và đơn VIP",
    group: "economy",
    icon: ClipboardList,
  },
  {
    id: "inventory",
    label: "Túi đồ",
    desc: "Sức chứa mỗi ô, số ô gốc và các bậc mở rộng túi",
    group: "economy",
    icon: Backpack,
  },
  {
    id: "home",
    label: "Nâng cấp nhà",
    desc: "Bậc nhà chính, chi phí xây, rương chứa đồ và tiện ích mở",
    group: "economy",
    icon: Home,
  },
  {
    id: "vehicles",
    label: "Xe cộ",
    desc: "Giá Xu/Kim cương, cấp mở, tốc độ, quãng đường và thời gian sạc",
    group: "economy",
    icon: Car,
  },

  // Xã hội & Thế giới
  {
    id: "characters",
    label: "Nhân vật & Tiệm May",
    desc: "Nhân vật chọn sẵn, trang phục, giá mở khóa và luật đổi",
    group: "world",
    icon: User,
  },
  {
    id: "pets",
    label: "Thú cưng",
    desc: "4 loài thú cưng, mốc thân, quà ngày, thức ăn & hiệu ứng no",
    group: "world",
    icon: PawPrint,
  },
  {
    id: "marriage",
    label: "Kết hôn & Farm chung",
    desc: "Điều kiện cưới, nhẫn, chăm vườn đôi và nhiệm vụ hằng ngày",
    group: "world",
    icon: Heart,
  },
  {
    id: "guild",
    label: "Hợp Tác Xã",
    desc: "5 cấp HTX, quỹ, 3 giống thần thoại & phần thưởng BXH",
    group: "world",
    icon: Building2,
  },
  {
    id: "social",
    label: "Bạn bè & Tương tác",
    desc: "Giới hạn bạn bè, lượt giúp vườn, thả tim & tặng quà",
    group: "world",
    icon: Users,
  },
  {
    id: "steal",
    label: "Vặt trộm & Chó canh",
    desc: "Tỉ lệ hái trộm, tiền phạt và các bậc chó canh giữ vườn",
    group: "world",
    icon: ShieldAlert,
  },
  {
    id: "weather",
    label: "Thời tiết & Mùa vụ",
    desc: "Chu kỳ 4 mùa, khung đổi thời tiết, tỉ lệ mưa & nắng gắt",
    group: "world",
    icon: CloudSun,
  },
  {
    id: "shipper",
    label: "Nghề Shipper",
    desc: "Cước giảm theo đơn, phí đăng ký/nâng hạng, tiền boa & VIP",
    group: "world",
    icon: Bike,
  },

  // Nhiệm vụ & Vận hành
  {
    id: "quest",
    label: "Nhiệm vụ",
    desc: "Tân thủ, nhiệm vụ ngày/tuần, cốt truyện & thưởng chuyên cần",
    group: "ops",
    icon: ScrollText,
  },
  {
    id: "retention",
    label: "Điểm danh & Hồi hương",
    desc: "Quà 7 ngày, quà người chơi trở lại, danh hiệu & sổ sưu tập",
    group: "ops",
    icon: Gift,
  },
  {
    id: "minigame",
    label: "Khu Trò Chơi",
    desc: "Board game, Đuổi Chuột Đồng, phiếu giải trí & luật bàn chơi",
    group: "ops",
    icon: Gamepad2,
  },
  {
    id: "events",
    label: "Sự kiện",
    desc: "Định nghĩa sự kiện mùa, nhiệm vụ sự kiện, quầy đổi & mốc chung",
    group: "ops",
    icon: CalendarClock,
  },
  {
    id: "mail",
    label: "Hộp thư",
    desc: "Thời hạn lưu thư hệ thống và thư Ban quản trị gửi người chơi",
    group: "ops",
    icon: Mail,
  },
  {
    id: "chat",
    label: "Chat & Kiểm duyệt",
    desc: "Tần suất gửi tin, tự động cấm chat & thời gian lưu log",
    group: "ops",
    icon: MessageCircle,
  },
];

export const CONFIG_DOMAIN_MAP: Record<ConfigDomain, DomainMeta> =
  Object.fromEntries(CONFIG_DOMAINS_META.map((m) => [m.id, m])) as Record<
    ConfigDomain,
    DomainMeta
  >;

export const FIELD_LABELS: Record<string, string> = {
  // Chung
  code: "Mã",
  id: "Mã định danh",
  name: "Tên hiển thị",
  title: "Danh hiệu / Tiêu đề",
  titleCode: "Mã danh hiệu",
  titleName: "Tên danh hiệu",
  type: "Phân loại",
  kind: "Kiểu",
  level: "Cấp",
  tier: "Bậc",
  unlockLevel: "Cấp mở khóa",
  minLevel: "Cấp tối thiểu",
  minimumLevel: "Cấp tối thiểu",
  enabled: "Đang bật",
  isActive: "Đang mở bán",
  isTradeable: "Có thể giao dịch",
  tradeable: "Giao dịch được",
  stealable: "Có thể bị trộm",
  price: "Giá",
  priceXu: "Giá (Xu)",
  priceGems: "Giá (Kim cương)",
  costXu: "Chi phí (Xu)",
  sellXu: "Giá bán (Xu)",
  sellXuPerUnit: "Giá bán / đv (Xu)",
  xu: "Xu",
  xp: "XP",
  xpReward: "XP thưởng",
  quantity: "Số lượng",
  qty: "Số lượng",
  energy: "Thể lực",
  gold: "Xu trong ví",
  status: "Trạng thái",
  reason: "Lý do",
  mailId: "Mã thư",

  // Thời tiết & Mùa
  epoch: "Mốc bắt đầu chu kỳ (UTC+7)",
  season: "Mùa vụ",
  seasonDays: "Số ngày mỗi mùa",
  windowHours: "Khung đổi thời tiết (giờ)",
  weights: "Tỉ lệ các loại thời tiết (%)",
  heatwave: "Hiệu ứng nắng gắt",
  SUNNY: "Nắng đẹp (%)",
  CLOUDY: "Mây dịu (%)",
  RAINY: "Trời mưa (%)",
  HEATWAVE: "Nắng gắt (%)",
  dryAfterFraction: "Mốc tiến độ bắt đầu khô (0–1)",
  dryMultiplier: "Hệ số làm chậm khi khô",

  // Shipper
  vipReputation: "Uy tín mở đơn VIP",
  dailyLimit: "Giới hạn đơn/ngày (cũ)",
  fareTiers: "Bảng hệ số cước theo số đơn trong ngày",
  fromOrder: "Từ đơn thứ",
  pct: "Hệ số cước (0–1)",
  registrationFeeXu: "Phí đăng ký nghề (Xu)",
  rankUpFeeXu: "Phí nâng hạng hồ sơ",
  advancedUnlockLevel: "Cấp mở hạng Máy và Ô tô",
  bikeOrders: "Đơn Shipper hạng Đạp",
  maxFeeXu: "Cước giao hàng tối đa (Xu)",
  MOTO: "Hạng Xe máy / A1 (Xu)",
  CAR: "Hạng Ô tô / B (Xu)",
  boardRefreshSeconds: "Chu kỳ làm mới bảng đơn (giây)",
  cancelCooldownSeconds: "Chờ phạt khi hủy đơn (giây)",
  offerLeaseSeconds: "Thời hạn lời mời (giây)",
  skipBackoffSeconds: "Chờ sau khi bỏ qua lời mời (giây)",
  arrivalRadiusM: "Bán kính xác nhận dừng (m)",
  arrivalMaxSpeed: "Tốc độ tối đa khi xác nhận dừng (m/s)",
  arrivalHoldSeconds: "Thời gian giữ tốc độ dừng (giây)",
  arrivalSampleMs: "Khoảng lấy mẫu vị trí (ms)",
  arrivalBufferSize: "Số mẫu hành trình giữ tối đa",
  timeMultiplier: "Hệ số dư thời gian giao",
  tipPct: "Tỉ lệ tiền boa (0–1)",
  tipBefore: "Ngưỡng giao nhanh nhận boa (0–1)",
  goodsQuantity: "Số lượng hàng mỗi đơn",
  normal: "Thưởng đơn thường",
  vip: "Thưởng & hệ số đơn VIP",
  multiplier: "Hệ số nhân cước",
  firstTrip: "Thưởng chuyến đầu tiên",
  reputation: "Điểm uy tín",
  rules: "Quy tắc theo loại đơn",
  AGRI: "Đơn Nông sản",
  FOOD: "Đơn Đồ ăn",
  PASSENGER: "Đơn Chở khách",
  minSeconds: "Thời gian tối thiểu (giây)",
  xuPerMeter: "Đơn giá mỗi mét (Xu/m)",
  baseXu: "Phí mở cửa (Xu)",
  pickupPois: "Danh sách POI đón hàng (trống = tất cả)",
  minVehicleTier: "Loại xe tối thiểu",
  routeMeters: "Giới hạn chiều dài tuyến (m)",
  min: "Tối thiểu",
  max: "Tối đa",
  maintenanceNoPenalty: "Miễn phạt hủy đơn khi bảo trì",
  routes: "Tuyến cố định (cũ)",

  // Kết hôn
  minIntimacy: "Độ thân thiết tối thiểu",
  intimacyDailyCap: "Trần thân thiết / ngày",
  intimacy: "Điểm thân thiết theo tương tác",
  VISIT: "Ghé thăm nhà",
  HELP: "Giúp đỡ nông trại",
  HEART: "Thả tim",
  GIFT: "Tặng quà",
  proposalExpireHours: "Thời hạn lời cầu hôn (giờ)",
  sharedChestSlots: "Số ô Rương Tân Hôn",
  coupleCareEnergy: "Thể lực chăm vườn bạn đời",
  coupleXpBonusPct: "Thưởng XP Hạnh Phúc Đôi (%)",
  heartRangeM: "Phạm vi hiệu ứng tim (m)",
  rings: "Danh mục nhẫn cưới",
  ring_silver: "Nhẫn Bạc",
  ring_gold: "Nhẫn Vàng",
  ring_diamond: "Nhẫn Kim Cương",
  dailyQuest: "Nhiệm vụ đôi hằng ngày",
  target: "Mục tiêu",
  rewardXu: "Thưởng Xu",
  rewardXp: "Thưởng XP",
  rewardTickets: "Thưởng Phiếu",
  baseXp: "XP cơ bản",

  // Hợp tác xã
  createCostXu: "Phí lập Hợp Tác Xã (Xu)",
  leaveCooldownHours: "Thời gian chờ khi rời HTX (giờ)",
  donationLimitXu: "Trần góp quỹ / ngày (Xu)",
  donationXuPerPoint: "Số Xu / 1 điểm cống hiến",
  careLimit: "Lượt chăm vườn HTX / ngày",
  careContributionPoints: "Điểm cống hiến mỗi lượt chăm",
  careScore: "Điểm BXH mỗi lượt chăm",
  fundHarvestPercent: "Tỉ lệ Xu thu hoạch vào quỹ (%)",
  levels: "Các cấp Hợp Tác Xã",
  upgradeCostXu: "Phí nâng cấp (Xu)",
  memberLimit: "Thành viên tối đa",
  plots: "Số ô đất HTX",
  marketDiscountBps: "Giảm phí Chợ Trời (bps, 100 = 1%)",
  farmXpBonusBps: "Thưởng XP nông trại (bps, 100 = 1%)",
  growthSeconds: "Thời gian sinh trưởng (giây)",
  harvestXu: "Xu thu hoạch",
  score: "Điểm BXH Phú Nông",
  myth_diamond_rice: "Lúa Thần Kim Cương",
  myth_immortal_peach: "Đào Tiên Cổ Thụ",
  myth_jade_lotus: "Sen Ngọc Hoàng",
  rewards: "Phần thưởng BXH",
  weekly: "Thưởng tuần",
  monthly: "Thưởng tháng",
  fundXu: "Thưởng quỹ HTX (Xu)",
  badge: "Huy hiệu",

  // Thú cưng
  maxPetsPerPlayer: "Số thú cưng tối đa / người",
  foodHours: "Số giờ no mỗi lần cho ăn",
  maxFedDays: "Số ngày no cộng dồn tối đa",
  affectionPerPet: "Điểm thân mỗi lần vuốt ve",
  petCooldownMinutes: "Chờ giữa 2 lần vuốt ve (phút)",
  petsPerDay: "Số lần vuốt ve cộng điểm / ngày",
  moodPerPet: "Tâm trạng cộng thêm khi vuốt ve",
  bondLevels: "Mốc điểm thân 5 bậc",
  buffMinBond: "Bậc thân tối thiểu mở buff",
  giftMinBond: "Bậc thân tối thiểu nhận quà ngày",
  feedItemAffection: "Điểm thân khi cho ăn món nhà làm",
  feedAffectionPerDay: "Lượt cho ăn tăng thân / ngày",
  growthStageBonds: "Bậc thân các giai đoạn lớn",
  giftBonusBond: "Bậc thân nhân đôi quà ngày",
  giftBonusMultiplier: "Hệ số nhân quà ngày",
  bestieBond: "Bậc thân đạt danh hiệu Bạn thân",
  renameTicket: "Vé đổi tên thú cưng",
  species: "Danh sách loài thú cưng",
  shiba: "Chó Cỏ / Shiba",
  tabby_cat: "Mèo Mướp",
  corgi: "Corgi",
  white_rabbit: "Thỏ Trắng",
  defaultName: "Tên mặc định",
  foodPriceXu: "Giá thức ăn chuẩn (Xu)",
  canGuard: "Có thể giữ vườn chống trộm",
  energyRegenBonus: "Thưởng hồi thể lực (0–1)",
  walkSpeedBonus: "Thưởng tốc độ đi bộ (0–1)",
  pestReduction: "Giảm tỉ lệ sâu/cỏ (0–1)",
  foods: "Món nhà làm ưa thích",
  gifts: "Quà tặng hằng ngày",
  growthScale: "Tỉ lệ kích thước (Non / Nhỡ / Lớn)",

  // Cây trồng, Chăn nuôi, Cây ăn quả, Chăm sóc, Túi, Nhà, Thể lực
  productCode: "Mã nông sản",
  productName: "Tên nông sản",
  seedCostXu: "Giá hạt giống (Xu)",
  growSeconds: "Thời gian chín (giây)",
  harvestQuantity: "Sản lượng thu hoạch",
  dryMultiplier_care: "Hệ số chậm khi khô",
  minGrowSecondsForDry: "Thời gian tối thiểu để khô (giây)",
  pestChance: "Xác suất sâu bệnh (0–1)",
  weedChance: "Xác suất cỏ dại (0–1)",
  minGrowSecondsForPests: "Thời gian tối thiểu phát sinh sâu/cỏ (giây)",
  witherAfterSeconds: "Thời gian héo sau khi chín (giây)",
  penaltyPerIssue: "Trừ sản lượng mỗi vấn đề",
  batchUnlockLevel: "Cấp mở chăm sóc hàng loạt",
  plotExpand: "Khai hoang ô đất",
  xuPerIndex: "Hệ số giá theo số thứ tự ô (Xu)",
  fertilizers: "Danh mục phân bón",
  reduction: "Tỉ lệ rút ngắn thời gian (0–1)",
  MAX_STACK: "Tối đa mỗi ô túi",
  BASE_SLOTS: "Số ô túi ban đầu",
  bagUpgrades: "Các bậc nâng cấp túi đồ",
  slots: "Số ô túi",
  houseLevels: "Các bậc nâng cấp nhà",
  buildMinutes: "Thời gian xây (phút)",
  chestSlots: "Số ô rương nhà",
  unlocks: "Tiện ích mở khóa",
  DEFAULT_MAX_ENERGY: "Thể lực tối đa gốc",
  PLANT_SEED_COST: "Tiêu hao khi gieo hạt",
  CARE_PLOT_COST: "Tiêu hao khi chăm cây",
  CARE_PLOT_XP: "XP khi chăm cây",
  CLEAR_WITHERED_COST: "Tiêu hao dọn cây héo",
  HARVEST_COST: "Tiêu hao khi thu hoạch",
  NATURAL_RECOVER_MINUTES: "Phút hồi 1 thể lực tự nhiên",
  OVERNIGHT_HOURS: "Số giờ qua đêm hồi đầy",
  FILL_TROUGH_COST: "Tiêu hao đổ máng ăn",
  needs: "Hệ thống nhu cầu (No / Vui / Sạch)",
  floor: "Mức sàn",
  hunger: "Độ no bụng",
  mood: "Tâm trạng",
  clean: "Độ sạch sẽ",
  perEnergy: "Hao theo mỗi điểm thể lực",
  hungryBelow: "Ngưỡng báo đói",
  slowRecoverFactor: "Hệ số hồi thể lực chậm khi đói",
  perFoodPoint: "Điểm no mỗi đơn vị thức ăn",
  dailyDropCap: "Giảm tâm trạng tối đa / ngày",
  happyFrom: "Ngưỡng vui vẻ",
  sadBelow: "Ngưỡng buồn",
  xpBonusPct: "Thưởng % XP khi vui",
  sources: "Nguồn tăng tâm trạng",
  gain: "Điểm tăng",
  perDay: "Số lần tối đa / ngày",
  dirtyBelow: "Ngưỡng báo bẩn",
  dirtyMoodFactor: "Hệ số tụt tâm trạng khi bẩn",
  salonPriceXu: "Giá tắm gội ở tiệm (Xu)",

  // Shop, Bếp, Ăn uống, Đơn hàng, Chợ Trời
  meals: "Bữa ăn cửa hàng",
  mealsDailyLimit: "Số bữa tối đa / ngày",
  offers: "Suất bán đặc biệt",
  itemCode: "Mã vật phẩm",
  itemType: "Loại vật phẩm",
  currency: "Loại tiền tệ",
  startsAt: "Bắt đầu mở bán",
  endsAt: "Kết thúc mở bán",
  perPlayerLimit: "Giới hạn mỗi người",
  stovesByHouseTier: "Số lò nấu theo cấp nhà",
  recipes: "Công thức món ăn",
  ingredients: "Nguyên liệu",
  codes: "Mã nguyên liệu thay thế",
  cookSeconds: "Thời gian nấu (giây)",
  dailyCap: "Giới hạn điểm no/năng lượng ngày",
  digestSecondsPerPoint: "Giây tiêu hóa mỗi điểm",
  raw: "Điểm ăn sống theo mã nông sản",
  xuMultiplier: "Hệ số thưởng Xu",
  xpBase: "XP cơ bản",
  xpPerLevel: "XP cộng thêm mỗi cấp",
  rerollsPerDay: "Số lượt đổi đơn / ngày",
  qtyBase: "Số lượng cơ bản",
  qtyLevelDivisor: "Chia cấp tăng số lượng",
  qtyMax: "Số lượng tối đa / món",
  twoItemsLevel: "Cấp mở đơn 2 món",
  stalls: "Số sạp theo cấp",
  count: "Số sạp",
  maxQuantity: "Số lượng tối đa / lần treo",
  listingHours: "Thời gian treo bán (giờ)",
  floorRatio: "Hệ số giá sàn (× giá NPC)",
  ceilRatio: "Hệ số giá trần (× giá NPC)",
  feeRatio: "Thuế giao dịch (0–1)",
  buysPerDay: "Lượt mua Chợ Trời / ngày",
  flagCeilTradesPerPair: "Ngưỡng cảnh báo mua giá trần",
  itemTypes: "Loại hàng được bán",
  npc: "Quầy hàng NPC Chợ Trời",
  itemsPerDay: "Số món NPC bán / ngày",
  priceRatio: "Tỉ lệ giá bán NPC",
  perPlayerPerItem: "Giới hạn mua mỗi người / món",

  // Cây ăn quả, Trộm, Hộp thư, Bạn bè, Chat, Quest, Điểm danh, Minigame, Sự kiện
  harvestEnergy: "Thể lực mỗi lần thu hái",
  trees: "Danh sách cây ăn quả",
  source: "Nguồn sở hữu",
  saplingXu: "Giá cây giống (Xu)",
  matureSeconds: "Thời gian trưởng thành (giây)",
  yield: "Sản lượng mỗi lần thu",
  ratio: "Tỉ lệ sản lượng bị trộm (0–1)",
  minYieldExclusive: "Sản lượng tối thiểu không bị trộm",
  energyCost: "Tiêu hao thể lực",
  perFarmPerDay: "Lượt tối đa trên 1 vườn / ngày",
  maxLossPerFarmPerDay: "Thiệt hại tối đa 1 vườn / ngày",
  caughtLockPerDay: "Số lần bị bắt khóa trộm trong ngày",
  fineBase: "Tiền phạt cơ bản (Xu)",
  finePerLevel: "Tiền phạt cộng thêm theo cấp (Xu)",
  fineMax: "Tiền phạt tối đa (Xu)",
  fineToOwnerRatio: "Tỉ lệ tiền phạt trả chủ vườn (0–1)",
  ownerXpPerCatch: "XP chủ vườn khi bắt trộm",
  ownerXpCatchesPerDay: "Số lần bắt nhận XP / ngày",
  dog: "Chó canh vườn",
  tiers: "Các bậc nâng cấp",
  upgradeXu: "Chi phí nâng cấp (Xu)",
  catchChance: "Xác suất bắt trộm (0–1)",
  expireDays: "Số ngày giữ thư hệ thống",
  adminExpireDays: "Số ngày giữ thư Ban quản trị",
  maxFriends: "Số bạn bè tối đa",
  helpXp: "XP mỗi lần giúp vườn",
  helpsPerDay: "Lượt giúp vườn / ngày",
  helpsPerFarmPerDay: "Lượt giúp 1 nhà / ngày",
  heartsPerDay: "Lượt thả tim / ngày",
  giftSendPerDay: "Lượt gửi quà / ngày",
  giftReceivePerDay: "Lượt nhận quà / ngày",
  giftMaxQuantity: "Số lượng tối đa mỗi lần tặng",
  maxLength: "Độ dài tin tối đa (ký tự)",
  minIntervalMs: "Khoảng cách tối thiểu giữa 2 tin (ms)",
  windowMs: "Cửa sổ đếm chống spam (ms)",
  maxPerWindow: "Số tin tối đa mỗi cửa sổ",
  emoteCooldownMs: "Chờ dùng biểu cảm (ms)",
  autoMuteReportThreshold: "Số báo cáo tự động cấm chat",
  autoMuteWindowMinutes: "Cửa sổ gom báo cáo (phút)",
  autoMuteDurationMinutes: "Thời gian tự cấm chat (phút)",
  logRetentionDays: "Số ngày lưu log chat",
  reportRetentionDays: "Số ngày lưu báo cáo",
  tutorial: "Nhiệm vụ tân thủ",
  dailyPool: "Kho nhiệm vụ hằng ngày",
  dailyPerDay: "Số nhiệm vụ giao mỗi ngày",
  dailyQuestBaseXu: "Xu mỗi nhiệm vụ ngày (gốc) — thưởng = gốc + mỗi cấp × cấp",
  dailyQuestPerLevelXu: "Xu mỗi nhiệm vụ ngày cộng thêm mỗi cấp",
  dailyBonusBaseXu: "Xu thưởng hoàn thành đủ ngày (gốc)",
  dailyBonusPerLevelXu: "Xu thưởng đủ ngày cộng thêm mỗi cấp",
  dailyRerollsPerDay: "Lượt đổi nhiệm vụ ngày",
  plotMilestoneXuPerPlot: "Thưởng Xu mỗi ô đất mở rộng",
  story: "Chuỗi nhiệm vụ cốt truyện",
  weeklyPool: "Kho nhiệm vụ tuần",
  weeklyPerWeek: "Số nhiệm vụ giao mỗi tuần",
  weeklyRewards: "Quà rương & chuyên cần tuần",
  event: "Sự kiện kích hoạt",
  alsoEvents: "Sự kiện tính kèm",
  filter: "Bộ lọc chi tiết",
  group: "Nhóm nhiệm vụ",
  objectives: "Mục tiêu thực hiện",
  deliver: "Vật phẩm cần giao",
  distinct: "Đếm món khác nhau",
  chest: "Quà rương tuần",
  attendance: "Mốc điểm chuyên cần",
  points: "Điểm yêu cầu",
  items: "Vật phẩm thưởng",
  restTicket: "Vé nghỉ bù",
  loginRewards: "Quà điểm danh 7 ngày",
  comeback: "Quà người chơi quay lại",
  shortMinDays: "Nghỉ tối thiểu (đợt ngắn, ngày)",
  longMinDays: "Nghỉ tối thiểu (đợt dài, ngày)",
  cooldownDays: "Thời gian chờ nhận lại (ngày)",
  short: "Gói quà đợt ngắn",
  long: "Gói quà đợt dài",
  letter: "Nội dung thư chào mừng",
  bestSeeds: "Số hạt giống cao nhất",
  titles: "Danh sách danh hiệu",
  collectionMilestones: "Mốc sổ sưu tập",
  page: "Trang sưu tập",
  economy: "Kinh tế & Phiếu Giải Trí",
  venues: "Địa điểm chơi",
  mole: "Trò Đuổi Chuột Đồng",
  games: "Danh mục trò chơi bàn",
  durationMs: "Thời lượng ván (ms)",
  gridSize: "Kích thước lưới",
  spawnEveryMs: "Tần suất xuất hiện (ms)",
  lastSpawnMs: "Thời điểm xuất hiện cuối (ms)",
  visibleMs: "Thời gian hiện (ms)",
  moleChance: "Xác suất hiện chuột (0–1)",
  molePoints: "Điểm trúng chuột",
  chickPenalty: "Điểm trừ trúng gà con",
  minScore: "Điểm tối thiểu",
  tickets: "Phiếu thưởng",
  turnSec: "Thời gian mỗi lượt (giây)",
  players: "Số người chơi [tối thiểu, tối đa]",
  suggestedDays: "Số ngày gợi ý",
  claimDays: "Số ngày đổi quà sau sự kiện",
  quests: "Nhiệm vụ sự kiện",
  communityGoal: "Mục tiêu cộng đồng",
  metricCode: "Mã chỉ số đóng góp",
  maxPerDay: "Giới hạn đóng góp / ngày",
  minContribution: "Đóng góp tối thiểu",
  milestones: "Các mốc thưởng",
  reward: "Phần thưởng",
  period: "Chu kỳ",
  metric: "Chỉ số đếm",
  detail: "Chi tiết đối tượng",
  convertRateXu: "Tỉ giá quy đổi dư (Xu)",
  convertCapXu: "Giới hạn Xu quy đổi tối đa",
};

export interface FieldSection {
  label: string;
  desc?: string;
  keys: string[];
}

// Chia trường cấp gốc thành khối theo việc Admin hay sửa; key không thuộc khối nào rơi vào "Khác"
export const FIELD_SECTIONS: Partial<Record<ConfigDomain, FieldSection[]>> = {
  quest: [
    {
      label: "① Thưởng nhiệm vụ ngày",
      desc: "Áp dụng từ 00:00 hôm sau. Xu mỗi nhiệm vụ = gốc + mỗi cấp × cấp người chơi.",
      keys: ["dailyPerDay", "dailyQuestBaseXu", "dailyQuestPerLevelXu", "dailyBonusBaseXu", "dailyBonusPerLevelXu", "dailyRerollsPerDay"],
    },
    { label: "② Kho nhiệm vụ ngày", desc: "Áp dụng từ 00:00 hôm sau.", keys: ["dailyPool"] },
    { label: "③ Nhiệm vụ tân thủ & mở đất", desc: "Áp dụng ngay khi Publish.", keys: ["tutorial", "plotMilestoneXuPerPlot"] },
    { label: "④ Cốt truyện", desc: "Áp dụng ngay khi Publish. Cấp yêu cầu không được giảm theo chuỗi.", keys: ["story"] },
    { label: "⑤ Nhiệm vụ tuần & Chuyên Cần", desc: "Áp dụng từ 00:00 hôm sau.", keys: ["weeklyPerWeek", "weeklyPool", "weeklyRewards"] },
  ],
  shipper: [
    { label: "① Mở nghề, phí đăng ký & hạng bằng", keys: ["unlockLevel", "advancedUnlockLevel", "registrationFeeXu", "rankUpFeeXu", "vipReputation"] },
    { label: "② Tiền công, cước & thưởng", keys: ["fareTiers", "tipPct", "tipBefore", "bikeOrders", "normal", "vip", "firstTrip", "rules"] },
    { label: "③ Giới hạn đơn & thời gian", keys: ["boardRefreshSeconds", "cancelCooldownSeconds", "timeMultiplier", "goodsQuantity", "routeMeters", "maintenanceNoPenalty"] },
    { label: "④ Ca làm & xác nhận dừng xe", keys: ["offerLeaseSeconds", "skipBackoffSeconds", "arrivalRadiusM", "arrivalMaxSpeed", "arrivalHoldSeconds", "arrivalSampleMs", "arrivalBufferSize"] },
  ],
  cooking: [
    { label: "① Mở khoá & số lò", keys: ["unlockLevel", "stovesByHouseTier"] },
    { label: "② Danh sách món", keys: ["recipes"] },
  ],
};

// Chú thích đơn vị/cách tính hiện dưới nhãn ô nhập
export const FIELD_HINTS: Record<string, string> = {
  dailyPerDay: "Số nhiệm vụ, không vượt số nhiệm vụ trong kho",
  dailyQuestBaseXu: "Xu",
  dailyQuestPerLevelXu: "Xu × cấp người chơi",
  dailyBonusBaseXu: "Xu, nhận khi xong đủ nhiệm vụ trong ngày",
  dailyBonusPerLevelXu: "Xu × cấp người chơi",
  dailyRerollsPerDay: "Lượt / ngày",
  plotMilestoneXuPerPlot: "Xu × số ô đất đã mở",
  weeklyPerWeek: "Số nhiệm vụ / tuần",
  registrationFeeXu: "Xu, trả một lần ở Văn phòng Phường",
  vipReputation: "Điểm uy tín",
  tipPct: "0–1, ví dụ 0.2 = boa 20% cước",
  tipBefore: "0–1, ví dụ 0.5 = giao xong trước nửa thời hạn mới được boa",
  boardRefreshSeconds: "Giây",
  cancelCooldownSeconds: "Giây",
  timeMultiplier: "Hạn giao = thời gian chạy bằng xe chậm nhất của hạng × hệ số",
  goodsQuantity: "Số món hàng mỗi đơn, tính vào giá trị hàng",
};

export interface EnumOption {
  value: string;
  label: string;
}

export const ENUM_OPTIONS: Record<string, EnumOption[]> = {
  currency: [
    { value: "GOLD", label: "Xu (GOLD)" },
    { value: "GEMS", label: "Kim cương (GEMS)" },
  ],
  itemType: [
    { value: "SEED", label: "Hạt giống" },
    { value: "MATERIAL", label: "Nguyên liệu" },
    { value: "FASHION", label: "Thời trang" },
    { value: "TOOL", label: "Công cụ" },
    { value: "FOOD", label: "Thức ăn" },
  ],
  source: [
    { value: "default", label: "Có sẵn theo cấp" },
    { value: "buy", label: "Mua cây giống" },
    { value: "story", label: "Thưởng cốt truyện" },
  ],
  badge: [
    { value: "gold", label: "Huy hiệu Vàng" },
    { value: "silver", label: "Huy hiệu Bạc" },
    { value: "bronze", label: "Huy hiệu Đồng" },
  ],
  page: [
    { value: "crops", label: "Nông sản" },
    { value: "livestock", label: "Chăn nuôi" },
    { value: "dishes", label: "Món ăn" },
  ],
  minVehicleTier: [
    { value: "bicycle", label: "Xe đạp trở lên" },
    { value: "motorbike", label: "Xe máy / Ô tô" },
  ],
  period: [
    { value: "daily", label: "Hằng ngày" },
    { value: "once", label: "Một lần" },
  ],
  metric: [
    { value: "harvest", label: "Thu hoạch" },
    { value: "order", label: "Hoàn thành đơn hàng" },
    { value: "visit", label: "Ghé thăm địa điểm" },
    { value: "level", label: "Đạt cấp độ" },
    { value: "friends", label: "Kết bạn" },
    { value: "barn", label: "Xây/nâng chuồng" },
  ],
  season: [
    { value: "SPRING", label: "Xuân" },
    { value: "SUMMER", label: "Hạ" },
    { value: "AUTUMN", label: "Thu" },
    { value: "WINTER", label: "Đông" },
  ],
};

const numberFormatter = new Intl.NumberFormat("vi-VN");

export function formatFieldLabel(key: string): string {
  if (FIELD_LABELS[key]) return FIELD_LABELS[key];
  // Tách camelCase hoặc snake_case thành chữ dễ đọc nếu chưa có trong từ điển
  return key
    .replace(/_/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/^./, (c) => c.toUpperCase());
}

export function formatHumanValue(value: unknown, key?: string): string {
  if (value === undefined) return "Không có";
  if (value === null) return "Không áp dụng";
  if (typeof value === "boolean") return value ? "Có" : "Không";
  if (typeof value === "number") return numberFormatter.format(value);
  if (typeof value === "string") {
    if (value === "") return "Trống";
    if (key && ENUM_OPTIONS[key]) {
      const hit = ENUM_OPTIONS[key].find((opt) => opt.value === value);
      if (hit) return hit.label;
    }
    return value;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return "Danh sách trống";
    if (value.every((v) => typeof v !== "object" || v === null)) {
      return value.map((v) => formatHumanValue(v, key)).join(", ");
    }
    return `${value.length} mục`;
  }
  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    if (typeof obj.name === "string") return obj.name;
    return `${Object.keys(obj).length} thuộc tính`;
  }
  return String(value);
}

export function formatPathLabel(path: string): string {
  if (!path || path === "(gốc)") return "Gốc cấu hình";
  return path
    .split(".")
    .map((part) => (/^\d+$/.test(part) ? `#${Number(part) + 1}` : formatFieldLabel(part)))
    .join(" › ");
}
