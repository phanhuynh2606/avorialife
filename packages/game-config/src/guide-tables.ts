import type { ConfigDomain, GameplayConfig } from "./config";

/** Mọi ConfigDomain phải được phân loại rõ: hiển thị ở bảng Cẩm Nang ("wiki") hay cấu hình vận hành/động ("internal"). */
export const GUIDE_DOMAIN_STATUS: Record<ConfigDomain, "wiki" | "internal"> = {
  crops: "wiki",
  livestock: "wiki",
  cooking: "wiki",
  energy: "wiki",
  food: "wiki",
  trees: "wiki",
  vehicles: "wiki",
  home: "wiki",
  care: "wiki",
  inventory: "wiki",
  shop: "wiki",
  characters: "wiki",
  minigame: "wiki",
  orders: "internal",
  quest: "internal",
  mail: "internal",
  social: "internal",
  retention: "internal",
  steal: "internal",
  market: "internal",
  chat: "internal",
  events: "internal",
};

interface GuideTableData {
  label: string;
  columns: string[];
  rows: (string | number)[][];
}

export interface GameplayConfigSnapshot {
  configVersion: string;
  config: GameplayConfig;
}

const number = new Intl.NumberFormat("vi-VN");
const percent = new Intl.NumberFormat("vi-VN", {
  style: "percent",
  maximumFractionDigits: 4,
});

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

export function guideTables(config: GameplayConfig): GuideTableData[] {
  const { care, characters, cooking, energy, food, minigame, shop, trees } =
    config;
  const ticket = minigame.economy.ticket;
  const cropRows = Object.values(config.crops).map((crop) => [
    crop.name,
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
      label: "Cây trồng",
      columns: [
        "Cây",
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
      label: "Vật nuôi",
      columns: [
        "Vật nuôi",
        "Cấp mở",
        "Giá mua (Xu)",
        "Chu kỳ",
        "Phần ăn mỗi chu kỳ",
        "XP mỗi chu kỳ",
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
      label: "Thể lực và hồi phục",
      columns: ["Hoạt động", "Thể lực hoặc thời gian"],
      rows: [
        ["Thể lực tối đa ban đầu", energy.DEFAULT_MAX_ENERGY],
        ["Gieo hạt", `−${energy.PLANT_SEED_COST} Thể lực`],
        ["Tưới, bắt sâu hoặc nhổ cỏ", `−${energy.CARE_PLOT_COST} Thể lực`],
        ["Thu hoạch theo vụ", `−${energy.HARVEST_COST} Thể lực`],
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
      label: "Xe cộ",
      columns: [
        "Xe",
        "Cấp mở",
        "Giá (Xu)",
        "Giá (Kim cương)",
        "Tốc độ (m/s)",
        "Quãng đường (m)",
        "Thời gian sạc",
      ],
      rows: Object.values(config.vehicles).map((vehicle) => [
        vehicle.name,
        vehicle.unlockLevel,
        vehicle.priceXu,
        vehicle.priceGems ?? "—",
        vehicle.speed,
        vehicle.energy === "none" ? "—" : vehicle.rangeM,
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
      label: "Trang phục Tiệm May",
      columns: ["Bộ đồ", "Nhân vật gốc", "Cấp mở", "Giá mua (Xu)"],
      rows: outfitRows,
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
