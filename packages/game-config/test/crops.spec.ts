import { describe, it, expect } from "vitest";
import {
  CROPS_CONFIG,
  DEFAULT_GAMEPLAY_CONFIG,
  HOME_CONFIG,
  INVENTORY_CONFIG,
  getChestSlots,
  STARTING_STATE,
  getLevelMilestone,
  parseConfigPayload,
} from "../src/index";

const crops = Object.values(CROPS_CONFIG);
const allSeasonCrops = crops.filter((crop) => !crop.season);

describe("Config cây trồng v0.3 (task 48)", () => {
  it("có đủ 15 cây trồng quanh năm và bản mặc định qua được schema", () => {
    expect(allSeasonCrops).toHaveLength(15);
    expect(() =>
      parseConfigPayload("crops", DEFAULT_GAMEPLAY_CONFIG.crops),
    ).not.toThrow();
  });

  it("mỗi cấp 1–20 mở tối đa 1 cây quanh năm, cấp mở tăng dần theo thứ tự khai báo", () => {
    const levels = allSeasonCrops.map((c) => c.unlockLevel);
    expect([...levels].sort((a, b) => a - b)).toEqual(levels);
    expect(new Set(levels).size).toBe(levels.length);
    expect(Math.max(...levels)).toBeLessThanOrEqual(20);
  });

  it("mã sản phẩm theo đúng mã hạt (seed_x → crop_x)", () => {
    for (const c of crops)
      expect(c.productCode).toBe(c.code.replace("seed_", "crop_"));
  });

  it("bán thô ≈ ×2 vốn hạt (1,9–2,2)", () => {
    for (const c of crops) {
      const ratio = (c.harvestQuantity * c.sellXuPerUnit) / c.seedCostXu;
      expect(ratio, c.code).toBeGreaterThanOrEqual(1.9);
      expect(ratio, c.code).toBeLessThanOrEqual(2.2);
    }
  });

  it("cây qua đêm (≥ 8 giờ) có Xu/giờ thấp hơn mọi cây ngắn mở trước nó", () => {
    const xuPerHour = (c: (typeof crops)[number]) =>
      ((c.harvestQuantity * c.sellXuPerUnit - c.seedCostXu) * 3600) /
      c.growSeconds;
    const overnight = crops.filter((c) => c.growSeconds >= 8 * 3600);
    expect(overnight.map((c) => c.code)).toEqual(["seed_peanut", "seed_aloe"]);
    for (const o of overnight)
      for (const c of crops.filter(
        (c) => c.growSeconds < 8 * 3600 && c.unlockLevel <= o.unlockLevel,
      ))
        expect(xuPerHour(o), o.code + " vs " + c.code).toBeLessThan(
          xuPerHour(c),
        );
  });

  it("trần ô đất theo bảng v0.3 và không giảm khi lên cấp", () => {
    const plots = Array.from(
      { length: 20 },
      (_, i) => getLevelMilestone(i + 1).unlockedPlotCount,
    );
    expect(plots).toEqual([
      6, 6, 8, 8, 10, 10, 12, 12, 16, 20, 20, 24, 24, 28, 32, 32, 36, 40, 44,
      48,
    ]);
  });

  it("trạng thái khởi đầu 200 Xu + 10 hạt Lúa Mì có bán trong tiệm", () => {
    expect(STARTING_STATE.GOLD).toBe(200);
    expect(STARTING_STATE.ITEMS).toEqual([
      expect.objectContaining({ code: "seed_wheat", quantity: 10 }),
    ]);
    expect(CROPS_CONFIG[STARTING_STATE.ITEMS[0]!.code]).toBeDefined();
  });
});

describe("Nâng nhà (task 35)", () => {
  it("cấp 2 mở rương 40 ô, cấp 3 mở bếp và rương 60 ô; schema hợp lệ", () => {
    expect(HOME_CONFIG.houseLevels).toEqual([
      expect.objectContaining({
        level: 2,
        unlockLevel: 10,
        costXu: 2000,
        buildMinutes: 120,
        chestSlots: 40,
        unlocks: ["chest"],
      }),
      expect.objectContaining({
        level: 3,
        unlockLevel: 15,
        costXu: 6000,
        buildMinutes: 360,
        chestSlots: 60,
        unlocks: ["kitchen"],
      }),
    ]);
    expect(() => parseConfigPayload("home", HOME_CONFIG)).not.toThrow();
  });
});

describe("Túi và rương (task 36)", () => {
  it("nâng túi +5 ô từ 30 lên 50 theo 4 mốc giá và cấp", () => {
    expect(INVENTORY_CONFIG.BASE_SLOTS).toBe(30);
    expect(INVENTORY_CONFIG.bagUpgrades).toEqual([
      { slots: 35, unlockLevel: 8, costXu: 500 },
      { slots: 40, unlockLevel: 10, costXu: 1500 },
      { slots: 45, unlockLevel: 13, costXu: 3000 },
      { slots: 50, unlockLevel: 16, costXu: 5000 },
    ]);
  });

  it("rương theo cấp nhà: cấp 1 chưa có, cấp 2 có 40 ô, cấp 3 có 60 ô", () => {
    expect([1, 2, 3].map((l) => getChestSlots(HOME_CONFIG, l))).toEqual([
      0, 40, 60,
    ]);
  });

  it("schema chặn danh sách bậc sai thứ tự (nhảy cóc mốc túi, rương sai cấp nhà)", () => {
    const [b35, b40, b45, b50] = INVENTORY_CONFIG.bagUpgrades;
    expect(() =>
      parseConfigPayload("inventory", {
        ...INVENTORY_CONFIG,
        bagUpgrades: [b50, b35, b40, b45],
      }),
    ).toThrow(/slots phải tăng dần/);
    expect(() =>
      parseConfigPayload("home", {
        houseLevels: [...HOME_CONFIG.houseLevels].reverse(),
      }),
    ).toThrow(/level phải tăng dần/);
  });
});

it("restores families and mastery settings on legacy payloads", () => {
  const old = Object.fromEntries(crops.map(c => [c.code, {...c, family: undefined}]));
  const parsed = parseConfigPayload("crops",old);
  expect(parsed).toEqual(CROPS_CONFIG);
  expect(new Set(Object.values(parsed).map(c=>c.family)).size).toBe(6);
  const care = {...DEFAULT_GAMEPLAY_CONFIG.care, rotationXpBonus: undefined, masteryGold: undefined};
  expect(parseConfigPayload("care",care)).toEqual(DEFAULT_GAMEPLAY_CONFIG.care);
  expect(()=>parseConfigPayload("care",{...care, masteryGold: 100})).toThrow();
});
