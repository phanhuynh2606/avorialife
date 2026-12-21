import { afterEach, describe, expect, it, vi } from "vitest";
import { applyLedger, type PrismaClient } from "@avoria/database";
import { DEFAULT_GAMEPLAY_CONFIG, testConfigReader } from "@avoria/game-config";
import { PROFILE_VISIBILITY, ProfilePrivacySchema } from "@avoria/contracts";
import type { GameConfigService } from "../src/modules/game-config/game-config.service";
import type { PrismaFarmingRepository } from "../src/modules/farming/repositories/prisma-farming.repository";
import type { QuestService } from "../src/modules/quest/quest.service";
import { CharacterService } from "../src/modules/character/character.service";
import { SocialService } from "../src/modules/social/social.service";
import { StealService } from "../src/modules/social/steal.service";

const config = testConfigReader(DEFAULT_GAMEPLAY_CONFIG) as GameConfigService;
const HIDDEN = { status: 403, response: { code: "PROFILE_HIDDEN" } };
const LEVELS = Object.values(PROFILE_VISIBILITY);

vi.mock("@avoria/database", async (original) => ({
  ...(await original<typeof import("@avoria/database")>()),
  applyLedger: vi.fn(),
}));
vi.mock("../src/common/inventory", async (original) => ({
  ...(await original<typeof import("../src/common/inventory")>()),
  addInventoryItem: vi.fn(),
}));

afterEach(() => vi.useRealTimers());

type Relation = { friend?: "ACCEPTED" | "PENDING"; spouse?: boolean };

/** Dựng SocialService với Prisma giả: `me` thăm vườn của `owner`; quan hệ bạn/hôn nhân quyết định quyền xem. */
function rig(visibility: string, relation: Relation = {}) {
  const me = { id: "me", level: 20 };
  const owner = { id: "owner", level: 20, username: "chu-vuon", profileVisibility: visibility };
  const tx = {
    player: { findUniqueOrThrow: vi.fn().mockResolvedValue(owner) },
    $queryRaw: vi.fn(),
    playerBlock: { findFirst: vi.fn().mockResolvedValue(null) },
    friendship: {
      findUnique: vi.fn().mockResolvedValue(relation.friend ? { state: relation.friend } : null),
      update: vi.fn(),
    },
    marriage: { findFirst: vi.fn().mockResolvedValue(relation.spouse ? { id: "marriage" } : null) },
    farmInteraction: {
      findFirst: vi.fn().mockResolvedValue({ id: "visited" }),
      count: vi.fn().mockResolvedValue(0),
      create: vi.fn().mockResolvedValue({ id: "row" }),
    },
  };
  const repo = {
    getPlayerWithHomeAndPlots: vi
      .fn()
      .mockResolvedValue({ home: { houseLevel: 1 }, player: owner, plots: [] }),
    getPlot: vi.fn().mockResolvedValue({ plot: { plantedAt: new Date("2026-12-01T00:00:00Z") } }),
    carePlot: vi.fn(),
  } as unknown as PrismaFarmingRepository;
  const prisma = {
    ...tx,
    $transaction: (run: (transaction: typeof tx) => unknown) => run(tx),
    player: {
      findUnique: vi
        .fn()
        .mockImplementation(({ where }: { where: { id?: string } }) => (where.id ? me : owner)),
    },
    pet: { findMany: vi.fn().mockResolvedValue([]) },
    gardenPlaque: { findUnique: vi.fn().mockResolvedValue(null) },
    decorPlacement: { findMany: vi.fn().mockResolvedValue([]) },
  } as unknown as PrismaClient;
  const social = new SocialService(
    prisma,
    config,
    { track: vi.fn() } as unknown as QuestService,
    repo,
  );
  return { social, tx, repo };
}

describe("UPG-13b Quyền riêng tư hồ sơ/vườn: thăm vườn và thả tim", () => {
  it("PUBLIC: người lạ thăm vườn và thả tim được (hành vi cũ)", async () => {
    const { social, tx } = rig(PROFILE_VISIBILITY.PUBLIC);
    await expect(social.visit("me", "chu-vuon")).resolves.toMatchObject({
      owner: { username: "chu-vuon" },
    });
    await expect(social.heart("me", "chu-vuon")).resolves.toEqual({ ok: true });
    expect(tx.farmInteraction.create).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ data: expect.objectContaining({ kind: "HEART" }) }),
    );
  });

  it("đổi sang Chỉ mình tôi khi khách đang chờ khóa thì không ghi lượt thăm hay tim", async () => {
    const { social, tx } = rig(PROFILE_VISIBILITY.PUBLIC);
    tx.player.findUniqueOrThrow.mockResolvedValue({ profileVisibility: PROFILE_VISIBILITY.PRIVATE });
    await expect(social.visit("me", "chu-vuon")).rejects.toMatchObject(HIDDEN);
    await expect(social.heart("me", "chu-vuon")).rejects.toMatchObject(HIDDEN);
    expect(tx.farmInteraction.create).not.toHaveBeenCalled();
  });

  it("FRIENDS: bạn ACCEPTED và đang kết hôn xem được; người lạ và lời mời chưa chấp nhận thì 403 PROFILE_HIDDEN", async () => {
    for (const relation of [{}, { friend: "PENDING" as const }]) {
      const { social, tx, repo } = rig(PROFILE_VISIBILITY.FRIENDS, relation);
      await expect(social.visit("me", "chu-vuon")).rejects.toMatchObject(HIDDEN);
      await expect(social.heart("me", "chu-vuon")).rejects.toMatchObject(HIDDEN);
      // Bị chặn thì không đọc vườn, không ghi lượt thăm hay tim
      expect(repo.getPlayerWithHomeAndPlots).not.toHaveBeenCalled();
      expect(tx.farmInteraction.create).not.toHaveBeenCalled();
    }
    for (const relation of [{ friend: "ACCEPTED" as const }, { spouse: true }]) {
      const { social } = rig(PROFILE_VISIBILITY.FRIENDS, relation);
      await expect(social.visit("me", "chu-vuon")).resolves.toMatchObject({ houseLevel: 1 });
      await expect(social.heart("me", "chu-vuon")).resolves.toEqual({ ok: true });
    }
  });

  it("PRIVATE: người lạ, bạn và vợ/chồng đều bị 403 PROFILE_HIDDEN, không đọc vườn", async () => {
    for (const relation of [{}, { friend: "ACCEPTED" as const }, { spouse: true }]) {
      const { social, tx, repo } = rig(PROFILE_VISIBILITY.PRIVATE, relation);
      await expect(social.visit("me", "chu-vuon")).rejects.toMatchObject({
        ...HIDDEN,
        message: "Người chơi này đã ẩn hồ sơ và vườn",
      });
      await expect(social.heart("me", "chu-vuon")).rejects.toMatchObject(HIDDEN);
      expect(repo.getPlayerWithHomeAndPlots).not.toHaveBeenCalled();
      expect(tx.farmInteraction.create).not.toHaveBeenCalled();
    }
  });

  it("chính mình: cả 3 mức vẫn 400 như cũ, không lọt qua kiểm tra riêng tư", async () => {
    for (const level of LEVELS) {
      const alone = { id: "me", level: 20, username: "toi", profileVisibility: level };
      const prisma = {
        player: { findUnique: vi.fn().mockResolvedValue(alone) },
      } as unknown as PrismaClient;
      const social = new SocialService(
        prisma,
        config,
        {} as QuestService,
        {} as PrismaFarmingRepository,
      );
      await expect(social.visit("me", "toi")).rejects.toMatchObject({
        status: 400,
        message: "Không thể làm với chính mình",
      });
      await expect(social.heart("me", "toi")).rejects.toMatchObject({ status: 400 });
    }
  });

  it("vườn PRIVATE vẫn giúp được: yêu cầu đi qua kiểm tra bạn bè và dừng ở luật chăm sóc (409), không phải 403", async () => {
    const { social, repo } = rig(PROFILE_VISIBILITY.PRIVATE, { friend: "ACCEPTED" });
    // plantedAt lệch với ô nên bị 409 "Cây trong ô đã thay đổi" — chứng tỏ quyền riêng tư không chặn giúp
    await expect(
      social.help("me", "chu-vuon", 0, "WATER", "2026-12-05T16:00:00Z"),
    ).rejects.toMatchObject({ status: 409 });
    expect(repo.getPlot).toHaveBeenCalled();
    expect(repo.carePlot).not.toHaveBeenCalled();
  });

  it("vườn PRIVATE vẫn bị vặt trộm: StealService không xem quyền riêng tư của chủ vườn", async () => {
    const cfg = DEFAULT_GAMEPLAY_CONFIG;
    const tree = cfg.trees.trees.find((entry) => entry.stealable)!;
    const tx = {
      $queryRaw: vi.fn(),
      player: {
        findUnique: vi.fn().mockResolvedValue({
          id: "thief",
          level: 11,
          energy: 100,
          maxEnergy: 100,
          energyUpdatedAt: new Date(),
        }),
        update: vi.fn(),
      },
      playerBlock: { findFirst: vi.fn().mockResolvedValue(null) },
      farmInteraction: {
        count: vi.fn().mockResolvedValue(0),
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id: "stolen" }),
      },
      treeSlot: {
        findUnique: vi.fn().mockResolvedValue({ readyAt: new Date(0), stolenCount: 0 }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      pet: { findFirst: vi.fn().mockResolvedValue(null) },
    };
    const prisma = {
      $transaction: (run: (t: typeof tx) => unknown) => run(tx),
      player: {
        findUnique: vi.fn().mockResolvedValue({
          id: "owner",
          level: 11,
          profileVisibility: PROFILE_VISIBILITY.PRIVATE,
        }),
      },
    } as unknown as PrismaClient;

    await expect(
      new StealService(prisma, config).stealFrom("thief", "chu-vuon", { treeCode: tree.code }),
    ).resolves.toEqual({ caught: false, itemCode: tree.productCode, quantity: 1 });
    expect(tx.treeSlot.updateMany).toHaveBeenCalledTimes(1);
    expect(tx.farmInteraction.create).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ data: expect.objectContaining({ kind: "STEAL" }) }),
    );
  });
});

describe("UPG-13b Cài đặt quyền riêng tư (v1/characters/me/privacy)", () => {
  it("đọc mức đang lưu và đặt lại đúng mức; người chơi không có thì 404", async () => {
    const prisma = {
      player: {
        findUnique: vi.fn().mockResolvedValue({ profileVisibility: PROFILE_VISIBILITY.FRIENDS }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
    } as unknown as PrismaClient;
    const service = new CharacterService(prisma, config);

    await expect(service.getProfileVisibility("me")).resolves.toEqual({
      profileVisibility: PROFILE_VISIBILITY.FRIENDS,
    });
    await expect(
      service.setProfileVisibility("me", PROFILE_VISIBILITY.PRIVATE),
    ).resolves.toEqual({ profileVisibility: PROFILE_VISIBILITY.PRIVATE });
    expect(prisma.player.updateMany).toHaveBeenCalledExactlyOnceWith({
      where: { id: "me" },
      data: { profileVisibility: PROFILE_VISIBILITY.PRIVATE },
    });

    vi.mocked(prisma.player.updateMany).mockResolvedValueOnce({ count: 0 });
    await expect(
      service.setProfileVisibility("ghost", PROFILE_VISIBILITY.PUBLIC),
    ).rejects.toMatchObject({ status: 404 });
    vi.mocked(prisma.player.findUnique).mockResolvedValueOnce(null);
    await expect(service.getProfileVisibility("ghost")).rejects.toMatchObject({ status: 404 });
  });

  it("schema chỉ nhận 3 mức và từ chối trường thừa", () => {
    for (const level of LEVELS)
      expect(ProfilePrivacySchema.parse({ profileVisibility: level })).toEqual({
        profileVisibility: level,
      });
    for (const bad of [
      { profileVisibility: "friends" },
      { profileVisibility: "FRIEND" },
      { profileVisibility: "PUBLIC", level: 99 },
      {},
    ])
      expect(ProfilePrivacySchema.safeParse(bad).success).toBe(false);
  });
});
