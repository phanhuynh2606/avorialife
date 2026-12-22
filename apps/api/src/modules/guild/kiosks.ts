import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from "@nestjs/common";
import {
  KIOSK_ACTION,
  type KioskAction,
  type KioskStatus,
} from "@avoria/contracts";
import type { PrismaClient } from "@avoria/database";
import { advanceKiosks, kioskNet } from "@avoria/domain";
import {
  FISHING_CONFIG,
  getGameWeekWindow,
  KIOSK_SLOTS,
} from "@avoria/game-config";
import {
  addInventoryItem,
  inventoryRoom,
  removeInventoryItem,
} from "../../common/inventory";
import { lockPlayerRow } from "../../common/player-state";
import type { GameConfigService } from "../game-config/game-config.service";
import { sendMail } from "../mail/mail.service";
import { canManageGuild } from "./guild-farm";

export async function runKiosks(
  db: PrismaClient,
  config: GameConfigService,
  playerId: string,
  command?: { action: KioskAction; key: string },
  clock?: Date,
): Promise<KioskStatus> {
  const [inventory, mail, crops, cooking] = await Promise.all([
    config.get("inventory"),
    config.get("mail"),
    config.get("crops"),
    config.get("cooking"),
  ]);
  return db.$transaction(
    async (tx) => {
      // One timeline for all six stalls, including concurrent first rentals.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(21213000)`;
      const now = clock ?? new Date();
      const { start } = getGameWeekWindow(now);
      const rules = (await config.getAt("guild", start)).data.kiosk;
      const leases = await tx.kioskLease.findMany({
        where: { closed: false },
        include: {
          guild: { select: { name: true } },
          lots: { where: { quantity: { gt: 0 } }, orderBy: { id: "asc" } },
        },
        orderBy: { slot: "asc" },
      });
      const current = leases.filter((l) => +l.week === +start);
      for (const week of new Set(leases.map((l) => +l.week))) {
        const expired = week < +start;
        const group = leases.filter((l) => +l.week === week);
        const c = expired
          ? (await config.getAt("guild", new Date(week))).data.kiosk
          : rules;
        const until = expired ? getGameWeekWindow(new Date(week)).end : now;
        const before = new Map(
          group.flatMap((l) => l.lots.map((v) => [v.id, v.quantity] as const)),
        );
        advanceKiosks(group, until, c);
        for (const l of group) {
          if (!expired && !command) continue;
          for (const lot of l.lots) {
            if (expired && lot.quantity) {
              await lockPlayerRow(tx, lot.playerId);
              const d = await tx.itemDefinition.findUniqueOrThrow({
                where: { code: lot.code },
              });
              const item = {
                code: d.code,
                name: d.name,
                type: d.type,
                isTradeable: d.isTradeable,
                sellPriceGold: Number(d.sellPriceGold),
              };
              if (
                (await inventoryRoom(
                  tx,
                  lot.playerId,
                  d.code,
                  inventory.data,
                )) >= lot.quantity
              )
                await addInventoryItem(
                  tx,
                  lot.playerId,
                  item,
                  lot.quantity,
                  inventory.data,
                );
              else
                await sendMail(
                  tx,
                  lot.playerId,
                  {
                    kind: "GUILD",
                    title: "Hàng ki-ốt còn lại",
                    attachments: {
                      items: [{ ...item, quantity: lot.quantity }],
                    },
                    dedupeKey: "kiosk:" + lot.id,
                    keepUntilClaimed: true,
                  },
                  mail.data,
                  now,
                );
              lot.quantity = 0;
            }
            if (before.get(lot.id) !== lot.quantity)
              await tx.kioskLot.update({
                where: { id: lot.id },
                data: { quantity: lot.quantity },
              });
          }
          const due = kioskNet(l.gross, c) - l.paid;
          if (expired && due) {
            await tx.guild.update({
              where: { id: l.guildId },
              data: { fundXu: { increment: due } },
            });
            await tx.kioskEntry.create({
              data: { id: "close:" + l.id, leaseId: l.id, delta: due },
            });
            l.paid += due;
          }
          await tx.kioskLease.update({
            where: { id: l.id },
            data: {
              cursor: l.cursor,
              progress: l.progress,
              gross: l.gross,
              paid: l.paid,
              closed: expired,
            },
          });
        }
      }
      let lockedGuildId: string | undefined;
      if (command) {
        const member = await tx.guildMember.findUnique({ where: { playerId } });
        if (!member) throw new ForbiddenException("Bạn chưa vào HTX");
        await tx.$queryRaw`SELECT id FROM guilds WHERE id=${member.guildId} FOR UPDATE`;
        lockedGuildId = member.guildId;
        await lockPlayerRow(tx, playerId);
      }
      const member = await tx.guildMember.findUnique({
        where: { playerId },
        include: { guild: true },
      });
      const catalog = new Map<string, { category: string; price: number }>();
      function add(code: string, category: string, base: number) {
        const price = Math.floor((base * rules.kioskPricePercent) / 100);
        if (price > 0 && price <= rules.capXu)
          catalog.set(code, { category, price });
      }
      for (const crop of Object.values(crops.data))
        add(crop.productCode, "crop", crop.sellXuPerUnit);
      for (const dish of Object.values(cooking.data.recipes))
        add(dish.code, "food", dish.sellXu);
      for (const fish of [
        ...FISHING_CONFIG.common,
        ...FISHING_CONFIG.rare,
        FISHING_CONFIG.rareDefault,
      ])
        add(fish.code, "fish", fish.sellXu);
      if (command) {
        const { action, key } = command;
        if (
          !member ||
          member.guildId !== lockedGuildId ||
          (action.kind !== KIOSK_ACTION.STOCK && !canManageGuild(member.role))
        )
          throw new ForbiddenException("Không có quyền thao tác");
        if (!KIOSK_SLOTS.some((n) => n === action.slot))
          throw new BadRequestException("Sai số quầy");
        const id = playerId + ":" + key;
        if (!(await tx.kioskEntry.findUnique({ where: { id } }))) {
          let stall = current.find((l) => l.slot === action.slot);
          let delta = 0;
          if (action.kind === KIOSK_ACTION.RENT) {
            if (stall || current.some((l) => l.guildId === member.guildId))
              throw new ConflictException("Quầy hoặc HTX đã có hợp đồng");
            if (member.guild.fundXu < BigInt(rules.rentXu))
              throw new ConflictException("Quỹ HTX không đủ Xu");
            delta = -rules.rentXu;
            stall = await tx.kioskLease.create({
              data: {
                slot: action.slot,
                week: start,
                guildId: member.guildId,
                cursor: now,
              },
              include: { guild: { select: { name: true } }, lots: true },
            });
            current.push(stall);
          } else {
            if (!stall || stall.guildId !== member.guildId)
              throw new ForbiddenException("Quầy không thuộc HTX");
            if (action.kind === KIOSK_ACTION.STOCK) {
              const item = catalog.get(action.code);
              if (!item || item.price + stall.gross > rules.capXu)
                throw new BadRequestException("Không thể bày hàng này");
              await removeInventoryItem(
                tx,
                playerId,
                action.code,
                action.quantity,
              );
              stall.lots.push(
                await tx.kioskLot.create({
                  data: {
                    leaseId: stall.id,
                    playerId,
                    code: action.code,
                    quantity: action.quantity,
                    ...item,
                  },
                }),
              );
            } else {
              delta = kioskNet(stall.gross, rules) - stall.paid;
              if (!delta) throw new ConflictException("Chưa có Xu để thu");
              stall.paid += delta;
              await tx.kioskLease.update({
                where: { id: stall.id },
                data: { paid: stall.paid },
              });
            }
          }
          if (delta)
            await tx.guild.update({
              where: { id: member.guildId },
              data: { fundXu: { increment: delta } },
            });
          await tx.kioskEntry.create({
            data: { id, actor: playerId, leaseId: stall.id, delta },
          });
        }
      }
      const goods: KioskStatus["goods"] = [];
      if (member) {
        const items = await tx.inventoryItem.findMany({
          where: {
            playerId,
            storageType: "INVENTORY",
            shipperOrderId: null,
            itemDefinition: { code: { in: [...catalog.keys()] } },
          },
          include: { itemDefinition: true },
        });
        for (const {
          quantity,
          itemDefinition: { code, name },
        } of items) {
          const good = goods.find((g) => g.code === code);
          if (good) good.quantity += quantity;
          else
            goods.push({
              code,
              name,
              quantity,
              price: catalog.get(code)!.price,
            });
        }
      }
      return {
        rentXu: rules.rentXu,
        capXu: rules.capXu,
        taxPercent: rules.taxPercent,
        guestsPerHour: rules.guestsPerHour,
        goods,
        stalls: current.map((l) => ({
          slot: l.slot,
          name: l.guild.name,
          mine: l.guildId === member?.guildId,
          gross: l.guildId === member?.guildId ? l.gross : 0,
          due:
            l.guildId === member?.guildId
              ? kioskNet(l.gross, rules) - l.paid
              : 0,
          remaining:
            l.guildId === member?.guildId
              ? l.lots.reduce((n, v) => n + v.quantity, 0)
              : 0,
        })),
      };
    },
    { timeout: 30000 },
  );
}
