-- CreateEnum
CREATE TYPE "LedgerReason" AS ENUM ('OPENING_BALANCE', 'SHOP_BUY', 'HARVEST_SELL', 'PLOT_EXPAND', 'QUEST_REWARD', 'ORDER_REWARD', 'GIFTCODE', 'FEED_BUY', 'BUILD', 'MARKET_SELL', 'MARKET_BUY', 'ADMIN_ADJUST');

-- CreateEnum
CREATE TYPE "Currency" AS ENUM ('GOLD', 'GEMS');

-- CreateEnum
CREATE TYPE "LedgerDirection" AS ENUM ('CREDIT', 'DEBIT');

-- CreateTable
CREATE TABLE "ledger_transactions" (
    "id" TEXT NOT NULL,
    "player_id" TEXT NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "reason_code" "LedgerReason" NOT NULL,
    "reference_type" TEXT,
    "reference_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ledger_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ledger_entries" (
    "id" TEXT NOT NULL,
    "transaction_id" TEXT NOT NULL,
    "currency" "Currency" NOT NULL,
    "direction" "LedgerDirection" NOT NULL,
    "amount" BIGINT NOT NULL,
    "balance_after" BIGINT NOT NULL,

    CONSTRAINT "ledger_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ledger_transactions_player_id_created_at_idx" ON "ledger_transactions"("player_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "ledger_transactions_player_id_idempotency_key_key" ON "ledger_transactions"("player_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "ledger_entries_transaction_id_idx" ON "ledger_entries"("transaction_id");

-- AddForeignKey
ALTER TABLE "ledger_transactions" ADD CONSTRAINT "ledger_transactions_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "ledger_transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Ràng buộc kinh tế: số dư không âm, entry luôn dương
ALTER TABLE "wallets" ADD CONSTRAINT "wallets_gold_nonneg" CHECK ("gold" >= 0), ADD CONSTRAINT "wallets_gems_nonneg" CHECK ("gems" >= 0);
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_amount_pos" CHECK ("amount" > 0), ADD CONSTRAINT "ledger_entries_balance_nonneg" CHECK ("balance_after" >= 0);

-- Append-only: sửa sai bằng giao dịch bù ADMIN_ADJUST, không UPDATE/DELETE
CREATE FUNCTION ledger_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'ledger is append-only';
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER ledger_transactions_append_only BEFORE UPDATE OR DELETE ON "ledger_transactions" FOR EACH ROW EXECUTE FUNCTION ledger_append_only();
CREATE TRIGGER ledger_entries_append_only BEFORE UPDATE OR DELETE ON "ledger_entries" FOR EACH ROW EXECUTE FUNCTION ledger_append_only();

-- Backfill: mỗi ví có số dư nhận 1 giao dịch OPENING_BALANCE để tổng ledger khớp số dư
INSERT INTO "ledger_transactions" ("id", "player_id", "idempotency_key", "reason_code")
SELECT gen_random_uuid()::text, "player_id", 'opening-balance', 'OPENING_BALANCE'
FROM "wallets" WHERE "gold" > 0 OR "gems" > 0;

INSERT INTO "ledger_entries" ("id", "transaction_id", "currency", "direction", "amount", "balance_after")
SELECT gen_random_uuid()::text, t."id", 'GOLD', 'CREDIT', w."gold", w."gold"
FROM "ledger_transactions" t JOIN "wallets" w ON w."player_id" = t."player_id"
WHERE t."reason_code" = 'OPENING_BALANCE' AND w."gold" > 0;

INSERT INTO "ledger_entries" ("id", "transaction_id", "currency", "direction", "amount", "balance_after")
SELECT gen_random_uuid()::text, t."id", 'GEMS', 'CREDIT', w."gems", w."gems"
FROM "ledger_transactions" t JOIN "wallets" w ON w."player_id" = t."player_id"
WHERE t."reason_code" = 'OPENING_BALANCE' AND w."gems" > 0;
