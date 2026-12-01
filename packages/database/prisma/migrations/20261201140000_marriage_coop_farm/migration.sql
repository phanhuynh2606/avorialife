-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "LedgerReason" ADD VALUE IF NOT EXISTS 'MARRIAGE_FEE';
ALTER TYPE "LedgerReason" ADD VALUE IF NOT EXISTS 'MARRIAGE_REWARD';

-- AlterTable
ALTER TABLE "friendships" ADD COLUMN     "intimacy" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "intimacy_day" TIMESTAMP(3),
ADD COLUMN     "intimacy_today" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "marriage_proposals" (
    "id" TEXT NOT NULL,
    "player_a" TEXT NOT NULL,
    "player_b" TEXT NOT NULL,
    "sender_id" TEXT NOT NULL,
    "ring_code" TEXT NOT NULL,
    "fee_xu" INTEGER NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "accepted_at" TIMESTAMP(3),
    "closed_at" TIMESTAMP(3),

    CONSTRAINT "marriage_proposals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "marriages" (
    "id" TEXT NOT NULL,
    "player_a" TEXT NOT NULL,
    "player_b" TEXT NOT NULL,
    "ring_code" TEXT NOT NULL,
    "married_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "divorced_at" TIMESTAMP(3),
    "announced_at" TIMESTAMP(3),
    "intimacy" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "marriages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "marriage_daily" (
    "marriage_id" TEXT NOT NULL,
    "day" TIMESTAMP(3) NOT NULL,
    "count_a" INTEGER NOT NULL DEFAULT 0,
    "count_b" INTEGER NOT NULL DEFAULT 0,
    "rewarded_at" TIMESTAMP(3),

    CONSTRAINT "marriage_daily_pkey" PRIMARY KEY ("marriage_id","day")
);

-- CreateTable
CREATE TABLE "marriage_chest_items" (
    "id" TEXT NOT NULL,
    "marriage_id" TEXT NOT NULL,
    "item_code" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "deposited_by" TEXT NOT NULL,

    CONSTRAINT "marriage_chest_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "marriage_commands" (
    "player_id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "result" JSONB NOT NULL,

    CONSTRAINT "marriage_commands_pkey" PRIMARY KEY ("player_id","key")
);

-- CreateIndex
CREATE INDEX "marriage_proposals_player_a_closed_at_idx" ON "marriage_proposals"("player_a", "closed_at");

-- CreateIndex
CREATE INDEX "marriage_proposals_player_b_closed_at_idx" ON "marriage_proposals"("player_b", "closed_at");

-- CreateIndex
CREATE INDEX "marriage_proposals_closed_at_expires_at_idx" ON "marriage_proposals"("closed_at", "expires_at");

-- CreateIndex
CREATE INDEX "marriages_player_a_divorced_at_idx" ON "marriages"("player_a", "divorced_at");

-- CreateIndex
CREATE INDEX "marriages_player_b_divorced_at_idx" ON "marriages"("player_b", "divorced_at");

-- CreateIndex
CREATE INDEX "marriage_chest_items_marriage_id_idx" ON "marriage_chest_items"("marriage_id");
CREATE UNIQUE INDEX "marriage_proposals_open_pair" ON "marriage_proposals"("player_a", "player_b") WHERE "closed_at" IS NULL;
CREATE UNIQUE INDEX "marriages_active_pair" ON "marriages"("player_a", "player_b") WHERE "divorced_at" IS NULL;

-- AddForeignKey
ALTER TABLE "marriage_daily" ADD CONSTRAINT "marriage_daily_marriage_id_fkey" FOREIGN KEY ("marriage_id") REFERENCES "marriages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "marriage_chest_items" ADD CONSTRAINT "marriage_chest_items_marriage_id_fkey" FOREIGN KEY ("marriage_id") REFERENCES "marriages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "marriage_chest_items" ADD CONSTRAINT "marriage_chest_items_item_code_fkey" FOREIGN KEY ("item_code") REFERENCES "item_definitions"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "marriage_proposals" ADD CONSTRAINT "marriage_proposals_valid_pair" CHECK ("player_a" < "player_b" AND "sender_id" IN ("player_a", "player_b") AND "fee_xu" > 0);
ALTER TABLE "marriages" ADD CONSTRAINT "marriages_valid_pair" CHECK ("player_a" < "player_b");
ALTER TABLE "marriage_chest_items" ADD CONSTRAINT "marriage_chest_items_positive_quantity" CHECK ("quantity" > 0);
