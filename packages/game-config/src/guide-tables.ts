import { ACHIEVEMENTS } from "./achievements";
import { SPIN_ITEM, spinLabels } from "./lucky-spin";
import { formatDistance } from "./distance-format";
import { calculatePlotUnlockCost } from "./care";
import type { ConfigDomain, GameplayConfig } from "./config";
import { SHIPPER_CLASS, SHIPPER_CONFIG, SHIPPER_KIND, SHIPPER_MISSION_STREAK, shipperUnlockLevel } from "./shipper";
import { SHIPPER_INCIDENT, SHIPPER_NO_SHOW_CALLS } from "./shipper-incidents";
import { SHIPPER_QUALIFYING_STARS, SHIPPER_TIER_STYLES, SHIPPER_WEEKLY_PLACES } from "./shipper-progression";
import { SEASON_NAMES, WEATHER_NAMES } from "./weather";
import { JOBS_CONFIG, cleanupBagsForShift } from "./jobs";
import { REFERRAL_CURRENCY_LABEL } from "./referral";

/** Mọi ConfigDomain phải được phân loại rõ: hiển thị ở bảng Cẩm Nang ("wiki") hay cấu hình vận hành/động ("internal"). */
export const GUIDE_DOMAIN_STATUS: Record<ConfigDomain, "wiki" | "internal"> = {
  crops: "wiki",
  livestock: "wiki",
  cooking: "wiki",
  energy: "wiki",
  food: "wiki",
  trees: "wiki",
  vehicles: "wiki",
  vehicleUpgrades: "wiki",
  home: "wiki",
  care: "wiki",
  inventory: "wiki",
  shop: "wiki",
  wardrobe: "wiki",
  characters: "wiki",
  minigame: "wiki",
  weather: "wiki",
  shipper: "wiki",
  jobs: "wiki",
  fishing: "wiki",
  marriage: "wiki",
  guild: "wiki",
  pets: "wiki",
  orders: "internal",
  quest: "internal",
  mail: "internal",
  social: "internal",
  referral: "wiki",
  retention: "wiki",
  steal: "internal",
  market: "internal",
  chat: "internal",
  events: "internal",
};

interface GuideTableData {
  id?: string;
  label: string;
  columns: string[];
  rows: (string | number)[][];
}

export interface GameplayConfigSnapshot {
  configVersion: string;
  config: GameplayConfig;
}

let decimalFormat: Intl.NumberFormat | undefined;
let percentFormat: Intl.NumberFormat | undefined;
const number = {
  get format() {
    return (decimalFormat ??= new Intl.NumberFormat("vi-VN")).format;
  },
};
const percent = {
  get format() {
    return (percentFormat ??= new Intl.NumberFormat("vi-VN", {
      style: "percent",
      maximumFractionDigits: 4,
    })).format;
  },
};

function duration(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const rest = seconds % 60;
  return (
    [
      hours && `${number.format(hours)} giờ`,
      minutes && `${minutes} phút`,
      rest && `${rest} giây`,
    ]
      .filter(Boolean)
      .join(" ") || "0 giây"
  );
}

const shipperTime = (minute: number) =>
  `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
const shipperWindow = ({ startMinute, endMinute, fareBonusPct }: {
  startMinute: number; endMinute: number; fareBonusPct: number;
}) => `${shipperTime(startMinute)}–${shipperTime(endMinute)} +${percent.format(fareBonusPct)}`;

export function guideTables(config: GameplayConfig): GuideTableData[] {
  const {
    care,
    characters,
    cooking,
    energy,
    food,
    guild,
    marriage,
    minigame,
    pets,
    referral,
    shipper,
    shop,
    trees,
    weather,
  } = config;
  const seventhPlotCost = calculatePlotUnlockCost(6, care.plotExpand);
  const ticket = minigame.economy.ticket;
  const exam = shipper.drivingExam ?? SHIPPER_CONFIG.drivingExam;
  const ride = shipper.npcRide;
  const cropRows = Object.values(config.crops).map((crop) => [
    crop.name,
    crop.family,
    crop.season ? SEASON_NAMES[crop.season] : "Quanh năm",
    crop.unlockLevel,
    crop.seedCostXu,
    duration(crop.growSeconds),
    crop.harvestQuantity,
    crop.sellXuPerUnit,
    crop.xpReward,
  ]);
  const animalRows = Object.values(config.livestock).flatMap((animal) =>
    animal
      ? [
          [
            animal.name,
            animal.unlockLevel,
            animal.animalCostXu,
            duration(animal.cycleMinutes * 60),
            animal.feedPerCycle,
            animal.xpPerCycle,
            animal.kind === "MEAT" ? 1 : (animal.lifespanCycles ?? "—"),
            animal.meat
              ? `${animal.meat.wholeXu} Xu hoặc ${animal.meat.cut.quantity} × ${animal.meat.cut.name}`
              : animal.oldMeat
                ? `${animal.oldMeat.quantity} × ${animal.oldMeat.name}`
                : "—",
          ],
        ]
      : [],
  );
  const outfitRows = Object.values(characters.presets).flatMap((preset) => {
    const base = preset.basePreset && characters.presets[preset.basePreset];
    return preset.enabled && base
      ? [[preset.name, base.name, preset.unlockLevel, preset.priceXu]]
      : [];
  });
  const tables: GuideTableData[] = [
    {
      id: "moi-ban",
      label: "Mời bạn",
      columns: ["Mục", "Quy định"],
      rows: [
        ["Đăng ký", "Dùng liên kết hoặc nhập mã mời khi tạo tài khoản."],
        ...(referral.enabled
          ? [
              ...referral.milestones.map(({ level, amount, currency }) => [
                `Bạn được mời đạt Cấp ${level}`,
                `${number.format(amount)} ${REFERRAL_CURRENCY_LABEL[currency]}`,
              ]),
              ["Cách nhận", "Người mời bấm nhận từng mốc một lần cho mỗi bạn."],
              ["Lượt nhận mỗi ngày (giờ Việt Nam)", `${referral.dailyClaimLimit} lượt chung cho mọi mốc. Lượt chưa nhận giữ sang hôm sau.`],
            ]
          : [["Phần thưởng", "Chưa mở"]]),
      ],
    },
    {
      id: "jobs",
      label: "Việc làm thêm ngoài phố",
      columns: ["Việc", "Luật ca"],
      rows: [
        ["Dọn rác", `Số túi theo ca: ${Array.from({ length: JOBS_CONFIG.shiftsPerDay }, (_, i) => cleanupBagsForShift(i, config.jobs)).join(" / ")}. Bản đồ hiện tối đa ${config.jobs.cleanupMapHints} túi gần nhất.`],
        ["Phát báo", `Hạn giờ tính theo tuyến đi bộ (${config.jobs.paperDeadline.walkSpeed} m/s), thêm ${config.jobs.paperDeadline.perStopSeconds} giây mỗi điểm, rồi nhân ${config.jobs.paperDeadline.slack}.`],
        ["Đăng ký kinh doanh", `Đạt bậc ${config.jobs.career.business.ownerRank} rồi tới Trung tâm Việc làm. Thuê ${config.jobs.career.business.shopRent} Xu đến đầu thứ Hai. Mỗi ${config.jobs.career.business.playersPerShop} người hoạt động mở một lô, giới hạn ${config.jobs.career.business.minShops}–${config.jobs.career.business.maxShops}. Đăng ký gia hạn và bán đủ ${config.jobs.career.business.renewalHours} giờ để được ưu tiên.`],
        ["Quầy của cư dân", `Nhập số phần, đặt giờ và mở tuyển hoặc tự đứng. Chủ ký quỹ lương và nguyên liệu trước ca. Theo công sau giảm của người làm, doanh thu tối đa ${config.jobs.career.business.salesPct}%, nguyên liệu ${config.jobs.career.business.supplyPct}%, lương ${config.jobs.career.business.payrollPct}%. Thuế ${config.jobs.career.business.salesTaxPct}% doanh thu. Đổi người làm không đặt lại mức giảm lãi của quán trong ngày.`],
        ["Nhà hàng · Ca cùng bạn", `Mời bạn đã học nghề ở Quán Dì Út. Mỗi người chỉ có một lời mời chờ, hết hạn sau ${config.jobs.career.diningInviteSeconds}s, mời lại sau ${config.jobs.career.diningCooldownSeconds}s. Phục vụ ghi món, bếp ra món, phục vụ giao rồi dọn. Ai làm phần nào nhận công phần đó. Bỏ ca mất công. Mất kết nối quá ${config.jobs.career.diningGraceSeconds}s thì Dì Út thay, cuối ca vẫn nhận công đã làm. Không tính công cho phần Dì Út làm.`],
        ["Nhà hàng · Quán Dì Út", `Dùng chung thẻ và điểm. Đứng bếp sơ chế ${config.jobs.career.kitchenPrepSeconds}s, chọn đúng yêu cầu hành, nấu ${config.jobs.career.kitchenSeconds}s rồi ra món. Phục vụ bưng tối đa hai món, dọn bàn để tính phiếu. Từ bậc ${config.jobs.career.changeOrderRank}, khách có thể đổi ý khi lấy món.`],
        ["Pha chế, Bán hàng và Nhà hàng", `Học thử ${config.jobs.career.practiceSeconds} giây · ${config.jobs.career.cups} phiếu trong ${config.jobs.career.shiftSeconds} giây · ${config.jobs.career.careerRanks.map(r => r.pay).join("/")} Xu gốc theo bậc · ${config.jobs.career.cupXp} XP/phiếu.`],
        ["Tổng phiếu trong ngày của ba nghề", [
          ...config.jobs.career.careerRates.map(r => `Từ phiếu ${r.from} nhận ${r.percent}% công gốc`),
          ...config.jobs.career.careerBonuses.map(b => `Phiếu ${b.count} thưởng thêm ${b.xp} XP`),
          "Mỗi phiếu có lương cộng một điểm cho nghề đang làm. Shipper tính riêng.",
        ].join(" · ")],
        ["Phụ quán", `Món đầu ${config.jobs.stallDifficulty.orderSecondsStart} giây, giảm ${config.jobs.stallDifficulty.stepDown} giây mỗi món, tối thiểu ${config.jobs.stallDifficulty.orderSecondsMin} giây. Bấm sai trừ ${config.jobs.stallDifficulty.wrongPenaltySeconds} giây.`],
        ...[JOBS_CONFIG.pour, JOBS_CONFIG.snip, JOBS_CONFIG.repair, JOBS_CONFIG.papers].map((job) => [
          job.name,
          `Cấp ${job.unlockLevel} · ${job.timeLimitSec} giây. Đạt 1 lượt nhận ${job.xuMin} Xu, từ ${job.targetOrders} lượt nhận ${job.xuMax} Xu.`,
        ]),
      ],
    },
    {
      id: "hang-co-ca",
      label: "Hạng cỡ cá",
      columns: ["Hạng", "Mốc tối thiểu trong khoảng cân nặng của loài"],
      rows: config.fishing.trophies.map((rank) => [rank.name, percent.format(rank.minSizeRatio)]),
    },
    {
      label: "Cây trồng",
      columns: [
        "Cây",
        "Họ cây",
        "Mùa",
        "Cấp mở",
        "Giá hạt (Xu)",
        "Thời gian",
        "Thu hoạch",
        "Giá bán (Xu/đơn vị)",
        "XP",
      ],
      rows: cropRows,
    },
    {
      label: "Luân canh và tinh thông",
      columns: ["Thưởng EXP khác họ", "Đồng", "Bạc", "Vàng", "Giảm thời gian mỗi bậc"],
      rows: [[Math.round(care.rotationXpBonus*100)+"%",care.masteryBronze,care.masterySilver,care.masteryGold, Math.round(care.masteryReduction*100)+"%"]],
    },
    {
      label: "Vật nuôi",
      columns: [
        "Vật nuôi",
        "Cấp mở",
        "Giá mua (Xu)",
        "Chu kỳ",
        "Phần ăn mỗi chu kỳ",
        "XP mỗi chu kỳ",
        "Số lứa",
        "Thu cuối vòng đời",
      ],
      rows: animalRows,
    },
    {
      label: "Món ăn",
      columns: [
        "Món",
        "Cấp mở",
        "Thời gian nấu",
        "Hồi Thể lực",
        "Giá bán (Xu)",
        "XP",
      ],
      rows: Object.values(cooking.recipes).map((recipe) => [
        recipe.name,
        recipe.unlockLevel,
        duration(recipe.cookSeconds),
        recipe.energy,
        recipe.sellXu,
        recipe.xp,
      ]),
    },
    {
      label: "Tinh thông từng món",
      columns: ["Bậc", "Lượt nhận cùng món", "Giảm thời gian nấu"],
      rows: [
        ["Đồng", cooking.dishBronze, cooking.bronzeTimePct + "%"],
        ["Bạc", cooking.dishSilver, cooking.silverTimePct + "%"],
        ["Vàng", cooking.dishGold, cooking.goldTimePct + "%"],
      ],
    },
    {
      label: "Mở bếp củi",
      columns: ["Bậc nhà", "Cấp người chơi tối thiểu", "Số lò"],
      rows: Object.entries(cooking.stovesByHouseTier).map(([tier, stoves]) => [
        tier, cooking.unlockLevel, stoves,
      ]),
    },
    {
      label: "Thể lực và hồi phục",
      columns: ["Hoạt động", "Thể lực hoặc thời gian"],
      rows: [
        ["Thể lực tối đa ban đầu", energy.DEFAULT_MAX_ENERGY],
        ["Gieo hạt", `−${energy.PLANT_SEED_COST} Thể lực`],
        ["Tưới, bắt sâu hoặc nhổ cỏ", `−${energy.CARE_PLOT_COST} Thể lực`],
        ["Thu hoạch theo vụ", `−${energy.HARVEST_COST} Thể lực`],
        ["Khế, Táo, Cam", `Héo sau lứa ${trees.wiltAt}, thành Cổ thụ sau lứa ${trees.ancientAt}`],
        ["Cứu cây", `Tự hồi ${trees.reviveXu} Xu, giúp bạn tối đa ${trees.dailyLuck} Lộc/ngày`],
        ["Thu hái cây ăn quả", `−${trees.harvestEnergy} Thể lực`],
        [
          "Hồi tự nhiên 1 Thể lực",
          duration(energy.NATURAL_RECOVER_MINUTES * 60),
        ],
        ["Trần hồi Thể lực từ ăn uống", `${food.dailyCap} mỗi ngày`],
      ],
    },
    {
      label: "Cây ăn quả",
      columns: [
        "Cây",
        "Cấp mở",
        "Nguồn",
        "Giá giống (Xu)",
        "Trưởng thành",
        "Chu kỳ",
        "Sản lượng",
        "Giá bán (Xu/đơn vị)",
        "XP",
      ],
      rows: trees.trees.map((tree) => [
        tree.name,
        tree.unlockLevel,
        { default: "Có sẵn", buy: "Mua", story: "Nhiệm vụ" }[tree.source],
        tree.source === "buy" ? tree.saplingXu : "—",
        duration(tree.matureSeconds),
        duration(tree.cycleSeconds),
        tree.yield,
        tree.sellXuPerUnit,
        tree.xp,
      ]),
    },
    {
      id: "xe-co",
      label: "Xe cộ",
      columns: [
        "Xe",
        "Cấp mở",
        "Giá (Xu)",
        "Giá (Kim cương)",
        "Số chỗ (cả lái xe)",
        "Tốc độ (km/h)",
        "Tầm khi đầy xăng/pin",
        "Thời gian sạc",
      ],
      rows: Object.values(config.vehicles).map((vehicle) => [
        vehicle.name,
        vehicle.unlockLevel,
        vehicle.priceXu,
        vehicle.priceGems ?? "—",
        vehicle.seats,
        Math.round(vehicle.speed * 3.6),
        vehicle.energy === "none" ? "—" : formatDistance(vehicle.rangeM),
        vehicle.chargeSeconds === undefined
          ? "—"
          : duration(vehicle.chargeSeconds),
      ]),
    },
    {
      label: "Nâng cấp nhà",
      columns: [
        "Bậc nhà",
        "Cấp mở",
        "Chi phí (Xu)",
        "Thời gian xây",
        "Số ô rương",
      ],
      rows: config.home.houseLevels.map((level) => [
        level.level,
        level.unlockLevel,
        level.costXu,
        duration(level.buildMinutes * 60),
        level.chestSlots,
      ]),
    },
    {
      label: "Phân bón",
      columns: ["Loại", "Cấp mở", "Giá (Xu)", "Giảm thời gian"],
      rows: Object.values(care.fertilizers).map((fertilizer) => [
        fertilizer.name,
        fertilizer.unlockLevel,
        fertilizer.priceXu,
        percent.format(fertilizer.reduction),
      ]),
    },
    {
      label: "Chăm sóc cây",
      columns: ["Chỉ số", "Giá trị"],
      rows: [
        ["Hệ số thời gian lớn khi bị khô", care.dryMultiplier],
        [
          "Mốc tiến độ có thể thiếu nước",
          percent.format(care.dryAfterFraction),
        ],
        [
          "Thời gian lớn tối thiểu để có thể thiếu nước",
          duration(care.minGrowSecondsForDry),
        ],
        [
          "Thời gian lớn tối thiểu để phát sinh sâu / cỏ",
          duration(care.minGrowSecondsForPests),
        ],
        ["Xác suất có sâu", percent.format(care.pestChance)],
        ["Xác suất có cỏ", percent.format(care.weedChance)],
        ["Thời gian từ chín đến héo", duration(care.witherAfterSeconds)],
        ["Mất sản lượng mỗi vấn đề chưa xử lý", care.penaltyPerIssue],
        ["Cấp mở chăm sóc hàng loạt", care.batchUnlockLevel],
        [
          "Khai hoang ô đất",
          `Mỗi ô mới đắt hơn ô trước ${number.format(care.plotExpand.xuPerIndex)} Xu (ô thứ 7: ${number.format(seventhPlotCost.goldCost)} Xu) + ${number.format(seventhPlotCost.energyCost)} thể lực`,
        ],
      ],
    },
    {
      label: "Nâng cấp túi đồ",
      columns: ["Số ô túi", "Cấp mở", "Chi phí (Xu)"],
      rows: config.inventory.bagUpgrades.map((upgrade) => [
        upgrade.slots,
        upgrade.unlockLevel,
        upgrade.costXu,
      ]),
    },
    {
      label: "Bữa ăn ở cửa hàng",
      columns: ["Bữa ăn", "Giá (Xu)", "Hồi Thể lực"],
      rows: Object.values(shop.meals).map((meal) => [
        meal.name,
        meal.priceXu,
        meal.energy,
      ]),
    },
    {
      label: "Tủ đồ",
      columns: ["Món hoặc bộ", "Cấp mở", "Giá (Xu)"],
      rows: [
        ...Object.values(config.wardrobe.items)
          .filter((i) => i.enabled && !i.presetOnly)
          .map((i) => [i.name, i.unlockLevel, i.priceXu]),
        ...Object.values(config.wardrobe.presets)
          .filter((p) => p.enabled)
          .map((p) => [p.name, p.unlockLevel, p.priceXu]),
        ["Bộ màu thường", "—", config.wardrobe.palettePriceXu.normal],
        ["Bộ màu đặc biệt", "—", config.wardrobe.palettePriceXu.special],
      ],
    },
    {
      label: "Trang phục Tiệm May",
      columns: ["Bộ đồ", "Nhân vật gốc", "Cấp mở", "Giá mua (Xu)"],
      rows: outfitRows,
    },
    {
      label: "Thành tựu",
      columns: ["Hoạt động", "Mốc", "Xu", "Danh hiệu"],
      rows: ACHIEVEMENTS.map(({ code, name, title }) => {
        const { target, rewardXu } = config.retention.achievements[code];
        return [name, target, rewardXu, title?.name ?? "—"];
      }),
    },
    {
      label: `Vòng quay may mắn từ cấp ${config.retention.luckySpin.unlockLevel} (mỗi ngày một lượt)`,
      columns: ["Phần thưởng", "Tỉ lệ"],
      rows: spinLabels(config.retention.luckySpin, config.care.fertilizers[SPIN_ITEM]!.name)
        .map(({ label, percent }) => [label, percent + "%"]),
    },
    {
      label: "Phiếu Giải Trí",
      columns: ["Nguồn", "Số phiếu"],
      rows: [
        ["Trần ngày từ làm thêm và mini-game", ticket.dailyCap],
        [
          "Ô Ăn Quan · Thắng / Hòa / Thua",
          `${ticket.oanquanWin} / ${ticket.draw} / ${ticket.oanquanLose}`,
        ],
        [
          "Cờ Caro · Thắng / Hòa / Thua",
          `${ticket.win} / ${ticket.draw} / ${ticket.lose}`,
        ],
        ...(minigame.mole?.enabled
          ? minigame.mole.rewards.map(({ minScore, tickets }) => [
              `Đuổi Chuột Đồng · Từ ${number.format(minScore)} điểm`,
              tickets,
            ])
          : []),
      ],
    },
    {
      label: "Lời mời chơi hai người",
      columns: ["Hạng mục", "Giới hạn"],
      rows: [
        ["Thời hạn lời mời", `${minigame.runtime.inviteTtlSeconds} giây`],
        ["Lời mời gửi đang chờ mỗi người", minigame.runtime.inviteMaxPending],
        ["Thời gian chờ để rủ lại cùng một người", `${minigame.runtime.invitePairCooldownSeconds} giây`],
      ],
    },
    {
      label: "Thời tiết và mùa vụ",
      columns: ["Chỉ số", "Giá trị"],
      rows: [
        ["Chu kỳ mỗi mùa (4 mùa Xuân / Hạ / Thu / Đông)", `${weather.seasonDays} ngày`],
        ["Khung đổi thời tiết", `${weather.windowHours} giờ`],
        [
          "Tỉ lệ thời tiết",
          `${WEATHER_NAMES.SUNNY} ${weather.weights.SUNNY}% · ${WEATHER_NAMES.CLOUDY} ${weather.weights.CLOUDY}% · ${WEATHER_NAMES.RAINY} ${weather.weights.RAINY}% · ${WEATHER_NAMES.HEATWAVE} ${weather.weights.HEATWAVE}%`,
        ],
        [
          "Nắng gắt · Khô đất sớm / hệ số chậm",
          `${percent.format(weather.heatwave.dryAfterFraction)} tiến độ · ×${weather.heatwave.dryMultiplier}`,
        ],
      ],
    },
    {
      id: "goi-xe-crab",
      label: "Gọi xe Crab",
      columns: ["Hạng mục", "Thông số"],
      rows: [
        ["Cước đi xe", `${number.format(ride.openingXu)} Xu + ${number.format(ride.pricePerMeter)} Xu/m theo tuyến · tối thiểu ${number.format(ride.minimumXu)} Xu`],
        ["Tới nơi ngay", `×${number.format(ride.instantMultiplier)} cước · luôn tính phí`],
        ["Chuyến miễn phí", `${ride.freeTripsPerDay} lượt/ngày dưới cấp ${ride.freeBelowLevel} · làm mới lúc 00:00 giờ Việt Nam`],
        ["Hủy chuyến", `Hoàn toàn bộ trước khi đón. Sau khi đón tính theo quãng đã đi. Chờ ${duration(ride.rideCancelCooldownSeconds)} để đặt lại.`],
      ],
    },
    {
      id: "nghe-shipper",
      label: "Nghề Shipper giao hàng",
      columns: ["Hạng mục", "Thông số"],
      rows: [
        ["Cấp mở / Phí đăng ký nghề", `Cấp ${shipper.unlockLevel} · ${number.format(shipper.registrationFeeXu)} Xu (Văn phòng Phường)`],
        [
          "Đơn hạng Đạp",
          `${formatDistance(shipper.bikeOrders.routeMeters.min)}–${formatDistance(shipper.bikeOrders.routeMeters.max)} · tối đa ${number.format(shipper.bikeOrders.maxFeeXu)} Xu cước`,
        ],
        [
          "Bậc cước theo số đơn giao trong ngày (ngoài nhập môn)",
          shipper.fareTiers.map(({ fromOrder, pct }, index, tiers) => {
            const next = tiers[index + 1];
            return next
              ? `Đơn ${number.format(fromOrder)}–${number.format(next.fromOrder - 1)}: ${percent.format(pct)}`
              : `Từ đơn ${number.format(fromOrder)}: ${percent.format(pct)}`;
          }).join(" · "),
        ],
        [
          "Thưởng XP mốc đơn giao trong ngày",
          shipper.dailyXpMilestones.length
            ? `${shipper.dailyXpMilestones.map(({ orders, xp }) => `${number.format(orders)} đơn: +${number.format(xp)} XP`).join(" · ")}. Mỗi mốc nhận một lần, làm mới lúc 00:00 giờ Việt Nam. Chỉ tính đơn giao thành công ngoài nhập môn.`
            : "Không có",
        ],
        ["XP nền mỗi đơn", `Thường ${shipper.normal.xp} XP · VIP ${shipper.vip.xp} XP`],
        ["Cao điểm theo giờ Việt Nam", shipper.demandByHour.map(shipperWindow).join(" · ") || "Không có"],
        ["Cước đêm / mưa / trần cộng dồn", `${shipperWindow(shipper.nightBonus)} · Mưa +${percent.format(shipper.weatherBonus)} · Tối đa +${percent.format(shipper.maxBonusPct)}`],
        ["Phí dịch vụ Crab", `${percent.format(shipper.platformFeePct)} cước giao sau điều chỉnh`],
        ["Gửi quà cho bạn bè", `Từ cấp ${shipper.parcel.unlockLevel} · ${number.format(shipper.parcel.openingXu)} Xu + ${number.format(shipper.parcel.xuPerMeter)} Xu/m theo tuyến xe, cộng phí ${percent.format(shipper.parcel.feePct)}`],
        ["Ca giao quà", `Mời trong ${duration(shipper.parcel.offerSeconds)} · Tối đa ${shipper.parcel.pairDailyLimit} đơn mỗi cặp người gửi–tài xế mỗi ngày Việt Nam`],
        ["Crab tự giao quà", `Quà vào Hộp thư sau ${duration(shipper.parcel.botMinSeconds)}–${duration(shipper.parcel.botMaxSeconds)} chạy xe, tính theo độ dài tuyến`],
        ["Thể lực mỗi đơn", `${shipper.energyPerOrder} điểm khi giao thành công, gồm cả đơn nhập môn. Thiếu Thể lực vẫn giao được đơn đang chở. Tiêu Thể lực làm giảm No bụng.`],
        ["Chờ lời mời sau chuyến", `Thường ${shipper.offerWaitSeconds} giây · Cao điểm ${shipper.peakOfferWaitSeconds} giây`],
        [
          "Phí nâng hạng hồ sơ",
          `Từ cấp ${shipperUnlockLevel(shipper, SHIPPER_CLASS.MOTO)} · Hạng Máy (bằng A1) ${number.format(shipper.rankUpFeeXu.MOTO)} Xu · Từ cấp ${shipperUnlockLevel(shipper, SHIPPER_CLASS.CAR)} · Hạng Ô tô (bằng B) ${number.format(shipper.rankUpFeeXu.CAR)} Xu`,
        ],
        ["Điều kiện mở đơn VIP", `${shipper.vipReputation} Uy tín và ${number.format(shipper.vipMinRating)} sao trung bình · ×${shipper.vip.multiplier} cước`],
        [
          "M1 · Thưởng chuyến rau đầu tiên (1 lần)",
          `+${number.format(shipper.firstTrip.xu)} Xu · +${shipper.firstTrip.xp} XP · +${shipper.firstTrip.reputation} Uy tín`,
        ],
        ["M2 · Thưởng giao món Dì Út", `+${number.format(shipper.missionRewards.m2.xu)} Xu · +${shipper.missionRewards.m2.xp} XP`],
        ["M1–M4 · Đơn nhập môn", `Tối đa ${number.format(Math.min(shipper.bikeOrders.maxFeeXu, shipper.missionRewards.training.xu))} Xu cước mỗi đơn trước phí · XP nền mỗi đơn: M1–M2 ${shipper.normal.xp}, M3–M4 ${shipper.missionRewards.training.xp}`],
        ["M3 · Chuỗi sao", `${SHIPPER_MISSION_STREAK.count} đơn liên tiếp đạt từ ${SHIPPER_MISSION_STREAK.stars} sao · Thưởng ${number.format(shipper.missionRewards.m3.xu)} Xu và danh hiệu Shipper Tập sự`],
        ["M4 · Thưởng kết ca có lãi", "Thùng hàng cam Crab và mở đơn thường khi đã giao đơn tập sự trong ca"],
        ["M5 · Chở Ông Năm", `${number.format(shipper.missionRewards.m5.xu)} Xu cước trước phí · ${shipper.missionRewards.m5.xp} XP nền`],
        [
          "Tiền boa theo đánh giá",
          shipper.tipByStars.map((pct, i) => `${i + 1} sao: ${percent.format(pct)} cước`).join(" · "),
        ],
        ["Giờ hẹn / Số đơn tính sao trung bình", `${percent.format(shipper.ratingRules.onTimePct)} thời hạn · ${shipper.ratingWindow} đơn đã chấm gần nhất`],
        ["Cách chấm sao", `An toàn ${percent.format(shipper.ratingWeights.safety)} · Đúng giờ ${percent.format(shipper.ratingWeights.punctuality)} · Êm ái ${percent.format(shipper.ratingWeights.comfort)} · Lịch sự ${percent.format(shipper.ratingWeights.courtesy)}`],
        ["Khách quen NPC", `+${shipper.affinityPerDelivery} Độ thân mỗi đơn · Quen sau ${shipper.regularAfter} đơn cho cùng NPC · Quà ${shipper.regularGift.quantity} hạt giống khi đạt mốc và sau mỗi ${shipper.regularGift.every} đơn nữa`],
        ["Bậc nghề Crab", SHIPPER_TIER_STYLES.map(({ label }, index) => `${label}: ${number.format(shipper.tiers[index]!)} đơn`).join(" · ")],
        ["Vua Shipper", `Từ ${shipper.minTrips} đơn đạt ${SHIPPER_QUALIFYING_STARS} sao trở lên trong tuần Việt Nam · Top ${SHIPPER_WEEKLY_PLACES} gắn huy hiệu bảng tên 3D tuần sau`],
        [
          "Đơn Nông sản",
          `Từ Xe đạp trở lên · ${number.format(shipper.rules[SHIPPER_KIND.AGRI].baseXu)} Xu + ${number.format(shipper.rules[SHIPPER_KIND.AGRI].xuPerMeter)} Xu/m · tối thiểu ${shipper.rules[SHIPPER_KIND.AGRI].minSeconds} giây`,
        ],
        ["Đơn Đồ ăn", `Từ Xe đạp trở lên · ${number.format(shipper.rules[SHIPPER_KIND.FOOD].baseXu)} Xu + ${number.format(shipper.rules[SHIPPER_KIND.FOOD].xuPerMeter)} Xu/m · tối thiểu ${shipper.rules[SHIPPER_KIND.FOOD].minSeconds} giây`],
        [
          "Đơn Chở khách",
          `Từ Xe máy / Ô tô trở lên · ${number.format(shipper.rules[SHIPPER_KIND.PASSENGER].baseXu)} Xu + ${number.format(shipper.rules[SHIPPER_KIND.PASSENGER].xuPerMeter)} Xu/m · tối thiểu ${shipper.rules[SHIPPER_KIND.PASSENGER].minSeconds} giây`,
        ],
        ["Đơn riêng Hạng Ô tô", `Khi đang lái ô tô trong ca Crab, khoảng ${percent.format(shipper.carOrders.carOfferChance)} lời mời là đơn riêng · ${shipper.normal.xp} XP nền mỗi đơn`],
        ["Chở nhóm khách", `${shipper.carOrders.minPassengers}–${shipper.carOrders.maxPassengers} khách · chờ ${duration(shipper.carOrders.groupSeconds)} khi đón · cước ×${number.format(shipper.carOrders.groupMultiplier)}`],
        ["Giao hàng cồng kềnh", `Mỗi điểm cần ${shipper.carOrders.bulkySteps} lượt chất hoặc dỡ, ${duration(shipper.carOrders.bulkySeconds)} mỗi lượt · cước ×${number.format(shipper.carOrders.bulkyMultiplier)}`],
        ["Đơn giao hàng", "Quán đưa hàng vào túi khi xác nhận lấy. Hàng đang chở được khóa và sẽ rời túi khi giao, trả, hủy hoặc hết hạn. Tiền đơn tính theo cước."],
        ["Đơn từ vườn", `${percent.format(shipper.gardenOrderShare)} số đơn hàng. Cần có đủ món trong túi lúc nhận và lúc giao. Tiền đơn gồm giá trị hàng và cước.`],
        ["Thời gian chờ sau khi hủy đơn", `${duration(shipper.cancelCooldownSeconds)}${shipper.maintenanceNoPenalty ? " · Hủy đơn bị gián đoạn bởi bảo trì không phải chờ phạt." : ""}`],
        ["Thi bằng tại Trung Tâm Sát Hạch Lái Xe, phố Hai Bà Trưng", `A1 ${number.format(exam.feeXu.A1)} Xu · B ${number.format(exam.feeXu.B)} Xu`],
        ["Xe cần sở hữu trước khi đăng ký thi", "A1: xe máy hoặc xe điện · B: ô tô"],
        ["Điều kiện thi bằng", `A1 đúng ít nhất ${exam.passScore}/${exam.questionCount}, B đúng ít nhất ${exam.passScoreB}/${exam.questionCountB} và đúng câu điểm liệt · Thực hành A1 ${duration(exam.practicalSeconds)} / B ${duration(exam.practicalSecondsB)} · Thi lại sau ${duration(exam.retryCooldown)}`],
        ["Lời mời khi đang trong ca", `${duration(shipper.offerLeaseSeconds)} để nhận · chờ ${duration(shipper.skipBackoffSeconds)} sau khi bỏ qua`],
        ["Tự xác nhận khi dừng ở vòng xanh", `Trong ${shipper.arrivalRadiusM} m · tối đa ${number.format(shipper.arrivalMaxSpeed)} m/s trong ${shipper.arrivalHoldSeconds} giây`],
        ["Thao tác giao nhận nhập môn", shipper.fullHandoffMissions.map((mission) => `M${mission}`).join(", ") || "Giao nhận một chạm"],
        ["Giao tận cửa", `Dừng tại chỗ đỗ, xuống xe và giao trong ${number.format(shipper.handoffRadiusM)} m tính từ cửa`],
        ["Khách từ chối giao trễ", "Nếu dừng tại điểm giao sau hạn, khách từ chối và bạn không nhận cước hay boa. Có hàng từ vườn thì quay lại điểm lấy để kết thúc đơn."],
        ["Chuẩn bị món và mã nhận hàng", `Quán chuẩn bị ${duration(shipper.prepSeconds)} · Mỗi lần sai giảm điểm lịch sự. Sai ${shipper.pinWrongAttempts} lần mất hết điểm lịch sự và khách gọi lại nhắc mã.`],
        ["Lịch sự khi xử lý tình huống", `Từ chối tình huống mà vẫn tiếp tục đơn: mất ${percent.format(shipper.refuseCourtesyLoss)} phần điểm lịch sự trước khi quy ra sao.`],
        ["Tình huống trong đơn thường", `Xác suất ${percent.format(shipper.incidentChance)} mỗi đơn · Crab báo thay đổi trước khi bạn chọn`],
        ["Khách vắng", `Chờ và gọi ${SHIPPER_NO_SHOW_CALLS} lần trong ít nhất ${duration(shipper.incidents[SHIPPER_INCIDENT.NO_SHOW].accept.noShowWaitSeconds)} · bồi hoàn ${percent.format(shipper.incidents[SHIPPER_INCIDENT.NO_SHOW].accept.compensationPct)} cước. Đơn ăn được giữ suất, đơn hàng cần hoàn về điểm lấy.`],
        ["Kiện cồng kềnh / khách say xe", `Kiện hàng giới hạn ${number.format(shipper.incidents.BULKY.accept.speedMps)} m/s · nghỉ cho khách ${duration(shipper.incidents.CARSICK.accept.restSeconds)}`],
      ],
    },
    {
      label: "Kết hôn và farm chung",
      columns: ["Hạng mục", "Thông số"],
      rows: [
        ["Cấp mở / Độ thân thiết tối thiểu", `Cấp ${marriage.unlockLevel} · ${marriage.minIntimacy} điểm (tối đa +${marriage.intimacyDailyCap}/ngày)`],
        ["Hạn lời cầu hôn / Rương Tân Hôn", `${marriage.proposalExpireHours} giờ · ${marriage.sharedChestSlots} ô`],
        ["Chăm vườn & chuồng bạn đời", `${marriage.coupleCareEnergy} Thể lực · +${marriage.coupleXpBonusPct}% XP`],
        [
          "Nhiệm vụ đôi hằng ngày",
          `Mục tiêu ${marriage.dailyQuest.target} lượt · +${marriage.dailyQuest.intimacy} thân thiết · +${number.format(marriage.dailyQuest.rewardXu)} Xu · +${marriage.dailyQuest.rewardTickets} Phiếu`,
        ],
        ...Object.values(marriage.rings).map((ring) => [
          `${ring.name} (${ring.title})`,
          `${number.format(ring.priceXu)} Xu`,
        ]),
      ],
    },
    {
      label: "Hợp tác xã",
      columns: ["Bậc / Giống", "Chi phí (Xu)", "Chi tiết"],
      rows: [
        [
          `Lập Hợp tác xã (từ Cấp ${guild.unlockLevel})`,
          guild.createCostXu,
          `Góp tối đa ${number.format(guild.donationLimitXu)} Xu/ngày · Chăm vườn tối đa ${guild.careLimit} lượt/ngày · Cooldown rời ${guild.leaveCooldownHours} giờ`,
        ],
        ["Ki-ốt phố đi bộ / tuần", guild.kiosk.rentXu, `${guild.kiosk.guestsPerHour} khách/giờ · Giá ${guild.kiosk.kioskPricePercent}% · Thuế ${guild.kiosk.taxPercent}% · Trần ${number.format(guild.kiosk.capXu)} Xu · Khác nhóm +${guild.kiosk.neighborPercent}% (tối đa ${guild.kiosk.bonusCapPercent}%) · Cùng nhóm chia cho 1 + ${guild.kiosk.competitionPercent}% × số quầy cạnh tranh`],
        ...guild.levels.map((lv, idx) => [
          `Cấp ${idx + 1}`,
          lv.upgradeCostXu,
          `${lv.memberLimit} thành viên · ${lv.plots} ô đất · Giảm ${lv.marketDiscountBps / 100}% phí Chợ Trời · +${lv.farmXpBonusBps / 100}% XP nông trại`,
        ]),
        ...Object.values(guild.crops).map((crop) => [
          `Giống thần thoại · ${crop.name}`,
          crop.costXu,
          `${duration(crop.growthSeconds)} · Thu ${number.format(crop.harvestXu)} Xu · +${crop.score} điểm Phú Nông`,
        ]),
      ],
    },
    {
      label: "Phụ kiện thú cưng",
      columns: ["Phụ kiện", "Bậc thân", "Giá (Xu)"],
      rows: Object.values(pets.accessories).map(({ name, minBond, priceXu }) => [name, minBond, priceXu]),
    },
    {
      label: "Trò thú cưng",
      columns: ["Trò", "Bậc thân", "Thời gian chờ"],
      rows: Object.values(pets.tricks).map(({ name, minBond }) => [name, minBond, duration(pets.trickCooldownSeconds)]),
    },
    {
      label: "Giao lưu thú cưng",
      columns: ["Điểm thân mỗi bé", "Lượt mỗi cặp/ngày", "Lượt mỗi người/ngày", "Khoảng cách (m)"],
      rows: [[pets.streetCare.affection, pets.streetCare.pairPerDay, pets.streetCare.totalPerDay, pets.streetCare.rangeM]],
    },
    {
      label: "Thú cưng",
      columns: ["Loài", "Cấp mở", "Giá (Xu)", "Thức ăn (Xu)", "Hiệu ứng khi no"],
      rows: Object.values(pets.species).map((s) => {
        const perks = [
          s.canGuard ? "Giữ vườn chống trộm" : "",
          s.energyRegenBonus > 0 ? `+${percent.format(s.energyRegenBonus)} hồi Thể lực tự nhiên` : "",
          s.walkSpeedBonus > 0 ? `+${percent.format(s.walkSpeedBonus)} tốc độ đi bộ ngoài phố` : "",
          s.pestReduction > 0 ? `−${percent.format(s.pestReduction)} tỉ lệ sâu & cỏ` : "",
        ].filter(Boolean);
        return [
          s.name,
          s.unlockLevel,
          s.priceXu,
          s.foodPriceXu,
          perks.join(" · ") || "Đồng hành",
        ];
      }),
    },
  ];
  return tables.filter(({ rows }) => rows.length > 0);
}

export function formatGuideCell(cell: string | number): string {
  return typeof cell === "number" ? number.format(cell) : cell;
}

function markdownCell(cell: string | number): string {
  return formatGuideCell(cell)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replace(/[\\|`*_[\]~]/g, "\\$&")
    .replace(/\r\n|\r|\n/g, "<br>");
}

export function renderGuideMarkdown({
  config,
  configVersion,
}: GameplayConfigSnapshot): string {
  const tables = guideTables(config).map(({ label, columns, rows }) =>
    [
      `## ${label}`,
      "",
      `| ${columns.map(markdownCell).join(" | ")} |`,
      `| ${columns.map(() => "---").join(" | ")} |`,
      ...rows.map((row) => `| ${row.map(markdownCell).join(" | ")} |`),
    ].join("\n"),
  );
  return [
    "# Bảng số liệu trong game",
    `Phiên bản cấu hình: \`${configVersion}\``,
    ...tables,
  ].join("\n\n");
}
