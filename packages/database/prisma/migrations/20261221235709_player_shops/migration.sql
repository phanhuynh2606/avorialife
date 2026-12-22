-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "LedgerReason" ADD VALUE 'SHOP_RENT';
ALTER TYPE "LedgerReason" ADD VALUE 'SHOP_DEPOSIT';
ALTER TYPE "LedgerReason" ADD VALUE 'SHOP_SETTLEMENT';
ALTER TYPE "LedgerReason" ADD VALUE 'SHOP_WAGE';

-- AlterTable
ALTER TABLE "career_shifts" ADD COLUMN     "deposit" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "lease_id" TEXT;

-- CreateTable
CREATE TABLE "shop_weeks" (
    "week" TIMESTAMP(3) NOT NULL,
    "slots" INTEGER NOT NULL,
    "rent" INTEGER NOT NULL,
    "required_seconds" INTEGER NOT NULL,

    CONSTRAINT "shop_weeks_pkey" PRIMARY KEY ("week")
);

-- CreateTable
CREATE TABLE "shop_leases" (
    "id" TEXT NOT NULL,
    "week" TIMESTAMP(3) NOT NULL,
    "owner_id" TEXT NOT NULL,
    "career" TEXT NOT NULL,
    "slot" INTEGER,
    "requested_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "queued_at" TIMESTAMP(3),
    "open_hour" INTEGER NOT NULL DEFAULT 0,
    "close_hour" INTEGER NOT NULL DEFAULT 24,
    "hiring" BOOLEAN NOT NULL DEFAULT false,
    "stock" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 0,
    "worked_seconds" INTEGER NOT NULL DEFAULT 0,
    "sales_day" TIMESTAMP(3),
    "sold" INTEGER NOT NULL DEFAULT 0,
    "gross" BIGINT NOT NULL DEFAULT 0,
    "costs" BIGINT NOT NULL DEFAULT 0,
    "taxes" BIGINT NOT NULL DEFAULT 0,
    "wages" BIGINT NOT NULL DEFAULT 0,
    "fractions" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "shop_leases_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "shop_leases_week_owner_id_key" ON "shop_leases"("week", "owner_id");

-- CreateIndex
CREATE UNIQUE INDEX "shop_leases_week_slot_key" ON "shop_leases"("week", "slot");

-- CreateIndex
CREATE INDEX "career_shifts_lease_id_closed_at_idx" ON "career_shifts"("lease_id", "closed_at");

-- AddForeignKey
ALTER TABLE "shop_leases" ADD CONSTRAINT "shop_leases_week_fkey" FOREIGN KEY ("week") REFERENCES "shop_weeks"("week") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shop_leases" ADD CONSTRAINT "shop_leases_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "career_shifts" ADD CONSTRAINT "career_shifts_lease_id_fkey" FOREIGN KEY ("lease_id") REFERENCES "shop_leases"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE UNIQUE INDEX "one_shift_per_shop" ON "career_shifts" ("lease_id")
  WHERE "lease_id" IS NOT NULL AND "closed_at" IS NULL;
ALTER TABLE "shop_leases" ADD CONSTRAINT "shop_valid" CHECK (
  ("slot" IS NULL OR "slot" > 0) AND "stock" >= 0 AND "worked_seconds" >= 0
  AND "open_hour" BETWEEN 0 AND 23 AND "close_hour" BETWEEN 1 AND 24 AND "open_hour" <> "close_hour"
);
