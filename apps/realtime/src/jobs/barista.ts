import { randomUUID } from "node:crypto";
import {
  CupSchema,
  type CareerIntent,
  type CareerView,
  type Cup,
} from "@avoria/contracts";
import { reserveShop, settleShop } from "./business";
import { openDining, serveTable } from "./restaurant";
import { openRegister, sell } from "./retail";
import {
  careerDeadline,
  applyLedger,
  type Prisma,
  type PrismaClient,
} from "@avoria/database";
import {
  RESTAURANT,
  RETAIL,
  BARISTA,
  CareerRules,
  careerRankIndex,
  calculateXpGain,
  getGameDayStart,
} from "@avoria/game-config";

const empty = {
  base: 0,
  milk: 0,
  ice: false,
  sugar: false,
  topping: null,
  mixed: false,
  pouring: null,
  since: 0,
};
function deal(r: CareerRules, rank: number): Cup["target"] {
  const roll = () => Math.random() < 0.5;
  return {
    drink: r.careerRanks[Math.floor(Math.random() * (rank + 1))]!.drink,
    base: roll() ? 40 : 50,
    milk: roll() ? 20 : 30,
    ice: roll(),
    sugar: roll(),
    topping: roll() ? "pearls" : "pudding",
  };
}

export function mix(
  c: Cup,
  action: CareerIntent["action"],
  now: number,
  r: CareerRules,
  rank: number,
) {
  const t = c.target;
  if (action === "quit") {
    c.quit = true;
    return;
  }
  if (action === "reset") {
    Object.assign(c, empty);
    c.fixes++;
    c.message = "Ly mới, giữ để rót";
    return;
  }
  if (c.pouring) {
    if (action !== "stop") return;
    c[c.pouring] = Math.min(
      100,
      c[c.pouring] + (Math.max(0, now - c.since) * 100) / r.pourMs,
    );
    c.pouring = null;
  } else if (action === "serve") {
    if (!c.mixed) return;
    c.completed++;
    Object.assign(c, empty);
    c.target = deal(r, rank);
    c.message = "Đã giao! Xem phiếu tiếp theo.";
    return;
  } else if (c.mixed) return;
  else if (action === "base" || action === "milk") {
    c.pouring = action;
    c.since = now;
    return;
  } else if (action === "ice" || action === "sugar") c[action] = !c[action];
  else if (action === "pearls" || action === "pudding") c.topping = action;
  else if (action === "drain") {
    c.base = c.milk = 0;
    c.fixes++;
  }
  for (const k of ["base", "milk"] as const) {
    if (Math.abs(c[k] - t[k]) * 100 > t[k] * r.tolerancePct) {
      c.message =
        (k === "base" ? "Nước cốt" : "Sữa") +
        (c[k] > t[k] ? " quá vạch, chắt rồi rót lại" : " chưa đủ");
      return;
    }
  }
  if (c.sugar !== t.sugar) c.message = "Kiểm tra đường";
  else if (c.ice !== t.ice) c.message = "Kiểm tra đá";
  else if (c.topping !== t.topping) c.message = "Chọn đúng topping";
  else {
    c.mixed = action === "shake";
    c.message = c.mixed
      ? "Đã lắc, kiểm tra rồi giao"
      : "Đúng phiếu, lắc ly nhé";
  }
}

export function reward(
  r: CareerRules,
  pay: number,
  prior: number,
  count: number,
  remainder: number,
) {
  let cents = remainder,
    xp = count * r.cupXp;
  for (let n = prior + 1; n <= prior + count; n++) {
    cents +=
      pay * r.careerRates.filter((rate) => n >= rate.from).at(-1)!.percent;
    xp += r.careerBonuses.find((b) => b.count === n)?.xp ?? 0;
  }
  return { paid: Math.floor(cents / 100), remainder: cents % 100, xp };
}

export async function barista(
  db: Pick<PrismaClient, "$transaction">,
  playerId: string,
  r: CareerRules,
  intent?: CareerIntent,
  clock = Date.now,
  replaceId?: string,
): Promise<CareerView> {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM players WHERE id = ${playerId} FOR UPDATE`;
    return careerTurn(tx, playerId, r, intent, clock(), undefined, replaceId);
  });
}

export async function startDiningPair(
  db: Pick<PrismaClient, "$transaction">,
  a: string,
  b: string,
  chef: boolean,
  r: CareerRules,
) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM players WHERE id IN (${a},${b}) ORDER BY id FOR UPDATE`;
    if (
      a === b ||
      !(await tx.friendship.findFirst({
        where: {
          state: "ACCEPTED",
          OR: [
            { playerAId: a, playerBId: b },
            { playerAId: b, playerBId: a },
          ],
        },
      })) ||
      (await tx.playerBlock.findFirst({
        where: {
          OR: [
            { blockerId: a, blockedId: b },
            { blockerId: b, blockedId: a },
          ],
        },
      }))
    )
      throw Error("Không thể ghép ca");
    const now = Date.now();
    const start = (id: string, partner: string, kitchen: boolean) =>
      careerTurn(
        tx,
        id,
        r,
        {
          action: "start",
          restaurant: true,
          chef: kitchen ? true : undefined,
          request: randomUUID(),
        },
        now,
        partner,
      );
    return [await start(a, b, chef), await start(b, a, !chef)] as const;
  });
}

async function careerTurn(tx:Prisma.TransactionClient,playerId:string,r:CareerRules,intent:CareerIntent|undefined,now:number,partner?:string,replaceId?:string):Promise<CareerView> {
    const player = await tx.player.findUniqueOrThrow({
      where: { id: playerId },
      select: { level: true, currentXp: true },
    });
    let shift = await tx.careerShift.findFirst({
      where: { playerId, closedAt: null },
    });
    if (partner && shift) throw Error("Đang làm ca khác");
    const peer = shift && CupSchema.parse((shift.snapshot as Record<string, unknown>).cup).partner;
    if (shift && peer) {
      await tx.$queryRaw`SELECT id FROM career_shifts WHERE player_id IN (${playerId},${peer}) AND closed_at IS NULL ORDER BY id FOR UPDATE`;
      shift = await tx.careerShift.findUniqueOrThrow({where:{id:shift.id}});
    }
    const selected =
      intent && "request" in intent
        ? intent.restaurant
          ? RESTAURANT
          : intent.retail
            ? RETAIL
            : BARISTA
        : BARISTA;
    const career = shift?.career ?? selected;
    const key = { playerId, career };
    const where = { playerId_career: key };
    if (!shift && intent?.action === "apply") {
      await tx.careerProgress.upsert({
        where,
        create: { ...key, trained: false },
        update: {},
      });
    }
    const cards = await tx.careerProgress.findMany({ where: { playerId } });
    const progress = cards.find((p) => p.career === career);
    let points = progress?.points ?? 0;
    const previous = shift
      ? null
      : await tx.careerShift.findFirst({
          where: { playerId, endsAt: { not: null }, closedAt: { not: null } },
          orderBy: { closedAt: "desc" },
        });
    // Xong sớm được trả công ngay, nhưng ca sau vẫn tính từ giờ hết ca để Xu mỗi giờ không đổi.
    const reopens = (closedAt: Date, endsAt: Date, quit: boolean) =>
      Math.max(+closedAt, quit ? 0 : +endsAt) + r.breakSeconds * 1000;
    let nextAt = previous
      ? reopens(
          previous.closedAt!,
          previous.endsAt!,
          CupSchema.parse((previous.snapshot as Record<string, unknown>).cup).quit,
        )
      : 0;
    const rankOf = () => careerRankIndex(r, player.level, points);
    let rank = rankOf();
    let trained = progress?.trained ?? false;
    let result: CareerView["result"];
    if (!shift && intent && "request" in intent && intent.action !== "apply") {
      const practice = intent.action === "learn";
      if (!progress) throw Error("Chưa ứng tuyển");
      if (!practice && (!trained || now < nextAt))
        throw Error("Chưa thể nhận ca");
      if (
        (await tx.shipperShift.findFirst({
          where: { playerId, endedAt: null },
        })) ||
        (await tx.shipperOrder.findFirst({
          where: {
            playerId,
            status: {
              in: [
                "ACTIVE",
                "AT_PICKUP",
                "CARRYING",
                "AT_DROPOFF",
                "RETURNING",
              ],
            },
          },
        }))
      )
        throw Error("Kết thúc Shipper trước");
      const cup: Cup = {
        ...empty,
        ...(partner && {partner,graceSeconds:r.diningGraceSeconds}),
        target: deal(r, rank),
        completed: 0,
        fixes: 0,
        version: 0,
        xp: 0,
        remainder: 0,
        quit: false,
        ...(career === RESTAURANT
          ? { dining: openDining(), chef: !!intent.chef }
          : {}),
        ...(career === RETAIL ? { register: openRegister(r, now) } : {}),
        message: partner ? (intent.chef ? "Chờ bạn ghi món rồi nhận phiếu." : "Ghi món để bạn đứng bếp nhận phiếu.") :
          career === RESTAURANT
            ? intent.chef
              ? "Nhận phiếu để sơ chế, rồi chọn cách nấu theo yêu cầu."
              : "Chạm bàn nhận phiếu. Dì Út sẽ nấu theo yêu cầu."
            : career === RETAIL
              ? "Kệ sữa trống. Xếp sữa rồi tới quầy."
              : "Giữ để rót đến vạch",
      };
      const reservation = intent.shop
        ? await reserveShop(
            tx,
            intent.shop,
            playerId,
            career,
            intent.request,
            r,
            r.careerRanks[rank]!.pay,
            new Date(now),
          )
        : undefined;
      shift = await tx.careerShift.create({
        data: {
          ...key,
          ...reservation,
          id: intent.request,
          startedAt: new Date(now),
          endsAt: practice ? null : new Date(now + r.shiftSeconds * 1000),
          snapshot: {
            cup,
            r,
            rank,
            ...(intent.shop && { slot: intent.shop.slot }),
          },
        },
      });
    }
    let current: CareerView["shift"];
    if (
      !shift &&
      previous &&
      ((!intent &&
        now - previous.closedAt!.getTime() < r.breakSeconds * 1000) ||
        (intent && "id" in intent && intent.id === previous.id))
    ) {
      const last = CupSchema.parse(
        (previous.snapshot as Record<string, unknown>).cup,
      );
      result = {
        id: previous.id,
        paid: previous.paid,
        xp: last.xp,
        completed: last.completed,
        fixes: last.fixes,
        quit: last.quit,
        mistakes: last.register?.mistakes,
        shortages: last.register?.shortages,
        restaurant: previous.career === RESTAURANT,
        retail: previous.career === RETAIL,
        practice: false,
      };
    }
    if (shift) {
      const saved = shift.snapshot as Record<string, unknown>;
      r = CareerRules.parse(saved.r);
      rank = Number(saved.rank);
      const cup = CupSchema.parse(saved.cup);
      const end = shift.endsAt?.getTime() ?? null;
      const deadline = careerDeadline(shift);
      const expired = now >= deadline;
      const replaced = !!cup.partner && replaceId === shift.id && !expired;
      let changed =
        replaced ||
        (!cup.replaced &&
          !expired &&
          intent &&
          "id" in intent &&
          intent.id === shift.id &&
          intent.version === cup.version &&
          (intent.action === "quit" || cup.completed < (end ? r.cups : 1)));
      if (changed && intent && "id" in intent) {
        if (cup.dining) {
          const before = cup.partner && JSON.stringify(cup);
          serveTable(cup, intent, now, r, end ? rank + 1 : 0);
          if (before && before === JSON.stringify(cup)) changed = false;
        } else if (cup.register) sell(cup, intent, now, r, rank);
        else mix(cup, intent.action, now, r, rank);
        if (changed) cup.version++;
      }
      if (replaced) {
        cup.replaced = true;
        cup.version++;
        cup.message = "Dì Út đã thay bạn. Cuối ca bạn nhận công phần đã làm.";
      }
      if (changed && cup.partner && cup.dining) {
        const peer = await tx.careerShift.findFirst({
          where: { playerId: cup.partner, closedAt: null },
        });
        const data = peer?.snapshot as Record<string, unknown>;
        const other = peer && CupSchema.parse(data.cup);
        if (
          peer &&
          other?.partner === playerId &&
          other.version === cup.version - 1
        ) {
          other.dining = cup.dining;
          other.version = cup.version;
          other.message =
            "Bạn cùng ca vừa cập nhật bàn. Xem phiếu để tiếp tục.";
          if (cup.quit || replaced) {
            delete other.partner;
            other.message = "Dì Út đã vào thay bạn cùng ca.";
            for (const t of other.dining) {
              if (
                other.chef &&
                ["ordered", "ready", "tray", "dirty"].includes(t.state)
              )
                t.state = "guest";
              if (
                !other.chef &&
                ["ordered", "preparing", "ready"].includes(t.state)
              ) {
                t.readyAt =
                  t.state === "ready" ? now : now + r.kitchenSeconds * 1000;
                t.state = "cooking";
                t.changed = true;
              }
            }
            delete cup.partner;
          } else if (cup.completed >= r.cups && other.completed >= r.cups) {
            // Cả hai đã đủ phiếu: thôi chờ nhau để mỗi người được chốt công ngay.
            delete other.partner;
            delete cup.partner;
          }
          await tx.careerShift.update({
            where: { id: peer.id },
            data: {
              snapshot: { ...data, cup: other } as Prisma.InputJsonValue,
            },
          });
        } else if (!expired) throw Error("Ca đã thay đổi");
      }
      const site = shift.leaseId ? { slot: Number(saved.slot) } : {};
      const snapshot = { cup, r, rank, ...site };
      // Ca đôi còn partner nghĩa là bạn cùng ca chưa đủ phiếu.
      const finished = !!end && !cup.partner && cup.completed >= r.cups;
      if (expired || finished || cup.quit || (!end && cup.completed)) {
        const closedAt = new Date(expired ? deadline : now);
        let paid = 0;
        if (!cup.quit && cup.completed) {
          const gain = end ? cup.completed : 0;
          if (end) {
            const rows = await tx.careerShift.findMany({
              where: {
                playerId,
                closedAt: { gte: getGameDayStart(closedAt) },
                endsAt: { not: null },
              },
              orderBy: { closedAt: "asc" },
              select: { snapshot: true },
            });
            const history = rows
              .map((row) =>
                CupSchema.parse((row.snapshot as Record<string, unknown>).cup),
              )
              .filter((c) => !c.quit && c.completed);
            const wage = reward(
              r,
              r.careerRanks[rank]!.pay,
              history.reduce((n, c) => n + c.completed, 0),
              gain,
              history.at(-1)?.remainder ?? 0,
            );
            paid = shift.leaseId
              ? await settleShop(
                  tx,
                  shift.leaseId,
                  shift.id,
                  shift.deposit,
                  r,
                  r.careerRanks[rank]!.pay,
                  wage.paid,
                  gain,
                  closedAt,
                )
              : wage.paid;
            cup.xp = wage.xp;
            cup.remainder = wage.remainder;
            const xp = calculateXpGain(player.level, player.currentXp, wage.xp);
            await tx.player.update({
              where: { id: playerId },
              data: {
                level: xp.newLevel,
                currentXp: xp.newXp,
                reputation: { increment: xp.reputationGained },
              },
            });
            player.level = xp.newLevel;
            if (paid)
              await applyLedger(
                tx,
                playerId,
                [{ currency: "GOLD", delta: BigInt(paid) }],
                shift.leaseId ? "SHOP_WAGE" : "JOB_REWARD",
                { type: "career", id: shift.id },
                "career:" + shift.id,
                closedAt,
              );
          }
          await tx.careerProgress.upsert({
            where,
            create: { ...key, points: gain },
            update: { trained: true, points: { increment: gain } },
          });
          trained = true;
          points += gain;
          rank = rankOf();
        }
        if (shift.leaseId && (cup.quit || !cup.completed))
          await settleShop(
            tx,
            shift.leaseId,
            shift.id,
            shift.deposit,
            r,
            r.careerRanks[rank]!.pay,
            0,
            0,
            closedAt,
          );
        if (end) nextAt = reopens(closedAt, new Date(end), cup.quit);
        await tx.careerShift.update({
          where: { id: shift.id },
          data: { snapshot, closedAt, paid },
        });
        result = {
          id: shift.id,
          paid,
          xp: cup.xp,
          completed: cup.completed,
          fixes: cup.fixes,
          quit: cup.quit,
          mistakes: cup.register?.mistakes,
          shortages: cup.register?.shortages,
          restaurant: career === RESTAURANT,
          retail: career === RETAIL,
          practice: !end,
        };
      } else {
        if (changed)
          await tx.careerShift.update({
            where: { id: shift.id },
            data: { snapshot },
          });
        current = { ...cup, ...site, id: shift.id, endsAt: end, deadline };
      }
    }
    function summary(code: string) {
      const row = cards.find((p) => p.career === code);
      const score = code === career ? points : (row?.points ?? 0);
      const index =
        code === career ? rank : careerRankIndex(r, player.level, score);
      const tier = r.careerRanks[index]!,
        next = r.careerRanks[index + 1];
      const title = (i: number) =>
        code === RESTAURANT
          ? r.restaurantTitles[i]!
          : code === RETAIL
            ? r.retailTitles[i]!
            : r.careerRanks[i]!.title;
      return {
        points: score,
        applied: !!row || (code === career && trained),
        trained: code === career ? trained : !!row?.trained,
        hourly: reward(
          r,
          tier.pay,
          0,
          Math.floor(3600 / (r.shiftSeconds + r.breakSeconds)) * r.cups,
          0,
        ).paid,
        title: title(index),
        pay: tier.pay,
        next: next
          ? `${title(index + 1)} · cấp ${next.level}, ${next.points} điểm`
          : "",
      };
    }
    return {
      ...summary(BARISTA),
      restaurant: summary(RESTAURANT),
      retail: summary(RETAIL),
      cups: r.cups,
      seconds: r.shiftSeconds,
      pourMs: r.pourMs,
      tolerance: r.tolerancePct,
      nextAt,
      cupXp: r.cupXp,
      shift: current,
      result,
    };
}
