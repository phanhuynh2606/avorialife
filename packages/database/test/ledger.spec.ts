import { describe, it, expect } from "vitest";
import {
  applyLedger,
  InsufficientBalanceError,
  LedgerReplayError,
} from "../src/ledger";

// Fake tx tối thiểu: đủ để kiểm tra logic trừ/cộng, chặn âm và idempotency
function fakeTx(gold: bigint) {
  const wallet = { playerId: "p1", gold, gems: 0 };
  const txs: any[] = [];
  const entries: any[] = [];
  const tx: any = {
    ledgerTransaction: {
      // Giống UNIQUE(player_id, idempotency_key) của DB: trùng key thì ném P2002
      create: async ({ data }: any) => {
        if (txs.some((t) => t.idempotencyKey === data.idempotencyKey))
          throw Object.assign(new Error("unique"), { code: "P2002" });
        txs.push({ id: `t${txs.length}`, ...data });
        return txs.at(-1);
      },
    },
    wallet: {
      findUniqueOrThrow: async () => ({ ...wallet }),
      updateMany: async ({ where, data }: any) => {
        const f = Object.keys(data)[0] as "gold";
        if (where[f]?.gte !== undefined && wallet[f] < where[f].gte)
          return { count: 0 };
        wallet[f] += data[f].increment ?? -data[f].decrement;
        return { count: 1 };
      },
    },
    ledgerEntry: { create: async ({ data }: any) => entries.push(data) },
  };
  return { tx, wallet, entries };
}

describe("applyLedger", () => {
  it("debits and records balance_after", async () => {
    const { tx, entries } = fakeTx(100n);
    const res = await applyLedger(
      tx,
      "p1",
      [{ currency: "GOLD", delta: -30n }],
      "SHOP_BUY",
      null,
      "k1",
    );
    expect(res.gold).toBe(70n);
    expect(entries[0]).toMatchObject({
      direction: "DEBIT",
      amount: 30n,
      balanceAfter: 70n,
    });
  });

  it("rejects overdraft", async () => {
    const { tx, wallet } = fakeTx(10n);
    await expect(
      applyLedger(
        tx,
        "p1",
        [{ currency: "GOLD", delta: -30n }],
        "SHOP_BUY",
        null,
        "k1",
      ),
    ).rejects.toBeInstanceOf(InsufficientBalanceError);
    expect(wallet.gold).toBe(10n);
  });

  it("rejects replay of the same idempotency key", async () => {
    const { tx, wallet } = fakeTx(100n);
    await applyLedger(
      tx,
      "p1",
      [{ currency: "GOLD", delta: 50n }],
      "QUEST_REWARD",
      null,
      "k1",
    );
    await expect(
      applyLedger(
        tx,
        "p1",
        [{ currency: "GOLD", delta: 50n }],
        "QUEST_REWARD",
        null,
        "k1",
      ),
    ).rejects.toBeInstanceOf(LedgerReplayError);
    expect(wallet.gold).toBe(150n);
  });
});

describe("applyLedger concurrent replay", () => {
  it("maps unique violation (P2002) to LedgerReplayError", async () => {
    const { tx } = fakeTx(100n);
    tx.ledgerTransaction.create = async () => {
      throw Object.assign(new Error("unique"), { code: "P2002" });
    };
    await expect(
      applyLedger(
        tx,
        "p1",
        [{ currency: "GOLD", delta: 1n }],
        "QUEST_REWARD",
        null,
        "k1",
      ),
    ).rejects.toBeInstanceOf(LedgerReplayError);
  });
});
