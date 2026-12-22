import type { Prisma, LedgerReason, Currency } from "@prisma/client";
import { DAY_MS } from "@avoria/game-config";

export interface LedgerEntryInput {
  currency: Currency;
  /** Dương = CREDIT, âm = DEBIT. */
  delta: bigint;
}

export interface LedgerReference {
  itemCode?: string;
  type: string;
  id: string;
}

const CURRENCY_LABEL: Record<Currency, string> = {
  GOLD: "Xu",
  GEMS: "Lượng",
  TICKET: "Phiếu Giải Trí",
};

export class InsufficientBalanceError extends Error {
  constructor(public readonly currency: Currency) {
    super(`Số dư ${CURRENCY_LABEL[currency]} không đủ`);
  }
}

export class LedgerReplayError extends Error {
  constructor(public readonly idempotencyKey: string) {
    super(`Giao dịch đã được ghi: ${idempotencyKey}`);
  }
}

/**
 * Cổng duy nhất thay đổi Xu/Gem (ADR-024). Phải gọi trong transaction của nghiệp vụ
 * để ví, sổ cái và đồ vật cùng commit hoặc cùng rollback.
 */
export async function applyLedger(
  tx: Prisma.TransactionClient,
  playerId: string,
  entries: LedgerEntryInput[],
  reason: LedgerReason,
  reference: LedgerReference | null,
  idempotencyKey: string,
  occurredAt?: Date,
): Promise<{ gold: bigint; gems: bigint; tickets: number }> {
  // Retry/song song cùng key: UNIQUE(player_id, idempotency_key) chặn lần sau (P2002)
  const ledgerTx = await tx.ledgerTransaction
    .create({
      data: {
        playerId,
        idempotencyKey,
        reason,
        referenceType: reference?.type,
        referenceId: reference?.id,
        itemCode: reference?.itemCode,
        ...(occurredAt ? { createdAt: occurredAt } : {}),
      },
    })
    .catch((e: { code?: string }) => {
      throw e?.code === "P2002" ? new LedgerReplayError(idempotencyKey) : e;
    });

  let wallet = await tx.wallet.findUniqueOrThrow({ where: { playerId } });
  for (const { currency, delta } of entries) {
    if (delta === 0n) continue;
    const field = currency === "GOLD" ? "gold" : currency === "GEMS" ? "gems" : "tickets";
    const amount = delta < 0n ? -delta : delta;
    const value = field === "gold" ? amount : Number(amount);
    // Trừ có điều kiện để 2 request song song không đẩy số dư xuống âm
    const res = await tx.wallet.updateMany({
      where: delta < 0n ? { playerId, [field]: { gte: value } } : { playerId },
      data: {
        [field]: delta < 0n ? { decrement: value } : { increment: value },
      },
    });
    if (res.count === 0) throw new InsufficientBalanceError(currency);
    wallet = await tx.wallet.findUniqueOrThrow({ where: { playerId } });
    await tx.ledgerEntry.create({
      data: {
        transactionId: ledgerTx.id,
        currency,
        direction: delta < 0n ? "DEBIT" : "CREDIT",
        amount,
        balanceAfter:
          field === "gold"
            ? wallet.gold
            : BigInt(field === "gems" ? wallet.gems : wallet.tickets),
      },
    });
  }
  return { gold: wallet.gold, gems: BigInt(wallet.gems), tickets: wallet.tickets };
}

/** Tổng Phiếu Giải Trí nhận trong ngày (tính vào trần 30 phiếu/ngày; thưởng mục tiêu tuần Phố Sạch tính riêng). */
export async function earnedTicketsToday(
  db: Pick<Prisma.TransactionClient, "ledgerEntry">,
  playerId: string,
  dayStart: Date,
): Promise<number> {
  const agg = await db.ledgerEntry.aggregate({
    where: {
      currency: "TICKET",
      direction: "CREDIT",
      transaction: {
        playerId,
        createdAt: { gte: dayStart, lt: new Date(dayStart.getTime() + DAY_MS) },
        reason: { in: ["JOB_REWARD", "MINIGAME_REWARD", "TICKET_REWARD"] },
      },
    },
    _sum: { amount: true },
  });
  return Number(agg._sum.amount ?? 0n);
}
