-- M21 Vặt trộm & chó canh (task 39, PD-05): thêm enum ledger, cột farm_plots.stolen_count (mặc định 0), bảng guard_dogs. Chỉ thêm, không cần backfill. Rollback: forward-fix bằng migration mới.
-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "LedgerReason" ADD VALUE 'THIEF_FINE_IN';
ALTER TYPE "LedgerReason" ADD VALUE 'THIEF_FINE_BURN';
ALTER TYPE "LedgerReason" ADD VALUE 'DOG_BUY';
ALTER TYPE "LedgerReason" ADD VALUE 'DOG_FOOD';

-- AlterTable
ALTER TABLE "farm_plots" ADD COLUMN     "stolen_count" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "guard_dogs" (
    "player_id" TEXT NOT NULL,
    "tier" INTEGER NOT NULL DEFAULT 1,
    "fed_until" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "guard_dogs_pkey" PRIMARY KEY ("player_id")
);

-- AddForeignKey
ALTER TABLE "guard_dogs" ADD CONSTRAINT "guard_dogs_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;

