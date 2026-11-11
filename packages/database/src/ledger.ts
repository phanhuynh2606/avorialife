import type { Prisma, LedgerReason, Currency } from "@prisma/client";

export interface LedgerEntryInput {
  currency: Currency;
  /** Dương = CREDIT, âm = DEBIT. */
  delta: bigint;
}

export interface LedgerReference {
  type: string;
  id: string;
}

export class InsufficientBalanceError extends Error {
  constructor(public readonly currency: Currency) {
    super(`Số dư ${currency === "GOLD" ? "Xu" : "Lượng"} không đủ`);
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
): Promise<{ gold: bigint; gems: bigint }> {
  const existing = await tx.ledgerTransaction.findUnique({
    where: { playerId_idempotencyKey: { playerId, idempotencyKey } },
  });
  if (existing) throw new LedgerReplayError(idempotencyKey);

  // 2 request cùng key chạy song song đều qua findUnique; UNIQUE chặn cái sau (P2002)
  const ledgerTx = await tx.ledgerTransaction
    .create({
      data: {
        playerId,
        idempotencyKey,
        reason,
        referenceType: reference?.type,
        referenceId: reference?.id,
      },
    })
    .catch((e: { code?: string }) => {
      throw e?.code === "P2002" ? new LedgerReplayError(idempotencyKey) : e;
    });

  let wallet = await tx.wallet.findUniqueOrThrow({ where: { playerId } });
  for (const { currency, delta } of entries) {
    if (delta === 0n) continue;
    const field = currency === "GOLD" ? "gold" : "gems";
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
        balanceAfter: field === "gold" ? wallet.gold : BigInt(wallet.gems),
      },
    });
  }
  return { gold: wallet.gold, gems: BigInt(wallet.gems) };
}
