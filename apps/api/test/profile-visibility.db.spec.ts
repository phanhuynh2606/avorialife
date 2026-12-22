import { randomUUID } from "node:crypto";
import { getDatabaseClient, type PrismaClient } from "@avoria/database";
import {
  DEFAULT_GAMEPLAY_CONFIG,
  MARRIAGE_RING,
  testConfigReader,
  type GameplayConfig,
} from "@avoria/game-config";
import { PROFILE_VISIBILITY } from "@avoria/contracts";
import { expect, it, vi } from "vitest";
import type { GameConfigService } from "../src/modules/game-config/game-config.service";
import { PrismaFarmingRepository } from "../src/modules/farming/repositories/prisma-farming.repository";
import type { QuestService } from "../src/modules/quest/quest.service";
import { CharacterService } from "../src/modules/character/character.service";
import { SocialService } from "../src/modules/social/social.service";
import { StealService } from "../src/modules/social/steal.service";

// Chạy: RUN_DB_TESTS=1 pnpm --filter @avoria/api exec vitest run test/profile-visibility.db.spec.ts (DB đã migrate đủ)
it.skipIf(!process.env.RUN_DB_TESTS)(
  "UPG-13b: quyền riêng tư hồ sơ/vườn trên PostgreSQL",
  async () => {
    const rollback = new Error("rollback fixtures");
    try {
      await getDatabaseClient().$transaction(
        async (tx) => {
          // Dùng chung giao dịch để hoàn tác cả sổ cái mà không tắt trigger.
          const db = new Proxy(tx, {
            get(target, key) {
              if (key === "$transaction")
                return (run: (client: typeof tx) => unknown) => run(tx);
              return Reflect.get(target, key);
            },
          }) as PrismaClient;
          const cfg = DEFAULT_GAMEPLAY_CONFIG;
          const tag = randomUUID();
          const short = tag.slice(0, 8);
          type Who = { id: string; username: string; displayName: string };
          let chu: Who;
          let la: Who;
          let ban: Who;
          let doi: Who;
          let vo: Who;

          // Không chó canh (không bị bắt) và trời không mưa để ô khô chắc chắn cần tưới
          const reader = testConfigReader({
            ...cfg,
            weather: {
              ...cfg.weather,
              weights: { ...cfg.weather.weights, RAINY: 0 },
            },
          } as GameplayConfig) as GameConfigService;

          const make = async (name: string, label: string): Promise<Who> => {
            const account = await db.account.create({
              data: {
                email: `${tag}.${name}@privacy.test`,
                passwordHash: "test",
                player: {
                  create: {
                    username: `${short}${name}`,
                    displayName: `${label} ${short}`,
                    level: 20,
                    energy: 100,
                    energyUpdatedAt: new Date(),
                    wallet: { create: { gold: 1000n } },
                  },
                },
              },
              include: { player: true },
            });
            const { id, username, displayName } = account.player!;
            return { id, username, displayName };
          };
          chu = await make("chu", "Chủ vườn");
          la = await make("la", "Người lạ");
          ban = await make("ban", "Bạn bè");
          doi = await make("doi", "Người mời");
          vo = await make("vo", "Bạn đời");
          const homeId = (await db.home.create({ data: { playerId: chu.id } }))
            .id;
          const now = Date.now();
          for (const plotIndex of [0, 1])
            await db.farmPlot.create({
              data: {
                homeId,
                plotIndex,
                cropKey: "seed_potato",
                status: "GROWING",
                plantedAt: new Date(now - 7200_000),
                harvestDueAt: new Date(now - 60_000),
                hasWater: true,
              },
            });
          await db.farmPlot.create({
            data: {
              homeId,
              plotIndex: 2,
              cropKey: "seed_potato",
              status: "GROWING",
              plantedAt: new Date(now - 1200_000),
              harvestDueAt: new Date(now + 2400_000),
              hasWater: false,
            },
          });
          for (const [other, state] of [
            [ban, "ACCEPTED"],
            [doi, "PENDING"],
          ] as const) {
            const [playerAId, playerBId] = [chu.id, other.id].sort();
            await db.friendship.create({
              data: {
                playerAId: playerAId!,
                playerBId: playerBId!,
                requestedBy: other.id,
                state,
              },
            });
          }
          const [a, b] = [chu.id, vo.id].sort();
          await db.marriage.create({
            data: {
              playerAId: a!,
              playerBId: b!,
              ringCode: MARRIAGE_RING.SILVER,
            },
          });
          const character = new CharacterService(db, reader);
          const social = new SocialService(
            db,
            reader,
            { track: vi.fn() } as unknown as QuestService,
            new PrismaFarmingRepository(db, reader),
          );
          const HIDDEN = { status: 403, response: { code: "PROFILE_HIDDEN" } };
          const stored = async () =>
            (await db.player.findUniqueOrThrow({ where: { id: chu.id } }))
              .profileVisibility;
          // Lượt thăm và tim ghi vào nhật ký vườn; bị chặn thì không được ghi thêm
          const logs = () =>
            db.farmInteraction.count({
              where: { ownerId: chu.id, kind: { in: ["VISIT", "HEART"] } },
            });
          const hiddenFor = async (...who: Who[]) => {
            const before = await logs();
            for (const w of who) {
              await expect(
                social.visit(w.id, chu.username),
              ).rejects.toMatchObject(HIDDEN);
              await expect(
                social.heart(w.id, chu.username),
              ).rejects.toMatchObject(HIDDEN);
            }
            expect(await logs()).toBe(before);
          };

          // mặc định PUBLIC: người lạ, bạn và bạn đời thăm vườn, thả tim được như cũ
          expect(await stored()).toBe(PROFILE_VISIBILITY.PUBLIC);
          expect(await character.getProfileVisibility(chu.id)).toEqual({
            profileVisibility: PROFILE_VISIBILITY.PUBLIC,
          });
          for (const who of [la, ban, vo]) {
            await expect(
              social.visit(who.id, chu.username),
            ).resolves.toMatchObject({
              owner: { username: chu.username },
              houseLevel: 1,
            });
          }
          // Mỗi người chỉ thả 1 tim/vườn/ngày; bạn giữ lượt tim cho ca FRIENDS ở dưới
          for (const who of [la, vo])
            await expect(social.heart(who.id, chu.username)).resolves.toEqual({
              ok: true,
            });
          expect(await logs()).toBe(5);

          // FRIENDS: bạn ACCEPTED và đang kết hôn xem được; người lạ, lời mời chưa chấp nhận và người đã ly hôn thì 403
          expect(
            await character.setProfileVisibility(
              chu.id,
              PROFILE_VISIBILITY.FRIENDS,
            ),
          ).toEqual({ profileVisibility: PROFILE_VISIBILITY.FRIENDS });
          expect(await stored()).toBe(PROFILE_VISIBILITY.FRIENDS);
          expect(await character.getProfileVisibility(chu.id)).toEqual({
            profileVisibility: PROFILE_VISIBILITY.FRIENDS,
          });

          await hiddenFor(la, doi);
          await expect(
            social.visit(ban.id, chu.username),
          ).resolves.toMatchObject({
            owner: { username: chu.username },
          });
          await expect(social.heart(ban.id, chu.username)).resolves.toEqual({
            ok: true,
          });
          await expect(
            social.visit(vo.id, chu.username),
          ).resolves.toMatchObject({
            canCarePets: true,
          });

          // Ly hôn rồi thì không còn là "bạn đời" của quyền riêng tư
          await db.marriage.updateMany({
            where: {
              divorcedAt: null,
              OR: [{ playerAId: chu.id }, { playerBId: chu.id }],
            },
            data: { divorcedAt: new Date() },
          });
          await hiddenFor(vo);

          // PRIVATE: người lạ, bạn và bạn đời đều bị chặn; chính mình vẫn 400 ở cả 3 mức
          await character.setProfileVisibility(
            chu.id,
            PROFILE_VISIBILITY.PRIVATE,
          );
          await hiddenFor(la, ban, vo);

          for (const level of Object.values(PROFILE_VISIBILITY)) {
            await character.setProfileVisibility(chu.id, level);
            await expect(
              social.visit(chu.id, chu.username),
            ).rejects.toMatchObject({
              status: 400,
              message: "Không thể làm với chính mình",
            });
            await expect(
              social.heart(chu.id, chu.username),
            ).rejects.toMatchObject({
              status: 400,
            });
          }
          await character.setProfileVisibility(
            chu.id,
            PROFILE_VISIBILITY.PRIVATE,
          );

          // vườn PRIVATE vẫn bị vặt trộm và vẫn giúp được: ẩn vườn không phải cách né trộm
          expect(await stored()).toBe(PROFILE_VISIBILITY.PRIVATE);
          const steal = new StealService(db, reader);
          await expect(
            steal.stealFrom(la.id, chu.username, { plotIndex: 0 }),
          ).resolves.toMatchObject({
            caught: false,
            itemCode: "crop_potato",
            quantity: 1,
          });
          await expect(
            steal.stealFrom(ban.id, chu.username, { plotIndex: 1 }),
          ).resolves.toMatchObject({
            caught: false,
            itemCode: "crop_potato",
            quantity: 1,
          });
          await expect(social.visit(la.id, chu.username)).rejects.toMatchObject(
            HIDDEN,
          );

          // Hàng đợi Giúp nhanh và giúp vườn không xét quyền riêng tư
          expect(await social.helpQueue(ban.id)).toMatchObject({
            seconds: cfg.steal.quickHelpSeconds,
            friends: [
              {
                player: { id: chu.id },
                tasks: [{ plotIndex: 2, action: "WATER" }],
              },
            ],
          });
          await expect(
            social.help(ban.id, chu.username, 2, "WATER"),
          ).resolves.toMatchObject({
            plotIndex: 2,
            action: "WATER",
          });
          expect((await social.helpQueue(ban.id)).friends).toHaveLength(0);
          throw rollback;
        },
        { timeout: 120_000 },
      );
    } catch (error) {
      if (error !== rollback) throw error;
    }
  },
  130_000,
);
