-- M23 Chợ Trời (task 38, PD-14): market_listings, market_trades, enum ledger MARKET_FEE. Chỉ thêm. Rollback: forward-fix bằng migration mới.
-- AlterEnum
ALTER TYPE "LedgerReason" ADD VALUE 'MARKET_FEE';

-- CreateTable
CREATE TABLE "market_listings" (
    "id" TEXT NOT NULL,
    "seller_id" TEXT NOT NULL,
    "item_code" TEXT NOT NULL,
    "item_name" TEXT NOT NULL,
    "item_type" "ItemType" NOT NULL,
    "npc_price" BIGINT NOT NULL,
    "unit_price" BIGINT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "initial_quantity" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "market_listings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "market_trades" (
    "id" TEXT NOT NULL,
    "listing_id" TEXT,
    "buyer_id" TEXT NOT NULL,
    "seller_id" TEXT,
    "item_code" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unit_price" BIGINT NOT NULL,
    "fee" BIGINT NOT NULL DEFAULT 0,
    "flagged" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "market_trades_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "market_listings_item_code_status_unit_price_idx" ON "market_listings"("item_code", "status", "unit_price");

-- CreateIndex
CREATE INDEX "market_listings_seller_id_status_idx" ON "market_listings"("seller_id", "status");

-- CreateIndex
CREATE INDEX "market_trades_buyer_id_created_at_idx" ON "market_trades"("buyer_id", "created_at");

-- CreateIndex
CREATE INDEX "market_trades_buyer_id_seller_id_created_at_idx" ON "market_trades"("buyer_id", "seller_id", "created_at");

-- AddForeignKey
ALTER TABLE "market_listings" ADD CONSTRAINT "market_listings_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "market_trades" ADD CONSTRAINT "market_trades_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "market_listings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

