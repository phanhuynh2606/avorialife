import type { ConfigDomain } from "./config";

const GROUP_LABELS: Record<ConfigDomain, string> = {
  crops: "Cây trồng",
  livestock: "Chăn nuôi",
  energy: "Thể lực",
  vehicles: "Xe cộ",
  vehicleUpgrades: "Nâng cấp xe",
  cooking: "Bếp nấu",
  shop: "Cửa hàng",
  home: "Nâng cấp nhà",
  trees: "Cây ăn quả",
  care: "Chăm sóc và phân bón",
  inventory: "Túi đồ",
  food: "Ăn uống",
  orders: "Đơn hàng",
  quest: "Nhiệm vụ",
  mail: "Hộp thư",
  social: "Bạn bè",
  referral: "Mời bạn",
  retention: "Điểm danh và vòng quay",
  steal: "Vặt trộm và chó canh",
  market: "Chợ Trời",
  chat: "Trò chuyện",
  characters: "Nhân vật và trang phục",
  minigame: "Trò chơi",
  events: "Sự kiện",
  shipper: "Giao hàng và gọi xe Crab",
  jobs: "Việc làm thêm ngoài phố",
  fishing: "Câu cá",
  weather: "Thời tiết và mùa vụ",
  marriage: "Kết hôn và farm chung",
  guild: "Hợp Tác Xã",
  pets: "Thú cưng",
};

const FIELD_LABELS: Readonly<Record<string, string>> = {
  target: "Mục tiêu",
  rewardXu: "Thưởng Xu",
  achievements: "Thành tựu",
  harvest1: "Thu hoạch cây trồng · mốc 1",
  harvest2: "Thu hoạch cây trồng · mốc 2",
  harvest3: "Thu hoạch cây trồng · mốc 3",
  livestock1: "Thu sản phẩm vật nuôi · mốc 1",
  livestock2: "Thu sản phẩm vật nuôi · mốc 2",
  dishes1: "Nấu món ăn · mốc 1",
  dishes2: "Nấu món ăn · mốc 2",
  jobs1: "Hoàn thành ca làm · mốc 1",
  jobs2: "Hoàn thành ca làm · mốc 2",
  wins1: "Thắng ván có lãi · mốc 1",
  wins2: "Thắng ván có lãi · mốc 2",
  friends1: "Bạn bè hiện tại · mốc 1",
  friends2: "Bạn bè hiện tại · mốc 2",
  shipper1: "Giao đơn Shipper · mốc 1",
  shipper2: "Giao đơn Shipper · mốc 2",
  luckySpin: "Vòng quay may mắn",
  spinSlots: "Các ô thưởng",
  percent: "Tỉ lệ (%)",
  milestones: "Các mốc thưởng",
  amount: "Số lượng",
  dailyClaimLimit: "Số lượt nhận thưởng tối đa mỗi ngày",
  trophies: "Hạng cỡ cá",
  minSizeRatio: "Mốc tối thiểu theo khoảng cân nặng (0–1)",
  cleanupBagsByShift: "Số túi rác theo ca",
  cleanupMapHints: "Số túi gần nhất trên bản đồ",
  paperDeadline: "Hạn giờ phát báo",
  walkSpeed: "Tốc độ đi bộ tham chiếu (m/s)",
  perStopSeconds: "Thời gian giao mỗi điểm (giây)",
  slack: "Hệ số thời gian dự phòng",
  career: "Nghề dịch vụ",
  business: "Kinh doanh quán riêng",
  ownerRank: "Bậc nghề để mở quán",
  playersPerShop: "Người hoạt động trên một mặt bằng",
  minShops: "Số mặt bằng tối thiểu",
  maxShops: "Số mặt bằng tối đa",
  shopRent: "Thuê trọn tuần (Xu)",
  renewalHours: "Giờ bán cần để ưu tiên gia hạn",
  salesPct: "Doanh thu theo công gốc sau giảm (%)",
  supplyPct: "Nguyên liệu theo công sau giảm (%)",
  salesTaxPct: "Thuế trên doanh thu (%)",
  payrollPct: "Lương theo công sau giảm (%)",
  diningInviteSeconds: "Thời hạn mời ca Nhà hàng (giây)",
  diningCooldownSeconds: "Chờ mời lại ở Nhà hàng (giây)",
  diningGraceSeconds: "Chờ kết nối lại ở Nhà hàng (giây)",
  kitchenPrepSeconds: "Thời gian sơ chế (giây)",
  changeOrderRank: "Bậc bắt đầu có khách đổi ý",
  kitchenSeconds: "Thời gian nấu mỗi món (giây)",
  restaurantTitles: "Bậc nghề Nhà hàng",
  retailPrices: "Giá giả lập sữa, bánh, nước ép",
  retailNotes: "Mệnh giá trả lại",
  retailCash: "Tiền khách đưa mỗi giỏ",
  transferSeconds: "Giây chờ chuyển khoản giả lập",
  customerSeconds: "Giây giữa hai khách",
  retailTitles: "Danh hiệu Bán hàng",
  careerRanks: "Các bậc nghề",
  practiceSeconds: "Giây học thử",
  shiftSeconds: "Giây mỗi ca",
  breakSeconds: "Giây nghỉ",
  cups: "Phiếu mỗi ca",
  pourMs: "Thời gian rót đầy (ms)",
  tolerancePct: "Dung sai (%)",
  cupXp: "XP mỗi phiếu",
  careerBonuses: "Mốc XP trong ngày",
  careerRates: "Tỷ lệ công trong ngày",
  drink: "Thức uống",
  pay: "Xu mỗi phiếu",
  stallDifficulty: "Thời gian làm món phụ quán",
  orderSecondsStart: "Thời gian món đầu (giây)",
  orderSecondsMin: "Thời gian tối thiểu mỗi món (giây)",
  stepDown: "Số giây giảm sau mỗi món",
  wrongPenaltySeconds: "Số giây trừ khi bấm sai",
  name: "Tên",
  unlockLevel: "Cấp mở",
  level: "Bậc",
  tier: "Bậc",
  seedCostXu: "Giá hạt (Xu)",
  growSeconds: "Thời gian lớn (giây)",
  harvestQuantity: "Sản lượng",
  sellXuPerUnit: "Giá bán mỗi đơn vị (Xu)",
  animalCostXu: "Giá mua con giống (Xu)",
  cycleMinutes: "Chu kỳ (phút)",
  cycleSeconds: "Chu kỳ (giây)",
  feedPerCycle: "Phần ăn mỗi chu kỳ",
  xpPerCycle: "XP mỗi chu kỳ",
  lifespanCycles: "Số lứa trước khi già",
  oldMeat: "Thịt từ con đã già",
  xpReward: "XP thưởng",
  xp: "XP",
  priceXu: "Giá (Xu)",
  priceGems: "Giá (Kim cương)",
  price: "Giá",
  costXu: "Chi phí (Xu)",
  sellXu: "Giá bán (Xu)",
  quantity: "Số lượng",
  energy: "Thể lực",
  seats: "Số chỗ",
  speed: "Tốc độ",
  rangeM: "Quãng đường (m)",
  chargeSeconds: "Thời gian sạc (giây)",
  dishBronze: "Số món nhận để đạt Đồng",
  dishSilver: "Số món nhận để đạt Bạc",
  dishGold: "Số món nhận để đạt Vàng",
  bronzeTimePct: "Giảm thời gian nấu bậc Đồng (%)",
  silverTimePct: "Giảm thời gian nấu bậc Bạc (%)",
  goldTimePct: "Giảm thời gian nấu bậc Vàng (%)",
  cookSeconds: "Thời gian nấu (giây)",
  mealsDailyLimit: "Số bữa tối đa mỗi ngày",
  stovesByHouseTier: "Số lò theo cấp nhà",
  advancedUnlockLevel: "Cấp mở hạng Máy và Ô tô",
  bikeOrders: "Đơn Shipper hạng Đạp",
  routeMeters: "Quãng đường đơn (m)",
  maxFeeXu: "Cước tối đa (Xu)",
  gardenOrderShare: "Tỉ lệ đơn từ vườn",
  currency: "Đơn vị tiền",
  isActive: "Đang bán",
  enabled: "Đang bật",
  perPlayerLimit: "Lượt mua mỗi người",
  startsAt: "Bắt đầu",
  endsAt: "Kết thúc",
  buildMinutes: "Thời gian xây (phút)",
  chestSlots: "Số ô rương",
  matureSeconds: "Thời gian trưởng thành (giây)",
  saplingXu: "Giá cây giống (Xu)",
  yield: "Sản lượng",
  wiltAt: "Lứa cây héo",
  ancientAt: "Lứa thành Cổ thụ",
  reviveXu: "Xu tự hồi cây",
  dailyLuck: "Lộc cứu cây tối đa mỗi ngày",
  harvestEnergy: "Thể lực khi thu hái",
  reduction: "Tỉ lệ giảm thời gian",
  family: "Họ cây",
  rotationXpBonus: "Tỷ lệ EXP luân canh",
  masteryBronze: "Số lượt thu hoạch đạt Đồng",
  masterySilver: "Số lượt thu hoạch đạt Bạc",
  masteryGold: "Số lượt thu hoạch đạt Vàng",
  masteryReduction: "Tỷ lệ giảm thời gian mỗi bậc",
  dryMultiplier: "Hệ số thời gian khi khô",
  pestChance: "Xác suất có sâu",
  weedChance: "Xác suất có cỏ",
  witherAfterSeconds: "Thời gian trước khi héo (giây)",
  batchUnlockLevel: "Cấp mở chăm sóc hàng loạt",
  xuPerIndex: "Giá khai hoang mỗi số thứ tự ô (Xu)",
  DEFAULT_MAX_ENERGY: "Thể lực tối đa",
  PLANT_SEED_COST: "Thể lực khi gieo",
  CARE_PLOT_COST: "Thể lực khi chăm cây",
  CARE_PLOT_XP: "XP khi chăm cây",
  CLEAR_WITHERED_COST: "Thể lực khi dọn cây héo",
  HARVEST_COST: "Thể lực khi thu hoạch",
  NATURAL_RECOVER_MINUTES: "Thời gian hồi 1 Thể lực (phút)",
  OVERNIGHT_HOURS: "Số giờ qua đêm",
  FILL_TROUGH_COST: "Thể lực khi đổ thức ăn",
  product: "Sản phẩm",
  feed: "Thức ăn",
  tiers: "Các bậc",
  ingredients: "Nguyên liệu",
  offers: "Suất bán",
  meals: "Bữa ăn",
  recipes: "Công thức",
  fertilizers: "Phân bón",
  season: "Mùa vụ",
  seasonDays: "Số ngày mỗi mùa",
  windowHours: "Khung đổi thời tiết (giờ)",
  vipReputation: "Uy tín mở đơn VIP",
  affinityPerDelivery: "Độ thân mỗi lần giao cho NPC",
  regularAfter: "Số đơn để thành khách quen",
  regularGift: "Quà khách quen Crab",
  minTrips: "Số đơn đạt chuẩn tối thiểu để vào BXH tuần",
  vipMinRating: "Sao trung bình mở đơn VIP",
  ratingWindow: "Số đơn tính sao trung bình",
  ratingWeights: "Trọng số chấm sao",
  refuseCourtesyLoss: "Tỷ lệ điểm lịch sự mất khi từ chối tình huống",
  ratingRules: "Ngưỡng chấm sao",
  ratingPenalties: "Điểm trừ theo lỗi lái xe",
  tipByStars: "Tỉ lệ tiền boa theo sao",
  reviewLines: "Câu nhận xét của khách",
  dailyLimit: "Giới hạn mỗi ngày",
  fareTiers: "Cước giảm dần theo số đơn",
  carOrders: "Đơn riêng Hạng Ô tô",
  carOfferChance: "Tỉ lệ lời mời đơn riêng",
  groupShare: "Tỉ lệ đơn chở nhóm trong số đơn riêng",
  groupMultiplier: "Hệ số cước chở nhóm",
  bulkyMultiplier: "Hệ số cước hàng cồng kềnh",
  groupSeconds: "Thời gian đón nhóm khách",
  minPassengers: "Số khách tối thiểu",
  maxPassengers: "Số khách tối đa",
  bulkySteps: "Số lượt chất hoặc dỡ tại mỗi điểm",
  bulkySeconds: "Thời gian mỗi lượt chất hoặc dỡ",
  cargoNames: "Tên hàng cồng kềnh",
  dailyXpMilestones: "Thưởng XP theo mốc đơn giao trong ngày",
  demandByHour: "Khung giờ cao điểm Crab",
  weatherBonus: "Tăng cước Crab khi mưa",
  nightBonus: "Tăng cước Crab ban đêm",
  maxBonusPct: "Trần tăng cước Crab",
  platformFeePct: "Phí dịch vụ Crab",
  energyPerOrder: "Thể lực tiêu hao mỗi đơn Crab",
  offerWaitSeconds: "Chờ lời mời Crab sau chuyến thường",
  peakOfferWaitSeconds: "Chờ lời mời Crab trong cao điểm",
  startMinute: "Giờ bắt đầu khung cước",
  endMinute: "Giờ kết thúc khung cước",
  fareBonusPct: "Tỉ lệ tăng cước",
  registrationFeeXu: "Phí đăng ký nghề",
  missionRewards: "Thưởng nhiệm vụ nhập môn Shipper",
  m2: "M2 · Giao món Dì Út",
  m3: "M3 · Ba chuyến chạy êm",
  training: "Cước đơn M1–M4 và XP đơn tập sự M3–M4",
  m5: "M5 · Chở Ông Năm",
  offerLeaseSeconds: "Thời hạn lời mời (giây)",
  parcel: "Gửi quà qua Crab",
  offerSeconds: "Thời gian tìm Shipper",
  pairDailyLimit: "Giới hạn đơn mỗi cặp/ngày",
  botMinSeconds: "Thời gian giao bot tối thiểu",
  botMaxSeconds: "Thời gian giao bot tối đa",
  inviteTtlSeconds: "Thời hạn lời mời chơi (giây)",
  inviteMaxPending: "Số lời mời chơi đang chờ mỗi người",
  invitePairCooldownSeconds: "Thời gian chờ trước khi rủ lại cùng một người (giây)",
  skipBackoffSeconds: "Chờ sau khi bỏ qua (giây)",
  arrivalRadiusM: "Bán kính xác nhận dừng (m)",
  arrivalMaxSpeed: "Tốc độ tối đa khi dừng (m/s)",
  arrivalHoldSeconds: "Thời gian giữ tốc độ dừng (giây)",
  fullHandoffMissions: "Nhiệm vụ nhập môn có đủ thao tác giao nhận",
  arrivalSampleMs: "Khoảng lấy mẫu vị trí (ms)",
  arrivalBufferSize: "Số mẫu hành trình tối đa",
  prepSeconds: "Thời gian quán chuẩn bị món (giây)",
  handoffRadiusM: "Bán kính giao tận cửa (m)",
  pinWrongAttempts: "Số lần nhập sai trước khi khách gọi lại",
  pinStarPenalty: "Số sao trừ khi khách gọi lại (cấu hình cũ)",
  incidentChance: "Xác suất tình huống trong đơn thường",
  incidents: "Tình huống phát sinh Shipper",
  bonusStars: "Sao có thể cộng",
  tipBonusXu: "Boa cộng thêm (Xu)",
  tipLossXu: "Boa giảm tối đa (Xu)",
  starLoss: "Sao bị trừ (cấu hình cũ)",
  noShowWaitSeconds: "Thời gian chờ và gọi khách vắng (giây)",
  compensationPct: "Tỉ lệ cước bồi hoàn",
  rankUpFeeXu: "Phí nâng hạng hồ sơ",
  tipPct: "Tỉ lệ tiền boa",
  minIntimacy: "Độ thân thiết tối thiểu",
  sharedChestSlots: "Số ô Rương Tân Hôn",
  coupleCareEnergy: "Thể lực chăm vườn bạn đời",
  coupleXpBonusPct: "Thưởng XP Hạnh Phúc Đôi (%)",
  createCostXu: "Phí lập Hợp Tác Xã (Xu)",
  kiosk: "Ki-ốt phố đi bộ",
  rentXu: "Phí thuê mỗi tuần (Xu)",
  capXu: "Trần doanh thu tuần (Xu)",
  guestsPerHour: "Khách mỗi giờ",
  kioskPricePercent: "Giá ki-ốt (% giá cửa hàng)",
  taxPercent: "Thuế doanh thu (%)",
  neighborPercent: "Thêm khách mỗi quầy khác nhóm (%)",
  bonusCapPercent: "Trần cộng hưởng (%)",
  competitionPercent: "Cạnh tranh cùng nhóm (%)",
  donationLimitXu: "Trần góp quỹ mỗi ngày (Xu)",
  harvestXu: "Xu thu hoạch",
  memberLimit: "Giới hạn thành viên",
  maxPetsPerPlayer: "Số thú cưng tối đa",
  accessories: "Phụ kiện thú cưng",
  streetCare: "Vuốt ve thú cưng ngoài phố",
  affection: "Điểm thân mỗi bé",
  pairPerDay: "Lượt mỗi cặp mỗi ngày",
  totalPerDay: "Tổng lượt mỗi người mỗi ngày",
  tricks: "Trò theo bậc thân",
  trickCooldownSeconds: "Thời gian chờ giữa các trò (giây)",
  minBond: "Bậc thân cần đạt",
  collar: "Vòng cổ",
  bow: "Nơ",
  coat: "Áo",
  sit: "Ngồi",
  shake: "Bắt tay",
  roll: "Lăn",
  foodPriceXu: "Giá thức ăn thú cưng (Xu)",
  energyRegenBonus: "Thưởng hồi Thể lực tự nhiên",
  walkSpeedBonus: "Thưởng tốc độ đi bộ ngoài phố",
  pestReduction: "Giảm tỉ lệ sâu và cỏ",
  forgiveXp: "XP thưởng khi tha thứ kẻ trộm",
  responseDays: "Số ngày được chọn Tha thứ / Trả đũa",
  retaliateFineMultiplier: "Hệ số tiền phạt khi bị Trả đũa",
  quickHelpSeconds: "Thời lượng thanh tiến trình Giúp nhanh (giây)",
  notorietyPerSteal: "Tai tiếng cộng mỗi lần trộm thành công",
  notorietyPerHelp: "Tai tiếng trừ mỗi lần giúp bạn",
  notorietyTiers: "Các bậc Tai tiếng",
  fromScore: "Từ điểm Tai tiếng",
};

interface ConfigChange {
  keys: string[];
  from: unknown;
  to: unknown;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function read(value: unknown, key: string): unknown {
  return isObject(value) && Object.hasOwn(value, key) ? value[key] : undefined;
}

/** Dùng cùng thuật toán diff cho preview, audit và lời nháp. */
export function diffPaths(
  from: unknown,
  to: unknown,
  keys: string[] = [],
): ConfigChange[] {
  if (
    isObject(from) &&
    isObject(to) &&
    Array.isArray(from) === Array.isArray(to)
  ) {
    return [...new Set([...Object.keys(from), ...Object.keys(to)])].flatMap(
      (key) => diffPaths(read(from, key), read(to, key), [...keys, key]),
    );
  }
  return from === to ? [] : [{ keys, from, to }];
}

function nameOf(value: unknown): string | undefined {
  const name = read(value, "name");
  return typeof name === "string" ? name : undefined;
}

function formatValue(value: unknown): string {
  if (value === undefined) return "Không có";
  if (value === null) return "Không áp dụng";
  if (typeof value === "boolean") return value ? "Có" : "Không";
  if (value === "") return "Trống";
  if (typeof value === "string" || typeof value === "number")
    return String(value);
  return nameOf(value) ?? JSON.stringify(value);
}

export function formatPatchNotes(
  domain: ConfigDomain,
  before: unknown,
  after: unknown,
  changes = diffPaths(before, after),
): string {
  const group = GROUP_LABELS[domain];
  if (!changes.length) return `${group}\nKhông có thay đổi thông số.`;
  const lines = changes.map(({ keys, from, to }) => {
    const labels: string[] = [];
    let oldNode = before;
    let newNode = after;
    for (const key of keys) {
      oldNode = read(oldNode, key);
      newNode = read(newNode, key);
      const name = nameOf(newNode) ?? nameOf(oldNode);
      if (name) labels.length = 0;
      const field =
        domain === "vehicles" && key === "energy"
          ? "Nguồn năng lượng"
          : Object.hasOwn(FIELD_LABELS, key)
            ? FIELD_LABELS[key]
            : undefined;
      labels.push(name ?? field ?? key);
    }
    return `• ${labels.join(" · ") || group}: ${formatValue(from)} → ${formatValue(to)}`;
  });
  return [group, ...lines].join("\n");
}

export function patchNotesTitle(domain: ConfigDomain, version: number) {
  return `Cập nhật ${GROUP_LABELS[domain]} · v${version}`;
}
