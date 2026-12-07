import { randomInt, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { awardShipperWeeklyBadges, getDatabaseClient, listShipperWeeklyLeaders, readShipperWeeklyBadges, ShipperOrderStatus } from "@avoria/database";
import { DAY_MS, SHIPPER_CONFIG, SHIPPER_MISSION, VEHICLES, shipperWeekWindow } from "@avoria/game-config";
import { GameConfigService } from "../src/modules/game-config/game-config.service";
import { buildShipperMissionOffer } from "../src/modules/shipper/shipper-offers";
import { personalizeShipperOffer, recordShipperRegularDelivery, shipperCareerView } from "../src/modules/shipper/shipper-regular";

describe.skipIf(!process.env.RUN_SHIPPER_DB_TESTS)("Tiến trình Shipper trên PostgreSQL", () => {
  const db = getDatabaseClient();
  const config = new GameConfigService(db);
  beforeAll(() => config.seedDefaults());
  afterAll(() => db.$disconnect());

  async function makePlayer() {
    const key = randomUUID();
    const account = await db.account.create({ data: { email: `${key}@t.dev`, passwordHash: "x" } });
    return db.player.create({ data: { accountId: account.id, username: key, displayName: key } });
  }

  it("cộng Độ thân vào dòng hiện có và gửi đúng quà ở mốc trở thành khách quen", async () => {
    const { id } = await makePlayer();
    const now = new Date();
    const cfg = { ...SHIPPER_CONFIG, regularAfter: 2 };
    const offer = buildShipperMissionOffer(cfg, VEHICLES, { normal: [], vip: [] }, SHIPPER_MISSION.M5)!;
    await db.npcAffinity.create({ data: { playerId: id, npcCode: "ong_nam", points: 3 } });
    const deliver = () => db.$transaction((tx) => recordShipperRegularDelivery(tx, config, id, offer, now, now, cfg));
    await deliver();
    expect(await db.mail.count({ where: { playerId: id } })).toBe(0);
    await deliver();
    await deliver();
    expect(await db.npcAffinity.findUnique({ where: { playerId_npcCode: { playerId: id, npcCode: "ong_nam" } } })).toMatchObject({ points: 6 });
    expect(await db.mail.findMany({ where: { playerId: id } })).toMatchObject([{ attachments: { items: [{ code: "seed_carrot", type: "SEED", quantity: 2 }] } }]);
    const career = await db.$transaction((tx) => shipperCareerView(tx, id, 150, cfg));
    expect(career).toMatchObject({ tier: 2, customers: [{ name: "Ông Năm", deliveries: 3 }] });
    expect(personalizeShipperOffer(offer, now, new Set(career.customers.map(({ code }) => code))).customer?.greeting).toBeTruthy();
  });

  it("lọc sao, trạng thái và ranh giới tuần rồi chốt Top 10 đúng một lần", async () => {
    const winner = await makePlayer();
    const other = await makePlayer();
    const contenders = await Promise.all(Array.from({ length: 10 }, () => makePlayer()));
    const end = new Date(Date.UTC(2096, 11, 2) + randomInt(100_000) * 7 * DAY_MS);
    const { start, previous } = shipperWeekWindow(end);
    const order = (playerId: string, stars: number | null, completedAt: Date, status: ShipperOrderStatus = ShipperOrderStatus.COMPLETED) => ({
      id: randomUUID(), playerId, stars, review: stars === null ? null : "Đúng địa chỉ", completedAt, status, acceptedAt: new Date(+completedAt - 2_000), deadlineAt: completedAt,
      offer: {}, firstTripReward: {},
    });
    await db.shipperOrder.createMany({ data: [
      order(winner.id, 4, previous), order(winner.id, 5, new Date(+start - 1)),
      order(winner.id, 5, new Date(+start - 2)),
      order(other.id, 3, previous), order(other.id, null, previous, ShipperOrderStatus.FAILED),
      order(other.id, 5, start),
      ...contenders.flatMap(({ id }) => [order(id, 4, previous), order(id, 4, previous)]),
    ] });
    const expected = [winner.id, ...contenders.map(({ id }) => id).sort().slice(0, 9)];
    const leaders = await listShipperWeeklyLeaders(db, previous, start, 2);
    expect(leaders[0]).toEqual({ playerId: winner.id, name: winner.displayName, trips: 3 });
    expect(leaders.map(({ playerId }) => playerId)).toEqual(expected);
    await Promise.all([awardShipperWeeklyBadges(db, start, 2), awardShipperWeeklyBadges(db, start, 2)]);
    await awardShipperWeeklyBadges(db, start, 999);
    expect(await readShipperWeeklyBadges(db, start)).toEqual(new Map(expected.map((id, index) => [id, index + 1])));
    expect(await readShipperWeeklyBadges(db, shipperWeekWindow(start).end)).toEqual(new Map());
  });
});
