-- CreateEnum
CREATE TYPE "BarnType" AS ENUM ('CHICKEN', 'COW', 'PIG');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "LedgerReason" ADD VALUE 'ANIMAL_BUY';
ALTER TYPE "LedgerReason" ADD VALUE 'ANIMAL_SELL';

-- CreateTable
CREATE TABLE "barns" (
    "id" TEXT NOT NULL,
    "home_id" TEXT NOT NULL,
    "type" "BarnType" NOT NULL,
    "tier" INTEGER NOT NULL DEFAULT 1,
    "feed_portions" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "barns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "animals" (
    "id" TEXT NOT NULL,
    "barn_id" TEXT NOT NULL,
    "cycle_started_at" TIMESTAMP(3),
    "pending_cycles" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "animals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "barns_home_id_type_key" ON "barns"("home_id", "type");

-- CreateIndex
CREATE INDEX "animals_barn_id_idx" ON "animals"("barn_id");

-- AddForeignKey
ALTER TABLE "barns" ADD CONSTRAINT "barns_home_id_fkey" FOREIGN KEY ("home_id") REFERENCES "homes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "animals" ADD CONSTRAINT "animals_barn_id_fkey" FOREIGN KEY ("barn_id") REFERENCES "barns"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Ràng buộc không âm cho máng ăn và chu kỳ chờ nhận
ALTER TABLE "barns" ADD CONSTRAINT "barns_feed_portions_nonneg" CHECK ("feed_portions" >= 0), ADD CONSTRAINT "barns_tier_range" CHECK ("tier" BETWEEN 1 AND 5);
ALTER TABLE "animals" ADD CONSTRAINT "animals_pending_cycles_range" CHECK ("pending_cycles" BETWEEN 0 AND 2);
