import { BadRequestException, Injectable } from "@nestjs/common";
import { LEDGER_LABELS, WALLET_LEDGER_DIRECTION, type WalletLedgerPage, type WalletLedgerQuery } from "@avoria/contracts";
import {
  Currency,
  LedgerDirection,
  type LedgerReason,
  PrismaClient,
} from "@avoria/database";
import { WALLET_LEDGER_PAGINATION } from "@avoria/game-config";

const REASON_LABELS: Record<LedgerReason, string> = LEDGER_LABELS;

@Injectable()
export class WalletService {
  constructor(private readonly prisma: PrismaClient) {}

  async ledger(
    playerId: string,
    query: WalletLedgerQuery,
  ): Promise<WalletLedgerPage> {
    const limit = Math.min(
      query.limit ?? WALLET_LEDGER_PAGINATION.defaultLimit,
      WALLET_LEDGER_PAGINATION.maxLimit,
    );
    const cursor = query.cursor
      ? await this.prisma.ledgerTransaction.findFirst({
          where: { playerId, id: query.cursor },
          select: { id: true, createdAt: true },
        })
      : null;
    if (query.cursor && !cursor)
      throw new BadRequestException("Trang giao dịch không còn hợp lệ.");

    const direction = query.direction === WALLET_LEDGER_DIRECTION.IN
      ? LedgerDirection.CREDIT
      : query.direction === WALLET_LEDGER_DIRECTION.OUT ? LedgerDirection.DEBIT : undefined;
    const rows = await this.prisma.ledgerTransaction.findMany({
      where: {
        playerId,
        entries: { some: direction ? { direction } : {} },
        ...(cursor && {
          createdAt: { lte: cursor.createdAt },
          OR: [
            { createdAt: { lt: cursor.createdAt } },
            { createdAt: cursor.createdAt, id: { lt: cursor.id } },
          ],
        }),
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: limit + 1,
      select: {
        id: true,
        createdAt: true,
        reason: true,
        entries: { select: { currency: true, amount: true, direction: true } },
      },
    });
    const items = rows.slice(0, limit).map((row) => {
      const amounts: Record<Currency, bigint> = {
        GOLD: 0n,
        GEMS: 0n,
        TICKET: 0n,
      };
      for (const entry of row.entries) {
        amounts[entry.currency] +=
          entry.direction === LedgerDirection.DEBIT
            ? -entry.amount
            : entry.amount;
      }
      return {
        id: row.id,
        createdAt: row.createdAt.toISOString(),
        reason: REASON_LABELS[row.reason],
        changes: {
          gold: amounts.GOLD.toString(),
          gems: amounts.GEMS.toString(),
          tickets: amounts.TICKET.toString(),
        },
      };
    });
    return { items, nextCursor: rows.length > limit ? items.at(-1)!.id : null };
  }
}
