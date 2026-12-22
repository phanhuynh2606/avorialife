import { cropMastery, rotationBonus, CARE_CONFIG as rules } from "@avoria/game-config";
import { describe, it, expect, vi } from "vitest";
import {
  PlantCropUseCase,
  CarePlotUseCase,
  HarvestCropUseCase,
  ClearPlotUseCase,
  ExpandPlotUseCase,
  FertilizePlotUseCase,
  GetHomePlotsUseCase,
  FarmingRepository,
  FarmPlotEntity,
  FarmingPlayerState,
} from "../src/farming";
import { BatchFarmUseCase } from "../src/farming/batch";
import {
  CROPS_CONFIG,
  DEFAULT_GAMEPLAY_CONFIG,
  ENERGY_CONFIG,
  CARE_CONFIG,
  SEASONAL_CROPS,
  WEATHER_CONFIG,
  wateredHarvestDue,
  calculateXpGain,
  rollPlotIssues,
  testConfigReader,
} from "@avoria/game-config";

const cfg = testConfigReader(DEFAULT_GAMEPLAY_CONFIG);

const weatherEpoch = Date.parse(WEATHER_CONFIG.epoch);
const worldAt = (seconds: number) => new Date(weatherEpoch + seconds * 1000);
const controlledWeather = (code: keyof typeof WEATHER_CONFIG.weights) => testConfigReader({
  ...DEFAULT_GAMEPLAY_CONFIG,
  weather: { ...WEATHER_CONFIG, weights: { SUNNY: 0, CLOUDY: 0, RAINY: 0, HEATWAVE: 0, [code]: 100 } },
});

describe("weather and seasonal farming", () => {
  const input = { playerId: "p_123", plotIndex: 0 };

  it.each(SEASONAL_CROPS.map((crop, index) => [crop, index] as const))(
    "allows $season planting only in season, and harvesting after it ends",
    async (crop, index) => {
      const config = controlledWeather("SUNNY");
      const { repo } = createMockFarmingRepo({ player: { level: 8 } });
      const plant = new PlantCropUseCase(repo, config);
      const plantInput = { ...input, cropKey: crop.code };
      const tomorrow = worldAt((index + 1) * 604_800);
      await expect(plant.execute(plantInput, tomorrow)).rejects.toThrow("Chưa đến mùa");
      const { plot } = await plant.execute(plantInput, new Date(tomorrow.getTime() - 1000));
      const result = await new HarvestCropUseCase(repo, config).execute(input, plot.harvestDueAt!);
      expect(result.harvestedCrop.code).toBe(crop.productCode);
    },
  );

  it("uses approved heat modifiers and allows the usual manual watering formula", async () => {
    const config = controlledWeather("HEATWAVE");
    const { repo } = createMockFarmingRepo({ player: { level: 8 } });
    const growSeconds = CROPS_CONFIG.seed_corn!.growSeconds;
    const planted = await new PlantCropUseCase(repo, config).execute({ ...input, cropKey: "seed_corn" }, worldAt(0));
    const heatDue = worldAt(growSeconds * (0.35 + 0.65 * 1.4));
    expect(planted.plot.harvestDueAt).toEqual(heatDue);
    const plots = new GetHomePlotsUseCase(repo, config);
    const drySeconds = growSeconds * 0.35;
    expect((await plots.execute(input.playerId, worldAt(drySeconds - 1))).plots[0]?.hasWater).toBe(true);
    expect((await plots.execute(input.playerId, worldAt(drySeconds))).plots[0]?.hasWater).toBe(false);
    const { plot } = await new CarePlotUseCase(repo, config).execute({ ...input, action: "WATER" }, worldAt(drySeconds));
    expect(plot.harvestDueAt).toEqual(worldAt(growSeconds));
  });

  it("slows dry growth when a heatwave arrives after the soil is already dry", async () => {
    const { repo } = createMockFarmingRepo({ player: { level: 8 } });
    const plantedSeconds = 15 * 3600 - 400;
    const planted = await new PlantCropUseCase(repo, cfg).execute(
      { ...input, cropKey: "seed_corn" }, worldAt(plantedSeconds),
    );
    expect(planted.plot.harvestDueAt).toEqual(worldAt(plantedSeconds + 708));
    const watered = await new CarePlotUseCase(repo, cfg).execute(
      { ...input, action: "WATER" }, worldAt(plantedSeconds + 350),
    );
    expect(watered.plot.harvestDueAt).toEqual(worldAt(plantedSeconds + 610));
  });

  it("applies an earlier rain window once without charging energy or writing during reads", async () => {
    const { repo } = createMockFarmingRepo({ player: { level: 8 } });
    const plantedAt = worldAt(20_400);
    const { plot } = await new PlantCropUseCase(repo, cfg).execute({ ...input, cropKey: "seed_tomato" }, plantedAt);
    const rawDue = plot.harvestDueAt!;
    const rainAt = worldAt(21_600);
    const expectedDue = wateredHarvestDue(rawDue, rainAt, CARE_CONFIG);
    // Tomato matures after rain only if it was planted late enough for the dry penalty to remain.
    const read = new GetHomePlotsUseCase(repo, cfg);
    const harvest = vi.spyOn(repo, "harvestCrop");
    const care = vi.spyOn(repo, "carePlot");
    await expect(new CarePlotUseCase(repo, cfg).execute({ ...input, action: "WATER" }, rainAt)).rejects.toThrow("còn ẩm");
    expect(care).not.toHaveBeenCalled();
    const ready = await read.execute(input.playerId, expectedDue);
    expect(ready.plots[0]).toMatchObject({ hasWater: true, status: "READY", harvestDueAt: expectedDue });
    expect((await repo.getPlot(input.playerId, 0))?.plot).toMatchObject({ hasWater: false, harvestDueAt: rawDue });
    await new HarvestCropUseCase(repo, cfg).execute(input, expectedDue);
    expect(harvest.mock.calls[0]?.[0]).toMatchObject({ expectedDueAt: rawDue, expectedPlantedAt: plantedAt });
  });
});

function createMockFarmingRepo(initialOverrides?: {
  player?: Partial<FarmingPlayerState>;
  plot?: Partial<FarmPlotEntity>;
  mastery?: Record<string, number>;
  hasSeed?: boolean;
}) {
  const player: FarmingPlayerState = {
    id: "p_123",
    level: 1,
    currentXp: 0n,
    energy: 100,
    maxEnergy: 100,
    reputation: 0,
    gold: 1000n,
    ...initialOverrides?.player,
  };

  const plot: FarmPlotEntity = {
    id: "plot_1",
    homeId: "home_1",
    plotIndex: 0,
    cropKey: null,
    plantedAt: null,
    harvestDueAt: null,
    hasBug: false,
    hasWeed: false,
    hasWater: false,
    status: "EMPTY",
    fertilized: false,
    configVersion: null,
    stolenCount: 0,
    updatedAt: new Date(),
    ...initialOverrides?.plot,
  };

  let hasSeed = initialOverrides?.hasSeed ?? true;

  const repo: FarmingRepository = {
    async getPlayerWithHomeAndPlots(playerId: string) {
      if (playerId !== player.id) return null;
      return {
        player,
        home: { id: "home_1", houseLevel: 1 },
        plots: [plot],
      };
    },

    async getPlot(playerId: string, plotIndex: number) {
      if (playerId !== player.id || plotIndex !== plot.plotIndex) return null;
      return {
        player,
        plot,
        mastery: initialOverrides?.mastery,
        hasItemInInventory: () => hasSeed,
      };
    },

    async plantCrop(params) {
      player.energy -= params.energyCost;
      plot.cropKey = params.cropKey;
      plot.plantedAt = params.plantedAt;
      plot.harvestDueAt = params.harvestDueAt;
      plot.status = "GROWING";
      plot.configVersion = params.configVersion;
      plot.weatherVersion = params.weatherVersion;
      plot.hasWater = false;
      plot.hasBug = params.hasBug;
      plot.hasWeed = params.hasWeed;
      plot.fertilized = false;
      return {
        plot,
        remainingEnergy: player.energy,
      };
    },

    async carePlot(params) {
      player.energy -= params.energyCost;
      const xp = calculateXpGain(
        player.level,
        player.currentXp,
        params.xpGained,
      );
      player.level = xp.newLevel;
      player.currentXp = xp.newXp;
      player.reputation += xp.reputationGained;
      if (params.action === "WATER") {
        plot.hasWater = true;
        if (params.harvestDueAt) plot.harvestDueAt = params.harvestDueAt;
      }
      if (params.action === "CURE_BUG") plot.hasBug = false;
      if (params.action === "WEED") plot.hasWeed = false;
      return {
        plot,
        remainingEnergy: player.energy,
        level: player.level,
        currentXp: player.currentXp,
        reputation: player.reputation,
      };
    },

    async harvestCrop(params) {
      player.energy -= params.energyCost;
      const xp = calculateXpGain(
        player.level,
        player.currentXp,
        params.xpGained,
      );
      player.level = xp.newLevel;
      player.currentXp = xp.newXp;
      player.reputation += xp.reputationGained;
      plot.cropKey = null;
      plot.plantedAt = null;
      plot.harvestDueAt = null;
      plot.status = "EMPTY";
      plot.hasWater = false;
      plot.hasBug = false;
      plot.hasWeed = false;
      return {
        plot,
        remainingEnergy: player.energy,
        level: player.level,
        currentXp: player.currentXp,
        reputation: player.reputation,
        reputationGained: xp.reputationGained,
      };
    },

    async clearPlot(params) {
      player.energy -= params.energyCost;
      plot.cropKey = null;
      plot.plantedAt = null;
      plot.harvestDueAt = null;
      plot.status = "EMPTY";
      plot.hasWater = false;
      plot.hasBug = false;
      plot.hasWeed = false;
      return {
        plot,
        remainingEnergy: player.energy,
      };
    },

    async fertilizePlot(params) {
      player.energy -= params.energyCost;
      plot.fertilized = true;
      plot.harvestDueAt = params.harvestDueAt;
      plot.hasWater = params.hasWater;
      return { plot, remainingEnergy: player.energy };
    },

    async expandPlot(params) {
      player.energy -= params.energyCost;
      player.gold = (player.gold ?? 0n) - params.goldCost;
      const newPlot: FarmPlotEntity = {
        id: `plot_${params.plotIndex}`,
        homeId: "home_1",
        plotIndex: params.plotIndex,
        cropKey: null,
        plantedAt: null,
        harvestDueAt: null,
        hasBug: false,
        hasWeed: false,
        hasWater: false,
        status: "EMPTY",
        fertilized: false,
        configVersion: null,
        stolenCount: 0,
        updatedAt: new Date(),
      };
      return {
        plot: newPlot,
        remainingEnergy: player.energy,
        remainingGold: player.gold,
      };
    },
  };

  return { repo, player, plot };
}

describe("Domain: PlantCropUseCase", () => {
  it("locks the gold duration at planting", async () => {
    const {repo} = createMockFarmingRepo({mastery: {seed_wheat: 600}});
    const now = new Date("2026-11-11T12:00:00Z");
    const {plot} = await new PlantCropUseCase(repo, cfg).execute(
      {playerId:"p_123", plotIndex:0, cropKey:"seed_wheat"}, now,
    );
    expect(plot.harvestDueAt?.getTime()).toBe(now.getTime() + 102000);
  });

  it("should plant seed successfully and calculate harvest timestamp correctly", async () => {
    const { repo } = createMockFarmingRepo();
    const useCase = new PlantCropUseCase(repo, cfg);
    const now = new Date("2026-11-11T12:00:00Z");

    const result = await useCase.execute(
      { playerId: "p_123", plotIndex: 0, cropKey: "seed_wheat" },
      now,
    );

    expect(result.remainingEnergy).toBe(98);
    expect(result.plot.status).toBe("GROWING");
    expect(result.plot.cropKey).toBe("seed_wheat");
    // Gieo xong đất ẩm; Lúa Mì 120 giây ngắn hơn ngưỡng khô nên chín đúng 120 giây
    expect(result.plot.harvestDueAt?.getTime()).toBe(
      now.getTime() + 120 * 1000,
    );
  });

  it("should reject planting when player level is insufficient for crop", async () => {
    const { repo } = createMockFarmingRepo({ player: { level: 1 } });
    const useCase = new PlantCropUseCase(repo, cfg);

    // Dâu Tây (seed_strawberry) yêu cầu Level 5
    await expect(
      useCase.execute({
        playerId: "p_123",
        plotIndex: 0,
        cropKey: "seed_strawberry",
      }),
    ).rejects.toThrow(/chưa đạt mốc yêu cầu/);
  });

  it("should reject planting when player has insufficient energy", async () => {
    const { repo } = createMockFarmingRepo({ player: { energy: 1 } });
    const useCase = new PlantCropUseCase(repo, cfg);

    await expect(
      useCase.execute({
        playerId: "p_123",
        plotIndex: 0,
        cropKey: "seed_wheat",
      }),
    ).rejects.toThrow(/Không đủ thể lực/);
  });

  it("should reject planting when plot is already occupied", async () => {
    const { repo } = createMockFarmingRepo({ plot: { status: "GROWING" } });
    const useCase = new PlantCropUseCase(repo, cfg);

    await expect(
      useCase.execute({
        playerId: "p_123",
        plotIndex: 0,
        cropKey: "seed_wheat",
      }),
    ).rejects.toThrow(/đang có cây trồng/);
  });

  it("should reject planting when seed is not in inventory", async () => {
    const { repo } = createMockFarmingRepo({ hasSeed: false });
    const useCase = new PlantCropUseCase(repo, cfg);

    await expect(
      useCase.execute({
        playerId: "p_123",
        plotIndex: 0,
        cropKey: "seed_wheat",
      }),
    ).rejects.toThrow(/Không tìm thấy hạt giống/);
  });
});

describe("Domain: CarePlotUseCase", () => {
  it("should water dry plot, deduct 1 energy and reward 2 XP", async () => {
    // Ngô 600 giây gieo 400 giây trước: đã qua mốc khô 300 giây
    const now = new Date("2026-11-11T12:00:00Z");
    const { repo } = createMockFarmingRepo({
      plot: { status: "GROWING", hasWater: false, cropKey: "seed_corn", configVersion: 1, plantedAt: new Date(now.getTime() - 400_000), harvestDueAt: new Date(now.getTime() + 275_000) },
    });
    const useCase = new CarePlotUseCase(repo, cfg);

    const result = await useCase.execute(
      { playerId: "p_123", plotIndex: 0, action: "WATER" },
      now,
    );

    expect(result.remainingEnergy).toBe(99);
    expect(result.plot.hasWater).toBe(true);
    expect(result.xpGained).toBe(2);
    expect(result.currentXp).toBe(2n);
  });

  it("should reject watering while soil is still moist", async () => {
    // Ngô gieo 100 giây trước: chưa tới mốc khô 300 giây
    const now = new Date("2026-11-11T12:00:00Z");
    const { repo } = createMockFarmingRepo({
      plot: { status: "GROWING", hasWater: false, cropKey: "seed_corn", configVersion: 1, plantedAt: new Date(now.getTime() - 100_000), harvestDueAt: new Date(now.getTime() + 575_000) },
    });
    const useCase = new CarePlotUseCase(repo, cfg);

    await expect(
      useCase.execute({ playerId: "p_123", plotIndex: 0, action: "WATER" }, now),
    ).rejects.toThrow(/còn ẩm/);
  });

  it("should cure bug when plot has bugs", async () => {
    const { repo } = createMockFarmingRepo({
      plot: { status: "GROWING", hasBug: true },
    });
    const useCase = new CarePlotUseCase(repo, cfg);

    const result = await useCase.execute({
      playerId: "p_123",
      plotIndex: 0,
      action: "CURE_BUG",
    });

    expect(result.plot.hasBug).toBe(false);
    expect(result.xpGained).toBe(2);
  });

  it("should reject care when crop has already matured (READY)", async () => {
    const dueTime = new Date("2026-11-11T12:00:00Z");
    const { repo } = createMockFarmingRepo({
      plot: { status: "GROWING", harvestDueAt: dueTime, hasWater: false },
    });
    const useCase = new CarePlotUseCase(repo, cfg);

    // Thời điểm sau khi cây chín: cấm chăm sóc để farm EXP
    const afterDue = new Date("2026-11-11T12:01:00Z");
    await expect(
      useCase.execute(
        { playerId: "p_123", plotIndex: 0, action: "WATER" },
        afterDue,
      ),
    ).rejects.toThrow(
      /Chỉ có thể chăm sóc khi cây đang trong giai đoạn phát triển/,
    );
  });

  it("should reject care when plot is withered", async () => {
    const { repo } = createMockFarmingRepo({
      plot: { status: "WITHERED", hasWater: false },
    });
    const useCase = new CarePlotUseCase(repo, cfg);

    await expect(
      useCase.execute({ playerId: "p_123", plotIndex: 0, action: "WATER" }),
    ).rejects.toThrow(
      /Chỉ có thể chăm sóc khi cây đang trong giai đoạn phát triển/,
    );
  });
});

describe("Domain: HarvestCropUseCase (Server-Authoritative Anti-Cheat)", () => {
  const plantedTime = new Date("2026-11-11T12:00:00Z");
  const dueTime = new Date("2026-11-11T12:02:00Z"); // 120s later for wheat

  it("should reject harvest when crop is withered", async () => {
    const { repo } = createMockFarmingRepo({
      plot: {
        status: "WITHERED",
        cropKey: "seed_wheat",
        plantedAt: plantedTime,
        harvestDueAt: dueTime,
      },
    });
    const useCase = new HarvestCropUseCase(repo, cfg);

    await expect(
      useCase.execute({ playerId: "p_123", plotIndex: 0 }),
    ).rejects.toThrow(/Cây trồng đã bị héo úa, không thể thu hoạch/);
  });

  it("should reject premature harvest before harvestDueAt timestamp", async () => {
    const { repo } = createMockFarmingRepo({
      plot: {
        status: "GROWING",
        cropKey: "seed_wheat",
        plantedAt: plantedTime,
        harvestDueAt: dueTime,
      },
    });
    const useCase = new HarvestCropUseCase(repo, cfg);

    // Thử gian lận thu hoạch sau 60s (chưa đủ 120s)
    const earlyTime = new Date("2026-11-11T12:01:00Z");

    await expect(
      useCase.execute({ playerId: "p_123", plotIndex: 0 }, earlyTime),
    ).rejects.toThrow(/Cây trồng chưa chín, vui lòng đợi thêm 60 giây/);
  });

  it.each([[null,10], ["Ngũ cốc",10], ["Rau củ",11]] as const)("harvests wheat after %s with rounded XP", async (lastFamily, expected) => {
    const { repo } = createMockFarmingRepo({
      plot: {
        lastFamily,
        status: "GROWING",
        cropKey: "seed_wheat",
        plantedAt: plantedTime,
        harvestDueAt: dueTime,
      },
    });
    const useCase = new HarvestCropUseCase(repo, cfg);

    // Thời điểm thu hoạch hợp lệ (sau 121s)
    const harvestTime = new Date("2026-11-11T12:02:01Z");

    const result = await useCase.execute(
      { playerId: "p_123", plotIndex: 0 },
      harvestTime,
    );

    expect(result.harvestedCrop.code).toBe("crop_wheat");
    expect(result.harvestedCrop.quantity).toBe(2);
    expect(result.xpGained).toBe(expected);
    expect(result.remainingEnergy).toBe(98); // 100 - 2
    expect(result.plot.status).toBe("EMPTY");
    expect(result.plot.cropKey).toBeNull();
  });

  it("should trigger level up when harvest XP crosses requirement", async () => {
    const { repo } = createMockFarmingRepo({
      player: { level: 1, currentXp: 95n }, // Cần 100 XP để lên Lv 2
      plot: {
        status: "GROWING",
        cropKey: "seed_wheat", // 10 XP
        plantedAt: plantedTime,
        harvestDueAt: dueTime,
      },
    });
    const useCase = new HarvestCropUseCase(repo, cfg);

    const result = await useCase.execute(
      { playerId: "p_123", plotIndex: 0 },
      new Date("2026-11-11T12:05:00Z"),
    );

    // 95 + 10 = 105 XP -> Lên Lv 2, dư 5 XP
    expect(result.newLevel).toBe(2);
    expect(result.newXp).toBe(5n);
  });
});

describe("Domain: GetHomePlotsUseCase", () => {
  it("should dynamically resolve status to READY when harvest timestamp has passed", async () => {
    const now = new Date("2026-11-11T13:00:00Z");
    const { repo } = createMockFarmingRepo({
      plot: {
        status: "GROWING",
        cropKey: "seed_wheat",
        harvestDueAt: new Date("2026-11-11T12:02:00Z"), // Đã chín lúc 12:02
      },
    });
    const useCase = new GetHomePlotsUseCase(repo, cfg);

    const result = await useCase.execute("p_123", now);
    expect(result.plots[0].status).toBe("READY");
  });

  it("should keep status as GROWING when harvest timestamp has not arrived yet", async () => {
    const now = new Date("2026-11-11T12:01:00Z");
    const { repo } = createMockFarmingRepo({
      plot: {
        status: "GROWING",
        cropKey: "seed_wheat",
        harvestDueAt: new Date("2026-11-11T12:02:00Z"), // Chưa chín
      },
    });
    const useCase = new GetHomePlotsUseCase(repo, cfg);

    const result = await useCase.execute("p_123", now);
    expect(result.plots[0].status).toBe("GROWING");
  });
});

describe("Domain: ClearPlotUseCase", () => {
  it("không nhổ cây khác đã được gieo trong cùng ô", async () => {
    const plantedAt = new Date("2026-11-11T12:00:00Z");
    const { repo } = createMockFarmingRepo({
      plot: { status: "GROWING", cropKey: "seed_wheat", plantedAt, harvestDueAt: new Date("2026-11-11T12:30:00Z") },
    });
    const clear = vi.spyOn(repo, "clearPlot");
    await expect(new ClearPlotUseCase(repo, cfg).execute({
      playerId: "p_123", plotIndex: 0, uproot: true, plantedAt: new Date(plantedAt.getTime() - 1000),
    }, plantedAt)).rejects.toThrow(/đã thay đổi/);
    expect(clear).not.toHaveBeenCalled();
  });

  it("should clear withered plot successfully and deduct 1 energy", async () => {
    const { repo, player } = createMockFarmingRepo({
      plot: {
        status: "WITHERED",
        cropKey: "seed_wheat",
      },
    });
    const useCase = new ClearPlotUseCase(repo, cfg);

    const result = await useCase.execute({ playerId: "p_123", plotIndex: 0 });

    expect(result.remainingEnergy).toBe(99);
    expect(result.plot.status).toBe("EMPTY");
    expect(result.plot.cropKey).toBeNull();
  });

  it("should reject clearing if player has insufficient energy", async () => {
    const { repo } = createMockFarmingRepo({
      player: { energy: 0 },
      plot: { status: "WITHERED" },
    });
    const useCase = new ClearPlotUseCase(repo, cfg);

    await expect(
      useCase.execute({ playerId: "p_123", plotIndex: 0 }),
    ).rejects.toThrow(/Không đủ thể lực/);
  });

  it("should reject clearing if plot is not withered", async () => {
    const { repo } = createMockFarmingRepo({
      plot: { status: "GROWING" },
    });
    const useCase = new ClearPlotUseCase(repo, cfg);

    await expect(
      useCase.execute({ playerId: "p_123", plotIndex: 0 }),
    ).rejects.toThrow(/héo úa/);
  });

  it("nhổ bỏ cây đang lớn khi gửi uproot, không cho nhổ cây đã chín", async () => {
    const now = new Date("2026-11-11T12:01:00Z");
    const growing = createMockFarmingRepo({
      plot: { status: "GROWING", cropKey: "seed_wheat", plantedAt: now, harvestDueAt: new Date("2026-11-11T12:30:00Z") },
    });
    const uprooted = await new ClearPlotUseCase(growing.repo, cfg).execute({ playerId: "p_123", plotIndex: 0, uproot: true }, now);
    expect(uprooted.plot.status).toBe("EMPTY");

    const ready = createMockFarmingRepo({
      plot: { status: "GROWING", cropKey: "seed_wheat", plantedAt: now, harvestDueAt: new Date("2026-11-11T12:00:30Z") },
    });
    await expect(
      new ClearPlotUseCase(ready.repo, cfg).execute({ playerId: "p_123", plotIndex: 0, uproot: true }, now),
    ).rejects.toThrow(/thu hoạch/);
  });
});

describe("Domain: ExpandPlotUseCase", () => {
  it("should expand plot successfully deducting gold (plotIndex * 25) and 5 energy", async () => {
    const { repo } = createMockFarmingRepo({
      player: { level: 3, energy: 50, gold: 500n },
    });
    const useCase = new ExpandPlotUseCase(repo, cfg);

    // plotIndex = 1 (vì mock repo ban đầu có 1 plot: index 0)
    const result = await useCase.execute({ playerId: "p_123", plotIndex: 1 });

    expect(result.remainingEnergy).toBe(45); // 50 - 5
    expect(result.remainingGold).toBe(475n); // 500 - (1 * 25)
    expect(result.plot.status).toBe("EMPTY");
    expect(result.plot.plotIndex).toBe(1);
  });

  it("should reject expansion if plot count reaches level cap", async () => {
    const { repo } = createMockFarmingRepo({
      player: { level: 1 }, // Level 1 tối đa 6 ô
    });
    // Giả lập repo đã có 6 ô
    vi.spyOn(repo, "getPlayerWithHomeAndPlots").mockResolvedValue({
      player: {
        id: "p_123",
        level: 1,
        currentXp: 0n,
        energy: 100,
        maxEnergy: 100,
        reputation: 0,
        gold: 1000n,
      },
      home: { id: "home_1", houseLevel: 1 },
      plots: Array.from({ length: 6 }, (_, i) => ({
        id: `plot_${i}`,
        homeId: "home_1",
        plotIndex: i,
        cropKey: null,
        plantedAt: null,
        harvestDueAt: null,
        hasBug: false,
        hasWeed: false,
        hasWater: false,
        status: "EMPTY",
        updatedAt: new Date(),
      })),
    });
    const useCase = new ExpandPlotUseCase(repo, cfg);

    await expect(
      useCase.execute({ playerId: "p_123", plotIndex: 6 }),
    ).rejects.toThrow(/Cần đạt cấp độ cao hơn/);
  });

  it("should reject expansion if player has insufficient gold", async () => {
    const { repo } = createMockFarmingRepo({
      player: { level: 3, gold: 10n }, // Cần 1 * 25 = 25 Xu, chỉ có 10 Xu
    });
    const useCase = new ExpandPlotUseCase(repo, cfg);

    await expect(
      useCase.execute({ playerId: "p_123", plotIndex: 1 }),
    ).rejects.toThrow(/Không đủ Xu/);
  });

  it("should reject expansion if player has insufficient energy", async () => {
    const { repo } = createMockFarmingRepo({
      player: { level: 3, energy: 2, gold: 500n }, // Cần 5 thể lực, chỉ có 2
    });
    const useCase = new ExpandPlotUseCase(repo, cfg);

    await expect(
      useCase.execute({ playerId: "p_123", plotIndex: 1 }),
    ).rejects.toThrow(/Không đủ thể lực/);
  });

  it("should reject expansion if plotIndex is not the next sequence", async () => {
    const { repo } = createMockFarmingRepo({
      player: { level: 3, gold: 500n },
    });
    const useCase = new ExpandPlotUseCase(repo, cfg);

    await expect(
      useCase.execute({ playerId: "p_123", plotIndex: 5 }), // Nhảy cóc lên ô 5 thay vì ô 1
    ).rejects.toThrow(/Chỉ có thể khai hoang ô đất tiếp theo/);
  });
});

describe("Config version: cây đang trồng giữ số lúc gieo", () => {
  it("thu hoạch theo version đã ghi trên ô đất, gieo mới theo bản đang Published", async () => {
    const v2Crops = {
      ...CROPS_CONFIG,
      seed_wheat: {
        ...CROPS_CONFIG.seed_wheat!,
        harvestQuantity: 9,
        xpReward: 99,
        sellXuPerUnit: 8,
      },
    };
    // v1 = số mặc định, v2 = bản mới publish
    const reader = {
      get: async (domain: any, version?: number | null) => {
        const v = version ?? 2;
        const data =
          domain === "crops" && v === 2
            ? v2Crops
            : (DEFAULT_GAMEPLAY_CONFIG as any)[domain];
        return { version: v, data };
      },
    };
    const past = new Date(Date.now() - 3600_000);
    const { repo } = createMockFarmingRepo({
      plot: {
        cropKey: "seed_wheat",
        status: "GROWING",
        plantedAt: past,
        harvestDueAt: past,
        configVersion: 1,
      },
    });
    const harvestSpy = vi.spyOn(repo, "harvestCrop");
    const res = await new HarvestCropUseCase(repo, reader as any).execute({
      playerId: "p_123",
      plotIndex: 0,
    });
    expect(res.harvestedCrop.quantity).toBe(
      CROPS_CONFIG.seed_wheat!.harvestQuantity,
    );
    expect(res.xpGained).toBe(CROPS_CONFIG.seed_wheat!.xpReward);
    // Giá bán là bảng giá chung: theo bản mới dù ô gieo từ bản cũ
    expect(harvestSpy.mock.calls[0]![0].sellXuPerUnit).toBe(8);

    const planted = await new PlantCropUseCase(repo, reader as any).execute({
      playerId: "p_123",
      plotIndex: 0,
      cropKey: "seed_wheat",
    });
    expect(planted.plot.configVersion).toBe(2);
  });
});

describe("Chăm sóc đất, héo, phân bón (PD-09)", () => {
  const t0 = new Date("2026-11-12T03:00:00Z");
  const at = (sec: number) => new Date(t0.getTime() + sec * 1000);
  const growing = (over: Partial<FarmPlotEntity> = {}) =>
    createMockFarmingRepo({
      plot: {
        cropKey: "seed_wheat",
        status: "GROWING",
        plantedAt: t0,
        harvestDueAt: at(150),
        configVersion: 1,
        ...over,
      },
    });

  // Ngô 600 giây: khô ở giây 300, không tưới thì chín ở 300 + 300 × 1,25 = 675
  const corn = { cropKey: "seed_corn", harvestDueAt: at(675) };

  it("tưới lúc đất khô: phần còn lại nhanh lại đúng tốc độ", async () => {
    const { repo, plot } = growing(corn);
    const careSpy = vi.spyOn(repo, "carePlot");
    await new CarePlotUseCase(repo, cfg).execute(
      { playerId: "p_123", plotIndex: 0, action: "WATER" },
      at(300),
    );
    expect(plot.harvestDueAt).toEqual(at(600));
    // Ghi có điều kiện theo thời điểm chín đã đọc: bón phân song song không bị ghi đè
    expect(careSpy.mock.calls[0]![0].expectedDueAt).toEqual(at(675));
  });

  it("tưới sau khi bón phân không làm mất tác dụng phân", async () => {
    const { repo, plot } = growing(corn);
    await new FertilizePlotUseCase(repo, cfg).execute(
      { playerId: "p_123", plotIndex: 0, fertilizerCode: "fert_basic" },
      t0,
    );
    expect(plot.harvestDueAt).toEqual(at(472.5)); // 675 × 0,7
    await new CarePlotUseCase(repo, cfg).execute(
      { playerId: "p_123", plotIndex: 0, action: "WATER" },
      at(300),
    );
    expect(plot.harvestDueAt).toEqual(at(438)); // 300 + 172,5 / 1,25
  });

  it("mỗi vụ chỉ bón phân 1 lần", async () => {
    const { repo } = growing({ fertilized: true });
    await expect(
      new FertilizePlotUseCase(repo, cfg).execute(
        { playerId: "p_123", plotIndex: 0, fertilizerCode: "fert_basic" },
        t0,
      ),
    ).rejects.toThrow(/đã bón phân/);
  });

  it("sâu và cỏ còn lại lúc thu trừ mỗi loại 1 sản lượng, tối thiểu 1", async () => {
    const { repo } = growing({
      hasBug: true,
      hasWeed: true,
      harvestDueAt: at(0),
    });
    const res = await new HarvestCropUseCase(repo, cfg).execute(
      { playerId: "p_123", plotIndex: 0 },
      at(10),
    );
    expect(res.harvestedCrop.quantity).toBe(1); // Lúa Mì 2 − 2 → tối thiểu 1
  });

  it("chín quá 24 giờ thì héo: không thu được, hiện WITHERED và cuốc được", async () => {
    const { repo } = growing({ harvestDueAt: at(0) });
    const late = at(86400 + 1);
    await expect(
      new HarvestCropUseCase(repo, cfg).execute(
        { playerId: "p_123", plotIndex: 0 },
        late,
      ),
    ).rejects.toThrow(/héo/);
    const view = await new GetHomePlotsUseCase(repo, cfg).execute(
      "p_123",
      late,
    );
    expect(view.plots[0]!.status).toBe("WITHERED");
    const cleared = await new ClearPlotUseCase(repo, cfg).execute(
      { playerId: "p_123", plotIndex: 0 },
      late,
    );
    expect(cleared.plot.status).toBe("EMPTY");
  });

  it("sâu/cỏ quyết định cố định theo ô + lúc gieo, cây < 10 phút không bị", () => {
    const care = DEFAULT_GAMEPLAY_CONFIG.care;
    expect(rollPlotIssues("plot_1", t0, 120, care)).toEqual({
      hasBug: false,
      hasWeed: false,
    });
    expect(rollPlotIssues("plot_1", t0, 1200, care)).toEqual(
      rollPlotIssues("plot_1", t0, 1200, care),
    );
    // Trên nhiều ô, tỉ lệ bị sâu xấp xỉ 25%
    const bugs = Array.from({ length: 4000 }, (_, i) =>
      rollPlotIssues(`plot_${i}`, t0, 1200, care),
    ).filter((r) => r.hasBug).length;
    expect(bugs / 4000).toBeGreaterThan(0.22);
    expect(bugs / 4000).toBeLessThan(0.28);
  });
});

describe("BatchFarmUseCase (PD-21)", () => {
  it("chưa đủ Lv 5 thì từ chối", async () => {
    const { repo } = createMockFarmingRepo({ player: { level: 4 } });
    await expect(
      new BatchFarmUseCase(repo, cfg).execute({
        playerId: "p_123",
        action: "PLANT",
        seedCode: "seed_wheat",
      }),
    ).rejects.toThrow("Cấp 5");
  });

  it("cấp mở lấy từ config care: Admin hạ xuống 3 thì Lv 4 dùng được", async () => {
    const { repo } = createMockFarmingRepo({ player: { level: 4 } });
    const lowered = testConfigReader({
      ...DEFAULT_GAMEPLAY_CONFIG,
      care: { ...DEFAULT_GAMEPLAY_CONFIG.care, batchUnlockLevel: 3 },
    });
    const r = await new BatchFarmUseCase(repo, lowered).execute({
      playerId: "p_123",
      action: "PLANT",
      seedCode: "seed_wheat",
    });
    expect(r.results[0]?.ok).toBe(true);
  });

  it("gieo ô trống, hết Thể lực thì dừng và báo lỗi ô đó", async () => {
    const ok = createMockFarmingRepo({ player: { level: 5 } });
    const r1 = await new BatchFarmUseCase(ok.repo, cfg).execute({
      playerId: "p_123",
      action: "PLANT",
      seedCode: "seed_wheat",
    });
    expect(r1.results).toEqual([{ plotIndex: 0, action: "PLANT", ok: true }]);

    const tired = createMockFarmingRepo({ player: { level: 5, energy: 0 } });
    const r2 = await new BatchFarmUseCase(tired.repo, cfg).execute({
      playerId: "p_123",
      action: "PLANT",
      seedCode: "seed_wheat",
    });
    expect(r2.results[0]?.ok).toBe(false);
    expect(r2.stopped).toContain("thể lực");
  });
});

it("rewards a family change and caps mastery at gold", () => {
  expect([null, "A", "B"].map(f => rotationBonus(f,"A",rules))).toEqual([0,0,0.12]);
  expect([49,50,199,200,599,600,900].map(n=>cropMastery(n,rules).multiplier)).toEqual([1,.95,.95,.9,.9,.85,.85]);
});
