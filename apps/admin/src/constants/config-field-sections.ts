import type { ConfigDomain } from "../lib/admin-mock-data";

export interface FieldSection {
  label: string;
  desc: string;
  /** null cho danh mục lấy mã mục động theo Published. */
  keys: readonly string[] | null;
  readOnly?: boolean;
}

// Chia trường cấp gốc thành khối theo việc Admin hay sửa; key không thuộc khối nào rơi vào "Khác"
export const FIELD_SECTIONS: Record<ConfigDomain, readonly FieldSection[]> = {
  fishing: [
    { label: "Hạng cỡ cá", desc: "Mốc đầu là 0 (cân nhẹ nhất của loài), mốc cuối tối đa 1 (cân nặng nhất). Lượt quăng mới dùng bản vừa xuất bản.", keys: ["trophies"] },
  ],
  jobs: [
    { label: "Nghề dịch vụ · Pha chế, Bán hàng và Nhà hàng", desc: "Lương và XP theo phiếu. Áp dụng từ ca mới.", keys: ["career"] },
    { label: "Dọn rác", desc: "Áp dụng khi nhận ca mới.", keys: ["cleanupBagsByShift", "cleanupMapHints"] },
    { label: "Phát báo", desc: "Hạn giờ theo độ dài tuyến đi bộ và thời gian giao mỗi điểm.", keys: ["paperDeadline"] },
    { label: "Phụ quán", desc: "Thời gian giảm qua từng món, kể cả món hết giờ.", keys: ["stallDifficulty"] },
  ],
  quest: [
    {
      label: "① Thưởng nhiệm vụ ngày",
      desc: "Áp dụng từ 00:00 hôm sau. Xu mỗi nhiệm vụ = gốc + mỗi cấp × cấp người chơi.",
      keys: [
        "dailyPerDay",
        "dailyQuestBaseXu",
        "dailyQuestPerLevelXu",
        "dailyBonusBaseXu",
        "dailyBonusPerLevelXu",
        "dailyRerollsPerDay",
      ],
    },
    {
      label: "② Kho nhiệm vụ ngày",
      desc: "Áp dụng từ 00:00 hôm sau.",
      keys: ["dailyPool"],
    },
    {
      label: "③ Nhiệm vụ tân thủ & mở đất",
      desc: "Áp dụng ngay khi phát hành.",
      keys: ["tutorial", "plotMilestoneXuPerPlot"],
    },
    {
      label: "④ Cốt truyện",
      desc: "Áp dụng ngay khi phát hành. Cấp yêu cầu không được giảm theo chuỗi.",
      keys: ["story"],
    },
    {
      label: "⑤ Nhiệm vụ tuần & Chuyên Cần",
      desc: "Áp dụng từ 00:00 hôm sau.",
      keys: ["weeklyPerWeek", "weeklyPool", "weeklyRewards"],
    },
  ],
  shipper: [
    {
      label: "Gọi xe Crab",
      desc: "Cước theo tuyến đường, lượt miễn phí tính theo ngày Việt Nam.",
      keys: ["npcRide"],
    },
    {
      label: "Gửi quà qua Crab",
      desc: "Cước trả trước, thời gian mời tài xế và giới hạn mỗi cặp theo ngày Việt Nam.",
      keys: ["parcel"],
    },
    {
      label: "Khách quen, bậc nghề & BXH tuần",
      desc: "Các mốc đơn lần lượt là Tập sự, Quen tay, Lành nghề, Bậc thầy và Huyền thoại. Bậc nghề chỉ mở ngoại hình và danh hiệu. BXH tính theo tuần Việt Nam.",
      keys: ["affinityPerDelivery", "regularAfter", "regularGift", "tiers", "minTrips"],
    },
    {
      label: "Mở nghề, đăng ký & thi bằng",
      desc: "Cấp người chơi, phí Xu và quy tắc thi theo hạng bằng.",
      keys: [
        "unlockLevel",
        "motorbikeUnlockLevel",
        "carUnlockLevel",
        "registrationFeeXu",
        "rankUpFeeXu",
        "drivingExam",
      ],
    },
    {
      label: "Tiền công, cước & thưởng",
      desc: "Giá tính bằng Xu, hệ số cước áp dụng theo số đơn hoàn thành trong ngày.",
      keys: ["fareTiers", "dailyXpMilestones", "platformFeePct", "energyPerOrder", "bikeOrders", "normal", "vip", "firstTrip", "missionRewards", "rules"],
    },
    {
      label: "Lịch cước Crab",
      desc: "Giờ Việt Nam, từ 0 đến 1439 phút sau nửa đêm. Thời gian chờ lời mời đo bằng giây.",
      keys: ["demandByHour", "weatherBonus", "nightBonus", "maxBonusPct", "offerWaitSeconds", "peakOfferWaitSeconds"],
    },
    {
      label: "Đơn riêng Hạng Ô tô",
      desc: "Tỉ lệ lời mời và chia loại đơn dùng số từ 0 đến 1. Thời gian tính bằng giây.",
      keys: ["carOrders"],
    },
    {
      label: "Điều phối & thời hạn giao",
      desc: "Chu kỳ bảng đơn và phạt hủy tính bằng giây, độ dài tuyến tính bằng mét.",
      keys: [
        "boardRefreshSeconds",
        "cancelCooldownSeconds",
        "timeMultiplier",
        "goodsQuantity",
        "gardenOrderShare",
        "routeMeters",
        "maintenanceNoPenalty",
      ],
    },
    {
      label: "Mời nhận đơn & xác nhận dừng",
      desc: "Khoảng cách theo mét, tốc độ theo m/s, chu kỳ lấy mẫu theo ms.",
      keys: [
        "offerLeaseSeconds",
        "skipBackoffSeconds",
        "arrivalRadiusM",
        "arrivalMaxSpeed",
        "arrivalHoldSeconds",
        "arrivalSampleMs",
        "arrivalBufferSize",
      ],
    },
    {
      label: "Thao tác giao nhận",
      desc: "Thời gian chuẩn bị món, phạm vi giao tay và số lần nhập sai trước khi khách nhắc mã.",
      keys: ["fullHandoffMissions", "prepSeconds", "handoffRadiusM", "pinWrongAttempts"],
    },
    {
      label: "Tình huống phát sinh",
      desc: "Tỉ lệ gặp, trọng số, loại đơn và mức thay đổi cước, thời gian, sao, tiền boa.",
      keys: ["incidentChance", "incidents"],
    },
    {
      label: "Chấm sao, đơn VIP & tiền boa",
      desc: "Điểm uy tín, sao trung bình và tỷ lệ cước được boa.",
      keys: [
        "ratingWeights",
        "refuseCourtesyLoss",
        "trafficSignals",
        "ratingRules",
        "ratingPenalties",
        "tipByStars",
        "vipReputation",
        "vipMinRating",
        "ratingWindow",
        "reviewLines",
      ],
    },
    {
      label: "Dữ liệu tương thích",
      desc: "Giới hạn đơn, tỷ lệ và thời điểm boa, tuyến cố định và phạt sao do nhập mã sai chỉ còn trong các bản cũ. Game dùng bảng cước, bảng boa theo sao, đồ thị đường và luật chấm sao đang cấu hình ở các nhóm trên.",
      keys: ["dailyLimit", "tipPct", "tipBefore", "routes", "pinStarPenalty"],
      readOnly: true,
    },
  ],
  cooking: [
    {
      label: "Mở khóa & công suất bếp",
      desc: "Cấp người chơi mở bếp và số lò có thể dùng ở mỗi bậc nhà.",
      keys: ["unlockLevel", "stovesByHouseTier"],
    },
    {
      label: "Tinh thông từng món",
      desc: "Tính số lần nhận thành công từng món. Giảm theo bậc cao nhất, không cộng dồn. Mẻ đang nấu giữ giờ chín.",
      keys: ["dishBronze", "bronzeTimePct", "dishSilver", "silverTimePct", "dishGold", "goldTimePct"],
    },
    {
      label: "Công thức & thành phẩm",
      desc: "Nguyên liệu theo số lượng, thời gian nấu theo giây, thưởng theo điểm thể lực hoặc XP.",
      keys: ["recipes"],
    },
  ],
  crops: [
    {
      label: "Hạt giống & thu hoạch",
      desc: "Giá giống và giá bán tính bằng Xu, thời gian chín tính bằng giây, sản lượng và XP tính mỗi lần thu hoạch.",
      keys: null,
    },
  ],
  livestock: [
    {
      label: "Nuôi lấy sản phẩm",
      desc: "Gà, vịt và bò sữa. Cấu hình giá con giống, chu kỳ tính bằng phút, khẩu phần, XP, sản lượng và số lứa trước khi già.",
      keys: ["CHICKEN", "DUCK", "COW"],
    },
    {
      label: "Nuôi để xuất chuồng",
      desc: "Heo và cá đồng. Cấu hình giá giống, thời gian nuôi, số phần thức ăn và giá bán nguyên con hoặc sau sơ chế (Xu).",
      keys: ["PIG", "FISH"],
    },
  ],
  care: [
    {label: "Luân canh và tinh thông", desc: "Mốc thu hoạch tăng dần. Mỗi bậc giảm tối đa 5%.", keys: ["rotationXpBonus", "masteryBronze", "masterySilver", "masteryGold", "masteryReduction"]},
    {
      label: "Khô đất & héo cây",
      desc: "Các mốc tính theo giây hoặc tỷ lệ tiến độ từ 0 đến 1.",
      keys: [
        "dryMultiplier",
        "dryAfterFraction",
        "minGrowSecondsForDry",
        "witherAfterSeconds",
      ],
    },
    {
      label: "Sâu bệnh & cỏ dại",
      desc: "Xác suất từ 0 đến 1, thiệt hại tính bằng đơn vị sản lượng trên mỗi vấn đề.",
      keys: [
        "pestChance",
        "weedChance",
        "minGrowSecondsForPests",
        "penaltyPerIssue",
      ],
    },
    {
      label: "Chăm hàng loạt & mở đất",
      desc: "Cấp mở tính năng, phí khai hoang tính bằng Xu.",
      keys: ["batchUnlockLevel", "plotExpand"],
    },
    {
      label: "Phân bón",
      desc: "Giá mỗi loại theo Xu và tỷ lệ rút ngắn thời gian sinh trưởng từ 0 đến 1.",
      keys: ["fertilizers"],
    },
  ],
  pets: [
    {
      label: "Nhận nuôi & chăm sóc",
      desc: "Số thú cưng, thời gian no tính bằng giờ hoặc ngày, lượt vuốt ve và cho ăn tính theo ngày.",
      keys: [
        "maxPetsPerPlayer",
        "foodHours",
        "maxFedDays",
        "affectionPerPet",
        "petCooldownMinutes",
        "petsPerDay",
        "moodPerPet",
        "feedItemAffection",
        "feedAffectionPerDay",
        "renameTicket",
        "accessories",
        "streetCare",
        "tricks",
        "trickCooldownSeconds",
      ],
    },
    {
      label: "Thân thiết, lớn lên & quà",
      desc: "Điểm thân để lên bậc, bậc mở hiệu ứng hoặc quà ngày và hệ số nhân quà.",
      keys: [
        "bondLevels",
        "growthStageBonds",
        "buffMinBond",
        "giftMinBond",
        "giftBonusBond",
        "giftBonusMultiplier",
        "bestieBond",
      ],
    },
    {
      label: "Danh mục loài",
      desc: "Giá theo Xu hoặc Lượng, thức ăn, quà và hiệu ứng theo loài.",
      keys: ["species"],
    },
  ],
  shop: [
    {
      label: "Bữa ăn hằng ngày",
      desc: "Giá mua bằng Xu, điểm thể lực hồi và giới hạn số bữa mỗi ngày.",
      keys: ["meals", "mealsDailyLimit"],
    },
    {
      label: "Suất bán & thời gian mở bán",
      desc: "Loại tiền tệ, số lượng, giới hạn mỗi người và cửa sổ mở bán.",
      keys: ["offers", "decorCatalogVersion"],
    },
  ],
  market: [
    {
      label: "Mở chợ & đăng bán",
      desc: "Cấp mở, số sạp, lượng hàng mỗi lượt và thời hạn treo bán (giờ).",
      keys: [
        "unlockLevel",
        "stalls",
        "maxQuantity",
        "listingHours",
        "itemTypes",
      ],
    },
    {
      label: "Giá, phí & giới hạn mua",
      desc: "Giá sàn/trần theo bội số giá NPC. Phí giao dịch là tỷ lệ từ 0 đến 1.",
      keys: [
        "floorRatio",
        "ceilRatio",
        "feeRatio",
        "buysPerDay",
        "flagCeilTradesPerPair",
      ],
    },
    {
      label: "Quầy NPC",
      desc: "Số mặt hàng mỗi ngày, hệ số giá và giới hạn mua từng món.",
      keys: ["npc"],
    },
  ],
  guild: [
    { label: "Ki-ốt phố đi bộ", desc: "Áp dụng từ đầu tuần game tiếp theo.", keys: ["kiosk"] },
    {
      label: "Lập nhóm & quỹ chung",
      desc: "Cấp mở, phí và trần đóng góp bằng Xu, thời gian chờ khi rời nhóm tính bằng giờ.",
      keys: [
        "unlockLevel",
        "createCostXu",
        "leaveCooldownHours",
        "donationLimitXu",
        "donationXuPerPoint",
      ],
    },
    {
      label: "Chăm vườn & thu hoạch chung",
      desc: "Lượt chăm mỗi ngày, điểm cống hiến, điểm xếp hạng và phần trăm Xu vào quỹ.",
      keys: [
        "careLimit",
        "careContributionPoints",
        "careScore",
        "fundHarvestPercent",
        "crops",
      ],
    },
    {
      label: "Nâng cấp & phúc lợi",
      desc: "Chi phí Xu, số thành viên và ô đất. 100 điểm cơ bản (bps) bằng 1%.",
      keys: ["levels"],
    },
    {
      label: "Thưởng bảng xếp hạng",
      desc: "Thưởng tuần và tháng theo thứ hạng, gồm Xu cho quỹ và huy hiệu.",
      keys: ["rewards"],
    },
  ],
  vehicles: [
    {
      label: "Mẫu xe, giá & vận hành",
      desc: "Giá theo Xu hoặc Lượng, tốc độ cấu hình theo m/s, tầm di chuyển theo mét, sạc theo giây.",
      keys: null,
    },
  ],
  vehicleUpgrades: [
    {
      label: "Giá nâng cấp",
      desc: "Nhập 3 mức giá theo % và 3 cấp mở tăng dần. Giá mỗi bước ít nhất bằng giá sàn và làm tròn lên theo bước Xu.",
      keys: ["pricePercent", "unlockLevels", "priceFloorXu", "priceStepXu"],
    },
    {
      label: "Mức tăng mỗi cấp",
      desc: "Tính bằng %, cộng dồn theo cấp. Sạc, lốp và phanh là mức giảm.",
      keys: ["engine", "fuel", "charge", "tires", "brakes"],
    },
  ],
  weather: [
    {
      label: "Chu kỳ mùa & thời tiết",
      desc: "Mốc bắt đầu theo UTC+7, mùa tính bằng ngày, khung đổi thời tiết tính bằng giờ.",
      keys: ["epoch", "seasonDays", "windowHours"],
    },
    {
      label: "Xác suất & tác động lên ruộng",
      desc: "Trọng số thời tiết theo phần trăm, mốc khô theo tỷ lệ tiến độ từ 0 đến 1.",
      keys: ["weights", "heatwave"],
    },
  ],
  energy: [
    {
      label: "Thể lực tối đa & hồi phục",
      desc: "Thể lực theo điểm, hồi tự nhiên theo phút và hồi qua đêm theo giờ.",
      keys: [
        "DEFAULT_MAX_ENERGY",
        "NATURAL_RECOVER_MINUTES",
        "OVERNIGHT_HOURS",
      ],
    },
    {
      label: "Chi phí nông trại",
      desc: "Điểm thể lực tiêu hao và XP nhận khi thực hiện mỗi thao tác.",
      keys: [
        "PLANT_SEED_COST",
        "CARE_PLOT_COST",
        "CARE_PLOT_XP",
        "CLEAR_WITHERED_COST",
        "HARVEST_COST",
        "FILL_TROUGH_COST",
      ],
    },
    {
      label: "No bụng, tâm trạng & sạch sẽ",
      desc: "Ngưỡng nhu cầu theo điểm và hệ số tác động khi thiếu hụt.",
      keys: ["needs"],
    },
  ],
  inventory: [
    {
      label: "Sức chứa túi ban đầu",
      desc: "Số ô ban đầu và số vật phẩm tối đa trong một ô.",
      keys: ["MAX_STACK", "BASE_SLOTS"],
    },
    {
      label: "Mở rộng túi",
      desc: "Số ô theo bậc và chi phí nâng cấp bằng Xu.",
      keys: ["bagUpgrades"],
    },
  ],
  food: [
    {
      label: "Giới hạn ăn & tiêu hóa",
      desc: "Giới hạn ăn hàng ngày theo điểm và tốc độ tiêu hóa theo giây mỗi điểm.",
      keys: ["dailyCap", "digestSecondsPerPoint"],
    },
    {
      label: "Nông sản ăn trực tiếp",
      desc: "Điểm thức ăn trên mỗi đơn vị nông sản, tra theo mã vật phẩm.",
      keys: ["raw"],
    },
  ],
  home: [
    {
      label: "Xây nhà, rương & tiện ích",
      desc: "Chi phí theo Xu, thời gian xây theo phút, số ô rương và tiện ích mở theo bậc.",
      keys: ["houseLevels"],
    },
  ],
  orders: [
    {
      label: "Mở bảng đơn & số lượt",
      desc: "Cấp mở và số đơn, số lượt đổi được dùng mỗi ngày.",
      keys: ["unlockLevel", "perDay", "rerollsPerDay"],
    },
    {
      label: "Số món & số lượng yêu cầu",
      desc: "Số đơn vị mỗi món tăng theo cấp và có giới hạn tối đa.",
      keys: ["qtyBase", "qtyLevelDivisor", "qtyMax", "twoItemsLevel"],
    },
    {
      label: "Tiền công & đơn VIP",
      desc: "Hệ số thưởng Xu, XP theo cấp và giới hạn riêng của đơn VIP.",
      keys: ["xuMultiplier", "xpBase", "xpPerLevel", "vip"],
    },
  ],
  mail: [
    {
      label: "Lưu thư & tự hết hạn",
      desc: "Số ngày lưu theo từng nguồn gửi thư.",
      keys: ["expireDays", "adminExpireDays"],
    },
  ],
  social: [
    {
      label: "Kết bạn & mở tương tác",
      desc: "Cấp mở tính năng và số bạn bè tối đa.",
      keys: ["unlockLevel", "maxFriends", "convoyMaxVehicles"],
    },
    {
      label: "Giúp vườn & thả tim",
      desc: "XP mỗi lượt giúp và giới hạn lượt mỗi ngày.",
      keys: ["helpXp", "helpsPerDay", "helpsPerFarmPerDay", "heartsPerDay"],
    },
    {
      label: "Gửi & nhận quà",
      desc: "Lượt gửi, lượt nhận theo ngày và số vật phẩm mỗi lần tặng.",
      keys: ["giftSendPerDay", "giftReceivePerDay", "giftMaxQuantity"],
    },
  ],
  referral: [
    {
      label: "Thưởng mời bạn",
      desc: "Cấp của các mốc phải tăng dần. Mọi mốc dùng chung trần lượt nhận theo ngày Việt Nam.",
      keys: ["enabled", "milestones", "dailyClaimLimit"],
    },
  ],
  marriage: [
    {
      label: "Điều kiện cưới & nhẫn",
      desc: "Cấp mở, điểm thân thiết, thời hạn cầu hôn theo giờ và giá nhẫn.",
      keys: [
        "unlockLevel",
        "minIntimacy",
        "intimacyDailyCap",
        "intimacy",
        "proposalExpireHours",
        "rings",
      ],
    },
    {
      label: "Vườn chung & nhiệm vụ đôi",
      desc: "Số ô rương, điểm thể lực, phần trăm XP và bán kính hiệu ứng theo mét.",
      keys: [
        "sharedChestSlots",
        "coupleCareEnergy",
        "coupleXpBonusPct",
        "heartRangeM",
        "dailyQuest",
      ],
    },
  ],
  retention: [
    { label: "Thành tựu", desc: "Mốc tăng dần trong từng nhóm. Mỗi mốc thưởng tối đa 500 Xu.", keys: ["achievements"] },
    {
      label: "Vòng quay may mắn",
      desc: "Thứ tự 8 ô cố định gồm Xu, Phiếu, hạt giống, Xu, phân thường, Phiếu, Xu, Xu kèm danh hiệu. Tổng tỉ lệ bằng 100%.",
      keys: ["luckySpin"],
    },
    {
      label: "Điểm danh & quay lại",
      desc: "Phần thưởng điểm danh và các mốc nghỉ, nhận lại quà tính bằng ngày.",
      keys: ["loginRewards", "comeback"],
    },
    {
      label: "Danh hiệu & mốc sưu tập",
      desc: "Mã danh hiệu, mục tiêu và phần thưởng theo mốc.",
      keys: ["titles", "collectionMilestones"],
    },
  ],
  steal: [
    {
      label: "Điều kiện & lượt vặt trộm",
      desc: "Cấp mở, thể lực, tỷ lệ sản lượng và giới hạn lượt theo ngày.",
      keys: [
        "unlockLevel",
        "ratio",
        "minYieldExclusive",
        "energyCost",
        "perDay",
        "perFarmPerDay",
        "maxLossPerFarmPerDay",
      ],
    },
    {
      label: "Bắt trộm, tiền phạt & chó canh",
      desc: "Phạt bằng Xu, XP chủ vườn theo lượt và hiệu quả từng bậc chó canh.",
      keys: [
        "caughtLockPerDay",
        "fineBase",
        "finePerLevel",
        "fineMax",
        "fineToOwnerRatio",
        "ownerXpPerCatch",
        "ownerXpCatchesPerDay",
        "dog",
      ],
    },
    {
      label: "Tha thứ, Trả đũa & Tai tiếng",
      desc: "XP khi tha thứ, số ngày chọn trả đũa và hệ số phạt, thời lượng Giúp nhanh, điểm Tai tiếng mỗi lần trộm/giúp và các bậc.",
      keys: [
        "forgiveXp",
        "responseDays",
        "retaliateFineMultiplier",
        "quickHelpSeconds",
        "notorietyPerSteal",
        "notorietyPerHelp",
        "notorietyTiers",
      ],
    },
  ],
  trees: [
    {
      label: "Cây giống & thu hái",
      desc: "Giá giống bằng Xu, thời gian trưởng thành và ra trái theo giây, sản lượng và thể lực mỗi lượt hái.",
      keys: ["harvestEnergy", "wiltAt", "ancientAt", "reviveXu", "dailyLuck", "trees"],
    },
  ],
  chat: [
    {
      label: "Gửi tin & chống spam",
      desc: "Độ dài theo ký tự, khoảng chờ theo ms và số tin trong mỗi cửa sổ.",
      keys: [
        "maxLength",
        "minIntervalMs",
        "windowMs",
        "maxPerWindow",
        "emoteCooldownMs",
      ],
    },
    {
      label: "Xử lý báo cáo & lưu nhật ký",
      desc: "Ngưỡng theo số báo cáo, thời gian cấm theo phút, thời gian lưu theo ngày.",
      keys: [
        "autoMuteReportThreshold",
        "autoMuteWindowMinutes",
        "autoMuteDurationMinutes",
        "logRetentionDays",
        "reportRetentionDays",
      ],
    },
  ],
  wardrobe: [
    { label: "Món lẻ", desc: "Giá Xu, cấp mở và trạng thái bán.", keys: ["items"] },
    { label: "Bộ trang phục", desc: "Giá Xu và cấp mở từng bộ.", keys: ["presets"] },
    { label: "Bộ màu", desc: "Giá Xu theo nhóm màu.", keys: ["palettePriceXu", "specialPaletteItems"] },
  ],
  characters: [
    {
      label: "Danh mục & nhân vật mặc định",
      desc: "Mã mẫu, màu mặc định và lựa chọn ban đầu.",
      keys: ["presets", "defaultPreset"],
    },
    {
      label: "Đổi ngoại hình",
      desc: "Điều kiện đổi, chi phí theo Xu và thời gian chờ tính bằng giây.",
      keys: ["change"],
    },
  ],
  minigame: [
    {
      label: "Trò chơi & địa điểm",
      desc: "Danh mục trò, địa điểm, bậc bàn và luật cho từng trò.",
      keys: ["games", "venues", "tiers", "mole", "quick"],
    },
    {
      label: "Phiếu, Xu & giới hạn thưởng",
      desc: "Số phiếu và Xu, mức cược, tỷ lệ phí và giới hạn thắng ròng.",
      keys: ["economy"],
    },
    {
      label: "Vận hành bàn chơi",
      desc: "Số bàn tối đa, thời hạn giữ ghế và dọn bàn tính theo ms.",
      keys: ["runtime"],
    },
  ],
  events: [
    {
      label: "Lịch, nhiệm vụ & đổi quà",
      desc: "Thời lượng tính theo ngày, mục tiêu theo lượt đóng góp và quà theo số lượng vật phẩm.",
      keys: null,
    },
  ],
};

export const LIVESTOCK_ENTRY_SECTIONS = [
  {
    label: "Con giống & chu kỳ nuôi",
    desc: "Điều kiện mở, giá giống, thời lượng, thức ăn và XP mỗi lứa.",
    keys: [
      "name",
      "unlockLevel",
      "animalCostXu",
      "cycleMinutes",
      "feedPerCycle",
      "xpPerCycle",
    ],
  },
  {
    label: "Thu sản phẩm & xuất chuồng",
    desc: "Sản lượng, số lứa trước khi già và giá bán tính bằng Xu.",
    keys: ["product", "lifespanCycles", "oldMeat", "meat"],
  },
  {
    label: "Sức chứa & nâng bậc chuồng",
    desc: "Mỗi bậc gồm cấp mở, số con tối đa và phí nâng bằng Xu.",
    keys: ["tiers"],
  },
  {
    label: "Thức ăn & công thức tự làm",
    desc: "Giá mỗi bao bằng Xu, số khẩu phần và lượng nông sản cần cho một phần.",
    keys: ["feed"],
  },
] as const satisfies readonly FieldSection[];

// Chú thích đơn vị/cách tính hiện dưới nhãn ô nhập
export const FIELD_HINTS: Record<string, string> = {
  motorbikeUnlockLevel: "Cấp tối thiểu để nâng lên Hạng Máy và nhận đơn bằng xe máy hoặc xe điện. Cần bằng A1.",
  carUnlockLevel: "Cấp tối thiểu để nâng lên Hạng Ô tô và nhận đơn bằng ô tô. Cần bằng B.",
  unlockLevel: "Cấp người chơi cần đạt để mở nội dung này.",
  eventCode: "Để trống nếu suất bán không thuộc riêng một sự kiện.",
  rewardXu: "Số Xu nhận khi hoàn thành.",
  rewardXp: "Số điểm XP nhận khi hoàn thành.",
  target: "Số lượt hoặc số đơn vị phải hoàn thành.",
  xpReward: "Điểm kinh nghiệm nhận mỗi lần thu hoạch.",
  sellXuPerUnit: "Xu nhận được khi bán một đơn vị nông sản.",
  growSeconds: "Số giây từ gieo hạt đến khi cây chín.",
  seedCostXu: "Số Xu mua một hạt giống.",
  harvestQuantity: "Số đơn vị nông sản mỗi lần thu.",
  sellXu: "Số Xu nhận khi bán một đơn vị.",
  animalCostXu: "Số Xu mua một con giống.",
  cycleMinutes:
    "Số phút từ khi bắt đầu một lứa đến khi thu hoạch hoặc xuất chuồng.",
  feedPerCycle: "Số phần thức ăn tiêu thụ trong một lứa.",
  xpPerCycle: "Điểm kinh nghiệm nhận trên một lứa.",
  lifespanCycles: "Số lứa có thể thu sản phẩm trước khi con vật già.",
  wholeXu: "Xu thu được khi bán một con, giữ nguyên con.",
  bagPriceXu: "Số Xu mua một bao thức ăn.",
  portionsPerBag: "Số phần ăn nhận được từ một bao.",
  capacity: "Số con tối đa trong chuồng ở bậc này.",
  quantity: "Số đơn vị vật phẩm.",
  harvestEnergy: "Điểm thể lực tiêu hao mỗi lượt thu hái.",
  priceXu: "Số Xu cần trả.",
  priceGems:
    "Số Lượng cần trả, giá trị null nghĩa là không bán bằng Lượng.",
  speed: "Tốc độ lưu theo mét/giây.",
  rangeM: "Quãng đường tối đa khi đầy năng lượng, tính bằng mét.",
  chargeSeconds: "Số giây để sạc đầy xe điện.",
  reduction: "Tỷ lệ từ 0 đến 1. Ví dụ 0,2 là giảm 20% thời gian.",
  feeRatio: "Tỷ lệ phí từ 0 đến 1. Ví dụ 0,05 là 5%.",
  floorRatio: "Nhân giá NPC với hệ số này để tính giá sàn.",
  ceilRatio: "Nhân giá NPC với hệ số này để tính giá trần.",
  fundHarvestPercent: "Nhập phần trăm trực tiếp, ví dụ 10 là 10%.",
  marketDiscountBps: "Điểm cơ bản, 100 bps là giảm 1%.",
  farmXpBonusBps: "Điểm cơ bản, 100 bps là tăng 1%.",
  bondLevels: "Các mốc điểm thân theo thứ tự bậc tăng dần.",
  growthStageBonds: "Các bậc thân để mở giai đoạn lớn tương ứng.",
  giftBonusMultiplier: "Nhân số lượng quà ngày với hệ số này.",
  cookSeconds: "Số giây từ khi bắt đầu đến khi món chín.",
  startsAt: "Thời điểm bắt đầu bán theo ISO 8601.",
  endsAt: "Thời điểm ngừng bán theo ISO 8601.",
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
  tipByStars: "Theo thứ tự từ 1 đến 5 sao, 0.2 tương ứng 20% cước",
  starThresholds: "Theo thứ tự từ 2 đến 5 sao, điểm nằm trong khoảng 0–1",
  boardRefreshSeconds: "Giây",
  cancelCooldownSeconds: "Giây",
  timeMultiplier:
    "Hạn giao = thời gian chạy bằng xe chậm nhất của hạng × hệ số",
  goodsQuantity: "Số món hàng cần lấy và giao mỗi đơn",
  gardenOrderShare:
    "Xác suất một đơn hàng dùng đồ của người chơi, từ 0 đến 1 (0,25 là 25%)",
};
