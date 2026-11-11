-- AlterEnum
ALTER TYPE "LedgerReason" ADD VALUE 'MEAL_BUY';

-- AlterTable
ALTER TABLE "players" ADD COLUMN     "shop_meals_reset_at" TIMESTAMP(3),
ADD COLUMN     "shop_meals_today" INTEGER NOT NULL DEFAULT 0;

