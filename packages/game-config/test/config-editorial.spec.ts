import { formatDistance } from "../src/distance-format";
import { describe, expect, it } from "vitest";
import {
  CONFIG_DOMAINS,
  cookingSeconds,
  dishMastery,
  DEFAULT_GAMEPLAY_CONFIG,
  formatPatchNotes,
  parseConfigPayload,
  parseStoredConfigPayload,
  renderGuideMarkdown,
} from "../src";
import { GUIDE_DOMAIN_STATUS } from "../src/guide-tables";

describe("Published config presentation", () => {
  it("tinh thông bếp theo lượt nhận, không cộng dồn và giữ cấu hình cũ", () => {
    const c = DEFAULT_GAMEPLAY_CONFIG.cooking;
    const { recipes, unlockLevel, stovesByHouseTier } = c;
    expect(parseStoredConfigPayload("cooking", { recipes, unlockLevel, stovesByHouseTier })).toEqual(c);
    for (const [count, tier, reductionPct, target] of [
      [0, 0, 0, 50], [49, 0, 0, 50], [50, 1, 3, 200], [199, 1, 3, 200],
      [200, 2, 6, 600], [599, 2, 6, 600], [600, 3, 10, 600], [601, 3, 10, 600],
    ] as const) {
      expect(dishMastery(count, c)).toEqual({ count, tier, reductionPct, target });
    }
    expect(cookingSeconds(45, 10)).toBe(41);
    expect(dishMastery(20, { ...c, dishBronze: 20, bronzeTimePct: 2 }).reductionPct).toBe(2);
    for (const patch of [{ dishSilver: 50 }, { dishGold: 0 }, { goldTimePct: 100 }, { silverTimePct: 3 }]) {
      expect(() => parseConfigPayload("cooking", { ...c, ...patch })).toThrow();
    }
    expect(renderGuideMarkdown({ config: DEFAULT_GAMEPLAY_CONFIG, configVersion: "cooking@1" })).toContain("Tinh thông từng món");
  });

  it("đọc cấu hình Crab đã lưu mà bỏ trường trần Xu đã nghỉ", () => {
    const shipper = { ...DEFAULT_GAMEPLAY_CONFIG.shipper, fareTiers: [{ fromOrder: 1, pct: 0.8 }] };
    const legacy = { ...shipper, dailyXuCaps: [{ fromLevel: 1, xu: 3600 }] };
    expect(parseStoredConfigPayload("shipper", legacy)).toEqual(shipper);
    expect(() => parseConfigPayload("shipper", legacy)).toThrow();
  });

  it("đọc bản Mời bạn một mốc đã lưu, còn bản publish mới cần danh sách mốc", () => {
    const legacy = {
      enabled: false,
      dailyClaimLimit: 3,
      targetLevel: 10,
      rewardCurrency: "GOLD",
      rewardAmount: 200,
    };
    expect(parseStoredConfigPayload("referral", legacy)).toEqual({
      enabled: false,
      dailyClaimLimit: 3,
      milestones: [{ level: 10, currency: "GOLD", amount: 200 }],
    });
    expect(() => parseConfigPayload("referral", legacy)).toThrow();
  });

  it("kiểm tra số lượng và thứ tự mốc, hiển thị các mức từ bản Published", () => {
    const config = structuredClone(DEFAULT_GAMEPLAY_CONFIG);
    const referral = parseConfigPayload("referral", config.referral);
    const [first, second] = referral.milestones;
    expect(referral.enabled).toBe(true);
    for (const milestones of [
      [],
      [second, first],
      [first, first],
      Array.from({ length: 6 }, (_, i) => ({ ...first, level: 5 + i })),
    ]) {
      expect(() =>
        parseConfigPayload("referral", { ...referral, milestones }),
      ).toThrow("milestones");
    }
    const markdown = renderGuideMarkdown({
      config,
      configVersion: "referral@2",
    });
    expect(markdown).toContain("| Bạn được mời đạt Cấp 5 | 300 Xu |");
    expect(markdown).toContain("| Bạn được mời đạt Cấp 15 | 2.000 Xu |");
    expect(markdown).toContain("3 lượt chung cho mọi mốc.");
  });

  it.each([
    [
      "crops",
      { wheat: { name: "Lúa mì", seedCostXu: 5 } },
      { wheat: { name: "Lúa mì", seedCostXu: 7 } },
      "Cây trồng",
      "Lúa mì · Giá hạt (Xu)",
    ],
    [
      "livestock",
      { COW: { name: "Bò", cycleMinutes: 60 } },
      { COW: { name: "Bò", cycleMinutes: 30 } },
      "Chăn nuôi",
      "Bò · Chu kỳ (phút)",
    ],
    [
      "energy",
      { HARVEST_COST: 3 },
      { HARVEST_COST: 0 },
      "Thể lực",
      "Thể lực khi thu hoạch",
    ],
    [
      "vehicles",
      { car: { name: "Ô tô", priceGems: null } },
      { car: { name: "Ô tô", priceGems: 12 } },
      "Xe cộ",
      "Ô tô · Giá (Kim cương)",
    ],
    [
      "cooking",
      { recipes: { corn: { name: "Ngô nướng", energy: 5 } } },
      { recipes: { corn: { name: "Ngô nướng", energy: 8 } } },
      "Bếp nấu",
      "Ngô nướng · Thể lực",
    ],
    [
      "shop",
      { offers: { a: { name: "Suất A", isActive: false } } },
      { offers: { a: { name: "Suất A", isActive: true } } },
      "Cửa hàng",
      "Suất A · Đang bán",
    ],
  ] as const)(
    "uses Vietnamese group and field labels for %s",
    (domain, before, after, group, label) => {
      expect(formatPatchNotes(domain, before, after)).toContain(group);
      expect(formatPatchNotes(domain, before, after)).toContain(label);
      expect(formatPatchNotes(domain, before, after)).toContain(" → ");
    },
  );

  it("shows additions, removals and exact old/new numbers while ignoring identical entries", () => {
    const before = {
      "a.b": { name: "Giữ", seedCostXu: 0 },
      b: { name: "Bỏ" },
      c: { name: "Y nguyên" },
    };
    const after = {
      "a.b": { name: "Giữ", seedCostXu: 2 },
      d: { name: "Thêm" },
      c: { name: "Y nguyên" },
    };
    const notes = formatPatchNotes("crops", before, after);
    expect(notes).toContain("Giữ · Giá hạt (Xu): 0 → 2");
    expect(notes).toContain("Bỏ: Bỏ → Không có");
    expect(notes).toContain("Thêm: Không có → Thêm");
    expect(notes).not.toContain("Y nguyên");
    expect(formatPatchNotes("crops", before, before)).toContain(
      "Không có thay đổi",
    );
  });

  it("uses the supplied snapshot and escapes Markdown cells", () => {
    const config = structuredClone(DEFAULT_GAMEPLAY_CONFIG);
    config.crops.seed_wheat!.name = "Lúa | mới\nVụ 2";
    config.crops.seed_wheat!.seedCostXu = 421;
    const markdown = renderGuideMarkdown({
      config,
      configVersion: "crops@12.vehicles@1",
    });
    for (const title of [
      "Cây ăn quả",
      "Xe cộ",
      "Nâng cấp nhà",
      "Phân bón",
      "Chăm sóc cây",
      "Thời tiết và mùa vụ",
      "Nghề Shipper giao hàng",
      "Kết hôn và farm chung",
      "Hợp tác xã",
      "Thú cưng",
    ]) {
      expect(markdown).toContain(`## ${title}`);
    }
    expect(markdown).toContain("Hoa Đào Mini");
    expect(markdown).toContain("Xuân");
    expect(markdown).toContain("crops@12.vehicles@1");
    expect(markdown).toContain("Lúa \\| mới<br>Vụ 2");
    expect(markdown).toMatch(/Lúa .* \| Quanh năm \| .* \| 421 \|/);
  });

  it("shows the seventh plot cost using the supplied expansion settings", () => {
    const config = structuredClone(DEFAULT_GAMEPLAY_CONFIG);
    config.care.plotExpand = { xuPerIndex: 32, energy: 7 };

    expect(renderGuideMarkdown({ config, configVersion: "care@2" })).toContain(
      "| Khai hoang ô đất | Mỗi ô mới đắt hơn ô trước 32 Xu (ô thứ 7: 192 Xu) + 7 thể lực |",
    );
  });

  it("uses the supplied Shipper settings for onboarding and separate food fares", () => {
    const config = structuredClone(DEFAULT_GAMEPLAY_CONFIG);
    config.shipper.registrationFeeXu = 123;
    config.shipper.bikeOrders.maxFeeXu = 25;
    config.shipper.normal.xp = 36;
    config.shipper.missionRewards.training = { xu: 40, xp: 21 };
    config.shipper.dailyXpMilestones = [{ orders: 6, xp: 120 }];
    config.shipper.fareTiers = [{ fromOrder: 1, pct: 1 }, { fromOrder: 8, pct: 0.5 }];
    config.shipper.bikeOrders.routeMeters = { min: 400, max: 1500 };
    config.shipper.ratingWeights = { safety: 0.3, punctuality: 0.3, comfort: 0.2, courtesy: 0.2 };
    config.shipper.drivingExam.feeXu.A1 = 321;
    config.shipper.rules.FOOD = {
      ...config.shipper.rules.FOOD,
      xuPerMeter: 1.25,
      minSeconds: 101,
    };

    const markdown = renderGuideMarkdown({ config, configVersion: "shipper@2" });
    expect(markdown).toContain("123 Xu (Văn phòng Phường)");
    expect(markdown).toContain("Tối đa 25 Xu cước mỗi đơn");
    expect(markdown).toContain("XP nền mỗi đơn: M1–M2 36, M3–M4 21");
    expect(markdown).toContain("| Đơn Đồ ăn | Từ Xe đạp trở lên · 100 Xu + 1,25 Xu/m · tối thiểu 101 giây |");
    expect(markdown).toContain("6 đơn: +120 XP. Mỗi mốc nhận một lần");
    expect(markdown).toContain("400 m–1,5 km");
    expect(markdown).toContain("Đơn 1–7: 100% · Từ đơn 8: 50%");
    expect(markdown).toContain("Êm ái 20% · Lịch sự 20%");
    expect(markdown).toContain("A1 321 Xu");
  });

  it("covers every ConfigDomain in GUIDE_DOMAIN_STATUS and Vietnamese patch notes", () => {
    expect(Object.keys(GUIDE_DOMAIN_STATUS).sort()).toEqual(
      [...CONFIG_DOMAINS].sort(),
    );
    for (const domain of CONFIG_DOMAINS) {
      expect(["wiki", "internal"]).toContain(GUIDE_DOMAIN_STATUS[domain]);
      const notes = formatPatchNotes(domain, { _probe: 1 }, { _probe: 2 });
      expect(notes).toContain("1 → 2");
    }
  });
});

it.each([
  [0, "0 m"],
  [349.7, "350 m"],
  [999.4, "999 m"],
  [999.6, "1,0 km"],
  [1000, "1,0 km"],
  [1234, "1,2 km"],
])("định dạng %s mét thành %s", (meters, expected) => {
  expect(formatDistance(meters)).toBe(expected);
});
