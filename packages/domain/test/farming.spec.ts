import { describe, it, expect, vi } from "vitest";
import {
  PlantCropUseCase,
  CarePlotUseCase,
  HarvestCropUseCase,
  ClearPlotUseCase,
  ExpandPlotUseCase,
  GetHomePlotsUseCase,
  FarmingRepository,
  FarmPlotEntity,
  FarmingPlayerState,
} from "../src/farming";
import {
  CROPS_CONFIG,
  DEFAULT_GAMEPLAY_CONFIG,
  ENERGY_CONFIG,
  calculateXpGain,
  testConfigReader,
} from "@avoria/game-config";

const cfg = testConfigReader();

function createMockFarmingRepo(initialOverrides?: {
  player?: Partial<FarmingPlayerState>;
  plot?: Partial<FarmPlotEntity>;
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
    configVersion: null,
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
        hasSeedInInventory: () => hasSeed,
      };
    },

    async plantCrop(params) {
      player.energy -= params.energyCost;
      plot.cropKey = params.cropKey;
      plot.plantedAt = params.plantedAt;
      plot.harvestDueAt = params.harvestDueAt;
      plot.status = "GROWING";
      plot.configVersion = params.configVersion;
      plot.hasWater = true;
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
      if (params.action === "WATER") plot.hasWater = true;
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
        configVersion: null,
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
    expect(result.plot.hasWater).toBe(true);
    // Wheat: growSeconds = 120s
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
    const { repo } = createMockFarmingRepo({
      plot: { status: "GROWING", hasWater: false },
    });
    const useCase = new CarePlotUseCase(repo, cfg);

    const result = await useCase.execute({
      playerId: "p_123",
      plotIndex: 0,
      action: "WATER",
    });

    expect(result.remainingEnergy).toBe(99);
    expect(result.plot.hasWater).toBe(true);
    expect(result.xpGained).toBe(2);
    expect(result.currentXp).toBe(2n);
  });

  it("should reject watering if plot is already watered", async () => {
    const { repo } = createMockFarmingRepo({
      plot: { status: "GROWING", hasWater: true },
    });
    const useCase = new CarePlotUseCase(repo, cfg);

    await expect(
      useCase.execute({ playerId: "p_123", plotIndex: 0, action: "WATER" }),
    ).rejects.toThrow(/đã được tưới nước/);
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

  it("should successfully harvest mature crop, yield products and grant XP", async () => {
    const { repo } = createMockFarmingRepo({
      plot: {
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
    expect(result.xpGained).toBe(10);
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
    const useCase = new GetHomePlotsUseCase(repo);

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
    const useCase = new GetHomePlotsUseCase(repo);

    const result = await useCase.execute("p_123", now);
    expect(result.plots[0].status).toBe("GROWING");
  });
});

describe("Domain: ClearPlotUseCase", () => {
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
});

describe("Domain: ExpandPlotUseCase", () => {
  it("should expand plot successfully deducting gold (plotIndex * 25) and 5 energy", async () => {
    const { repo } = createMockFarmingRepo({
      player: { level: 3, energy: 50, gold: 500n },
    });
    const useCase = new ExpandPlotUseCase(repo);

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
    const useCase = new ExpandPlotUseCase(repo);

    await expect(
      useCase.execute({ playerId: "p_123", plotIndex: 6 }),
    ).rejects.toThrow(/Cần đạt cấp độ cao hơn/);
  });

  it("should reject expansion if player has insufficient gold", async () => {
    const { repo } = createMockFarmingRepo({
      player: { level: 3, gold: 10n }, // Cần 1 * 25 = 25 Xu, chỉ có 10 Xu
    });
    const useCase = new ExpandPlotUseCase(repo);

    await expect(
      useCase.execute({ playerId: "p_123", plotIndex: 1 }),
    ).rejects.toThrow(/Không đủ Xu/);
  });

  it("should reject expansion if player has insufficient energy", async () => {
    const { repo } = createMockFarmingRepo({
      player: { level: 3, energy: 2, gold: 500n }, // Cần 5 thể lực, chỉ có 2
    });
    const useCase = new ExpandPlotUseCase(repo);

    await expect(
      useCase.execute({ playerId: "p_123", plotIndex: 1 }),
    ).rejects.toThrow(/Không đủ thể lực/);
  });

  it("should reject expansion if plotIndex is not the next sequence", async () => {
    const { repo } = createMockFarmingRepo({
      player: { level: 3, gold: 500n },
    });
    const useCase = new ExpandPlotUseCase(repo);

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
    const res = await new HarvestCropUseCase(repo, reader as any).execute({
      playerId: "p_123",
      plotIndex: 0,
    });
    expect(res.harvestedCrop.quantity).toBe(
      CROPS_CONFIG.seed_wheat!.harvestQuantity,
    );
    expect(res.xpGained).toBe(CROPS_CONFIG.seed_wheat!.xpReward);

    const planted = await new PlantCropUseCase(repo, reader as any).execute({
      playerId: "p_123",
      plotIndex: 0,
      cropKey: "seed_wheat",
    });
    expect(planted.plot.configVersion).toBe(2);
  });
});
