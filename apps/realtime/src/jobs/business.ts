import type { BusinessBoard, BusinessCommand } from "@avoria/contracts";
import {
  applyLedger,
  type Prisma,
  type PrismaClient,
  type ShopLease,
  type ShopWeek,
} from "@avoria/database";
import {
  BARISTA,
  RETAIL,
  RESTAURANT,
  careerRankIndex,
  getGameWeekWindow,
  getGameDayStart,
  HOUR_MS,
  DAY_MS,
  shopCapacity,
  shopDeposit,
  shopIncome,
  ShopFractions,
  type CareerRules,
} from "@avoria/game-config";

type Tx = Prisma.TransactionClient;
const careers = [BARISTA, RETAIL, RESTAURANT];
export class ShopError extends Error {}
function open(lease: ShopLease, now: Date) {
  const hour = Math.floor((+now - +getGameDayStart(now)) / HOUR_MS);
  const { openHour: a, closeHour: b } = lease;
  return a < b ? hour >= a && hour < b : hour >= a || hour < b;
}

async function grant(
  tx: Tx,
  period: ShopWeek,
  ownerId: string,
  career: string,
  slot: number,
  now: Date,
) {
  const lease = await tx.shopLease.create({
    data: { ownerId, career, week: period.week, slot, requestedAt: now },
  });
  await applyLedger(
    tx,
    ownerId,
    [{ currency: "GOLD", delta: -BigInt(period.rent) }],
    "SHOP_RENT",
    { type: "shop", id: lease.id },
    "rent:" + lease.id,
    now,
  );
}

// Serialize only the weekly register. Shift actions lock the individual lease instead.
async function currentWeek(tx: Tx, now: Date, r: CareerRules) {
  const { start: week, previous } = getGameWeekWindow(now);
  const existing = await tx.shopWeek.findUnique({ where: { week } });
  if (existing) return existing;
  const active = await tx.player.count({
    where: { lastActiveAt: { gte: new Date(+now - 7 * DAY_MS), lte: now } },
  });
  const b = r.business;
  const period = await tx.shopWeek.create({
    data: {
      week,
      slots: shopCapacity(b, active),
      rent: b.shopRent,
      requiredSeconds: b.renewalHours * 3600,
    },
  });
  const queue = await tx.shopLease.findMany({
    where: { week: previous, queuedAt: { not: null } },
    include: {
      period: true,
      owner: {
        select: {
          level: true,
          careerProgress: true,
          wallet: { select: { gold: true } },
        },
      },
    },
    orderBy: [{ queuedAt: "asc" }, { id: "asc" }],
  });
  const priority = (l: (typeof queue)[number]) =>
    Number(l.slot !== null && l.workedSeconds >= l.period.requiredSeconds);
  const free = new Set(Array.from({ length: period.slots }, (_, i) => i + 1));
  for (const l of queue.sort((a, b) => priority(b) - priority(a))) {
    if (!free.size) break;
    const card = l.owner.careerProgress.find((c) => c.career === l.career);
    if (
      !card?.trained ||
      careerRankIndex(r, l.owner.level, card.points) + 1 < b.ownerRank ||
      period.rent > l.period.rent ||
      (l.owner.wallet?.gold ?? 0n) < BigInt(period.rent)
    )
      continue;
    const slot = l.slot && free.has(l.slot) ? l.slot : [...free][0]!;
    await grant(tx, period, l.ownerId, l.career, slot, now);
    free.delete(slot);
  }
  return period;
}

export async function businessBoard(
  db: Pick<PrismaClient, "$transaction">,
  playerId: string,
  r: CareerRules,
  cmd: BusinessCommand,
  now = new Date(),
): Promise<BusinessBoard> {
  return db.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(2026122109)`;
      const period = await currentWeek(tx, now, r);
      const { week, rent, slots, requiredSeconds } = period;
      const player = await tx.player.findUniqueOrThrow({
        where: { id: playerId },
        select: {
          level: true,
          careerProgress: true,
          wallet: { select: { gold: true } },
        },
      });
      const rank = (code: string) => {
        const card = player.careerProgress.find((c) => c.career === code);
        return card?.trained
          ? careerRankIndex(r, player.level, card.points)
          : -1;
      };
      const eligible = careers.filter(
        (c) => rank(c) + 1 >= r.business.ownerRank,
      );
      const own = { week, ownerId: playerId };
      let notice: string | undefined;
      if (cmd.op === "rent") {
        if (
          cmd.week !== +week ||
          cmd.rent !== rent ||
          !eligible.includes(cmd.career)
        )
          throw new ShopError("Kiểm tra bậc nghề và giá thuê tuần này.");
        const all = await tx.shopLease.findMany({
          where: { week },
          select: { ownerId: true, slot: true },
        });
        if (!all.some((l) => l.ownerId === playerId)) {
          const slot = Array.from({ length: slots }, (_, i) => i + 1).find(
            (i) => !all.some((l) => l.slot === i),
          );
          if (slot) {
            if ((player.wallet?.gold ?? 0n) < BigInt(rent))
              throw new ShopError("Ví không đủ tiền thuê tuần này.");
            await grant(tx, period, playerId, cmd.career, slot, now);
            notice = "Đã thuê lô " + slot + ". Hãy nhập số phần và đặt giờ mở.";
          } else {
            await tx.shopLease.create({
              data: {
                ...own,
                career: cmd.career,
                requestedAt: now,
                queuedAt: now,
              },
            });
            notice = "Đã xếp hàng cho tuần tới. Chỉ thu khi được cấp lô.";
          }
        }
      } else if (cmd.op === "manage" || cmd.op === "renew") {
        if (cmd.op === "manage" && cmd.openHour === cmd.closeHour)
          throw new ShopError("Chọn giờ đóng khác giờ mở.");
        const changed = await tx.shopLease.updateMany({
          where: {
            ...own,
            id: cmd.leaseId,
            slot: cmd.slot,
            version: cmd.version,
            shifts: { none: { closedAt: null } },
          },
          data: {
            version: { increment: 1 },
            ...(cmd.op === "renew"
              ? { queuedAt: cmd.renew ? now : null }
              : {
                  openHour: cmd.openHour,
                  closeHour: cmd.closeHour,
                  stock: cmd.stock,
                  hiring: cmd.hiring,
                }),
          },
        });
        if (!changed.count)
          throw new ShopError("Quầy đang bận hoặc đã thay đổi. Hãy tải lại.");
        notice = "Đã cập nhật quán.";
      }
      const leases = await tx.shopLease.findMany({
        where: { week, slot: { not: null } },
        orderBy: { slot: "asc" },
        include: {
          owner: { select: { displayName: true } },
          shifts: {
            where: { closedAt: null },
            select: { deposit: true, endsAt: true },
          },
        },
      });
      const waiting = await tx.shopLease.findFirst({
        where: { ...own, slot: null },
      });
      const queue = waiting
        ? await tx.shopLease.count({
            where: { week, slot: null, queuedAt: { lte: waiting.queuedAt! } },
          })
        : undefined;
      const maxDeposit = shopDeposit(
        r,
        Math.max(...r.careerRanks.map((t) => t.pay)),
      );
      return {
        week: +week,
        end: +getGameWeekWindow(now).end,
        slots,
        rent,
        requiredSeconds,
        ownerRank: r.business.ownerRank,
        eligible,
        queue,
        notice,
        shops: leases.map((l) => {
          const mine = l.ownerId === playerId;
          const held = l.shifts[0];
          return {
            id: l.id,
            slot: l.slot!,
            version: l.version,
            career: l.career,
            owner: l.owner.displayName,
            mine,
            openHour: l.openHour,
            closeHour: l.closeHour,
            stock: l.stock,
            hiring: l.hiring,
            open: open(l, now),
            busyUntil: held?.endsAt?.getTime(),
            deposit: mine && held ? held.deposit : maxDeposit,
            salaryPct: r.business.payrollPct,
            accounts: mine
              ? {
                  renew: !!l.queuedAt,
                  workedSeconds: l.workedSeconds,
                  gross: Number(l.gross),
                  supplies: Number(l.costs),
                  tax: Number(l.taxes),
                  salary: Number(l.wages),
                  held: held?.deposit ?? 0,
                  selfDeposit: shopDeposit(
                    r,
                    r.careerRanks[Math.max(0, rank(l.career))]!.pay,
                  ),
                }
              : undefined,
          };
        }),
      };
    },
    { timeout: 60000 },
  );
}

export async function reserveShop(
  tx: Tx,
  shop: { leaseId: string; slot: number },
  playerId: string,
  career: string,
  shiftId: string,
  r: CareerRules,
  pay: number,
  now: Date,
) {
  const { start, end } = getGameWeekWindow(now);
  await tx.$queryRaw`SELECT id FROM shop_leases WHERE id=${shop.leaseId} FOR UPDATE`;
  const l = await tx.shopLease.findFirst({
    where: {
      id: shop.leaseId,
      week: start,
      slot: shop.slot,
      career,
      shifts: { none: { closedAt: null } },
    },
  });
  if (
    !l ||
    (!l.hiring && l.ownerId !== playerId) ||
    !open(l, now) ||
    l.stock < r.cups ||
    +now + r.shiftSeconds * 1000 >= +end
  )
    throw new ShopError(
      "Quầy chưa sẵn sàng, hết nguyên liệu hoặc sắp hết tuần.",
    );
  const deposit = shopDeposit(r, pay);
  await applyLedger(
    tx,
    l.ownerId,
    [{ currency: "GOLD", delta: -BigInt(deposit) }],
    "SHOP_DEPOSIT",
    { type: "career", id: shiftId },
    "deposit:" + shiftId,
    now,
  );
  return { deposit, leaseId: l.id };
}

export async function settleShop(
  tx: Tx,
  leaseId: string,
  shiftId: string,
  deposit: number,
  r: CareerRules,
  pay: number,
  wage: number,
  count: number,
  at: Date,
) {
  await tx.$queryRaw`SELECT id FROM shop_leases WHERE id=${leaseId} FOR UPDATE`;
  const lease = await tx.shopLease.findUniqueOrThrow({
    where: { id: leaseId },
  });
  const day = getGameDayStart(at);
  const prior = lease.salesDay?.getTime() === +day ? lease.sold : 0;
  let cents = 0;
  for (let n = prior + 1; n <= prior + count; n++)
    cents +=
      pay * r.careerRates.filter((rate) => n >= rate.from).at(-1)!.percent;
  const sale = shopIncome(
    r,
    wage,
    Math.floor(cents / 100),
    ShopFractions.parse(lease.fractions),
  );
  const refund = deposit + sale.profit;
  if (refund < 0 || deposit < sale.salary + sale.supplies)
    throw new ShopError("Không đủ ký quỹ.");
  await tx.shopLease.update({
    where: { id: leaseId },
    data: {
      salesDay: day,
      sold: prior + count,
      stock: { decrement: count },
      version: { increment: 1 },
      workedSeconds: { increment: count ? r.shiftSeconds : 0 },
      gross: { increment: sale.gross },
      costs: { increment: sale.supplies },
      taxes: { increment: sale.tax },
      wages: { increment: sale.salary },
      fractions: sale.fractions,
    },
  });
  await applyLedger(
    tx,
    lease.ownerId,
    [{ currency: "GOLD", delta: BigInt(refund) }],
    "SHOP_SETTLEMENT",
    { type: "career", id: shiftId },
    "settle:" + shiftId,
    at,
  );
  return sale.salary;
}
